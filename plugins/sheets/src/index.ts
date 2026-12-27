import {
  allPanes,
  API_VERSION,
  arg,
  column,
  defineCommand,
  defineExtension,
  definePane,
  fixed,
  pane,
  updatePane,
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
  commands: { connect, 'open-table': openTable },
  layouts: {
    workspace: {
      title: 'Sheets',
      build: () =>
        column(
          pane('sheets.tables', { id: 'sheets-tables', size: fixed(52) }),
          pane('sheets.grid', { id: 'sheets-grid' })
        ),
    },
  },
});
