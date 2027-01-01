import {
  allPanes,
  createWorkspaceStore,
  type SplitNode,
} from '@constructive-workspace/core';
import { createConstructive } from '@constructive-workspace/plugin-constructive';
import { describe, expect, it, vi } from 'vitest';

import { toFileValue } from '../file-value.ts';
import sheets, { connectDatabase, discoverApis } from '../index.ts';
import { sheetsConfig } from '../sheets-root.tsx';

const answer = (data: unknown) =>
  new Response(JSON.stringify({ data }), {
    headers: { 'Content-Type': 'application/json' },
  });
const meta = (apis: unknown[]) => answer({ _meta: { apis } });
const served = [
  { name: 'api', url: 'https://one.test/graphql' },
  { name: 'auth', url: 'https://two.test/graphql' },
  { name: 'storage', url: 'https://three.test/graphql' },
];

describe('endpoint discovery', () => {
  it('uses exactly the addresses _meta.apis reports', async () => {
    const client = createConstructive();
    const result = await connectDatabase(
      client,
      { url: 'https://entry.test/graphql', databaseId: 'db' },
      { fetch: vi.fn(async () => meta(served)) }
    );
    expect(result).toEqual({ storage: true, signedIn: false });
    expect(client.getSnapshot().apis.map((a) => [a.name, a.url])).toEqual([
      ['auth', 'https://two.test/graphql'],
      ['api', 'https://one.test/graphql'],
      ['storage', 'https://three.test/graphql'],
    ]);
    expect(client.getSnapshot().apis[2]?.metadata).toEqual({
      auth: 'auth',
      databaseId: 'db',
    });
    expect(sheetsConfig(client)).toMatchObject({
      adapter: { fetchMeta: expect.any(Function) },
      endpoint: served[0]!.url,
      databaseId: 'db',
      storage: { endpoint: served[2]!.url },
    });
  });

  it('does not configure Sheets without a data endpoint', () => {
    const client = createConstructive({
      apis: [{ name: 'storage', url: served[2]!.url }],
    });
    expect(sheetsConfig(client)).toBeNull();
  });

  it('falls back to published Api.serviceUrl rows', async () => {
    const send = vi.fn(async (_url: unknown, init?: RequestInit) =>
      String(init?.body).includes('_meta')
        ? new Response(JSON.stringify({ errors: [{ message: 'no apis' }] }))
        : answer({
            apis: {
              nodes: [
                {
                  name: 'storage',
                  serviceUrl: served[2]!.url,
                  databaseId: 'd',
                },
                { name: 'api', serviceUrl: null, databaseId: 'd' },
              ],
            },
          })
    );
    expect(
      await discoverApis('https://entry.test/graphql', undefined, {
        fetch: send as typeof fetch,
      })
    ).toEqual([{ name: 'storage', url: served[2]!.url, databaseId: 'd' }]);
  });

  it('keeps only the entry address when nothing is reported', async () => {
    const client = createConstructive({
      apis: [{ name: 'storage', url: 'https://old.test/graphql' }],
    });
    const send = vi.fn(async () => answer({ _meta: null }));
    const result = await connectDatabase(
      client,
      { url: 'https://entry.test/graphql' },
      { fetch: send }
    );
    expect(result.storage).toBe(false);
    expect(client.getSnapshot().apis).toEqual([
      { name: 'api', url: 'https://entry.test/graphql' },
    ]);
  });

  it('refuses to send credentials in the clear', async () => {
    const send = vi.fn();
    await expect(
      connectDatabase(
        createConstructive(),
        { url: 'http://entry.test/graphql', token: 't' },
        { fetch: send }
      )
    ).rejects.toThrow('HTTPS');
    expect(send).not.toHaveBeenCalled();
  });

  it('signs in with a token the auth API recognises', async () => {
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = String(init?.body);
      if (body.includes('_meta')) return meta(served);
      if (body.includes('currentUser'))
        return answer({ currentUser: { id: 'u1' } });
      return answer({ emails: { nodes: [{ email: 'a@b.test' }] } });
    });
    const client = createConstructive({ fetch: send as typeof fetch });
    await connectDatabase(
      client,
      { url: 'https://entry.test/graphql', token: 'secret' },
      { fetch: send as typeof fetch }
    );
    expect(client.sessionFor('storage')?.userId).toBe('u1');
    expect(client.endpoint('storage').headers.Authorization).toBe(
      'Bearer secret'
    );
    const config = sheetsConfig(client);
    expect(config?.auth.mode === 'embedded' && config.auth.getToken()).toBe(
      'secret'
    );
    expect(
      config?.auth.mode === 'embedded' && config.auth.getIdentityKey?.()
    ).toBe('u1');
  });
});

