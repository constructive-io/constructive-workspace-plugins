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

import { scheduleAutosave } from '../autosave.ts';
import { executionBanner, flowVersions, persistedDraft } from '../commands.ts';
import flows, {
  createComputeAdapter,
  type EditorContext,
  type FlowAdapter,
  flowCommands,
} from '../index.ts';
import { pollExecution } from '../poll.ts';

it('polls repeatedly even when refresh resolves immediately, until the run is terminal', async () => {
  vi.useFakeTimers();
  try {
    const refresh = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const stop = pollExecution(refresh, vi.fn());
    await vi.advanceTimersByTimeAsync(8000);
    expect(refresh).toHaveBeenCalledTimes(3);
    stop();
  } finally {
    vi.useRealTimers();
  }
});

it('debounces graph edits for one second and ignores an unchanged snapshot', () => {
  vi.useFakeTimers();
  try {
    const saved = makeExample('Orders', 10, 20).graph;
    const save = vi.fn();
    expect(scheduleAutosave(saved, saved, save)).toBeUndefined();
    const cancel = scheduleAutosave(
      { ...saved, name: 'First edit' },
      saved,
      save
    );
    vi.advanceTimersByTime(800);
    cancel?.();
    scheduleAutosave({ ...saved, name: 'Second edit' }, saved, save);
    vi.advanceTimersByTime(999);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(save).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('follows child executions to map repeated step names to their subnet paths', async () => {
  const calls: string[] = [];
  const request = async <Data>(
    _api: string,
    document: string,
    variables: unknown
  ) => {
    calls.push(document);
    const args = variables as {
      where?: {
        id?: { equalTo?: string };
        executionId?: { in?: string[] };
        parentExecutionId?: { in?: string[] };
      };
    };
    const parent = args.where?.parentExecutionId?.in?.[0];
    const execution = args.where?.executionId?.in?.[0];
    const data = execution
      ? {
          databaseFunctionGraphExecutionNodeStates: {
            nodes: [
              {
                id: `${execution}-step`,
                executionId: execution,
                nodeName: 'Number',
                status: 'running',
                errorMessage: null,
              },
            ],
          },
        }
      : {
          databaseFunctionGraphExecutions: {
            nodes:
              parent === 'root'
                ? [
                    {
                      id: 'child',
                      parentExecutionId: 'root',
                      parentNodeName: 'Outer',
                      status: 'running',
                    },
                  ]
                : parent === 'child'
                  ? [
                      {
                        id: 'leaf',
                        parentExecutionId: 'child',
                        parentNodeName: 'Inner',
                        status: 'running',
                      },
                    ]
                  : parent === 'leaf'
                    ? []
                    : [{ status: 'running' }],
          },
        };
    return data as Data;
  };
  const service = createComputeAdapter({ request });
  const run = await service.status('root', new AbortController().signal);
  expect(
    run.steps?.filter(({ name }) => name === 'Number').map(({ path }) => path)
  ).toEqual([[], ['Outer'], ['Outer', 'Inner']]);
  expect(calls.some((document) => document.includes('parentExecutionId'))).toBe(
    true
  );
});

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
  const branch = { ...version, id: 'new-draft', parent: 'older' };
  const service: FlowAdapter = {
    list: vi.fn(async () => [flow]),
    open: vi.fn(async (_flow, id) => ({ graph: doc, version: id })),
    versions: vi.fn(async () => []),
    save: vi.fn(async (_flow, _graph, parent) =>
      parent === 'older' ? branch : version
    ),
    start: vi.fn(async () => run),
    status: vi
      .fn(async () => ({ ...run, status: 'cancelled' }))
      .mockResolvedValueOnce({ ...run, status: 'completed' }),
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
  const controller = new AbortController();
  const saveOnEditor = store.run(
    flowCommands.save,
    { id: editor },
    { signal: controller.signal }
  );
  controller.abort();
  await saveOnEditor;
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
  const banner = () =>
    executionBanner(
      flowPane(store.getState(), editor).context.runs.find(
        ({ kind }) => kind === 'compute'
      )!
    );
  store.run(graphCommands.run, { id: editor });
  store.run(graphCommands.clear, { id: editor });
  expect(
    flowPane(store.getState(), editor).context.runs.map(({ id }) => id)
  ).toEqual([run.id]);
  expect(banner()).toBe('Execution execution · queued');
  await store.run(flowCommands.refresh, { id: editor, run: run.id });
  expect(banner()).toBe('Execution execution · completed');
  await store.run(flowCommands.cancel, { id: editor, run: run.id });
  expect(service.cancel).toHaveBeenCalledWith(run.id, expect.any(AbortSignal));
  expect(flowPane(store.getState(), editor).context.runs[0]?.status).toBe(
    'cancelled'
  );
  store.run(flowCommands.autosave, { id: editor, enabled: true });
  await store.run(flowCommands.restore, { version: 'older', id: editor });
  expect(store.getState().transient.flows?.[editor]).toBe(true);
  const snapshot = flowPane(store.getState(), editor).context as EditorContext;
  expect(snapshot.savedGraph).toBe(snapshot.graph);
  store.run(graphCommands.add, {
    id: editor,
    name: 'Another number',
    type: 'data:number',
  });
  const edited = flowPane(store.getState(), editor).context as EditorContext;
  expect(edited.graph).not.toBe(edited.savedGraph);
  await store.run(flowCommands.save, { id: editor });
  expect(service.save).toHaveBeenLastCalledWith(
    flow,
    edited.graph,
    'older',
    expect.any(AbortSignal)
  );
  const saved = flowPane(store.getState(), editor).context as EditorContext;
  expect(saved.version).toBe(branch.id);
  expect(saved.savedGraph).toBe(edited.graph);
  store.run('workspace.undo');
  const undone = flowPane(store.getState(), editor).context as EditorContext;
  expect(undone.graph).toBe(snapshot.graph);
  expect(undone.savedGraph).toBe(undone.graph);
  expect(undone.versions).not.toContainEqual(branch);
  expect(flowVersions(store.getState(), undone)).toEqual([branch, version]);
  const persisted = persistedDraft(store.getState(), editor)!;
  expect(persisted.graph).toBe(edited.graph);
  vi.useFakeTimers();
  try {
    scheduleAutosave(undone.graph, persisted.graph, () => {
      void store.run(flowCommands.save, { id: editor });
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(service.save).toHaveBeenLastCalledWith(
      flow,
      snapshot.graph,
      branch.id,
      expect.any(AbortSignal)
    );
  } finally {
    vi.useRealTimers();
  }
  await store.run('workspace.close', { id: editor });
  await store.run(flowCommands.open, { id: catalog, flow: flow.id });
  expect(store.getState().active).toBe(editor);
  await store.run(flowCommands.save, { id: editor });
  expect(service.save).toHaveBeenLastCalledWith(
    flow,
    doc,
    null,
    expect.any(AbortSignal)
  );
  const beforeRestore = persistedDraft(store.getState(), editor)!;
  await store.run(flowCommands.restore, { id: editor, version: 'older' });
  expect(persistedDraft(store.getState(), editor)).toBeUndefined();
  store.run('workspace.undo');
  const afterUndo = flowPane(store.getState(), editor).context as EditorContext;
  expect(persistedDraft(store.getState(), editor)).toBe(beforeRestore);
  expect(afterUndo.graph).toBe(beforeRestore.graph);
  expect(
    scheduleAutosave(afterUndo.graph, beforeRestore.graph, vi.fn())
  ).toBeUndefined();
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

it('requests value for an opaque output step without a local signature or outgoing wires', async () => {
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
  await service.start(
    {
      id: 'opaque',
      name: 'Opaque',
      databaseId: 'local',
      graphId: null,
      definitionsCommitId: null,
    },
    {
      name: 'Opaque',
      nodes: [{ name: 'Server output', type: 'remote:opaque' }],
      edges: [],
    },
    {},
    'Server output',
    new AbortController().signal
  );
  expect(request.mock.calls.at(-1)?.[2]).toMatchObject({
    input: { outputNode: 'Server output', outputPort: 'value' },
  });
});

it('round-trips graph definitions and sends the selected non-default output to Compute', async () => {
  const graph = {
    name: 'Split',
    context: 'function',
    definitions: [
      {
        context: 'function',
        category: 'compute',
        name: 'split',
        outputs: [
          { name: 'whole', type: 'number' },
          { name: 'fraction', type: 'number' },
        ],
      },
    ],
    nodes: [{ name: 'Split', type: 'compute:split' }],
    edges: [],
  };
  let savedGraph: unknown;
  const request = vi.fn(
    async (_api: string, document: string, variables: unknown) => {
      if (document.includes('createDatabaseGraphObject')) {
        savedGraph = (
          variables as { input: { databaseGraphObject: { data: unknown } } }
        ).input.databaseGraphObject.data;
        return {
          createDatabaseGraphObject: { databaseGraphObject: { id: 'tree' } },
        };
      }
      if (document.includes('createDatabaseGraphCommit'))
        return {
          createDatabaseGraphCommit: { databaseGraphCommit: { id: 'saved' } },
        };
      if (document.includes('createDatabaseGraphRef'))
        return {
          createDatabaseGraphRef: { databaseGraphRef: { id: 'draft' } },
        };
      if (document.includes('databaseGraphRefs'))
        return { databaseGraphRefs: { nodes: [] } };
      if (document.includes('databaseGraphCommits'))
        return { databaseGraphCommits: { nodes: [{ treeId: 'tree' }] } };
      if (document.includes('databaseGraphObjects'))
        return { databaseGraphObjects: { nodes: [{ data: savedGraph }] } };
      if (document.includes('databaseReadFunctionGraph'))
        return { databaseReadFunctionGraph: JSON.stringify(graph) };
      if (document.includes('databaseImportGraphJson'))
        return { databaseImportGraphJson: { result: 'imported' } };
      if (document.includes('databaseStartExecution'))
        return { databaseStartExecution: { result: 'execution' } };
      throw new Error(document);
    }
  );
  const service = createComputeAdapter({
    request: async <Data>(...args: Parameters<typeof request>) =>
      (await request(...args)) as Data,
  });
  const flow = {
    id: 'split',
    name: 'Split',
    databaseId: 'local',
    graphId: 'graph',
    definitionsCommitId: 'definitions',
  };
  const { signal } = new AbortController();
  const opened = await service.open(flow, null, signal);
  expect(opened.graph).toEqual(graph);
  const version = await service.save(flow, opened.graph, null, signal);
  expect(savedGraph).toEqual(graph);
  const restored = await service.open(flow, version.id, signal);
  expect(restored.graph).toEqual(graph);
  await service.start(flow, restored.graph, {}, 'Split', signal, 'fraction');
  expect(
    request.mock.calls.find(([, document]) =>
      document.includes('databaseImportGraphJson')
    )?.[2]
  ).toMatchObject({
    input: { graphJson: graph, definitionsCommitId: 'definitions' },
  });
  expect(request.mock.calls.at(-1)?.[2]).toMatchObject({
    input: { outputNode: 'Split', outputPort: 'fraction' },
  });
});

it('opens a flow the platform imported, whose saved tree keeps its graph in child objects', async () => {
  // databaseImportGraphJson writes a nested tree: the commit's root object
  // holds no data, only kids, so the graph is read through the platform's reader.
  const graph = {
    name: 'Imported',
    nodes: [{ name: 'parse', type: 'document:parse' }],
    edges: [],
  };
  const request = vi.fn(
    async (_api: string, document: string, _variables?: unknown) => {
      if (document.includes('databaseGraphRefs'))
        return {
          databaseGraphRefs: {
            nodes: [{ id: 'ref', name: 'main', commitId: 'imported' }],
          },
        };
      if (document.includes('databaseGraphCommits'))
        return { databaseGraphCommits: { nodes: [{ treeId: 'root' }] } };
      if (document.includes('databaseGraphObjects'))
        return { databaseGraphObjects: { nodes: [{ data: null }] } };
      if (document.includes('databaseReadFunctionGraph'))
        return { databaseReadFunctionGraph: JSON.stringify(graph) };
      throw new Error(document);
    }
  );
  const service = createComputeAdapter({
    request: async <Data>(...args: Parameters<typeof request>) =>
      (await request(...args)) as Data,
  });
  const flow = {
    id: 'imported',
    name: 'Imported',
    databaseId: 'local',
    graphId: 'graph',
    definitionsCommitId: 'definitions',
  };
  const opened = await service.open(flow, null, new AbortController().signal);
  expect(opened).toEqual({ graph, version: 'imported' });
  expect(
    request.mock.calls.find(([, document]) =>
      document.includes('databaseReadFunctionGraph')
    )?.[2]
  ).toEqual({ graphId: 'graph' });
});
