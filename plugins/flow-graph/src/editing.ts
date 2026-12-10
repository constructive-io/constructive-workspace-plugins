import {
  definitionType,
  nodeDefinition,
  type NodeDefinition,
} from './definitions.ts';
import {
  cardWidth,
  columnGap,
  inputName,
  outputName,
  setProp,
  stepLayout,
  type Scope,
  type Step,
} from './model.ts';

export type Point = { x: number; y: number };
export const paletteMime = 'application/x-constructive-node-type';
export function clampToViewport(
  point: Point,
  view: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
) {
  return {
    x: Math.max(view.left, Math.min(point.x, view.right)),
    y: Math.max(view.top, Math.min(point.y, view.bottom)),
  };
}
export function quickPaletteAnchor(
  point: Point,
  cards: readonly {
    left: number;
    right: number;
    top: number;
    bottom: number;
  }[],
  screenWidth: number
) {
  const distance = ({ left, right, top, bottom }: (typeof cards)[number]) =>
    Math.hypot(
      Math.max(left - point.x, point.x - right, 0),
      Math.max(top - point.y, point.y - bottom, 0)
    );
  const nearest = cards.reduce<(typeof cards)[number] | undefined>(
    (best, card) => (!best || distance(card) < distance(best) ? card : best),
    undefined
  );
  const right = Math.max(point.x, nearest?.right ?? point.x);
  return right + 272 <= screenWidth
    ? { x: right + 8, y: point.y, align: 'start' as const }
    : {
        x: Math.min(point.x, nearest?.left ?? point.x) - 8,
        y: point.y,
        align: 'end' as const,
      };
}
export type GraphFragment = Pick<Scope, 'nodes' | 'edges'> & {
  pitch: number;
  definitions?: NodeDefinition[];
};

function visitTypes(nodes: readonly Step[], visit: (type: string) => void) {
  for (const node of nodes) {
    visit(node.type);
    if (node.nodes) visitTypes(node.nodes, visit);
  }
}

function usedDefinitions(nodes: Step[], definitions: NodeDefinition[] = []) {
  const types = new Map(
    definitions.map((item) => [definitionType(item), item])
  );
  const used = new Map<string, NodeDefinition>();
  const visit = (type: string) => {
    const item = types.get(type);
    if (!item || used.has(type)) return;
    used.set(type, item);
    if (item.graph) visitTypes(item.graph.nodes, visit);
  };
  visitTypes(nodes, visit);
  return [...used.values()];
}

function importDefinitions(scope: Scope, fragment: GraphFragment) {
  const incoming = fragment.definitions ?? [];
  if (!incoming.length)
    return { nodes: fragment.nodes, definitions: scope.definitions };
  const aliases = new Map<string, string>();
  const taken = new Set(incoming.map(definitionType));
  const rename = (item: NodeDefinition) => {
    let name = item.name;
    let type = definitionType(item);
    for (
      let n = 2;
      taken.has(type) || nodeDefinition(type, scope.definitions);
      n++
    ) {
      name = `${item.name}_${n}`;
      type = definitionType({ ...item, name });
    }
    taken.add(type);
    aliases.set(definitionType(item), name);
  };
  let changed: boolean;
  do {
    changed = false;
    for (const item of incoming) {
      const type = definitionType(item);
      const existing = nodeDefinition(type, scope.definitions);
      if (!existing || aliases.has(type)) continue;
      let conflict = JSON.stringify(item) !== JSON.stringify(existing);
      if (item.graph)
        visitTypes(item.graph.nodes, (key) => {
          conflict ||= aliases.has(key);
        });
      if (conflict) {
        rename(item);
        changed = true;
      }
    }
  } while (changed);
  const remap = (node: Step): Step => {
    const alias = aliases.get(node.type);
    const original = incoming.find(
      (item) => definitionType(item) === node.type
    );
    return {
      ...node,
      ...(alias &&
        original && { type: definitionType({ ...original, name: alias }) }),
      ...(node.nodes && { nodes: node.nodes.map(remap) }),
    };
  };
  const imported = incoming.flatMap((item) => {
    const type = definitionType(item);
    const alias = aliases.get(type);
    if (!alias && nodeDefinition(type, scope.definitions)) return [];
    return [
      {
        ...item,
        ...(alias && { name: alias }),
        ...(item.graph && {
          graph: { ...item.graph, nodes: item.graph.nodes.map(remap) },
        }),
      },
    ];
  });
  return {
    nodes: fragment.nodes.map(remap),
    definitions: [...(scope.definitions ?? []), ...imported],
  };
}

