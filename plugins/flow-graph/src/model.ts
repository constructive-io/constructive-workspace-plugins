import type { Json, JsonObject } from '@constructive-workspace/core';

export type Property = JsonObject & { name: string; type: string; value: Json };
export type Step = JsonObject & {
  name: string;
  type: string;
  props?: Property[];
  meta?: JsonObject;
  nodes?: Step[];
  edges?: Wire[];
};
export type Port = { node: string; port: string };
export type Wire = JsonObject & { src: Port; dst: Port };
export type Graph = JsonObject & { name: string; nodes: Step[]; edges: Wire[] };
export type Run = {
  id: string;
  scope?: string[];
  kind?: 'compute';
  steps?: { id: string; name: string; status: string; error: string | null }[];
  status: string;
  output: Json;
  message: string;
  values: Record<string, Json>;
};
const finishedRuns = new Set([
  'completed',
  'failed',
  'timed_out',
  'cancelled',
  'canceled',
  'unknown',
]);
export const isLiveExecution = (run: Run) =>
  run.kind === 'compute' && !finishedRuns.has(run.status);
export type FlowContext = JsonObject & {
  graph: Graph;
  scope: string[];
  runs: Run[];
};
export type Scope = { nodes: Step[]; edges: Wire[] };

export const GRAPH_KIND = 'graph.canvas';
export const EDITOR_KIND = 'flows.editor';
export const GROUP = 'graph:subnet';
export const stepCard = {
  width: 140,
  height: 76,
  header: 28,
  row: 18,
  result: 20,
};
const grid = { origin: 28, columns: 3, width: 173, minRowHeight: 105, gap: 8 };
const gridX = (index: number) =>
  grid.origin + (index % grid.columns) * grid.width;

type CardRect = { x: number; y: number; height: number };
const rightWithGap = ({ x }: CardRect) => x + stepCard.width + grid.gap;
const bottomWithGap = ({ y, height }: CardRect) => y + height + grid.gap;
const intersects = (a: CardRect, b: CardRect) =>
  a.x < rightWithGap(b) &&
  b.x < rightWithGap(a) &&
  a.y < bottomWithGap(b) &&
  b.y < bottomWithGap(a);

export function stepLayout(scope: Scope) {
  const cards = scope.nodes.map((node, index) => {
    const ports = stepPorts(scope, node);
    return {
      x: typeof node.meta?.x === 'number' ? node.meta.x : gridX(index),
      y: typeof node.meta?.y === 'number' ? node.meta.y : undefined,
      hasSavedX: typeof node.meta?.x === 'number',
      ports,
      height: stepHeight(ports, true),
    };
  });
  const occupied: CardRect[] = [];
  for (const card of cards)
    if (card.hasSavedX && card.y !== undefined)
      occupied.push({ ...card, y: card.y });
  for (const card of cards) {
    if (card.hasSavedX || card.y === undefined) continue;
    const rect = { x: card.x, y: card.y, height: card.height };
    for (let hit; (hit = occupied.find((other) => intersects(rect, other)));)
      rect.x = rightWithGap(hit);
    card.x = rect.x;
    occupied.push(rect);
  }

  let rowY = grid.origin;
  let rowHeight = grid.minRowHeight;
  return cards.map(({ x, y, ports, height }, index) => {
    if (index > 0 && index % grid.columns === 0) {
      rowY += rowHeight;
      rowHeight = grid.minRowHeight;
    }
    rowHeight = Math.max(rowHeight, height + grid.gap);
    if (y !== undefined) return { x, y, ports, height };
    const rect = { x, y: rowY, height };
    for (let hit; (hit = occupied.find((other) => intersects(rect, other)));)
      rect.y = bottomWithGap(hit);
    occupied.push(rect);
    rowHeight = Math.max(rowHeight, rect.y - rowY + height + grid.gap);
    return { ...rect, ports };
  });
}
export function freeStepPosition(scope: Scope, step: Step) {
  const height = stepHeight(stepPorts(scope, step), true);
  const occupied = stepLayout(scope);
  for (let index = 0; ; index++) {
    const point = {
      x: gridX(index),
      y: grid.origin + Math.floor(index / grid.columns) * grid.minRowHeight,
    };
    if (!occupied.some((other) => intersects({ ...point, height }, other)))
      return point;
  }
}
export const localTypes = {
  'data:number': { label: 'Number', inputs: ['value'], output: 'value' },
  'math:add': { label: 'Add', inputs: ['a', 'b'], output: 'sum' },
  'math:multiply': { label: 'Multiply', inputs: ['a', 'b'], output: 'product' },
  'data:output': { label: 'Output', inputs: ['value'], output: 'value' },
} as const;
type ParameterMetadata = {
  label: string;
  section?: string;
  default?: Json;
  range?: { min: number; max: number; step: number };
  choices?: readonly { label: string; value: Json }[];
};

