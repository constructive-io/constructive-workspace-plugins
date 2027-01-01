import {
  arg,
  defineCommand,
  findPane,
  leaderOf,
  type PaneNode,
  panesIn,
  updatePane,
  type WorkspaceState,
  type WorkspaceStore,
} from '@constructive-workspace/core';

import { nodeDefinition } from './definitions.ts';
import { arrangeSteps, type GraphFragment, pasteSteps } from './editing.ts';
import {
  declaredPortType,
  EDITOR_KIND,
  editScope,
  evaluate,
  type FlowContext,
  freeStepPosition,
  type Graph,
  GRAPH_KIND,
  GROUP,
  inputName,
  inspectedInputs,
  isLiveExecution,
  localTypes,
  outputName,
  promotionName,
  prop,
  type Run,
  type Scope,
  scopeOf,
  setProp,
  type Step,
  stepLayout,
  typeInfo,
} from './model.ts';
import {
  demoteParameter,
  inlineSubnet,
  makeSubnetType,
  wrapSubnet,
} from './subnets.ts';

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
  args: {
    type: arg.string(),
    name: arg.string(),
    id: flowId,
    x: arg.number().optional(),
    y: arg.number().optional(),
  },
  run(store, { id, type, name, x, y }) {
    edit(store, id, (scope) => {
      if (!name.trim() || scope.nodes.some((node) => node.name === name))
        throw new Error('Choose a unique, non-empty step name.');
      const step: Step =
        type === GROUP || type === 'core:subnet'
          ? { name, type, nodes: [], edges: [] }
          : {
              name,
              type,
              props: nodeDefinition(type, scope.definitions)
                ? (() => {
                    const definition = nodeDefinition(type, scope.definitions)!;
                    const values = new Map(
                      (definition.graph ? [] : (definition.inputs ?? [])).map(
                        ({ name, type }) => [
                          name,
                          prop(name, type === 'number' ? 0 : null),
                        ]
                      )
                    );
                    for (const item of definition.props ?? [])
                      values.set(
                        item.name,
                        prop(
                          item.name,
                          item.name === 'portName' || item.name === 'propName'
                            ? name
                            : (item.default ?? null)
                        )
                      );
                    return [...values.values()];
                  })()
                : (typeInfo(type)?.inputs ?? []).map((port) => prop(port, 0)),
            };
      return {
        ...scope,
        nodes: [
          ...scope.nodes,
          {
            ...step,
            meta: freeStepPosition(scope, step, {
              preferred:
                x !== undefined && y !== undefined
                  ? { x: Math.max(0, x), y: Math.max(0, y) }
                  : undefined,
            }),
          },
        ],
      };
    });
  },
});
const removeMany = defineCommand({
  title: 'Remove selected steps',
  args: { id: flowId, nodes: arg.array(arg.string()) },
  run(store, { id, nodes }) {
    if (!nodes.length) return;
    const names = new Set(nodes);
    edit(store, id, (scope) => ({
      ...scope,
      nodes: scope.nodes.filter(({ name }) => !names.has(name)),
      edges: scope.edges.filter(
        ({ src, dst }) => !names.has(src.node) && !names.has(dst.node)
      ),
    }));
  },
});
const paste = defineCommand({
  title: 'Paste steps',
  internal: true,
  args: { id: flowId, fragment: arg.json<GraphFragment>() },
  run(store, { id, fragment }) {
    if (!fragment.nodes.length) return;
    const target = flowPane(store.getState(), id);
    let items: string[] = [];
    editGraph(store, target.id, (graph, path, scope) => {
      const result = pasteSteps(scope, fragment);
      items = result.names;
      const edited = editScope(graph, path, () => result.scope);
      return result.scope.definitions
        ? { ...edited, definitions: result.scope.definitions }
        : edited;
    });
    store.run('workspace.select', { id: target.id, items });
  },
});
const arrange = defineCommand({
  title: 'Auto-layout the flow',
  args: { id: flowId, nodes: arg.array(arg.string()).optional() },
  run(store, { id, nodes }) {
    edit(store, id, (scope) => arrangeSteps(scope, nodes));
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
      const source = find(scope, from);
      const target = find(scope, to);
      if (from === to) throw new Error('Connect two different steps.');
      const out = declaredPortType(
        source,
        output,
        scope.definitions,
        'outputs'
      );
      const into = declaredPortType(target, input, scope.definitions);
      if (
        out &&
        into &&
        out !== into &&
        out !== 'any' &&
        out !== 'json' &&
        into !== 'any' &&
        into !== 'json'
      )
        throw new Error(
          `Cannot connect ${from}.${output} (${out}) to ${to}.${input} (${into}).`
        );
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
    editGraph(store, id, (graph, path, scope) => {
      if (
        scope.edges.some(
          ({ dst }) => dst.node === node && dst.port === parameter
        )
      )
        throw new Error('Disconnect the input before editing its value.');
      const step = find(scope, node);
      const changed = setProp(step, parameter, value);
      const updated = editScope(graph, path, (current) => ({
        ...current,
        nodes: current.nodes.map((entry) => (entry === step ? changed : entry)),
      }));
      const portName = inputName(step) !== undefined ? inputName : outputName;
      const before = portName(step);
      const after = portName(changed);
      if (before === undefined || after === undefined || before === after)
        return updated;
      if (
        scope.nodes.some((entry) => entry !== step && portName(entry) === after)
      )
        throw new Error(`A boundary already uses "${after}".`);
      if (!path.length) return updated;
      const group = path.at(-1)!;
      const endpoint = portName === inputName ? 'dst' : 'src';
      return editScope(updated, path.slice(0, -1), (parent) => {
        const renamed = (candidate: { node: string; port: string }) =>
          candidate.node === group && candidate.port === before;
        if (
          parent.edges.some(
            (wire) =>
              wire[endpoint].node === group && wire[endpoint].port === after
          ) ||
          (endpoint === 'dst' &&
            find(parent, group).props?.some((item) => item.name === after))
        )
          throw new Error(`The parent subnet already uses "${after}".`);
        return {
          ...parent,
          edges: parent.edges.map((wire) =>
            renamed(wire[endpoint])
              ? { ...wire, [endpoint]: { node: group, port: after } }
              : wire
          ),
          nodes: parent.nodes.map((entry) =>
            endpoint === 'dst' && entry.name === group && entry.props
              ? {
                  ...entry,
                  props: entry.props.map((item) =>
                    item.name === before ? { ...item, name: after } : item
                  ),
                }
              : entry
          ),
        };
      });
    });
  },
});
const scope = defineCommand({
  title: 'Open a group or return to its parent',
  args: {
    group: arg.string().optional(),
    depth: arg.number().optional(),
    id: flowId,
  },
  history: false,
  run(store, { id, group, depth }) {
    const target = flowPane(store.getState(), id);
    const path = group
      ? [...target.context.scope, group]
      : target.context.scope.slice(0, depth ?? -1);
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
      const item = inspectedInputs(inside, step).find(
        ({ item }) => item.name === parameter
      )?.item;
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
        meta: { promotion: true },
        props: [prop('portName', alias), prop('value', item.value)],
      };
      const inferred = stepLayout(inside);
      const nested = editScope(graph, path, (scope) => ({
        nodes: [
          {
            ...exposed,
            meta: {
              ...exposed.meta,
              ...freeStepPosition(scope, exposed, { leftLane: scope.compact }),
            },
          },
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

const wrap = defineCommand({
  title: 'Wrap selected steps in a subnet',
  args: { name: arg.string(), id: flowId },
  run(store, { id, name }) {
    const target = flowPane(store.getState(), id);
    const selection = store.getState().selection[target.id] ?? [];
    edit(store, target.id, (scope) => wrapSubnet(scope, selection, name));
    store.run('workspace.select', { id: target.id, items: [name] });
  },
});

function editGraph(
  store: WorkspaceStore,
  id: string | undefined,
  change: (graph: Graph, path: string[], scope: Scope) => Graph
) {
  const target = flowPane(store.getState(), id);
  const { graph, scope: path } = target.context;
  const next = change(graph, path, scopeOf(graph, path));
  store.update((state) =>
    updatePane<FlowContext>(state, target.id, (pane) => ({
      ...pane,
      context: { ...pane.context, graph: next },
    }))
  );
}

const makeType = defineCommand({
  title: 'Make type from subnet',
  args: { node: arg.string(), name: arg.string(), id: flowId },
  run(store, { id, node, name }) {
    editGraph(store, id, (graph, path, scope) =>
      makeSubnetType(graph, path, find(scope, node), name)
    );
  },
});

const inline = defineCommand({
  title: 'Inline a reusable subnet',
  args: { node: arg.string(), id: flowId },
  run(store, { id, node }) {
    edit(store, id, (scope) => ({
      ...scope,
      nodes: scope.nodes.map((step) =>
        step.name === node ? inlineSubnet(scope, step) : step
      ),
    }));
  },
});

const demote = defineCommand({
  title: 'Demote a promoted parameter',
  args: { node: arg.string(), id: flowId },
  run(store, { id, node }) {
    const target = flowPane(store.getState(), id);
    editGraph(store, target.id, (graph, path, scope) =>
      demoteParameter(graph, path, find(scope, node))
    );
    store.run('workspace.select', { id: target.id, items: [] });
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
  args: {
    id: flowId,
    node: arg.string().optional(),
    port: arg.string().optional(),
  },
  history: false,
  run(store, { id, node, port }) {
    const target = flowPane(store.getState(), id);
    const runId = crypto.randomUUID();
    const scope = node ? target.context.scope : [];
    try {
      const result = evaluate(target.context.graph, {}, node, scope, port);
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
  removeMany,
  paste,
  arrange,
  move,
  connect,
  disconnect,
  set,
  scope,
  promote,
  wrap,
  makeType,
  inline,
  demote,
  run,
  clear,
};
export { localTypes };
export type { Graph };
