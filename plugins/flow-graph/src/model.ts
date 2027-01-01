import type { Json, JsonObject } from '@constructive-workspace/core';

import { type NodeDefinition, nodeDefinition } from './definitions.ts';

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
export type Graph = JsonObject & {
  name: string;
  nodes: Step[];
  edges: Wire[];
  definitions?: NodeDefinition[];
};
export type Run = {
  id: string;
  scope?: string[];
  kind?: 'compute';
  steps?: {
    id: string;
    name: string;
    status: string;
    error: string | null;
    path?: string[];
  }[];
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
export function executionSteps(runs: Run[], path: string[]) {
  const execution = runs.find(({ kind }) => kind === 'compute');
  return new Map(
    execution?.steps
      ?.filter(
        (step) =>
          (step.path?.length ?? 0) === path.length &&
          path.every((segment, i) => step.path?.[i] === segment)
      )
      .map((step) => [step.name, step])
  );
}
export type FlowContext = JsonObject & {
  graph: Graph;
  scope: string[];
  runs: Run[];
};
export type Scope = {
  compact?: boolean;
  nodes: Step[];
  edges: Wire[];
  definitions?: NodeDefinition[];
};

export const GRAPH_KIND = 'graph.canvas';
export const EDITOR_KIND = 'flows.editor';
export const GROUP = 'graph:subnet';
export const stepCard = {
  width: 126,
  height: 76,
  header: 28,
  row: 18,
  result: 20,
};
export const columnGap = 40;
const grid = { origin: 28, columns: 3, minRowHeight: 105, gap: 8 };
const subnetWidth = 88;
export const subnetCard = {
  width: subnetWidth,
  pitch: subnetWidth + columnGap,
  inset: 10,
};
export const cardWidth = (scope: Scope) =>
  scope.compact ? subnetCard.width : stepCard.width;
const gridX = (index: number, scope: Scope) =>
  grid.origin + (index % grid.columns) * (cardWidth(scope) + columnGap);

type CardRect = { x: number; y: number; height: number };
const rightWithGap = ({ x }: CardRect, width: number) => x + width + columnGap;
const bottomWithGap = ({ y, height }: CardRect) => y + height + grid.gap;
const intersects = (a: CardRect, b: CardRect, width: number) =>
  a.x < rightWithGap(b, width) &&
  b.x < rightWithGap(a, width) &&
  a.y < bottomWithGap(b) &&
  b.y < bottomWithGap(a);

export function stepLayout(scope: Scope) {
  const width = cardWidth(scope);
  const cards = scope.nodes.map((node, index) => {
    const ports = stepPorts(scope, node);
    return {
      x: typeof node.meta?.x === 'number' ? node.meta.x : gridX(index, scope),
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
    for (
      let hit;
      (hit = occupied.find((other) => intersects(rect, other, width)));
    )
      rect.x = rightWithGap(hit, width);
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
    for (
      let hit;
      (hit = occupied.find((other) => intersects(rect, other, width)));
    )
      rect.y = bottomWithGap(hit);
    occupied.push(rect);
    rowHeight = Math.max(rowHeight, rect.y - rowY + height + grid.gap);
    return { ...rect, ports };
  });
}
export function freeStepPosition(
  scope: Scope,
  step: Step,
  {
    leftLane = false,
    preferred,
  }: { leftLane?: boolean; preferred?: Pick<CardRect, 'x' | 'y'> } = {}
) {
  const height = stepHeight(stepPorts(scope, step), true);
  const occupied = stepLayout(scope);
  const width = cardWidth(scope);
  const fits = (point: Pick<CardRect, 'x' | 'y'>) =>
    !occupied.some((other) => intersects({ ...point, height }, other, width));
  if (preferred && fits(preferred)) return preferred;
  if (!scope.compact && !leftLane) {
    const inset = grid.origin / 2;
    const right = Math.max(
      inset + grid.columns * width + (grid.columns - 1) * columnGap,
      ...occupied.map(({ x }) => x + width)
    );
    const lanes = [
      ...new Set([
        inset,
        ...occupied.flatMap((card) => [card.x, rightWithGap(card, width)]),
      ]),
    ]
      .filter((x) => x >= 0 && x + width <= right)
      .sort((a, b) => a - b);
    let best: CardRect | undefined;
    for (const x of lanes) {
      const rect = { x, y: inset, height };
      for (
        let hit;
        (hit = occupied.find((other) => intersects(rect, other, width)));
      )
        rect.y = bottomWithGap(hit);
      if (!best || rect.y < best.y) best = rect;
    }
    return { x: best!.x, y: best!.y };
  }
  for (let index = 0; ; index++) {
    const point = {
      x: leftLane ? subnetCard.inset : gridX(index, scope),
      y: leftLane
        ? subnetCard.inset +
          index * (stepCard.header + stepCard.result + grid.gap)
        : grid.origin + Math.floor(index / grid.columns) * grid.minRowHeight,
    };
    if (fits(point)) return point;
  }
}
export const localTypes = {
  'data:number': {
    label: 'Number',
    inputs: ['value'],
    inputType: 'number',
    output: 'value',
  },
  'math:add': {
    label: 'Add',
    inputs: ['a', 'b'],
    inputType: 'number',
    output: 'sum',
  },
  'math:multiply': {
    label: 'Multiply',
    inputs: ['a', 'b'],
    inputType: 'number',
    output: 'product',
  },
  'data:output': {
    label: 'Output',
    inputs: ['value'],
    inputType: 'any',
    output: 'value',
  },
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
  if (type === 'const:number') type = 'data:number';
  return Object.hasOwn(parameters, type) &&
    Object.hasOwn(parameters[type]!, name)
    ? parameters[type]![name]
    : undefined;
}
export const typeInfo = (type: string) =>
  Object.hasOwn(localTypes, type)
    ? localTypes[type as keyof typeof localTypes]
    : undefined;

export const nodeLabel = (scope: Scope, type: string) =>
  nodeDefinition(type, scope.definitions)?.label ??
  typeInfo(type)?.label ??
  type;

type PortKind = 'number' | 'string' | 'boolean' | 'json';
const portKind = (type: Json | undefined): PortKind =>
  type === 'number' || type === 'string' || type === 'boolean' ? type : 'json';

const boundaryValueType = (node: Step) =>
  inputName(node) !== undefined ||
  outputName(node) !== undefined ||
  node.type === 'core:graphProp' ||
  node.type === 'graph:prop'
    ? (node.props?.find(({ name }) => name === 'dataType')?.value ?? 'any')
    : undefined;

const graphPropertyType = (node: Step) =>
  node.props?.find(({ name }) => name === 'dataType')?.value ??
  node.props?.find(({ name }) => name === 'value')?.type ??
  node.props?.find(({ name }) => name === 'default')?.type;

export function declaredPortType(
  step: Step,
  port: string,
  definitions: Scope['definitions'],
  direction: 'inputs' | 'outputs' = 'inputs'
) {
  const definition = nodeDefinition(step.type, definitions);
  const info = typeInfo(step.type);
  if (direction === 'outputs') {
    const child = (step.nodes ?? definition?.graph?.nodes)?.find(
      (node) => outputName(node) === port
    );
    return (
      (port === 'value' &&
      (step.type === 'graph:prop' || step.type === 'core:graphProp')
        ? graphPropertyType(step)
        : undefined) ??
      (port === 'value' ? boundaryValueType(step) : undefined) ??
      definition?.outputs?.find(({ name }) => name === port)?.type ??
      (child && boundaryValueType(child)) ??
      (info?.output === port && step.type !== 'data:output'
        ? 'number'
        : undefined)
    );
  }
  const child = (step.nodes ?? definition?.graph?.nodes)?.find(
    (node) => inputName(node) === port
  );
  return (
    (port === 'value' ? boundaryValueType(step) : undefined) ??
    definition?.inputs?.find(({ name }) => name === port)?.type ??
    (child && boundaryValueType(child)) ??
    (info?.inputs.some((name) => name === port) ? info.inputType : undefined)
  );
}

export function stepPorts(scope: Scope, node: Step) {
  const info = typeInfo(node.type);
  const definition = nodeDefinition(node.type, scope.definitions);
  const properties = node.props ?? [];
  const boundaryType =
    node.type === 'graph:prop'
      ? graphPropertyType(node)
      : boundaryValueType(node);
  const childInputs = (node.nodes ?? definition?.graph?.nodes ?? []).flatMap(
    (child) => {
      const name = inputName(child);
      return name === undefined ? [] : [name];
    }
  );
  const inputNames = new Set([
    ...(info?.inputs ??
      definition?.inputs?.map(({ name }) => name) ??
      (definition ||
      inputName(node) !== undefined ||
      outputName(node) !== undefined
        ? []
        : properties.map((prop) => prop.name))),
    ...(node.type === 'graph:output' ? ['value'] : []),
    ...childInputs,
    ...scope.edges
      .filter(({ dst }) => dst.node === node.name)
      .map(({ dst }) => dst.port),
  ]);
  const boundaryOutputs = (node.nodes ?? []).flatMap((child) => {
    const name = outputName(child);
    return name === undefined
      ? []
      : [
          {
            name,
            type: portKind(
              child.props?.find((prop) => prop.name === 'dataType')?.value
            ),
          },
        ];
  });
  const declaredOutput =
    info?.output ??
    ((node.nodes && boundaryOutputs.length === 0) ||
    inputName(node) !== undefined ||
    node.type === 'graph:prop'
      ? 'value'
      : undefined);
  const outputNames = new Set([
    ...(definition?.outputs?.map(({ name }) => name) ?? []),
    ...(declaredOutput === undefined ? [] : [declaredOutput]),
    ...boundaryOutputs.map(({ name }) => name),
    ...scope.edges
      .filter(({ src }) => src.node === node.name)
      .map(({ src }) => src.port),
  ]);
  return {
    inputs: [...inputNames].map((name) => ({
      name,
      type: portKind(
        declaredPortType(node, name, scope.definitions) ??
          properties.find((prop) => prop.name === name)?.type
      ),
    })),
    outputs: [...outputNames].map((name) => ({
      name,
      type:
        (boundaryType !== undefined && name === 'value'
          ? portKind(boundaryType)
          : undefined) ??
        boundaryOutputs.find((port) => port.name === name)?.type ??
        (definition?.outputs?.find((item) => item.name === name)?.type
          ? portKind(
              definition.outputs.find((item) => item.name === name)?.type
            )
          : info && node.type !== 'data:output'
            ? ('number' as const)
            : portKind(
                properties.find((prop) => prop.name === 'dataType')?.value ??
                  properties.find((prop) => prop.name === name)?.type
              )),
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
    scope = {
      compact: true,
      nodes: group.nodes,
      edges: group.edges ?? [],
      definitions: graph.definitions,
    };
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
          ? (() => {
              const { nodes, edges } = edit(
                {
                  compact: true,
                  nodes: node.nodes,
                  edges: node.edges ?? [],
                  definitions: graph.definitions,
                },
                depth + 1
              );
              return { ...node, nodes, edges };
            })()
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

export const outputName = (node: Step) => {
  if (node.type !== 'graph:output' && node.type !== 'core:graphOutput')
    return undefined;
  const name = node.props?.find((item) => item.name === 'portName')?.value;
  return typeof name === 'string' && name ? name : node.name;
};

type ValueFormat = 'json' | 'string' | 'number' | 'boolean';

export function parseParameterDraft(
  draft: string | null,
  value: Json,
  format?: ValueFormat
) {
  if (draft === null) return undefined;
  const next = parseParameterValue(draft, value, format);
  return JSON.stringify(next) !== JSON.stringify(value) ? next : undefined;
}

export function formatParameterValue(value: Json, format?: ValueFormat) {
  if (format === 'string')
    return typeof value === 'string'
      ? value
      : value === null
        ? ''
        : JSON.stringify(value);
  return format !== 'json' && typeof value === 'string'
    ? value
    : JSON.stringify(value);
}

export function parseParameterValue(
  text: string,
  value: Json,
  format?: ValueFormat
): Json {
  if (format === 'string' || (!format && typeof value === 'string'))
    return text;
  if (format === 'number' || (!format && typeof value === 'number')) {
    const number = Number(text);
    if (!text.trim() || !Number.isFinite(number))
      throw new Error('Enter a finite number.');
    return number;
  }
  const parsed = JSON.parse(text) as Json;
  if (format === 'boolean' && typeof parsed !== 'boolean')
    throw new Error('Enter true or false.');
  return parsed;
}

export function inspectedInputs(scope: Scope, node: Step) {
  const wires = new Map(
    scope.edges
      .filter(({ dst }) => dst.node === node.name)
      .map((wire) => [wire.dst.port, wire])
  );
  const properties = new Map(node.props?.map((item) => [item.name, item]));
  const definition = nodeDefinition(node.type, scope.definitions);
  const defaults = new Map(
    definition?.props?.map((item) => [item.name, item.default])
  );
  const boundaryDefaults = new Map(
    (node.nodes ?? definition?.graph?.nodes ?? []).flatMap((child) => {
      const name = inputName(child);
      if (name === undefined) return [];
      const value =
        child.props?.find((prop) => prop.name === 'value')?.value ??
        child.props?.find((prop) => prop.name === 'default')?.value;
      return [[name, value] as const];
    })
  );
  const type = node.type === 'const:number' ? 'data:number' : node.type;
  const metadata = Object.hasOwn(parameters, type) ? parameters[type]! : {};
  const ports = new Set(stepPorts(scope, node).inputs.map(({ name }) => name));
  return [
    ...new Set([
      ...Object.keys(metadata),
      ...defaults.keys(),
      ...boundaryDefaults.keys(),
      ...properties.keys(),
      ...(definition?.inputs?.map(({ name }) => name) ?? []),
      ...wires.keys(),
    ]),
  ].map((name) => {
    const format: ValueFormat | undefined =
      ports.has(name) ||
      (name === 'value' && boundaryValueType(node) !== undefined)
        ? portKind(declaredPortType(node, name, scope.definitions))
        : undefined;
    return {
      item:
        properties.get(name) ??
        prop(
          name,
          defaults.get(name) ??
            boundaryDefaults.get(name) ??
            parameterMetadata(node.type, name)?.default ??
            null
        ),
      wire: wires.get(name),
      ...(format && { format }),
    };
  });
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
  const columnWidth = stepCard.width + columnGap;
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
  path: string[] = [],
  outputPort?: string
) {
  return evaluateScope(
    scope,
    (port) => (Object.hasOwn(inputs, port) ? inputs[port] : undefined),
    target,
    path,
    outputPort
  );
}

function evaluateScope(
  scope: Scope,
  input: (port: string) => Json | undefined,
  target?: string,
  path: string[] = [],
  outputPort?: string,
  types: readonly string[] = []
): { values: Record<string, Json>; output: Json } {
  const values: Record<string, Json> = Object.create(null);
  const visiting = new Set<string>();
  const cache = new Map<string, Json>();
  const nodes = new Map(scope.nodes.map((node) => [node.name, node]));
  const at = (node: Step, port: string): Json => {
    const edge = scope.edges.find(
      (wire) => wire.dst.node === node.name && wire.dst.port === port
    );
    return edge
      ? read(edge.src.node, edge.src.port)
      : (node.props?.find((item) => item.name === port)?.value ??
          nodeDefinition(node.type, scope.definitions)?.props?.find(
            ({ name }) => name === port
          )?.default ??
          null);
  };
  const bindingsOf = (node: Step) => (port: string) =>
    node.props?.some(({ name }) => name === port) ||
    scope.edges.some(({ dst }) => dst.node === node.name && dst.port === port)
      ? at(node, port)
      : undefined;
  function read(name: string, requested?: string): Json {
    const node = nodes.get(name);
    if (!node) throw new Error(`No step named "${name}".`);
    const ports = stepPorts(scope, node).outputs;
    const port = requested ?? ports[0]?.name ?? 'value';
    const key = JSON.stringify([name, port]);
    if (cache.has(key)) return cache.get(key)!;
    if (visiting.has(key)) throw new Error(`Cycle at "${name}".`);
    visiting.add(key);
    const valueAt = (port: string) => at(node, port);
    const number = (port: string) => {
      const value = valueAt(port);
      if (typeof value !== 'number')
        throw new Error(`${name} needs a number for ${port}.`);
      return value;
    };
    let result: Json;
    const definition = nodeDefinition(node.type, scope.definitions);
    const legacy = typeInfo(node.type);
    const declared =
      definition?.outputs ?? (legacy ? [{ name: legacy.output }] : undefined);
    if (
      requested &&
      declared?.length &&
      !declared.some(({ name }) => name === requested)
    )
      throw new Error(`No output "${requested}" on "${name}".`);
    const body = node.nodes
      ? { nodes: node.nodes, edges: node.edges ?? [] }
      : definition?.graph;
    if (body) {
      if (!node.nodes && types.includes(node.type))
        throw new Error(`Recursive subnet type "${node.type}".`);
      const named = body.nodes.find((child) => outputName(child) === port);
      if (!named && port !== 'value')
        throw new Error(`No output "${port}" on "${name}".`);
      result = evaluateScope(
        { ...body, definitions: scope.definitions },
        bindingsOf(node),
        named?.name,
        [],
        undefined,
        node.nodes ? types : [...types, node.type]
      ).output;
    } else
      switch (node.type) {
        case 'math:add':
          result = number('a') + number('b');
          break;
        case 'math:multiply':
          result = number('a') * number('b');
          break;
        case 'math:subtract':
          result = number('a') - number('b');
          break;
        case 'math:divide':
          result = number('a') / number('b');
          break;
        case 'compute:splitNumber': {
          const value = number('value');
          if (port === 'whole') result = Math.trunc(value);
          else if (port === 'fraction') result = value - Math.trunc(value);
          else throw new Error(`No output "${port}" on "${name}".`);
          break;
        }
        case 'workspace:format': {
          const value = valueAt('in');
          result = [
            valueAt('prefix'),
            typeof value === 'number'
              ? value.toFixed(number('decimals'))
              : value,
            valueAt('suffix'),
          ].join('');
          break;
        }
        case 'workspace:command':
          result =
            valueAt('when') && valueAt('when') !== 'false' && valueAt('line')
              ? String(valueAt('line')).replaceAll(
                  '{in}',
                  String(valueAt('in') ?? '')
                )
              : null;
          break;
        case 'workspace:output':
          result = valueAt('in');
          break;
        case 'const:number':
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
        case 'core:graphProp': {
          const property = valueAt('propName');
          const binding = input(
            typeof property === 'string' && property ? property : name
          );
          result =
            binding === undefined
              ? (valueAt('value') ?? valueAt('default'))
              : binding;
          break;
        }
        default:
          throw new Error(`${node.type} is not available in local preview.`);
      }
    if (typeof result === 'number' && !Number.isFinite(result))
      throw new Error(`${name} produced a non-finite number.`);
    visiting.delete(key);
    cache.set(key, result);
    if (!Object.hasOwn(values, name) || port === ports[0]?.name)
      values[name] = result;
    return result;
  }
  const [group, ...rest] = path;
  if (group !== undefined) {
    const node = nodes.get(group);
    if (!node?.nodes) throw new Error(`Group "${group}" no longer exists.`);
    return evaluateScope(
      {
        nodes: node.nodes,
        edges: node.edges ?? [],
        definitions: scope.definitions,
      },
      bindingsOf(node),
      target,
      rest,
      outputPort,
      types
    );
  }
  const outputNode =
    target ??
    scope.nodes.findLast((node) =>
      [
        'data:output',
        'workspace:output',
        'graph:output',
        'core:graphOutput',
      ].includes(node.type)
    )?.name ??
    scope.nodes.at(-1)?.name;
  if (!outputNode) throw new Error('Add a step before running the flow.');
  return { values, output: read(outputNode, outputPort) };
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
