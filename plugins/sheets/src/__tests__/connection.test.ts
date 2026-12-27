import { createWorkspaceStore, allPanes } from '@constructive-workspace/core';
import { createConstructive } from '@constructive-workspace/plugin-constructive';
import { describe, expect, it, vi } from 'vitest';

import sheets, { connectDatabase, discoverApis } from '../index.ts';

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
