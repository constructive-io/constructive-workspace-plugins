import { allPanes, createWorkspaceStore } from '@constructive-workspace/core';
import { createConstructive } from '@constructive-workspace/plugin-constructive';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  catalogEndpoint,
  catalogSession,
  connectedDatabase,
  listDatabases,
  listOrganizations,
} from '../connection.ts';
import sheets, { connectSheets } from '../index.ts';

const entry = 'https://entry.test/start';
const catalog = 'https://catalog.test/registry';
const auth = 'https://identity.test/session';
const admin = 'https://members.test/directory';
const tenant = 'https://tenant.test/custom-api';
const storage = 'https://files.test/custom-storage';
const answer = (data: unknown) => Response.json({ data });

afterEach(() => vi.unstubAllGlobals());

async function setup({
  direct = false,
  empty = false,
  missingApi = false,
} = {}) {
  const send = vi.fn(async (url: string, init?: RequestInit) => {
    const { query, variables } = JSON.parse(String(init?.body));
    if (query.includes('platformApis') && !direct) {
      expect(url).toBe(entry);
      return answer({
        platformApis: {
          nodes: [
            { name: 'api', serviceUrl: catalog },
            { name: 'auth', serviceUrl: auth },
            { name: 'admin', serviceUrl: admin },
          ],
        },
      });
    }
    if (query.includes('currentUser')) {
      expect(url).toBe(direct ? entry : auth);
      return answer({ currentUser: { id: 'user' } });
    }
    if (query.includes('emails')) return answer({ emails: { nodes: [] } });
    if (direct)
      return Response.json({ errors: [{ message: 'Unknown field' }] });

    if (!missingApi || !query.includes('serviceUrl')) {
      expect(new Headers(init?.headers).get('Authorization')).toBe(
        'Bearer test-token'
      );
    }
    if (query.includes('orgMemberships')) {
      expect(url).toBe(admin);
      expect(variables.where).toEqual({
        actorId: { equalTo: 'user' },
        isActive: { equalTo: true },
      });
      return answer({
        orgMemberships: {
          nodes: empty ? [] : [{ entityId: 'org-a' }, { entityId: 'org-b' }],
        },
      });
    }
    if (query.includes('users')) {
      expect(url).toBe(auth);
      expect(variables.where.id.in).toEqual(['org-a', 'org-b']);
      return answer({
        users: {
          nodes: [
            { id: 'org-a', type: 2, displayName: 'Studio' },
            { id: 'org-b', type: 2, username: 'design' },
          ],
        },
      });
    }
    expect(url).toBe(catalog);
    if (query.includes('databases')) {
      const owner = variables.where.ownerId.equalTo;
      return answer({
        databases: {
          nodes: owner === 'org-a' ? [{ id: 'db-a', label: 'Studio DB' }] : [],
        },
      });
    }
    expect(variables.where).toEqual({
      databaseId: { equalTo: 'db-a' },
      isPublished: { equalTo: true },
    });
    return answer({
      apis: {
        nodes: missingApi
          ? []
          : [
              { name: 'api', serviceUrl: tenant, databaseId: 'db-a' },
              { name: 'storage', serviceUrl: storage, databaseId: 'db-a' },
            ],
      },
    });
  });
  vi.stubGlobal('fetch', send);
  const client = createConstructive();
  const store = createWorkspaceStore({
    extensions: [sheets],
    layout: 'sheets.workspace',
    services: { constructive: client },
  });
  await connectSheets(store, { url: entry, token: 'test-token' });
  const selections = () =>
    allPanes(store.getState()).map((pane) => pane.context);
  return { client, store, selections };
}

