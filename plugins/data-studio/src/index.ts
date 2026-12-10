import {
  API_VERSION,
  column,
  defineExtension,
  definePane,
  fixed,
  flex,
  pane,
  row,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import * as commands from './commands.ts';
import type { RecordContext, SqlContext, TableContext } from './model.ts';

export default defineExtension({
  id: 'data',
  apiVersion: API_VERSION,
  panes: {
    tables: definePane({
      title: 'Tables',
      targetable: false,
      Visual: lazy(() =>
        import('./panes.tsx').then(({ Tables }) => ({ default: Tables }))
      ),
    }),
    table: definePane<TableContext>({
      title: 'Table',
      Visual: lazy(() =>
        import('./panes.tsx').then(({ Table }) => ({ default: Table }))
      ),
    }),
    record: definePane<RecordContext>({
      title: 'Record',
      targetable: false,
      Visual: lazy(() =>
        import('./panes.tsx').then(({ RecordPane }) => ({
          default: RecordPane,
        }))
      ),
    }),
    schema: definePane<TableContext>({
      title: 'Schema',
      targetable: false,
      Visual: lazy(() =>
        import('./panes.tsx').then(({ Schema }) => ({ default: Schema }))
      ),
    }),
    sql: definePane<SqlContext>({
      title: 'Schema SQL',
      Visual: lazy(() =>
        import('./panes.tsx').then(({ Sql }) => ({ default: Sql }))
      ),
    }),
    console: definePane({
      title: 'Data Console',
      targetable: false,
      Visual: lazy(() =>
        import('./panes.tsx').then(({ Console }) => ({ default: Console }))
      ),
    }),
  },
  commands,
  layouts: {
    studio: {
      title: 'Data Studio',
      build: () =>
        row(
          pane('data.tables', { id: 'tables', size: fixed(200) }),
          column(
            pane<TableContext>('data.table', {
              id: 'orders',
              context: { table: 'orders' },
              size: flex(1.55),
            }),
            pane<RecordContext>('data.record', {
              id: 'record',
              context: { table: 'orders', record: '1002' },
            }),
            pane('data.console', { id: 'data-console', size: flex(0.85) }),
            { size: flex(3) }
          ),
          column(
            pane<TableContext>('data.schema', {
              id: 'schema',
              context: { table: 'orders' },
            }),
            pane('data.sql', { id: 'schema-sql' }),
            { size: flex(2) }
          )
        ),
    },
    compare: {
      title: 'Compare Tables',
      build: () =>
        row(
          column(
            pane<TableContext>('data.table', {
              id: 'paid',
              context: { table: 'orders', filters: { status: 'paid' } },
            }),
            pane<TableContext>('data.table', {
              id: 'customers',
              context: { table: 'customers' },
            })
          ),
          pane<TableContext>('data.table', {
            id: 'pending',
            context: { table: 'orders', filters: { status: 'pending' } },
          })
        ),
    },
  },
});