describe('signing in while connecting', () => {
  const answering = (currentUser: unknown, apis: unknown[]) =>
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = String(init?.body);
      if (body.includes('_meta')) return meta(apis);
      if (body.includes('currentUser')) return answer({ currentUser });
      return answer({ emails: { nodes: [] } });
    }) as unknown as typeof fetch;

  it('asks the entry endpoint when no auth API is reported', async () => {
    const send = answering({ id: 'u1' }, []);
    const client = createConstructive({ fetch: send });
    const result = await connectDatabase(
      client,
      { url: 'https://entry.test/graphql', token: 't' },
      { fetch: send }
    );
    expect(result.signedIn).toBe(true);
    expect(client.endpoint('auth').url).toBe('https://entry.test/graphql');
  });

  it('keeps the previous connection and session when it fails', async () => {
    let user: unknown = { id: 'u1' };
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = String(init?.body);
      if (body.includes('_meta')) return meta([]);
      if (body.includes('currentUser')) return answer({ currentUser: user });
      return answer({ emails: { nodes: [] } });
    }) as unknown as typeof fetch;
    const client = createConstructive({ fetch: send });
    const connect = (url: string) =>
      connectDatabase(client, { url, token: 't' }, { fetch: send });
    await connect('https://entry.test/graphql');
    const before = client.getSnapshot();
    user = null;
    await expect(connect('https://other.test/graphql')).rejects.toThrow(
      'does not accept'
    );
    expect(client.getSnapshot().apis).toEqual(before.apis);
    expect(client.sessionFor('api')?.userId).toBe('u1');
  });
});

describe('the saved connection', () => {
  it('is written only once sign-in succeeds', async () => {
    const saved = new Map<string, string>();
    const writes: string[] = [];
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        saved.set(key, value);
        writes.push(value);
      },
      removeItem: (key: string) => void saved.delete(key),
    };
    let user: unknown = null;
    const send = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = String(init?.body);
      if (body.includes('_meta')) return meta(served);
      if (body.includes('currentUser')) return answer({ currentUser: user });
      return answer({ emails: { nodes: [] } });
    }) as unknown as typeof fetch;
    const client = createConstructive({ fetch: send, storage });
    const connect = () =>
      connectDatabase(
        client,
        { url: 'https://entry.test/graphql', token: 't' },
        { fetch: send }
      );
    await expect(connect()).rejects.toThrow('does not accept');
    expect(writes.join()).not.toContain('one.test');
    user = { id: 'u1' };
    await connect();
    expect(writes.join()).toContain('one.test');
  });
});

describe('file cell values', () => {
  it('reads a bare URL as a link', () => {
    expect(toFileValue('https://files.test/a.png').url).toBe(
      'https://files.test/a.png'
    );
    expect(toFileValue({ id: 'f' })).toEqual({ id: 'f' });
  });
});

describe('sheets extension', () => {
  it('lays out a table bar over the grid and switches both', () => {
    const store = createWorkspaceStore({
      extensions: [sheets],
      layout: 'sheets.workspace',
    });
    store.run('sheets.open-table', { table: 'Contact' });
    const panes = allPanes(store.getState()).filter((p) =>
      p.kind.startsWith('sheets.')
    );
    expect(panes.map((p) => [p.kind, p.context.table])).toEqual([
      ['sheets.tables', 'Contact'],
      ['sheets.grid', 'Contact'],
    ]);
  });

  it('opens a side pane beside the grid in a 2:1 split even when the top bar is focused', () => {
    const store = createWorkspaceStore({
      extensions: [sheets],
      layout: 'sheets.workspace',
    });

    // Clicking a button in sheets-tables focuses the top bar before running the command.
    store.run('workspace.focus', { id: 'sheets-tables' });
    store.run('sheets.open-side', { kind: 'sheets.connect', toggle: true });

    const root = store.getState().content as SplitNode;
    expect(root.type).toBe('split');
    expect(root.direction).toBe('column');
    expect(root.children).toHaveLength(2);
    expect(root.children[0]?.type).toBe('pane');
    expect(root.children[0]?.id).toBe('sheets-tables');
    expect(root.children[0]?.size).toEqual({ fixed: 52 });

    const mainRow = root.children[1] as SplitNode;
    expect(mainRow.type).toBe('split');
    expect(mainRow.direction).toBe('row');
    expect(mainRow.children).toHaveLength(2);
    expect(mainRow.children[0]).toMatchObject({
      type: 'pane',
      kind: 'sheets.grid',
      size: { flex: 2 },
    });
    expect(mainRow.children[1]).toMatchObject({
      type: 'pane',
      kind: 'sheets.connect',
      size: { flex: 1 },
    });

    // Toggling again closes the side pane and restores the single grid pane under the top bar.
    store.run('sheets.open-side', { kind: 'sheets.connect', toggle: true });
    const afterClose = store.getState().content as SplitNode;
    expect(afterClose.type).toBe('split');
    expect(afterClose.direction).toBe('column');
    expect(afterClose.children.map((c) => c.type === 'pane' && c.kind)).toEqual(
      ['sheets.tables', 'sheets.grid']
    );
  });

  it('still toggles an open side pane when no grid pane is present', () => {
    const store = createWorkspaceStore({
      extensions: [sheets],
    });
    store.run('workspace.open', { kind: 'sheets.tables' });
    store.run('sheets.open-side', { kind: 'sheets.connect', toggle: true });
    expect(allPanes(store.getState()).map((p) => p.kind)).toEqual([
      'sheets.tables',
      'sheets.connect',
    ]);
    store.run('sheets.open-side', { kind: 'sheets.connect', toggle: true });
    expect(allPanes(store.getState()).map((p) => p.kind)).toEqual([
      'sheets.tables',
    ]);
  });
});

describe('a token the auth API does not know', () => {
  it('is refused and leaves nobody signed in', async () => {
    const client = createConstructive({
      apis: [{ name: 'auth', kind: 'auth', url: 'https://two.test/graphql' }],
      fetch: vi.fn(async () => answer({ currentUser: null })),
    });
    await expect(client.signInWithToken('nope', 'auth')).rejects.toThrow(
      'does not accept'
    );
    expect(client.sessionFor('auth')).toBeUndefined();
  });
});
