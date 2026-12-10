import {
  arg,
  defineCommand,
  findPane,
  leaderOf,
  panesIn,
  updatePane,
  type WorkspaceState,
  type PaneNode,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import {
  EDITOR_KIND,
  GRAPH_KIND,
  GROUP,
  editScope,
  evaluate,
  freeStepPosition,
  isLiveExecution,
  parameterMetadata,
  prop,
  promotionName,
  scopeOf,
  setProp,
  stepLayout,
  typeInfo,
  localTypes,
  type FlowContext,
  type Graph,
  type Run,
  type Scope,
  type Step,
} from './model.ts';

export const flowPanes = (state: WorkspaceState) =>
  panesIn(state.content).filter(isFlow);
export const isFlow = (pane: PaneNode): pane is PaneNode<FlowContext> =>
  (pane.kind === GRAPH_KIND || pane.kind === EDITOR_KIND) &&
  !!pane.context.graph;
export const flowId = arg
  .string()
  .optional()
  .options((store) => flowPanes(store.getState()).map(({ id }) => id));
export function flowPane(state: WorkspaceState, id?: string) {
  const focused = state.focus ? findPane(state, state.focus) : undefined;
  const target =
    id ?? (focused?.follow ? leaderOf(state, focused.id)?.id : state.active);
  const pane = target ? findPane(state, target) : undefined;
  if (!pane || !isFlow(pane)) throw new Error('Select or open a flow process.');
  return pane;
}
function edit(
  store: WorkspaceStore,
  id: string | undefined,
  change: (scope: Scope) => Scope
) {
  store.update((state) => {
    const { id: target, context } = flowPane(state, id);
    return updatePane<FlowContext>(state, target, (pane) => ({
      ...pane,
      context: {
        ...context,
        graph: editScope(context.graph, context.scope, change),
      },
    }));
  });
}
function find(scope: Scope, name: string) {
  const step = scope.nodes.find((node) => node.name === name);
  if (!step) throw new Error(`No step named "${name}".`);
  return step;
}

const add = defineCommand({
  title: 'Add a step',
  args: { type: arg.string(), name: arg.string(), id: flowId },
  run(store, { id, type, name }) {
    edit(store, id, (scope) => {
      if (!name.trim() || scope.nodes.some((node) => node.name === name))
        throw new Error('Choose a unique, non-empty step name.');
      const step: Step =
        type === GROUP
          ? { name, type, nodes: [], edges: [] }
          : {
              name,
              type,
              props: (typeInfo(type)?.inputs ?? []).map((port) =>
                prop(port, 0)
              ),
            };
      return {
        ...scope,
        nodes: [
          ...scope.nodes,
          { ...step, meta: freeStepPosition(scope, step) },
        ],
      };
    });
  },
});
const remove = defineCommand({
  title: 'Remove a step',
  args: { node: arg.string(), id: flowId },
  run(store, { id, node }) {
    edit(store, id, (scope) => ({
      nodes: scope.nodes.filter((step) => step !== find(scope, node)),
      edges: scope.edges.filter(
        ({ src, dst }) => src.node !== node && dst.node !== node
      ),
    }));
  },
});
const move = defineCommand({
  title: 'Move a step',
  internal: true,
  args: { node: arg.string(), x: arg.number(), y: arg.number(), id: flowId },
  run(store, { id, node, x, y }) {
    edit(store, id, (scope) => ({
      ...scope,
      nodes: scope.nodes.map((step) =>
        step === find(scope, node)
          ? {
              ...step,
              meta: { ...step.meta, x: Math.max(0, x), y: Math.max(0, y) },
            }
          : step
      ),
    }));
  },
});
const connect = defineCommand({
  title: 'Connect steps',
  args: {
    from: arg.string(),
    output: arg.string(),
    to: arg.string(),
    input: arg.string(),
    id: flowId,
  },
  run(store, { id, from, output, to, input }) {
    edit(store, id, (scope) => {
      find(scope, from);
      find(scope, to);
      if (from === to) throw new Error('Connect two different steps.');
      return {
        ...scope,
        edges: [
          ...scope.edges.filter(
            ({ dst }) => dst.node !== to || dst.port !== input
          ),
          { src: { node: from, port: output }, dst: { node: to, port: input } },
        ],
      };
    });
  },
});
const disconnect = defineCommand({
  title: 'Disconnect an input',
  args: { node: arg.string(), input: arg.string(), id: flowId },
  run(store, { id, node, input }) {
    edit(store, id, (scope) => ({
      ...scope,
      edges: scope.edges.filter(
        ({ dst }) => dst.node !== node || dst.port !== input
      ),
    }));
  },
});
const set = defineCommand({
  title: 'Set a step parameter',
  args: {
    node: arg.string(),
    parameter: arg.string(),
    value: arg.json(),
    id: flowId,
  },
  run(store, { id, node, parameter, value }) {
    edit(store, id, (scope) => {
      if (
        scope.edges.some(
          ({ dst }) => dst.node === node && dst.port === parameter
        )
      )
        throw new Error('Disconnect the input before editing its value.');
      return {
        ...scope,
        nodes: scope.nodes.map((step) =>
          step === find(scope, node) ? setProp(step, parameter, value) : step
        ),
      };
    });
  },
});
const scope = defineCommand({
  title: 'Open a group or return to its parent',
  args: { group: arg.string().optional(), id: flowId },
  history: false,
  run(store, { id, group }) {
    const target = flowPane(store.getState(), id);
    const path = group
      ? [...target.context.scope, group]
      : target.context.scope.slice(0, -1);
    scopeOf(target.context.graph, path);
    store.update(
      (state) =>
        updatePane<FlowContext>(state, target.id, (pane) => ({
          ...pane,
          context: { ...pane.context, scope: path },
        })),
      { history: false }
    );
    store.run('workspace.select', { id: target.id, items: [] });
  },
});
const promote = defineCommand({
  title: 'Expose a parameter on its parent group',
  args: {
    node: arg.string(),
    parameter: arg.string(),
    name: arg.string().optional(),
    id: flowId,
  },
  run(store, { id, node, parameter, name }) {
    store.update((state) => {
      const target = flowPane(state, id);
      const { graph, scope: path } = target.context;
      const group = path.at(-1);
      if (!group) throw new Error('Open a group before promoting a parameter.');
      const inside = scopeOf(graph, path);
      const step = find(inside, node);
      const fallback = parameterMetadata(step.type, parameter)?.default;
      const item =
        step.props?.find((entry) => entry.name === parameter) ??
        (fallback === undefined ? undefined : prop(parameter, fallback));
      if (
        !item ||
        inside.edges.some(
          ({ dst }) => dst.node === node && dst.port === parameter
        )
      )
        throw new Error('Choose a parameter without an incoming connection.');
      const alias = promotionName(graph, path, node, parameter, name);
      const input = `Input: ${alias}`;
      const exposed: Step = {
        name: input,
        type: 'graph:input',
        props: [prop('portName', alias), prop('value', item.value)],
      };
      const inferred = stepLayout(inside);
      const nested = editScope(graph, path, (scope) => ({
        nodes: [
          { ...exposed, meta: freeStepPosition(scope, exposed) },
          ...scope.nodes.map((step, index) => {
            if (
              typeof step.meta?.x === 'number' &&
              typeof step.meta.y === 'number'
            )
              return step;
            const { x, y } = inferred[index]!;
            return { ...step, meta: { ...step.meta, x, y } };
          }),
        ],
        edges: [
          ...scope.edges,
          {
            src: { node: input, port: 'value' },
            dst: { node, port: parameter },
          },
        ],
      }));
      const next = editScope(nested, path.slice(0, -1), (parent) => ({
        ...parent,
        nodes: parent.nodes.map((step) =>
          step.name === group ? setProp(step, alias, item.value) : step
        ),
      }));
      return updatePane<FlowContext>(state, target.id, (pane) => ({
        ...pane,
        context: { ...pane.context, graph: next },
      }));
    });
  },
});

export function recordRun(store: WorkspaceStore, id: string, run: Run) {
  store.update(
    (state) =>
      updatePane<FlowContext>(state, id, (pane) => {
        let finished = 0;
        const runs = [
          run,
          ...pane.context.runs.filter((entry) => entry.id !== run.id),
        ].filter((entry) => isLiveExecution(entry) || finished++ < 30);
        return { ...pane, context: { ...pane.context, runs } };
      }),
    { history: false }
  );
}
const run = defineCommand({
  title: 'Preview a flow locally',
  args: { id: flowId, node: arg.string().optional() },
  history: false,
  run(store, { id, node }) {
    const target = flowPane(store.getState(), id);
    const runId = crypto.randomUUID();
    const scope = node ? target.context.scope : [];
    try {
      const result = evaluate(target.context.graph, {}, node, scope);
      recordRun(store, target.id, {
        id: runId,
        scope,
        status: 'completed',
        message: node ? `Preview · ${node}` : 'Local preview',
        ...result,
      });
      return JSON.stringify(result.output);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordRun(store, target.id, {
        id: runId,
        scope,
        status: 'failed',
        message,
        output: null,
        values: {},
      });
      throw error;
    }
  },
});
const clear = defineCommand({
  title: 'Clear flow run results',
  args: { id: flowId },
  history: false,
  run(store, { id }) {
    const target = flowPane(store.getState(), id);
    store.update(
      (state) =>
        updatePane<FlowContext>(state, target.id, (pane) => ({
          ...pane,
          context: {
            ...pane.context,
            runs: pane.context.runs.filter(isLiveExecution),
          },
        })),
      { history: false }
    );
  },
});

export const graphCommands = {
  add,
  remove,
  move,
  connect,
  disconnect,
  set,
  scope,
  promote,
  run,
  clear,
};
export { localTypes };
export type { Graph };
