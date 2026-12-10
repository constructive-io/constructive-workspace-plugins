import {
  arg,
  defineCommand,
  findPane,
  openPane,
  updatePane,
  type Json,
  type JsonObject,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { constructiveOf } from '@constructive-workspace/plugin-constructive';
import {
  EDITOR_KIND,
  flowId,
  flowPane,
  inputName,
  recordRun,
  type FlowContext,
  type Run,
} from '@constructive-workspace/plugin-flow-graph';

import {
  createComputeAdapter,
  type FlowSummary,
  type Version,
} from './adapter.ts';

export const CATALOG_KIND = 'flows.catalog';
export type CatalogContext = JsonObject & {
  entries: FlowSummary[];
  loaded: boolean;
};
export type EditorContext = FlowContext & {
  source: FlowSummary | null;
  version: string | null;
  versions: Version[];
  savedGraph?: FlowContext['graph'];
  draftSession?: string;
};

type PersistedDraft = { graph: EditorContext['graph']; version: string | null };

const versionKey = ({ databaseId, id }: FlowSummary) =>
  JSON.stringify([databaseId, id]);

function savedVersions(
  state: ReturnType<WorkspaceStore['getState']>,
  source: FlowSummary
) {
  return (
    (state.transient.flowVersions?.[versionKey(source)] as
      Version[] | undefined) ?? []
  );
}

export function flowVersions(
  state: ReturnType<WorkspaceStore['getState']>,
  context: EditorContext | undefined
) {
  if (!context?.source) return context?.versions ?? [];
  const known = new Set(context.versions.map(({ id }) => id));
  return [
    ...savedVersions(state, context.source).filter(({ id }) => !known.has(id)),
    ...context.versions,
  ];
}

export function persistedDraft(
  state: ReturnType<WorkspaceStore['getState']>,
  id: string
) {
  const pane = findPane(state, id);
  const session =
    pane?.kind === EDITOR_KIND && (pane.context as EditorContext).draftSession;
  return session
    ? (state.transient.flowDrafts?.[session] as PersistedDraft | undefined)
    : undefined;
}

function recordDraft(
  state: ReturnType<WorkspaceStore['getState']>,
  session: string,
  draft: PersistedDraft
) {
  return {
    ...state,
    transient: {
      ...state.transient,
      flowDrafts: { ...state.transient.flowDrafts, [session]: draft },
    },
  };
}

const adapter = (store: WorkspaceStore) =>
  store.services.flows ?? createComputeAdapter(constructiveOf(store));
function editor(store: WorkspaceStore, id: string | undefined) {
  const pane = flowPane(store.getState(), id);
  if (pane.kind !== EDITOR_KIND)
    throw new Error('Select or open a Compute flow.');
  const context = pane.context as EditorContext;
  if (!context.source) throw new Error('Open a flow from the catalog.');
  return { id: pane.id, context, source: context.source };
}
const catalog = defineCommand({
  title: 'Refresh the Compute flow catalog',
  args: { id: arg.string() },
  history: false,
  async run(store, { id }, { signal }) {
    if (findPane(store.getState(), id)?.kind !== CATALOG_KIND)
      throw new Error('Open a flow catalog first.');
    const entries = await adapter(store).list(signal);
    signal.throwIfAborted();
    store.update(
      (state) =>
        updatePane<CatalogContext>(state, id, (pane) => ({
          ...pane,
          context: { entries, loaded: true },
        })),
      { history: false }
    );
  },
});
const open = defineCommand({
  title: 'Open a flow from the Compute catalog',
  args: { id: arg.string(), flow: arg.string() },
  async run(store, { id, flow }, { signal }) {
    const pane = findPane(store.getState(), id);
    const item =
      pane?.kind === CATALOG_KIND &&
      (pane.context as CatalogContext).entries.find(
        (entry) => entry.id === flow
      );
    if (!item) throw new Error('Choose a flow from the catalog.');
    const api = adapter(store);
    const [snapshot, versions] = await Promise.all([
      api.open(item, null, signal),
      api.versions(item, signal),
    ]);
    signal.throwIfAborted();
    const current = findPane(store.getState(), id);
    if (current !== pane && current?.kind !== CATALOG_KIND) return;
    const context: EditorContext = {
      ...snapshot,
      source: item,
      versions,
      savedGraph: snapshot.graph,
      draftSession: crypto.randomUUID(),
      scope: [],
      runs: [],
    };
    openPane(store, EDITOR_KIND, {
      from: id,
      tab: true,
      context,
    });
  },
});
const save = defineCommand({
  title: 'Save the current flow as a draft',
  args: { id: flowId },
  history: false,
  async run(store, { id }, { signal }) {
    const target = editor(store, id);
    const api = adapter(store);
    const baseline = persistedDraft(store.getState(), target.id);
    const saved = await api.save(
      target.source,
      target.context.graph,
      baseline ? baseline.version : target.context.version,
      signal
    );
    store.update(
      (state) => {
        const updated = {
          ...state,
          transient: {
            ...state.transient,
            flowVersions: {
              ...state.transient.flowVersions,
              [versionKey(target.source)]: [
                saved,
                ...savedVersions(state, target.source).filter(
                  ({ id }) => id !== saved.id
                ),
              ],
            },
          },
        };
        const pane = findPane(state, target.id);
        if (
          pane?.kind !== EDITOR_KIND ||
          (pane.context as EditorContext).draftSession !==
            target.context.draftSession
        )
          return updated;
        const sameBase = persistedDraft(state, target.id) === baseline;
        const next =
          sameBase && target.context.draftSession
            ? recordDraft(updated, target.context.draftSession, {
                graph: target.context.graph,
                version: saved.id,
              })
            : updated;
        return updatePane<EditorContext>(next, target.id, (pane) => {
          const current = pane.context;
          return {
            ...pane,
            context: {
              ...current,
              ...(sameBase
                ? { version: saved.id, savedGraph: target.context.graph }
                : {}),
              versions: [
                saved,
                ...current.versions.filter(({ id }) => id !== saved.id),
              ],
            },
          };
        });
      },
      { history: false }
    );
    return `Saved ${target.context.graph.name}.`;
  },
});
const restore = defineCommand({
  title: 'Open a saved flow version',
  args: { version: arg.string(), id: flowId },
  async run(store, { id, version }, { signal }) {
    const target = editor(store, id);
    const snapshot = await adapter(store).open(target.source, version, signal);
    signal.throwIfAborted();
    const draftSession = crypto.randomUUID();
    store.update((state) => {
      const current = findPane(state, target.id);
      if (
        current?.kind !== EDITOR_KIND ||
        (current.context as EditorContext).draftSession !==
          target.context.draftSession
      )
        return state;
      return updatePane<EditorContext>(state, target.id, (pane) => ({
        ...pane,
        context: {
          ...pane.context,
          ...snapshot,
          savedGraph: snapshot.graph,
          draftSession,
          scope: [],
        },
      }));
    });
    if (findPane(store.getState(), target.id))
      store.run('workspace.select', { id: target.id, items: [] });
  },
});
const autosave = defineCommand({
  title: 'Toggle Compute draft autosave',
  args: { id: flowId, enabled: arg.boolean() },
  history: false,
  run(store, { id, enabled }) {
    const target = editor(store, id);
    store.update(
      (state) => ({
        ...state,
        transient: {
          ...state.transient,
          flows: { ...state.transient.flows, [target.id]: enabled },
        },
      }),
      { history: false }
    );
  },
});
export const executionBanner = ({ id, status }: Pick<Run, 'id' | 'status'>) =>
  `Execution ${id} · ${status}`;

const run = defineCommand({
  title: 'Start a Compute flow execution',
  args: {
    id: flowId,
    inputs: arg.json().optional(),
    output: arg.string().optional(),
    port: arg.string().optional(),
  },
  history: false,
  async run(store, { id, inputs, output, port }, { signal }) {
    const target = editor(store, id);
    if (
      inputs !== undefined &&
      (inputs === null || typeof inputs !== 'object' || Array.isArray(inputs))
    )
      throw new Error('Run inputs must be a JSON object.');
    const values = (inputs ?? {}) as Record<string, Json>;
    const accepted = new Set(
      target.context.graph.nodes
        .map(inputName)
        .filter((name): name is string => name !== undefined)
    );
    const unknown = Object.keys(values).filter((key) => !accepted.has(key));
    if (unknown.length)
      throw new Error(
        `Unknown run input: ${unknown.map((name) => JSON.stringify(name)).join(', ')}. Accepted inputs: ${[...accepted].map((name) => JSON.stringify(name)).join(', ') || 'none'}.`
      );
    const result = await adapter(store).start(
      target.source,
      target.context.graph,
      values,
      output,
      signal,
      ...(port === undefined ? [] : ([port] as const))
    );
    signal.throwIfAborted();
    recordRun(store, target.id, { ...result, kind: 'compute' });
    return executionBanner(result);
  },
});
const refresh = defineCommand({
  title: 'Refresh a Compute execution',
  args: { run: arg.string(), id: flowId },
  history: false,
  async run(store, { id, run }, { signal }) {
    const target = editor(store, id);
    if (
      !target.context.runs.some(
        (entry) => entry.id === run && entry.kind === 'compute'
      )
    )
      throw new Error('Choose an execution from this process.');
    const result = await adapter(store).status(run, signal);
    signal.throwIfAborted();
    recordRun(store, target.id, { ...result, kind: 'compute' });
  },
});
const cancel = defineCommand({
  title: 'Request cancellation of a Compute execution',
  args: { run: arg.string(), id: flowId },
  history: false,
  async run(store, { id, run }, { signal }) {
    const target = editor(store, id);
    if (
      !target.context.runs.some(
        (entry) => entry.id === run && entry.kind === 'compute'
      )
    )
      throw new Error('Choose an execution from this process.');
    await adapter(store).cancel(run, signal);
    signal.throwIfAborted();
    await store.run(refresh, { id: target.id, run }, { signal });
  },
});

export const flowCommands = {
  catalog,
  open,
  save,
  restore,
  autosave,
  run,
  refresh,
  cancel,
};