export function toGraphPoint(
  pointer: Point,
  origin: Point,
  zoom: number
): Point {
  return { x: (pointer.x - origin.x) / zoom, y: (pointer.y - origin.y) / zoom };
}

export function zoomScroll(
  anchor: { screen: Point; at: Point },
  boardOrigin: Point,
  scroll: Point,
  zoom: number
): Point {
  return {
    x: boardOrigin.x + scroll.x + anchor.at.x * zoom - anchor.screen.x,
    y: boardOrigin.y + scroll.y + anchor.at.y * zoom - anchor.screen.y,
  };
}

export function fitZoom(
  board: { width: number; height: number },
  viewport: { width: number; height: number },
  minimum = 0
) {
  return Math.max(
    minimum,
    Math.min(
      1,
      Math.max(1, viewport.width - 16) / board.width,
      Math.max(1, viewport.height - 16) / board.height
    )
  );
}

export function boxHits<T extends Point & { height: number }>(
  steps: ReadonlyMap<string, T>,
  from: Point,
  to: Point,
  width: number
) {
  const left = Math.min(from.x, to.x);
  const right = Math.max(from.x, to.x);
  const top = Math.min(from.y, to.y);
  const bottom = Math.max(from.y, to.y);
  return [...steps].flatMap(([name, { x, y, height }]) =>
    x < right && x + width > left && y < bottom && y + height > top
      ? [name]
      : []
  );
}

export function copySteps(
  scope: Scope,
  selected: readonly string[]
): GraphFragment {
  const names = new Set(selected);
  const layout = stepLayout(scope);
  const nodes = scope.nodes.flatMap((node, index) => {
    if (!names.has(node.name)) return [];
    const { x, y } = layout[index]!;
    return [{ ...node, meta: { ...node.meta, x, y } }];
  });
  return {
    pitch: cardWidth(scope) + columnGap,
    nodes,
    definitions: usedDefinitions(nodes, scope.definitions),
    edges: scope.edges.filter(
      ({ src, dst }) => names.has(src.node) && names.has(dst.node)
    ),
  };
}

export function pasteSteps(scope: Scope, fragment: GraphFragment) {
  if (!fragment.nodes.length) return { scope, names: [] };
  const usedNames = new Set(scope.nodes.map(({ name }) => name));
  const inputs = new Set(scope.nodes.map(inputName));
  const outputs = new Set(scope.nodes.map(outputName));
  const renamed = new Map<string, string>();
  const minX = Math.min(
    ...fragment.nodes.map(({ meta }) => Number(meta?.x ?? 0))
  );
  const pasted = structuredClone(fragment);
  const imported = importDefinitions(scope, pasted);
  const right = Math.max(
    0,
    ...stepLayout(scope).map(({ x }) => x + cardWidth(scope))
  );
  const scaleX = (cardWidth(scope) + columnGap) / fragment.pitch;
  const unique = (base: string, names: Set<string | undefined>) => {
    let name = base;
    for (let number = 2; names.has(name); number++) name = `${base} ${number}`;
    names.add(name);
    return name;
  };
  const nodes = imported.nodes.map((node) => {
    const name = unique(node.name, usedNames);
    renamed.set(node.name, name);
    const input = inputName(node);
    const output = outputName(node);
    const boundary =
      input !== undefined
        ? setProp(node, 'portName', unique(input, inputs))
        : output !== undefined
          ? setProp(node, 'portName', unique(output, outputs))
          : node;
    return {
      ...boundary,
      name,
      meta: {
        ...node.meta,
        x: right + columnGap + (Number(node.meta?.x ?? 0) - minX) * scaleX,
      },
    };
  });
  const edges = pasted.edges.flatMap((wire) => {
    const from = renamed.get(wire.src.node);
    const to = renamed.get(wire.dst.node);
    return from && to
      ? [
          {
            ...wire,
            src: { ...wire.src, node: from },
            dst: { ...wire.dst, node: to },
          },
        ]
      : [];
  });
  return {
    scope: {
      ...scope,
      ...(imported.definitions && { definitions: imported.definitions }),
      nodes: [...scope.nodes, ...nodes],
      edges: [...scope.edges, ...edges],
    },
    names: nodes.map(({ name }) => name),
  };
}

