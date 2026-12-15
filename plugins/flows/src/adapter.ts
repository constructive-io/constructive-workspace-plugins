import type { QueryResult } from '@constructive-io/sdk/esm/compute/orm/index.js';
import type { Json, JsonObject } from '@constructive-workspace/core';
import type {
  Constructive,
  JsonValue,
} from '@constructive-workspace/plugin-constructive';
import {
  stepPorts,
  type Graph,
  type Run,
} from '@constructive-workspace/plugin-flow-graph';

export type FlowSummary = {
  id: string;
  name: string;
  databaseId: string;
  graphId: string | null;
  definitionsCommitId: string | null;
};
export type Version = {
  id: string;
  message: string;
  date: string;
  parent: string | null;
};
export type OpenFlow = { graph: Graph; version: string | null };

export interface FlowAdapter {
  list(signal: AbortSignal): Promise<FlowSummary[]>;
  open(
    flow: FlowSummary,
    version: string | null,
    signal: AbortSignal
  ): Promise<OpenFlow>;
  versions(flow: FlowSummary, signal: AbortSignal): Promise<Version[]>;
  save(
    flow: FlowSummary,
    graph: Graph,
    parent: string | null,
    signal: AbortSignal
  ): Promise<Version>;
  start(
    flow: FlowSummary,
    graph: Graph,
    inputs: JsonObject,
    output: string | undefined,
    signal: AbortSignal,
    outputPort?: string
  ): Promise<Run>;
  status(id: string, signal: AbortSignal): Promise<Run>;
  cancel(id: string, signal: AbortSignal): Promise<void>;
}

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    flows?: FlowAdapter;
  }
}

const draft = 'workspace-draft';
const runPrefix = 'workspace-run-';
const rows = <T>(
  connection: { nodes?: (T | null)[] | null } | null | undefined
) => connection?.nodes?.filter((item): item is T => item !== null) ?? [];
const json = (value: unknown): Json =>
  value === undefined ? null : JSON.parse(JSON.stringify(value));
function readGraph(value: unknown, name: string): Graph {
  const data = typeof value === 'string' ? JSON.parse(value) : value;
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges))
    throw new Error('Compute did not return a readable flow graph.');
  return { ...data, name: typeof data.name === 'string' ? data.name : name };
}

