import {
  allPanes,
  API_VERSION,
  arg,
  column,
  defineCommand,
  defineExtension,
  definePane,
  fixed,
  flex,
  idsIn,
  insertBeside,
  openPane,
  pane,
  panesIn,
  updateNode,
  updatePane,
  withIds,
  type ContentRoot,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { constructiveOf } from '@constructive-workspace/plugin-constructive';
import { lazy } from 'react';

import {
  catalogEndpoint,
  catalogSession,
  clearConnectedDatabase,
  connectDatabase,
  connectedDatabase,
  resolveDatabase,
  setConnectedDatabase,
} from './connection.ts';

export * from './connection.ts';
export type SheetsContext = {
  organizationId?: string;
  databaseId?: string;
  table?: string;
};

const switches = new WeakMap<WorkspaceStore, object>();

function resetSelection(store: WorkspaceStore, context: SheetsContext) {
  store.update(
    (state) => {
      const files = panesIn(state.content).find(
        (node) => node.kind === 'storage.browser'
      );
      const next =
        files && state.content
          ? {
              ...state,
              content: updateNode(
                state.content,
                files.id,
                () => null
              ) as ContentRoot | null,
            }
          : state;
      return allPanes(next)
        .filter(
          (node) => node.kind === 'sheets.tables' || node.kind === 'sheets.grid'
        )
        .reduce(
          (updated, node) =>
            updatePane(updated, node.id, (current) => ({
              ...current,
              context,
            })),
          next
        );
    },
    { history: false }
  );
}

export async function connectSheets(
  store: WorkspaceStore,
  input: Parameters<typeof connectDatabase>[1],
  send?: Parameters<typeof connectDatabase>[2]
) {
  switches.delete(store);
  const result = await connectDatabase(constructiveOf(store), input, send);
  resetSelection(store, {});
  return result;
}

const connect = defineCommand({
  title: 'Connect a database',
  description: 'Discovers the APIs of a Constructive endpoint and uses them',
  history: false,
  args: {
    url: arg
      .string()
      .describe('The GraphQL endpoint of the platform or database'),
    token: arg.string().optional().describe('An access token or API key'),
    database: arg.string().optional().describe('The database ID'),
  },
  async run(store, { url, token, database }, { signal }) {
    const result = await connectSheets(
      store,
      { url, token, databaseId: database },
      { signal }
    );
    return `Connected${result.storage ? '' : ' (no storage API reported)'}.`;
  },
});

const selectOrganization = defineCommand({
  title: 'Switch Sheets organization',
  history: false,
  args: { organizationId: arg.string().describe('Organization ID') },
  run(store, { organizationId }) {
    const current = allPanes(store.getState()).find(
      (node) => node.kind === 'sheets.tables'
    );
    if (current?.context.organizationId === organizationId) return;
    switches.delete(store);
    resetSelection(store, { organizationId });
    clearConnectedDatabase(constructiveOf(store));
  },
});

const selectDatabase = defineCommand({
  title: 'Switch Sheets database',
  history: false,
  args: { databaseId: arg.string().describe('Database ID') },
  async run(store, { databaseId }, { signal }) {
    const current = allPanes(store.getState()).find(
      (node) => node.kind === 'sheets.tables'
    );
    const organizationId = current?.context.organizationId;
    if (typeof organizationId !== 'string')
      throw new Error('Select an organization first.');
    const client = constructiveOf(store);
    if (
      current?.context.databaseId === databaseId &&
      connectedDatabase(client, organizationId, databaseId)
    )
      return;
    resetSelection(store, { organizationId });
    const request = {};
    switches.set(store, request);
    const entry = catalogEndpoint(client)?.url;
    const session = catalogSession(client)?.userId;
    try {
      const endpoint = await resolveDatabase(client, databaseId, { signal });
      signal.throwIfAborted();
      if (
        switches.get(store) !== request ||
        catalogEndpoint(client)?.url !== entry ||
        catalogSession(client)?.userId !== session
      )
        return;
      setConnectedDatabase(client, databaseId, endpoint);
      resetSelection(store, { organizationId, databaseId });
    } finally {
      if (switches.get(store) === request) switches.delete(store);
    }
  },
});

const openTable = defineCommand({
  title: 'Open a table',
  args: { table: arg.string().describe('GraphQL type name of the table') },
  run(store, { table }) {
    store.update((state) =>
      allPanes(state)
        .filter((node) => node.kind.startsWith('sheets.'))
        .reduce(
          (next, node) =>
            updatePane(next, node.id, (current) => ({
              ...current,
              context: { ...current.context, table },
            })),
          state
        )
    );
  },
});

const openSide = defineCommand({
  title: 'Open a pane beside the sheet',
  args: {
    kind: arg.string().describe('Pane kind to open beside the spreadsheet'),
    toggle: arg
      .boolean()
      .optional()
      .describe('Close the pane when it is already open'),
  },
  run(store, { kind, toggle }) {
    const definition = store.registry.panes.get(kind);
    if (!definition) throw new Error(`There is no pane "${kind}".`);
    const currentState = store.getState();
    const existingNow = panesIn(currentState.content).find(
      (node) => node.kind === kind
    );
    const gridNow = panesIn(currentState.content).find(
      (node) => node.kind === 'sheets.grid'
    );
    if (!existingNow && (!gridNow || !currentState.content)) {
      openPane(store, kind);
      return;
    }
    store.update((state) => {
      if (!state.content) return state;
      const existing = panesIn(state.content).find(
        (node) => node.kind === kind
      );
      if (existing) {
        if (!toggle)
          return state.focus === existing.id
            ? state
            : { ...state, focus: existing.id };
        const content = updateNode(
          state.content,
          existing.id,
          () => null
        ) as ContentRoot | null;
        const grid = panesIn(content).find(
          (node) => node.kind === 'sheets.grid'
        );
        // The grid gave up its larger share to Files.
        const restored =
          kind === 'storage.browser' && grid && content
            ? (updateNode(content, grid.id, (node) => ({
                ...node,
                size: flex(2),
              })) as ContentRoot)
            : content;
        const focus =
          state.focus === existing.id
            ? (grid?.id ??
              state.recent.find((other) => other !== existing.id) ??
              null)
            : state.focus;
        return { ...state, content: restored, focus };
      }
      const target = panesIn(state.content).find(
        (node) => node.kind === 'sheets.grid'
      );
      if (!target) return state;
      // StorageBrowser draws its own toolbar, and shows its bucket rail only
      // from 768px, so Files takes no pane header and the larger share.
      const files = kind === 'storage.browser';
      const taken = idsIn(state);
      const added = withIds(
        {
          type: 'pane',
          kind,
          context: definition.initialContext ?? {},
          size: flex(files ? 2 : 1),
          ...(files ? { frame: 'none' } : {}),
        },
        taken
      );
      const inserted = insertBeside(
        state.content,
        target.id,
        added,
        'row',
        taken
      );
      const content = updateNode(inserted, target.id, (node) => ({
        ...node,
        size: flex(files ? 1 : 2),
      })) as ContentRoot;
      return { ...state, content, focus: added.id };
    });
  },
});

export default defineExtension({
  id: 'sheets',
  apiVersion: API_VERSION,
  panes: {
    connect: definePane({
      title: 'Database connection',
      description: 'Connect any Constructive database',
      single: true,
      Visual: lazy(() => import('./connect-pane.tsx')),
    }),
    tables: definePane<SheetsContext>({
      title: 'Tables',
      description: 'Switch between the tables of the connected database',
      initialContext: {},
      frame: 'none',
      Visual: lazy(() => import('./tables-pane.tsx')),
    }),
    grid: definePane<SheetsContext>({
      title: 'Sheets',
      description: 'Edit a table in a spreadsheet',
      initialContext: {},
      frame: 'none',
      Visual: lazy(() => import('./grid-pane.tsx')),
    }),
  },
  commands: {
    connect,
    'select-organization': selectOrganization,
    'select-database': selectDatabase,
    'open-table': openTable,
    'open-side': openSide,
  },
  layouts: {
    workspace: {
      title: 'Sheets',
      build: () =>
        column(
          pane('sheets.tables', {
            id: 'sheets-tables',
            size: fixed(52),
            targetable: false,
            closeable: false,
          }),
          pane('sheets.grid', { id: 'sheets-grid' })
        ),
    },
  },
});