export function arrangeSteps(
  scope: Scope,
  selection: readonly string[] = []
): Scope {
  const chosen = new Set(selection);
  const selected = (name: string) => !chosen.size || chosen.has(name);
  const pending = new Map(
    scope.nodes
      .filter(({ name }) => selected(name))
      .map(({ name }) => [name, 0])
  );
  if (!pending.size) return scope;
  const dependents = new Map<string, string[]>();
  for (const { src, dst } of scope.edges) {
    if (!pending.has(src.node) || !pending.has(dst.node)) continue;
    pending.set(dst.node, pending.get(dst.node)! + 1);
    const targets = dependents.get(src.node) ?? [];
    targets.push(dst.node);
    dependents.set(src.node, targets);
  }
  const ready = [...pending].flatMap(([name, count]) =>
    count === 0 ? [name] : []
  );
  const ranks = new Map<string, number>();
  for (const name of ready) {
    const rank = ranks.get(name) ?? 0;
    for (const target of dependents.get(name) ?? []) {
      ranks.set(target, Math.max(rank + 1, ranks.get(target) ?? 0));
      const remaining = pending.get(target)! - 1;
      pending.set(target, remaining);
      if (!remaining) ready.push(target);
    }
  }
  const cyclicRank = Math.max(0, ...ranks.values()) + 1;
  const heights = stepLayout(scope);
  const columns = new Map<number, number>();
  const inset = scope.compact ? 10 : 14;
  const moving = heights.filter((_, index) =>
    selected(scope.nodes[index]!.name)
  );
  const baseX = chosen.size ? Math.min(...moving.map(({ x }) => x)) : inset;
  const baseY = chosen.size ? Math.min(...moving.map(({ y }) => y)) : inset;
  const obstacles = heights.filter(
    (_, index) => !selected(scope.nodes[index]!.name)
  );
  const width = cardWidth(scope);
  return {
    ...scope,
    nodes: scope.nodes.map((node, index) => {
      const old = heights[index]!;
      if (!selected(node.name)) {
        if (typeof node.meta?.x === 'number' && typeof node.meta.y === 'number')
          return node;
        return { ...node, meta: { ...node.meta, x: old.x, y: old.y } };
      }
      const rank = pending.get(node.name)
        ? cyclicRank
        : (ranks.get(node.name) ?? 0);
      const x = baseX + rank * (width + columnGap);
      let y = columns.get(rank) ?? baseY;
      for (
        let hit;
        (hit = obstacles.find(
          (other) =>
            x < other.x + width + columnGap &&
            other.x < x + width + columnGap &&
            y < other.y + other.height + 12 &&
            other.y < y + old.height + 12
        ));
      )
        y = hit.y + hit.height + 12;
      columns.set(rank, y + old.height + 12);
      return { ...node, meta: { ...node.meta, x, y } };
    }),
  };
}
