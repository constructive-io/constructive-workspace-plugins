import {
  definitionType,
  nodeDefinition,
  type NodeDefinition,
} from './definitions.ts';
import {
  editScope,
  freeStepPosition,
  inputName,
  outputName,
  prop,
  scopeOf,
  setProp,
  stepCard,
  stepLayout,
  stepPorts,
  subnetCard,
  type Graph,
  type Scope,
  type Step,
  type Wire,
} from './model.ts';

const unique = (name: string, used: Set<string>) => {
  let next = name;
  for (let suffix = 2; used.has(next); suffix++) next = `${name}_${suffix}`;
  used.add(next);
  return next;
};
const portId = (name: string) =>
  name.replace(/[^a-zA-Z0-9_]+/g, '_') || 'value';
const resultInput = (node: Step) =>
  node.type === 'data:output' || outputName(node) !== undefined
    ? 'value'
    : node.type === 'workspace:output'
      ? 'in'
      : undefined;

function innerRanks(nodes: Step[], wires: Wire[]) {
  const ranks = new Map<string, number>();
  const pending = new Set<string>();
  for (const node of nodes) {
    if (inputName(node) !== undefined) ranks.set(node.name, 0);
    else pending.add(node.name);
  }
  while (pending.size) {
    const ready = [...pending].filter((name) =>
      wires.every(({ src, dst }) => dst.node !== name || !pending.has(src.node))
    );
    for (const name of ready.length ? ready : [[...pending][0]!]) {
      pending.delete(name);
      const predecessors = wires.filter(({ dst }) => dst.node === name);
      ranks.set(
        name,
        Math.max(
          1,
          ...predecessors.map(({ src }) => (ranks.get(src.node) ?? 0) + 1)
        )
      );
    }
  }
  return ranks;
}

export function wrapSubnet(
  scope: Scope,
  items: readonly string[],
  name: string
): Scope {
  const selected = new Set(items);
  if (
    !selected.size ||
    [...selected].some(
      (item) => !scope.nodes.some((node) => node.name === item)
    )
  )
    throw new Error('Select the steps to wrap.');
  if (!name.trim() || scope.nodes.some((node) => node.name === name))
    throw new Error('Choose a unique, non-empty subnet name.');
  const layout = stepLayout(scope);
  const inside = scope.nodes.flatMap((node, index) =>
    selected.has(node.name) ? [{ node, position: layout[index]! }] : []
  );
  const exit = inside.reduce((right, entry) =>
    entry.position.x > right.position.x ? entry : right
  );
  const internalWires = scope.edges.filter(
    ({ src, dst }) => selected.has(src.node) && selected.has(dst.node)
  );
  const ranks = innerRanks(
    inside.map(({ node }) => node),
    internalWires
  );
  const lastRank = Math.max(
    0,
    ...inside.flatMap(({ node }) =>
      outputName(node) === undefined && inputName(node) === undefined
        ? [ranks.get(node.name)!]
        : []
    )
  );
  const nextY = new Map<number, number>();
  const nodes = inside.map(({ node, position }) => ({
    ...node,
    meta: (() => {
      const rank =
        inputName(node) !== undefined
          ? 0
          : outputName(node) !== undefined
            ? lastRank + 1
            : ranks.get(node.name)!;
      const y =
        nextY.get(rank) ??
        subnetCard.inset + Math.min(16, Math.max(0, rank - 1) * 16);
      nextY.set(rank, y + position.height + 10);
      return { ...node.meta, x: subnetCard.inset + rank * subnetCard.pitch, y };
    })(),
  }));
  const byName = new Map(nodes.map((node) => [node.name, node]));
  const names = new Set(nodes.map((node) => node.name));
  const aliases = new Set(
    nodes.flatMap((node) =>
      [inputName(node), outputName(node)].filter(
        (name): name is string => name !== undefined
      )
    )
  );
  const inputs = new Map<string, string>();
  const outputs = new Map<string, string>();
  const edges: Wire[] = [];
  const childEdges: Wire[] = [];
  const properties: NonNullable<Step['props']> = [];
  const outerResults = new Set<string>();
  const boundary = (wire: Wire, incoming: boolean) => {
    const port = incoming ? wire.dst : wire.src;
    const source = scope.nodes.find((node) => node.name === port.node)!;
    const existingOutput = !incoming && outputName(source);
    if (existingOutput) return existingOutput;
    const ports = stepPorts(scope, source);
    const type =
      (incoming ? ports.inputs : ports.outputs).find(
        ({ name }) => name === port.port
      )?.type ?? 'json';
    const alias = unique(portId(`${port.node}_${port.port}`), aliases);
    const display = incoming ? alias : source.name;
    const edgeNode = unique(`${incoming ? 'In' : 'Out'} · ${display}`, names);
    const group = incoming ? inputs : outputs;
    const rank = incoming ? 0 : lastRank + 1;
    const attached = byName.get(source.name)!;
    const index = (incoming ? ports.inputs : ports.outputs).findIndex(
      ({ name }) => name === port.port
    );
    const offset = incoming
      ? stepCard.header / 2 + stepCard.row * (Math.max(0, index) + 0.5)
      : (index <= 0 ? 0 : stepCard.header / 2 + stepCard.row * (index - 0.5)) -
        stepCard.header / 2 -
        stepCard.row / 2;
    const y = Math.max(
      subnetCard.inset,
      attached.meta.y + offset,
      nextY.get(rank) ?? 0
    );
    nextY.set(
      rank,
      y + stepCard.header + (incoming ? 0 : stepCard.row) + stepCard.result + 8
    );
    nodes.push({
      name: edgeNode,
      type: incoming ? 'core:graphInput' : 'core:graphOutput',
      props: [prop('portName', alias), prop('dataType', type)],
      meta: {
        x: subnetCard.inset + rank * subnetCard.pitch,
        y,
      },
    });
    group.set(JSON.stringify(port), alias);
    if (incoming) {
      const fallback = source.props?.find(
        ({ name }) => name === port.port
      )?.value;
      properties.push(prop(alias, fallback ?? null));
      childEdges.push({
        src: { node: edgeNode, port: 'value' },
        dst: wire.dst,
      });
    } else {
      childEdges.push({
        src: wire.src,
        dst: { node: edgeNode, port: 'value' },
      });
    }
    return alias;
  };
  for (const wire of scope.edges) {
    const from = selected.has(wire.src.node);
    const to = selected.has(wire.dst.node);
    if (from && to) childEdges.push(wire);
    else if (!from && !to) edges.push(wire);
    else if (to)
      edges.push({
        ...wire,
        dst: {
          node: name,
          port: inputs.get(JSON.stringify(wire.dst)) ?? boundary(wire, true),
        },
      });
    else
      edges.push({
        ...wire,
        src: {
          node: name,
          port: outputs.get(JSON.stringify(wire.src)) ?? boundary(wire, false),
        },
      });
  }
  for (const { node } of inside) {
    const input = inputName(node);
    if (input !== undefined) {
      outerResults.add(node.name);
      edges.push({
        src: { node: node.name, port: 'value' },
        dst: { node: name, port: input },
      });
    }
    const parameter = resultInput(node);
    if (!parameter) continue;
    outerResults.add(node.name);
    const src = { node: node.name, port: 'value' };
    const dst = { node: node.name, port: parameter };
    const alias =
      outputs.get(JSON.stringify(src)) ?? boundary({ src, dst }, false);
    edges.push({ src: { node: name, port: alias }, dst });
  }
  const outerNodes = scope.nodes.filter(
    (node) => !selected.has(node.name) || outerResults.has(node.name)
  );
  const subnet: Step = {
    name,
    type: 'core:subnet',
    props: properties,
    nodes,
    edges: childEdges,
  };
  const { x, y } = exit.position;
  return {
    ...scope,
    nodes: [
      ...outerNodes,
      {
        ...subnet,
        meta: freeStepPosition({ ...scope, nodes: outerNodes, edges }, subnet, {
          preferred: outerResults.has(exit.node.name) ? undefined : { x, y },
        }),
      },
    ],
    edges,
  };
}

