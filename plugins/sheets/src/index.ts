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
} from '@constructive-workspace/core';
import { constructiveOf } from '@constructive-workspace/plugin-constructive';
import { lazy } from 'react';

import { connectDatabase } from './connection.ts';

export * from './connection.ts';
export type SheetsContext = { table?: string };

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
    const result = await connectDatabase(
      constructiveOf(store),
      { url, token, databaseId: database },
      { signal }
    );
    return `Connected${result.storage ? '' : ' (no storage API reported)'}.`;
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
        const focus =
          state.focus === existing.id
            ? (grid?.id ??
              state.recent.find((other) => other !== existing.id) ??
              null)
            : state.focus;
        return { ...state, content, focus };
      }
      const target = panesIn(state.content).find(
        (node) => node.kind === 'sheets.grid'
      );
      if (!target) return state;
      const taken = idsIn(state);
      const added = withIds(
        {
          type: 'pane',
          kind,
          context: definition.initialContext ?? {},
          size: flex(1),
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
        size: flex(4),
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
  commands: { connect, 'open-table': openTable, 'open-side': openSide },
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