const parameters: Readonly<
  Record<string, Readonly<Record<string, ParameterMetadata>>>
> = {
  'data:number': {
    value: {
      label: 'Value',
      section: 'Number',
      range: { min: 0, max: 100, step: 1 },
    },
    rounding: {
      label: 'Rounding',
      section: 'Number',
      default: 'exact',
      choices: [
        { label: 'Exact', value: 'exact' },
        { label: 'Whole', value: 'whole' },
        { label: '2 decimals', value: 'hundredth' },
      ],
    },
  },
  'math:add': { a: { label: 'A' }, b: { label: 'B' } },
  'math:multiply': { a: { label: 'A' }, b: { label: 'B' } },
  'data:output': { value: { label: 'Value' } },
};

export function parameterMetadata(type: string, name: string) {
  return Object.hasOwn(parameters, type) &&
    Object.hasOwn(parameters[type]!, name)
    ? parameters[type]![name]
    : undefined;
}
export const typeInfo = (type: string) =>
  Object.hasOwn(localTypes, type)
    ? localTypes[type as keyof typeof localTypes]
    : undefined;

type PortKind = 'number' | 'string' | 'boolean' | 'json';
const portKind = (type: Json | undefined): PortKind =>
  type === 'number' || type === 'string' || type === 'boolean' ? type : 'json';

export function stepPorts(scope: Scope, node: Step) {
  const info = typeInfo(node.type);
  const properties = node.props ?? [];
  const childInputs = (node.nodes ?? []).flatMap((child) => {
    const name = inputName(child);
    return name === undefined
      ? []
      : [
          {
            name,
            type: portKind(
              child.props?.find((prop) => prop.name === 'dataType')?.value ??
                child.props?.find((prop) => prop.name === 'value')?.type
            ),
          },
        ];
  });
  const typeOf = (name: string) =>
    childInputs.find((port) => port.name === name)?.type ??
    (info && node.type !== 'data:output'
      ? 'number'
      : portKind(properties.find((prop) => prop.name === name)?.type));
  const inputNames = new Set([
    ...(info?.inputs ?? properties.map((prop) => prop.name)),
    ...childInputs.map((port) => port.name),
    ...scope.edges
      .filter(({ dst }) => dst.node === node.name)
      .map(({ dst }) => dst.port),
  ]);
  const declaredOutput =
    info?.output ??
    (node.nodes || inputName(node) !== undefined || node.type === 'graph:prop'
      ? 'value'
      : undefined);
  const outputNames = new Set([
    ...(declaredOutput === undefined ? [] : [declaredOutput]),
    ...scope.edges
      .filter(({ src }) => src.node === node.name)
      .map(({ src }) => src.port),
  ]);
  return {
    inputs: [...inputNames].map((name) => ({ name, type: typeOf(name) })),
    outputs: [...outputNames].map((name) => ({
      name,
      type:
        info && node.type !== 'data:output'
          ? ('number' as const)
          : portKind(
              properties.find((prop) => prop.name === 'dataType')?.value ??
                properties.find((prop) => prop.name === name)?.type
            ),
    })),
  };
}

export const portRows = (ports: ReturnType<typeof stepPorts>) =>
  Math.max(ports.inputs.length, ports.outputs.length - 1);
export const stepHeight = (
  ports: ReturnType<typeof stepPorts>,
  result: boolean
) =>
  stepCard.header +
  portRows(ports) * stepCard.row +
  (result ? stepCard.result : 0);
export const scopeOf = (graph: Graph, path: string[]): Scope => {
  let scope: Scope = graph;
  for (const name of path) {
    const group = scope.nodes.find((node) => node.name === name);
    if (!group?.nodes) throw new Error(`Group "${name}" no longer exists.`);
    scope = { nodes: group.nodes, edges: group.edges ?? [] };
  }
  return scope;
};

