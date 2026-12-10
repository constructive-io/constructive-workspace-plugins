import {
  arg,
  defineCommand,
  idsIn,
  insertBeside,
  pane,
  panesIn,
  updatePane,
  withIds,
  type JsonObject,
  type WorkspaceState,
  type WorkspaceStore,
} from '@constructive-workspace/core';

import {
  asText,
  names,
  recordOf,
  tableOf,
  tables as samples,
  type RecordContext,
  type TableContext,
  type TableName,
} from './model.ts';

const tableArg = arg.enum(names);
const sideArg = arg.enum(['left', 'right', 'up', 'down']).optional();
type Side = 'left' | 'right' | 'up' | 'down';
const ofKind = (state: WorkspaceState, kind: string) =>
  panesIn(state.content).filter((item) => item.kind === kind);

function place(
  store: WorkspaceStore,
  kind: string,
  context: JsonObject,
  side: Side,
  { id, from, focus }: { id: string; from?: string; focus: boolean }
) {
  if (!store.registry.panes.has(kind))
    throw new Error(`There is no pane "${kind}".`);
  store.update((state) => {
    const taken = idsIn(state);
    const added = withIds(pane(kind, { id, context }), taken);
    const anchor =
      panesIn(state.content).find(
        (item) => item.id === (from ?? state.target ?? state.active)
      ) ?? panesIn(state.content)[0];
    return {
      ...state,
      content:
        state.content && anchor
          ? insertBeside(
              state.content,
              anchor.id,
              added,
              side === 'left' || side === 'right' ? 'row' : 'column',
              taken,
              side === 'left' || side === 'up'
            )
          : added,
      focus: focus || !state.focus ? added.id : state.focus,
    };
  });
}

function detail(
  store: WorkspaceStore,
  kind: 'record' | 'schema',
  context: RecordContext,
  side: Side,
  from?: string
) {
  const current = ofKind(store.getState(), `data.${kind}`)[0];
  if (current) {
    store.update((state) =>
      updatePane(state, current.id, (item) => ({ ...item, context }))
    );
  } else {
    place(store, `data.${kind}`, context, side, {
      id: kind,
      ...(from ? { from } : {}),
      focus: false,
    });
  }
}

function checkColumn(table: TableName, key: string) {
  if (!samples[table].columns.some((column) => column.key === key))
    throw new Error(`${table} has no column "${key}".`);
}

function changeFilters(
  store: WorkspaceStore,
  target: string | undefined,
  next: (context: TableContext & { table: TableName }) => Record<string, string>
) {
  store.update((state) => {
    const tables = ofKind(state, 'data.table').filter(({ context }) =>
      tableOf(context.table)
    );
    const id =
      target ??
      (tables.some(({ id }) => id === state.active)
        ? state.active
        : state.recent.find((id) => tables.some((table) => table.id === id)));
    const current = tables.find((item) => item.id === id);
    const { table, filters } = (current?.context ?? {}) as TableContext;
    if (!current || !table || !tableOf(table))
      throw new Error('Select a pane showing a table first.');
    return updatePane<TableContext>(state, current.id, (item) => ({
      ...item,
      context: {
        table,
        filters: next({ table, ...(filters ? { filters } : {}) }),
      },
    }));
  });
}

export const tables = defineCommand({
  title: 'List tables',
  history: false,
  run: () => names.join('\n'),
});

export const table = defineCommand({
  title: 'Open a table',
  args: {
    table: tableArg,
    where: arg.string().optional().describe('URL-encoded column=value filters'),
    side: sideArg,
    name: arg.string().optional(),
  },
  run(store, { table, where, side, name }) {
    const filters = Object.fromEntries(new URLSearchParams(where));
    for (const key of Object.keys(filters)) checkColumn(table, key);
    const existing =
      !name &&
      ofKind(store.getState(), 'data.table').find((item) => {
        const context = item.context as TableContext;
        return (
          context.table === table &&
          Object.keys(context.filters ?? {}).length ===
            Object.keys(filters).length &&
          Object.entries(filters).every(
            ([key, value]) => context.filters?.[key] === value
          )
        );
      });
    if (existing) store.run('workspace.focus', { id: existing.id });
    else
      place(store, 'data.table', { table, filters }, side ?? 'right', {
        id: name || table,
        focus: true,
      });
  },
});

export const where = defineCommand({
  title: 'Filter a table',
  args: {
    column: arg.string(),
    value: arg.string(),
    target: arg.string().optional(),
  },
  run(store, { column, value, target }) {
    changeFilters(store, target, ({ table, filters }) => {
      checkColumn(table, column);
      return { ...filters, [column]: value };
    });
  },
});

export const unfilter = defineCommand({
  title: 'Clear table filters',
  args: { target: arg.string().optional() },
  run(store, { target }) {
    changeFilters(store, target, () => ({}));
  },
});

export const row = defineCommand({
  title: 'Show a record',
  args: {
    table: tableArg,
    id: arg.number(),
    side: sideArg,
    from: arg.string().optional(),
  },
  run(store, { table, id, side, from }) {
    const record = String(id);
    if (!recordOf(table, record))
      throw new Error(`There is no ${table} record "${record}".`);
    detail(store, 'record', { table, record }, side ?? 'down', from);
  },
});

export const describe = defineCommand({
  title: 'Show a table schema',
  args: { table: tableArg, side: sideArg, from: arg.string().optional() },
  run(store, { table, side, from }) {
    detail(store, 'schema', { table }, side ?? 'right', from);
  },
});

export const show = defineCommand({
  title: 'Print rows',
  history: false,
  args: { table: tableArg, where: arg.string().optional() },
  run(_store, { table, where }) {
    const filters = Object.fromEntries(new URLSearchParams(where));
    for (const key of Object.keys(filters)) checkColumn(table, key);
    return asText(samples[table], filters);
  },
});

export const editSql = defineCommand({
  title: 'Edit the sample SQL buffer',
  internal: true,
  args: { id: arg.string(), text: arg.string() },
  run(store, { id, text }) {
    store.update((state) =>
      updatePane(state, id, (item) => ({ ...item, context: { text } }))
    );
  },
});