export function makeSubnetType(
  graph: Graph,
  path: string[],
  node: Step,
  name: string
): Graph {
  if (!node.nodes) throw new Error('Choose a subnet to save as a type.');
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name))
    throw new Error(
      'Use a type name starting with a letter, with letters, digits or underscores.'
    );
  const ports = stepPorts(scopeOf(graph, path), node);
  const definition: NodeDefinition = {
    name,
    category: 'asset',
    context: typeof graph.context === 'string' ? graph.context : 'js',
    inputs: ports.inputs,
    outputs: ports.outputs,
    props: (node.props ?? []).map(({ name, type, value }) => ({
      name,
      type,
      default: value,
    })),
    graph: { name, nodes: node.nodes, edges: node.edges ?? [] },
  };
  const type = definitionType(definition);
  if (nodeDefinition(type, graph.definitions))
    throw new Error(`Type "${type}" already exists.`);
  const { nodes: _nodes, edges: _edges, ...instance } = node;
  const edited = editScope(graph, path, (scope) => ({
    ...scope,
    nodes: scope.nodes.map((step) =>
      step.name === node.name ? { ...instance, type } : step
    ),
  }));
  return { ...edited, definitions: [...(graph.definitions ?? []), definition] };
}

export function inlineSubnet(scope: Scope, node: Step): Step {
  const definition = nodeDefinition(node.type, scope.definitions);
  if (!definition?.graph) throw new Error('Choose a reusable subnet instance.');
  return {
    ...node,
    type: 'core:subnet',
    nodes: structuredClone(definition.graph.nodes),
    edges: structuredClone(definition.graph.edges),
  };
}

export function demoteParameter(
  graph: Graph,
  path: string[],
  node: Step
): Graph {
  const alias = inputName(node);
  if (!path.length || !alias || node.meta?.promotion !== true)
    throw new Error('Choose a promoted parameter inside a subnet.');
  const parent = path.slice(0, -1);
  const group = path.at(-1)!;
  const outer = scopeOf(graph, parent);
  const subnet = outer.nodes.find((step) => step.name === group)!;
  if (outer.edges.some(({ dst }) => dst.node === group && dst.port === alias))
    throw new Error('Disconnect the exposed input before demoting it.');
  const current =
    subnet.props?.find(({ name }) => name === alias)?.value ??
    node.props?.find(({ name }) => name === 'value')?.value ??
    null;
  const inner = editScope(graph, path, (scope) => ({
    ...scope,
    nodes: scope.nodes
      .filter((step) => step.name !== node.name)
      .map((step) =>
        scope.edges
          .filter(
            ({ src, dst }) => src.node === node.name && dst.node === step.name
          )
          .reduce(
            (updated, { dst }) => setProp(updated, dst.port, current),
            step
          )
      ),
    edges: scope.edges.filter(
      ({ src, dst }) => src.node !== node.name && dst.node !== node.name
    ),
  }));
  return editScope(inner, parent, (scope) => ({
    ...scope,
    nodes: scope.nodes.map((step) =>
      step.name === group
        ? {
            ...step,
            props: step.props?.filter(({ name }) => name !== alias) ?? [],
          }
        : step
    ),
  }));
}