export function editScope(
  graph: Graph,
  path: string[],
  mutate: (scope: Scope) => Scope
): Graph {
  const edit = (scope: Scope, depth: number): Scope => {
    if (depth === path.length) return mutate(scope);
    return {
      ...scope,
      nodes: scope.nodes.map((node) =>
        node.name === path[depth] && node.nodes
          ? {
              ...node,
              ...edit(
                { nodes: node.nodes, edges: node.edges ?? [] },
                depth + 1
              ),
            }
          : node
      ),
    };
  };
  scopeOf(graph, path);
  return { ...graph, ...edit(graph, 0) };
}

export const prop = (name: string, value: Json): Property => ({
  name,
  value,
  type: value === null || typeof value === 'object' ? 'json' : typeof value,
});
export const setProp = (node: Step, name: string, value: Json): Step => ({
  ...node,
  props: node.props?.some((item) => item.name === name)
    ? node.props.map((item) =>
        item.name === name ? { ...item, ...prop(name, value) } : item
      )
    : [...(node.props ?? []), prop(name, value)],
});

export const inputName = (node: Step) => {
  if (node.type !== 'graph:input' && node.type !== 'core:graphInput')
    return undefined;
  const name = node.props?.find((item) => item.name === 'portName')?.value;
  return typeof name === 'string' && name ? name : node.name;
};

export function inspectedInputs(scope: Scope, node: Step) {
  const wires = new Map(
    scope.edges
      .filter(({ dst }) => dst.node === node.name)
      .map((wire) => [wire.dst.port, wire])
  );
  const properties = new Map(node.props?.map((item) => [item.name, item]));
  const metadata = Object.hasOwn(parameters, node.type)
    ? parameters[node.type]!
    : {};
  return [
    ...new Set([
      ...Object.keys(metadata),
      ...properties.keys(),
      ...wires.keys(),
    ]),
  ].map((name) => ({
    item:
      properties.get(name) ??
      prop(name, parameterMetadata(node.type, name)?.default ?? null),
    wire: wires.get(name),
  }));
}

export function promotionName(
  graph: Graph,
  path: string[],
  node: string,
  parameter: string,
  alias?: string
) {
  const parent = scopeOf(graph, path.slice(0, -1)).nodes.find(
    ({ name }) => name === path.at(-1)
  );
  const inside = scopeOf(graph, path);
  const taken = (name: string) =>
    parent?.props?.some((item) => item.name === name) ||
    inside.nodes.some(
      (step) => step.name === `Input: ${name}` || inputName(step) === name
    );
  if (alias !== undefined) {
    if (!alias.trim() || taken(alias))
      throw new Error('Choose a unique input name.');
    return alias;
  }
  if (!taken(parameter)) return parameter;
  const base = `${node}.${parameter}`;
  let name = base;
  for (let suffix = 2; taken(name); suffix++) name = `${base}.${suffix}`;
  return name;
}

export function makeExample(
  name: string,
  a: number,
  b: number,
  multiply = false
): FlowContext {
  const type = multiply ? 'math:multiply' : 'math:add';
  const total = multiply ? 'Revenue' : 'Subtotal';
  const left = 14;
  const columnWidth = stepCard.width + 20;
  const wire = (
    node: string,
    port: string,
    target: string,
    input: string
  ): Wire => ({ src: { node, port }, dst: { node: target, port: input } });
  return {
    graph: {
      name,
      nodes: [
        {
          name: 'Units',
          type: 'data:number',
          props: [prop('value', a)],
          meta: { x: left, y: 14 },
        },
        {
          name: multiply ? 'Unit price' : 'Shipping',
          type: 'data:number',
          props: [prop('value', b)],
          meta: { x: left, y: 94 },
        },
        {
          name: total,
          type,
          props: [prop('a', 0), prop('b', 0)],
          meta: { x: left + columnWidth, y: 43 },
        },
        {
          name: 'Result',
          type: 'data:output',
          props: [prop('value', 0)],
          meta: { x: left + 2 * columnWidth, y: 66 },
        },
      ],
      edges: [
        wire('Units', 'value', total, 'a'),
        wire(multiply ? 'Unit price' : 'Shipping', 'value', total, 'b'),
        wire(total, localTypes[type].output, 'Result', 'value'),
      ],
    },
    scope: [],
    runs: [],
  };
}

