import type {
  FlowAdapter,
  FlowSummary,
} from '@constructive-workspace/plugin-flows';
import {
  evaluate,
  makeExample,
  nodeDefinition,
  type Graph,
  type NodeDefinition,
  type Run,
  type Step,
} from '@constructive-workspace/plugin-flow-graph';

export const demoCatalog: FlowSummary[] = [
  {
    id: 'orders',
    name: 'Order subtotal',
    databaseId: 'demo',
    graphId: null,
    definitionsCommitId: null,
  },
  {
    id: 'revenue',
    name: 'Revenue forecast',
    databaseId: 'demo',
    graphId: null,
    definitionsCommitId: null,
  },
];
const computeDefinitions: NodeDefinition[] = [
  {
    context: 'js',
    category: 'compute',
    name: 'splitNumber',
    label: 'Split number',
    description: 'Split a number into its whole and fractional parts.',
    inputs: [{ name: 'value', type: 'number' }],
    outputs: [
      { name: 'whole', type: 'number' },
      { name: 'fraction', type: 'number' },
    ],
  },
];

const demoExample = (...args: Parameters<typeof makeExample>) => {
  const example = makeExample(...args);
  return {
    ...example,
    graph: { ...example.graph, definitions: computeDefinitions },
  };
};
export const order = demoExample('Order subtotal', 24, 8);
export const revenue = demoExample('Revenue forecast', 12, 18, true);

export function createDemoFlows(): FlowAdapter {
  const initial = new Map<string, Graph>([
    ['orders', order.graph],
    ['revenue', revenue.graph],
  ]);
  type Snapshot = Awaited<ReturnType<FlowAdapter['save']>> & { graph: Graph };
  const versions = new Map<string, Snapshot[]>();
  const runs = new Map<string, { result: Run; readyAt: number }>();
  return {
    async list() {
      return demoCatalog;
    },
    async open(flow, version) {
      const list = versions.get(flow.id) ?? [];
      const snapshot = version
        ? list.find(({ id }) => id === version)
        : list[0];
      if (version && !snapshot) throw new Error('No version with that ID.');
      const graph = snapshot?.graph ?? initial.get(flow.id);
      if (!graph) throw new Error('No flow with that ID.');
      return { graph, version: snapshot?.id ?? null };
    },
    async versions(flow) {
      return (versions.get(flow.id) ?? []).map(
        ({ graph: _, ...version }) => version
      );
    },
    async save(flow, graph, parent) {
      const version = {
        id: crypto.randomUUID(),
        date: new Date().toISOString(),
        message: `Save ${graph.name}`,
        parent,
      };
      versions.set(flow.id, [
        { ...version, graph },
        ...(versions.get(flow.id) ?? []),
      ]);
      return version;
    },
    async start(_flow, graph, inputs, output, _signal, port) {
      const id = crypto.randomUUID();
      const collect = (
        nodes: Step[],
        path: string[] = [],
        seen: string[] = []
      ): NonNullable<Run['steps']> =>
        nodes.flatMap(({ name, type, nodes: children }) => {
          const additional =
            children ??
            (!seen.includes(type)
              ? nodeDefinition(type, graph.definitions)?.graph?.nodes
              : undefined);
          return [
            {
              id: JSON.stringify([...path, name]),
              name,
              path,
              status: 'queued',
              error: null,
            },
            ...(additional
              ? collect(
                  additional,
                  [...path, name],
                  children ? seen : [...seen, type]
                )
              : []),
          ];
        });
      const pending: Run = {
        id,
        kind: 'compute',
        status: 'running',
        message: 'Demo Compute run',
        output: null,
        values: {},
        steps: collect(graph.nodes),
      };
      let run: Run;
      try {
        run = {
          id,
          kind: 'compute',
          status: 'completed',
          message: 'Demo Compute run',
          ...evaluate(graph, { ...inputs }, output, [], port),
        };
        run.steps = pending.steps?.map((step) => ({
          ...step,
          status: Object.hasOwn(run.values, step.path?.[0] ?? step.name)
            ? 'completed'
            : 'skipped',
        }));
      } catch (error) {
        run = {
          id,
          kind: 'compute',
          status: 'failed',
          message: String(error),
          output: null,
          values: {},
        };
      }
      runs.set(id, { result: run, readyAt: Date.now() + 12_000 });
      return pending;
    },
    async status(id) {
      const run = runs.get(id);
      if (!run) throw new Error('No execution with that ID.');
      return Date.now() >= run.readyAt
        ? run.result
        : {
            id,
            status: 'running',
            message: run.result.message,
            output: null,
            values: {},
            steps: run.result.steps?.map((step) => ({
              ...step,
              status: 'queued',
            })),
          };
    },
    async cancel(id) {
      const run = runs.get(id);
      if (!run) throw new Error('No execution with that ID.');
      if (Date.now() < run.readyAt)
        runs.set(id, {
          readyAt: 0,
          result: {
            id,
            status: 'cancelled',
            message: 'Demo Compute run',
            output: null,
            values: {},
          },
        });
    },
  };
}
