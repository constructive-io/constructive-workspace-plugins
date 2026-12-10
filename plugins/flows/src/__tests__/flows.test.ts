import {
  createWorkspaceStore,
  findPane,
  tabsOf,
} from '@constructive-workspace/core';
import graph, {
  flowPane,
  graphCommands,
  makeExample,
  prop,
} from '@constructive-workspace/plugin-flow-graph';
import { expect, it, vi } from 'vitest';
import flows, {
  createComputeAdapter,
  flowCommands,
  type EditorContext,
  type FlowAdapter,
} from '../index.ts';

it('routes generated Compute documents through the Constructive service', async () => {
  const request = vi.fn(async (_name: string, document: string) =>
    document.includes('databaseGraphStores')
      ? {
          databaseGraphStores: {
            nodes: [{ id: 'store', databaseId: 'db', name: 'Orders' }],
          },
        }
      : {
          databaseFunctionGraphs: {
            nodes: [
              { id: 'graph', storeId: 'store', definitionsCommitId: null },
            ],
          },
        }
  );
  const service = createComputeAdapter({
    request: async <Data>(...args: Parameters<typeof request>) =>
      (await request(...args)) as Data,
  });
  await expect(service.list(new AbortController().signal)).resolves.toEqual([
    {
      id: 'store',
      databaseId: 'db',
      name: 'Orders',
      graphId: 'graph',
      definitionsCommitId: null,
    },
  ]);
  expect(request.mock.calls.map(([api]) => api)).toEqual([
    'compute',
    'compute',
  ]);
});

it('opens, saves, restores, and cancels executions through the injected adapter', async () => {
  const flow = {
    id: 'orders',
    name: 'Orders',
    databaseId: 'local',
    graphId: null,
    definitionsCommitId: null,
  };
  const doc = makeExample('Orders', 10, 20).graph;
  doc.nodes.push({
    name: 'Quantity',
    type: 'core:graphInput',
    props: [prop('portName', 'count')],
  });
  const run = {
    id: 'execution',
    status: 'queued',
    message: 'Execution',
    output: null,
    values: {},
  };
  const version = {
    id: 'first',
    message: 'First version',
    date: '2026-01-01',
    parent: null,
  };
  const service: FlowAdapter = {
    list: vi.fn(async () => [flow]),
    open: vi.fn(async (_flow, id) => ({ graph: doc, version: id })),
    versions: vi.fn(async () => []),
    save: vi.fn(async () => version),
    start: vi.fn(async () => run),
    status: vi.fn(async () => ({ ...run, status: 'cancelled' })),
    cancel: vi.fn(async () => {}),
  };
  const store = createWorkspaceStore({
    extensions: [graph, flows],
    services: { flows: service },
  });
  store.run('workspace.open', { kind: 'graph.canvas' });
  const target = store.getState().active!;
  store.run('workspace.open', { kind: 'flows.catalog' });
  const catalog = store.getState().focus!;
  store.run('workspace.link', { id: catalog, to: target });
  await store.run(flowCommands.catalog, { id: catalog });
  await store.run(flowCommands.open, { id: catalog, flow: flow.id });
  const editor = store.getState().active!;
  expect(findPane(store.getState(), editor)?.kind).toBe('flows.editor');
  expect(
    tabsOf(store.getState(), target)?.children.map(({ id }) => id)
  ).toEqual([target, editor]);
  await store.run(flowCommands.save, { id: editor });
  expect(
    (flowPane(store.getState(), editor).context as EditorContext).versions
  ).toEqual([version]);
  await store.run(flowCommands.restore, { version: version.id, id: editor });
  expect(service.open).toHaveBeenLastCalledWith(
    flow,
    version.id,
    expect.any(AbortSignal)
  );
  await expect(
    store.run(flowCommands.run, { id: editor, inputs: { Units: 17 } })
  ).rejects.toThrow('Unknown run input: "Units". Accepted inputs: "count".');
  expect(service.start).not.toHaveBeenCalled();
  await store.run(flowCommands.run, { id: editor, inputs: { count: 2 } });
  expect(service.start).toHaveBeenCalledWith(
    flow,
    doc,
    { count: 2 },
    undefined,
    expect.any(AbortSignal)
  );
  store.run(graphCommands.run, { id: editor });
  store.run(graphCommands.clear, { id: editor });
  expect(
    flowPane(store.getState(), editor).context.runs.map(({ id }) => id)
  ).toEqual([run.id]);
  await store.run(flowCommands.cancel, { id: editor, run: run.id });
  expect(service.cancel).toHaveBeenCalledWith(run.id, expect.any(AbortSignal));
  expect(flowPane(store.getState(), editor).context.runs[0]?.status).toBe(
    'cancelled'
  );
});

it('starts an execution with the chosen step’s output port', async () => {
  const request = vi.fn(
    async (_api: string, document: string, _variables: unknown) =>
      document.includes('databaseImportGraphJson')
        ? { databaseImportGraphJson: { result: 'imported' } }
        : { databaseStartExecution: { result: 'execution' } }
  );
  const service = createComputeAdapter({
    request: async <Data>(...args: Parameters<typeof request>) =>
      (await request(...args)) as Data,
  });
  const flow = {
    id: 'orders',
    name: 'Orders',
    databaseId: 'local',
    graphId: null,
    definitionsCommitId: null,
  };
  await service.start(
    flow,
    makeExample('Orders', 10, 20).graph,
    {},
    'Subtotal',
    new AbortController().signal
  );
  const variables = request.mock.calls.at(-1)?.[2];
  expect(variables).toMatchObject({
    input: { graphId: 'imported', outputNode: 'Subtotal', outputPort: 'sum' },
  });
});