export function evaluate(
  scope: Scope,
  inputs: Record<string, Json> = {},
  target?: string,
  path: string[] = []
) {
  return evaluateScope(
    scope,
    (port) => (Object.hasOwn(inputs, port) ? inputs[port] : undefined),
    target,
    path
  );
}

function evaluateScope(
  scope: Scope,
  input: (port: string) => Json | undefined,
  target?: string,
  path: string[] = []
): { values: Record<string, Json>; output: Json } {
  const values: Record<string, Json> = Object.create(null);
  const visiting = new Set<string>();
  const nodes = new Map(scope.nodes.map((node) => [node.name, node]));
  const at = (node: Step, port: string): Json => {
    const edge = scope.edges.find(
      (wire) => wire.dst.node === node.name && wire.dst.port === port
    );
    return edge
      ? read(edge.src.node)
      : (node.props?.find((item) => item.name === port)?.value ?? null);
  };
  const bindingsOf = (node: Step) => (port: string) =>
    node.props?.some(({ name }) => name === port) ||
    scope.edges.some(({ dst }) => dst.node === node.name && dst.port === port)
      ? at(node, port)
      : undefined;
  function read(name: string): Json {
    if (Object.hasOwn(values, name)) return values[name]!;
    if (visiting.has(name)) throw new Error(`Cycle at "${name}".`);
    const node = nodes.get(name);
    if (!node) throw new Error(`No step named "${name}".`);
    visiting.add(name);
    const valueAt = (port: string) => at(node, port);
    const number = (port: string) => {
      const value = valueAt(port);
      if (typeof value !== 'number')
        throw new Error(`${name} needs a number for ${port}.`);
      return value;
    };
    let result: Json;
    if (node.nodes) {
      result = evaluateScope(
        { nodes: node.nodes, edges: node.edges ?? [] },
        bindingsOf(node)
      ).output;
    } else
      switch (node.type) {
        case 'math:add':
          result = number('a') + number('b');
          break;
        case 'math:multiply':
          result = number('a') * number('b');
          break;
        case 'data:number': {
          const value = valueAt('value');
          const rounding = valueAt('rounding');
          result =
            typeof value !== 'number'
              ? value
              : rounding === 'whole'
                ? Math.round(value)
                : rounding === 'hundredth'
                  ? Number(value.toFixed(2))
                  : value;
          break;
        }
        case 'data:output':
          result = valueAt('value');
          break;
        case 'graph:input':
        case 'core:graphInput': {
          const binding = input(inputName(node)!);
          result =
            binding === undefined
              ? (valueAt('value') ?? valueAt('default'))
              : binding;
          break;
        }
        case 'graph:output':
        case 'core:graphOutput':
        case 'graph:prop':
          result = valueAt('value');
          break;
        default:
          throw new Error(`${node.type} is not available in local preview.`);
      }
    if (typeof result === 'number' && !Number.isFinite(result))
      throw new Error(`${name} produced a non-finite number.`);
    visiting.delete(name);
    values[name] = result;
    return result;
  }
  const [group, ...rest] = path;
  if (group !== undefined) {
    const node = nodes.get(group);
    if (!node?.nodes) throw new Error(`Group "${group}" no longer exists.`);
    visiting.add(group);
    return evaluateScope(
      { nodes: node.nodes, edges: node.edges ?? [] },
      bindingsOf(node),
      target,
      rest
    );
  }
  const outputNode =
    target ??
    scope.nodes.findLast((node) =>
      ['data:output', 'graph:output', 'core:graphOutput'].includes(node.type)
    )?.name ??
    scope.nodes.at(-1)?.name;
  if (!outputNode) throw new Error('Add a step before running the flow.');
  return { values, output: read(outputNode) };
}

export function previewValue(runs: Run[], scope: string[], node: string) {
  const newest = runs.find((run) => {
    const path = run.scope ?? [];
    return (
      run.kind !== 'compute' &&
      (run.status === 'completed' || run.status === 'failed') &&
      path.length === scope.length &&
      path.every((part, index) => part === scope[index])
    );
  });
  return newest && Object.hasOwn(newest.values, node)
    ? newest.values[node]
    : undefined;
}