describe('Sheets switchers', () => {
  it('has no catalog session before connecting', () => {
    expect(catalogSession(createConstructive())).toBeUndefined();
  });
  it('loads active organizations and databases owned by the selected organization', async () => {
    try {
      const { client } = await setup();
      expect(await listOrganizations(client)).toEqual([
        { id: 'org-a', label: 'Studio' },
        { id: 'org-b', label: 'design' },
      ]);
      expect(await listDatabases(client, 'org-a')).toEqual([
        { id: 'db-a', label: 'Studio DB' },
      ]);
      expect(await listDatabases(client, 'org-b')).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('clears the table when switching database and the database when switching organization', async () => {
    try {
      const { client, store, selections } = await setup();
      store.run('sheets.select-organization', { organizationId: 'org-a' });
      store.run('sheets.open-table', { table: 'OldTable' });
      await store.run('sheets.select-database', { databaseId: 'db-a' });
      expect(selections()).toEqual(
        Array(2).fill({ organizationId: 'org-a', databaseId: 'db-a' })
      );
      expect(client.endpoint('api').url).toBe(tenant);
      expect(client.endpoint('storage').url).toBe(storage);
      expect(catalogEndpoint(client)?.url).toBe(catalog);
      expect(connectedDatabase(client, 'org-a', 'db-a')?.url).toBe(tenant);
      store.run('sheets.open-table', { table: 'NewTable' });
      store.run('sheets.select-organization', { organizationId: 'org-b' });
      expect(selections()).toEqual(Array(2).fill({ organizationId: 'org-b' }));
      expect(connectedDatabase(client, 'org-b')).toBeUndefined();
      store.run('workspace.layout', { name: 'sheets.workspace' });
      expect(selections()).toEqual([{}, {}]);
      expect(connectedDatabase(client)).toBeUndefined();
      expect(client.getSnapshot().apis.map(({ name }) => name)).not.toContain(
        'storage'
      );
      expect(catalogEndpoint(client)?.url).toBe(catalog);
      expect(catalogSession(client)?.userId).toBe('user');
      expect(await listDatabases(client, 'org-b')).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps a direct database available when catalog queries are unsupported', async () => {
    try {
      const { client, store, selections } = await setup({ direct: true });
      expect(await listOrganizations(client)).toEqual([]);
      expect(connectedDatabase(client)?.url).toBe(entry);
      store.run('sheets.open-table', { table: 'Contacts' });
      expect(selections()).toEqual(Array(2).fill({ table: 'Contacts' }));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reconnects when Undo restores a database selection without its endpoint', async () => {
    const { client, store, selections } = await setup();
    store.run('sheets.select-organization', { organizationId: 'org-a' });
    await store.run('sheets.select-database', { databaseId: 'db-a' });
    store.run('sheets.open-table', { table: 'Contacts' });
    store.run('sheets.select-organization', { organizationId: 'org-b' });
    store.run('workspace.undo');

    expect(selections()).toEqual(
      Array(2).fill({ organizationId: 'org-a', databaseId: 'db-a' })
    );
    expect(connectedDatabase(client, 'org-a', 'db-a')).toBeUndefined();
    await store.run('sheets.select-database', { databaseId: 'db-a' });
    expect(connectedDatabase(client, 'org-a', 'db-a')?.url).toBe(tenant);
  });

  it('accepts a database ID with a direct endpoint that does not advertise APIs', async () => {
    const { client, store } = await setup({ direct: true });
    await store.run('sheets.connect', { url: entry, database: 'local-db' });
    expect(connectedDatabase(client)).toMatchObject({
      url: entry,
      metadata: { databaseId: 'local-db' },
    });
  });

  it('handles empty memberships and does not connect to the catalog as a tenant', async () => {
    try {
      const { client } = await setup({ empty: true });
      expect(await listOrganizations(client)).toEqual([]);
      expect(connectedDatabase(client)).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('leaves the grid cleared when no tenant endpoint was published', async () => {
    try {
      const { client, store, selections } = await setup({ missingApi: true });
      store.run('sheets.select-organization', { organizationId: 'org-a' });
      client.setApi({ name: 'api', url: tenant });
      client.setApi({ name: 'storage', url: storage });
      const before = client.getSnapshot();
      await expect(
        store.run('sheets.select-database', { databaseId: 'db-a' })
      ).rejects.toThrow('no published data API');
      expect(selections()).toEqual(Array(2).fill({ organizationId: 'org-a' }));
      expect(connectedDatabase(client, 'org-a')).toBeUndefined();
      expect(client.getSnapshot()).toEqual(before);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([undefined, 'test-token'])(
    'preserves the current connection if a platform database has no data API (token: %s)',
    async (token) => {
      const { client, store } = await setup({ missingApi: true });
      client.setApi({ name: 'api', url: tenant, metadata: { auth: 'auth' } });
      client.setApi({ name: 'storage', url: storage });
      const before = client.getSnapshot();

      await expect(
        connectSheets(store, { url: entry, token, databaseId: 'db-a' })
      ).rejects.toThrow('No published data API was found for database "db-a".');
      expect(client.getSnapshot()).toEqual(before);
    }
  );
});