export function createComputeAdapter(
  constructive: Pick<Constructive, 'request'>
): FlowAdapter {
  const client = async (signal: AbortSignal) => {
    const compute =
      await import('@constructive-io/sdk/esm/compute/orm/index.js');
    signal.throwIfAborted();
    return compute.createClient({
      adapter: {
        async execute<T>(
          document: string,
          variables?: Record<string, unknown>
        ): Promise<QueryResult<T>> {
          signal.throwIfAborted();
          const data = await constructive.request<T>(
            'compute',
            document,
            variables as Record<string, JsonValue>,
            { signal }
          );
          return { ok: true, data, errors: undefined };
        },
      },
    });
  };

  const reference = async (
    flow: FlowSummary,
    db: Awaited<ReturnType<typeof client>>
  ) => {
    const result = await db.databaseGraphRef
      .findMany({
        select: { id: true, name: true, commitId: true },
        where: {
          databaseId: { equalTo: flow.databaseId },
          storeId: { equalTo: flow.id },
          name: {
            in: [
              draft,
              'main',
              'desktop-draft',
              ...(flow.graphId ? [`desktop-draft:${flow.graphId}`] : []),
            ],
          },
        },
      })
      .unwrap();
    const refs = rows(result.databaseGraphRefs);
    return (
      refs.find((item) => item.name === draft) ??
      refs.find((item) => item.name === `desktop-draft:${flow.graphId}`) ??
      refs.find((item) => item.name === 'desktop-draft') ??
      refs.find((item) => item.name === 'main')
    );
  };
  const commitSelect = {
    id: true,
    treeId: true,
    date: true,
    message: true,
    parentIds: true,
  } as const;

  return {
    async list(signal) {
      const db = await client(signal);
      const [stores, graphs] = await Promise.all([
        db.databaseGraphStore
          .findMany({
            select: { id: true, databaseId: true, name: true },
            orderBy: ['NAME_ASC'],
          })
          .unwrap(),
        db.databaseFunctionGraph
          .findMany({
            select: { id: true, storeId: true, definitionsCommitId: true },
          })
          .unwrap(),
      ]);
      const byStore = new Map(
        rows(graphs.databaseFunctionGraphs).map((graph) => [
          graph.storeId,
          graph,
        ])
      );
      return rows(stores.databaseGraphStores).flatMap((store) => {
        if (
          !store.name ||
          !store.databaseId ||
          store.name.startsWith(runPrefix) ||
          store.name.startsWith('desktop-run-')
        )
          return [];
        const graph = byStore.get(store.id);
        return [
          {
            id: store.id,
            name: store.name,
            databaseId: store.databaseId,
            graphId: graph?.id ?? null,
            definitionsCommitId: graph?.definitionsCommitId ?? null,
          },
        ];
      });
    },
    async open(flow, version, signal) {
      const db = await client(signal);
      const id = version ?? (await reference(flow, db))?.commitId;
      if (id) {
        const result = await db.databaseGraphCommit
          .findMany({
            select: { treeId: true },
            where: {
              id: { equalTo: id },
              databaseId: { equalTo: flow.databaseId },
              storeId: { equalTo: flow.id },
            },
          })
          .unwrap();
        const tree = rows(result.databaseGraphCommits)[0]?.treeId;
        if (!tree) throw new Error('This version has no saved graph.');
        const data = await db.databaseGraphObject
          .findMany({
            select: { data: true },
            where: {
              id: { equalTo: tree },
              databaseId: { equalTo: flow.databaseId },
            },
          })
          .unwrap();
        const object = rows(data.databaseGraphObjects)[0]?.data;
        // A graph the platform imported (databaseImportGraphJson) is a nested
        // tree whose root holds no data; the platform's reader assembles it.
        if ((object === null || object === undefined) && flow.graphId) {
          const whole = await db.query
            .databaseReadFunctionGraph({ graphId: flow.graphId })
            .unwrap();
          return {
            graph: readGraph(whole.databaseReadFunctionGraph, flow.name),
            version: id,
          };
        }
        return { graph: readGraph(object, flow.name), version: id };
      }
      if (!flow.graphId) throw new Error('This flow has no saved graph.');
      const result = await db.query
        .databaseReadFunctionGraph({ graphId: flow.graphId })
        .unwrap();
      return {
        graph: readGraph(result.databaseReadFunctionGraph, flow.name),
        version: null,
      };
    },
    async versions(flow, signal) {
      const db = await client(signal);
      const versions: Version[] = [];
      let after: string | undefined;
      do {
        const result = await db.databaseGraphCommit
          .findMany({
            select: commitSelect,
            first: 100,
            after,
            orderBy: ['DATE_DESC'],
            where: {
              databaseId: { equalTo: flow.databaseId },
              storeId: { equalTo: flow.id },
            },
          })
          .unwrap();
        const connection = result.databaseGraphCommits;
        versions.push(
          ...rows(connection).map((commit) => ({
            id: commit.id,
            message: commit.message ?? 'Saved version',
            date: String(commit.date ?? ''),
            parent: commit.parentIds?.[0] ?? null,
          }))
        );
        after = connection?.pageInfo?.hasNextPage
          ? (connection.pageInfo.endCursor ?? undefined)
          : undefined;
      } while (after);
      return versions;
    },
    async save(flow, graph, parent, signal) {
      const db = await client(signal);
      const ref = await reference(flow, db);
      const object = await db.databaseGraphObject
        .create({
          select: { id: true },
          data: {
            databaseId: flow.databaseId,
            data: { ...graph },
          },
        })
        .unwrap()
        .catch(async (error: unknown) => {
          if (signal.aborted) throw error;
          const existing = await db.databaseGraphObject
            .findMany({
              select: { id: true },
              first: 1,
              where: {
                databaseId: { equalTo: flow.databaseId },
                data: { equalTo: { ...graph } },
                kids: { isNull: true },
                ktree: { isNull: true },
              },
            })
            .unwrap();
          const match = rows(existing.databaseGraphObjects)[0];
          if (!match) throw error;
          return { createDatabaseGraphObject: { databaseGraphObject: match } };
        });
      const treeId = object.createDatabaseGraphObject?.databaseGraphObject?.id;
      if (!treeId) throw new Error('Compute did not store the flow snapshot.');
      const message = `Save ${graph.name}`;
      const base = parent ?? ref?.commitId ?? null;
      const result = await db.databaseGraphCommit
        .create({
          select: { id: true, date: true },
          data: {
            databaseId: flow.databaseId,
            storeId: flow.id,
            treeId,
            message,
            parentIds: base ? [base] : [],
          },
        })
        .unwrap();
      const saved = result.createDatabaseGraphCommit?.databaseGraphCommit;
      if (!saved) throw new Error('Compute did not commit the flow snapshot.');
      if (ref?.name === draft) {
        await db.databaseGraphRef
          .update({
            select: { id: true },
            where: { databaseId: flow.databaseId, id: ref.id },
            data: { commitId: saved.id },
          })
          .unwrap();
      } else {
        await db.databaseGraphRef
          .create({
            select: { id: true },
            data: {
              databaseId: flow.databaseId,
              storeId: flow.id,
              name: draft,
              commitId: saved.id,
            },
          })
          .unwrap();
      }
      return {
        id: saved.id,
        date: String(saved.date ?? ''),
        message,
        parent: base,
      };
    },
    async start(flow, graph, inputs, output, signal, outputPort) {
      const node =
        output === undefined
          ? undefined
          : graph.nodes.find(({ name }) => name === output);
      if (output !== undefined && !node)
        throw new Error(`No output step named "${output}".`);
      const ports = node ? stepPorts(graph, node).outputs : [];
      if (
        outputPort &&
        (!node ||
          (ports.length > 0 && !ports.some(({ name }) => name === outputPort)))
      )
        throw new Error(
          `Unknown output port "${outputPort}" on "${output ?? 'no step'}".`
        );
      const port = node ? (outputPort ?? ports[0]?.name ?? 'value') : undefined;
      const db = await client(signal);
      const imported = await db.mutation
        .databaseImportGraphJson(
          {
            input: {
              databaseId: flow.databaseId,
              name: `${runPrefix}${crypto.randomUUID()}`,
              context:
                typeof graph.context === 'string' ? graph.context : 'function',
              graphJson: { ...graph },
              ...(flow.definitionsCommitId
                ? { definitionsCommitId: flow.definitionsCommitId }
                : {}),
            },
          },
          { select: { result: true } }
        )
        .unwrap();
      const graphId = imported.databaseImportGraphJson?.result;
      if (!graphId)
        throw new Error('Compute did not import the graph for this run.');
      const result = await db.mutation
        .databaseStartExecution(
          {
            input: {
              graphId,
              inputPayload: inputs,
              ...(node && port
                ? { outputNode: node.name, outputPort: port }
                : {}),
            },
          },
          { select: { result: true } }
        )
        .unwrap();
      const id = result.databaseStartExecution?.result;
      if (!id) throw new Error('Compute did not return an execution ID.');
      return {
        id,
        status: 'queued',
        message: 'Compute run',
        output: null,
        values: {},
      };
    },
    async status(id, signal) {
      const db = await client(signal);
      const steps: NonNullable<Run['steps']> = [];
      const pending = new Map<string, string[]>([[id, []]]);
      const visited = new Set([id]);
      const collect = async () => {
        while (pending.size) {
          signal.throwIfAborted();
          const batch = new Map([...pending].slice(0, 100));
          for (const key of batch.keys()) pending.delete(key);
          const ids = [...batch.keys()];
          const readStates = async () => {
            let after: string | undefined;
            do {
              const { databaseFunctionGraphExecutionNodeStates: page } =
                await db.databaseFunctionGraphExecutionNodeState
                  .findMany({
                    select: {
                      id: true,
                      executionId: true,
                      nodeName: true,
                      status: true,
                      errorMessage: true,
                    },
                    where: { executionId: { in: ids } },
                    orderBy: ['PRIMARY_KEY_ASC'],
                    first: 100,
                    after,
                  })
                  .unwrap();
              signal.throwIfAborted();
              for (const step of rows(page))
                steps.push({
                  id: step.id,
                  name: step.nodeName ?? 'Unnamed step',
                  status: step.status ?? 'unknown',
                  error: step.errorMessage ?? null,
                  path: batch.get(step.executionId ?? '') ?? [],
                });
              after = page?.pageInfo?.hasNextPage
                ? (page.pageInfo.endCursor ?? undefined)
                : undefined;
            } while (after);
          };
          const readChildren = async () => {
            let after: string | undefined;
            do {
              const { databaseFunctionGraphExecutions: page } =
                await db.databaseFunctionGraphExecution
                  .findMany({
                    select: {
                      id: true,
                      parentExecutionId: true,
                      parentNodeName: true,
                      status: true,
                      errorMessage: true,
                    },
                    where: { parentExecutionId: { in: ids } },
                    orderBy: ['PRIMARY_KEY_ASC'],
                    first: 100,
                    after,
                  })
                  .unwrap();
              signal.throwIfAborted();
              for (const child of rows(page)) {
                const path = batch.get(child.parentExecutionId ?? '');
                if (!path || !child.parentNodeName || visited.has(child.id))
                  continue;
                visited.add(child.id);
                pending.set(child.id, [...path, child.parentNodeName]);
                steps.push({
                  id: child.id,
                  name: child.parentNodeName,
                  path,
                  status: child.status ?? 'unknown',
                  error: child.errorMessage ?? null,
                });
              }
              after = page?.pageInfo?.hasNextPage
                ? (page.pageInfo.endCursor ?? undefined)
                : undefined;
            } while (after);
          };
          await Promise.all([readStates(), readChildren()]);
        }
      };
      const [result] = await Promise.all([
        db.databaseFunctionGraphExecution
          .findMany({
            select: { status: true, errorMessage: true, outputPayload: true },
            where: { id: { equalTo: id } },
            first: 1,
          })
          .unwrap(),
        collect(),
      ]);
      const run = rows(result.databaseFunctionGraphExecutions)[0];
      if (!run) throw new Error('Compute did not find this execution.');
      return {
        id,
        status: run.status ?? 'unknown',
        message: run.errorMessage ?? 'Compute run',
        output: json(run.outputPayload),
        values: {},
        steps,
      };
    },
    async cancel(id, signal) {
      await (
        await client(signal)
      ).databaseFunctionGraphExecutionCancelRequest
        .create({
          select: { id: true },
          data: { executionId: id },
        })
        .unwrap();
    },
  };
}
