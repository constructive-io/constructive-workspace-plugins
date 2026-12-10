export const PLANS = ['rectangle', 'l', 'u', 't', 'lsystem'] as const;
export const ROOFS = ['flat', 'gable', 'hip'] as const;

export type Plan = (typeof PLANS)[number];
export type Roof = (typeof ROOFS)[number];
export type Point = [x: number, z: number];

export const BUILDING_LIMITS = {
  floors: { min: 1, max: 60, step: 1 },
  floorHeight: { min: 2.4, max: 6, step: 0.1 },
  width: { min: 6, max: 120, step: 1 },
  depth: { min: 6, max: 120, step: 1 },
  seed: { min: 0, max: 9999, step: 1 },
  growth: { min: 1, max: 4, step: 1 },
  windowWidth: { min: 0.4, max: 4, step: 0.1 },
  windowHeight: { min: 0.4, max: 3, step: 0.1 },
  bay: { min: 1.5, max: 12, step: 0.1 },
};
type NumericProperty = keyof typeof BUILDING_LIMITS;
export type BuildingSpec = Record<NumericProperty, number> & {
  plan: Plan;
  roof: Roof;
};

export const DEFAULT_BUILDING: BuildingSpec = {
  floors: 6,
  floorHeight: 3.2,
  plan: 'l',
  width: 24,
  depth: 18,
  seed: 1,
  growth: 3,
  windowWidth: 1.4,
  windowHeight: 1.6,
  bay: 3,
  roof: 'flat',
};

export function normalizeBuilding(
  partial?: Partial<Record<keyof BuildingSpec, unknown>>
): BuildingSpec {
  const result = { ...DEFAULT_BUILDING };
  for (const name of Object.keys(BUILDING_LIMITS) as NumericProperty[]) {
    const value = partial?.[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const { min, max } = BUILDING_LIMITS[name];
    const integer = name === 'floors' || name === 'seed' || name === 'growth';
    result[name] = Math.min(
      max,
      Math.max(min, integer ? Math.round(value) : value)
    );
  }
  const plan = PLANS.find((plan) => plan === partial?.plan);
  const roof = ROOFS.find((roof) => roof === partial?.roof);
  return { ...result, plan: plan ?? result.plan, roof: roof ?? result.roof };
}

const cell = (x: number, z: number) => `${x},${z}`;
const coordinates = (key: string): Point => {
  const comma = key.indexOf(',');
  return [Number(key.slice(0, comma)), Number(key.slice(comma + 1))];
};
const STEPS: Point[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const RULES = [
  'F[+F]F',
  'F[-F]F',
  'FF[+F][-F]',
  'F[+F]F[-F]',
  'F+F[-F]',
] as const;

export function grow(seed: number, growth: number): Set<string> {
  let rng = (seed + 1) >>> 0;
  let word = 'F';
  for (let iteration = 0; iteration < growth; iteration++) {
    word = word.replaceAll('F', () => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return RULES[Math.floor((rng / 2 ** 32) * RULES.length)]!;
    });
  }
  let [x, z, direction] = [0, 0, 0];
  const branches: [number, number, number][] = [];
  const cells = new Set([cell(x, z)]);
  for (const symbol of word) {
    if (symbol === 'F') {
      const [dx, dz] = STEPS[direction]!;
      cells.add(cell((x += dx), (z += dz)));
    } else if (symbol === '+') direction = (direction + 1) % 4;
    else if (symbol === '-') direction = (direction + 3) % 4;
    else if (symbol === '[') branches.push([x, z, direction]);
    else if (symbol === ']') [x, z, direction] = branches.pop()!;
  }
  return cells;
}

const SHAPES = {
  rectangle: [[0, 0]],
  l: [
    [0, 0],
    [1, 0],
    [0, 1],
  ],
  u: [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [2, 1],
  ],
  t: [
    [0, 0],
    [1, 0],
    [2, 0],
    [1, 1],
  ],
} satisfies Record<Exclude<Plan, 'lsystem'>, Point[]>;

function boundary(
  cells: Set<string>,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): Point[] {
  // Resolve diagonal-only contacts before tracing a single exterior ring.
  let joined: boolean;
  do {
    joined = false;
    for (let z = minZ; z < maxZ; z++) {
      for (let x = minX; x < maxX; x++) {
        const keys = [
          cell(x, z),
          cell(x + 1, z),
          cell(x, z + 1),
          cell(x + 1, z + 1),
        ] as const;
        const [a, b, c, d] = keys.map((key) => cells.has(key));
        if (a === d && b === c && a !== b) {
          cells.add(a ? keys[1] : keys[0]);
          joined = true;
        }
      }
    }
  } while (joined);

  const next = new Map<string, Point>();
  for (const key of cells) {
    const [x, z] = coordinates(key);
    if (!cells.has(cell(x, z - 1))) next.set(key, [x + 1, z]);
    if (!cells.has(cell(x + 1, z))) next.set(cell(x + 1, z), [x + 1, z + 1]);
    if (!cells.has(cell(x, z + 1))) next.set(cell(x + 1, z + 1), [x, z + 1]);
    if (!cells.has(cell(x - 1, z))) next.set(cell(x, z + 1), [x, z]);
  }
  const start = [...next.keys()].find((key) => coordinates(key)[1] === minZ)!;
  const ring: Point[] = [];
  let cursor = start;
  do {
    ring.push(coordinates(cursor));
    cursor = cell(...next.get(cursor)!);
  } while (cursor !== start);

  return ring.filter(([x, z], i) => {
    const [ax, az] = ring[(i + ring.length - 1) % ring.length]!;
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    return (ax !== x && bz !== z) || (az !== z && bx !== x);
  });
}

export function footprint(b: BuildingSpec): Point[] {
  const cells =
    b.plan === 'lsystem'
      ? grow(b.seed, b.growth)
      : new Set(SHAPES[b.plan].map(([x, z]) => cell(x, z)));
  const points = [...cells].map(coordinates);
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);
  const [minX, maxX, minZ, maxZ] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...zs),
    Math.max(...zs),
  ] as const;
  return boundary(cells, minX, maxX, minZ, maxZ).map(([x, z]) => [
    ((x - minX) / (maxX - minX + 1) - 0.5) * b.width,
    ((z - minZ) / (maxZ - minZ + 1) - 0.5) * b.depth,
  ]);
}

export const area = (points: Point[]) =>
  Math.abs(
    points.reduce((sum, [x, z], i) => {
      const [nextX, nextZ] = points[(i + 1) % points.length]!;
      return sum + x * nextZ - nextX * z;
    }, 0)
  ) / 2;

export function walls(points: Point[]) {
  return points.map((from, i) => {
    const to = points[(i + 1) % points.length]!;
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const along: Point = [dx / length, dz / length];
    const out: Point = [along[1], -along[0]];
    return { from, to, length, along, out };
  });
}

export function openings(b: BuildingSpec, sides = walls(footprint(b))) {
  return sides.flatMap(({ from, length, along }, wall) => {
    const count = Math.floor(
      length / Math.max(b.bay, b.windowWidth + 0.4) + 1e-9
    );
    return Array.from({ length: count }, (_, index) => {
      const offset = ((index + 0.5) * length) / count;
      const at: Point = [
        from[0] + offset * along[0],
        from[1] + offset * along[1],
      ];
      return { wall, at, along };
    });
  });
}

export const SILL = 0.9;
export const EAVES = 0.4;
export const windowHeight = (b: BuildingSpec) =>
  Math.min(b.windowHeight, b.floorHeight - SILL - 0.5);
export const roofOf = (b: BuildingSpec): Roof =>
  b.plan === 'rectangle' ? b.roof : 'flat';
export const roofHeight = (b: BuildingSpec) =>
  roofOf(b) === 'flat' ? 0 : Math.min(b.width, b.depth) * 0.3;

export function roofArea(b: BuildingSpec): number {
  const roof = roofOf(b);
  if (roof === 'flat') return area(footprint(b));
  const w = b.width / 2 + EAVES;
  const d = b.depth / 2 + EAVES;
  const rise = roofHeight(b);
  if (roof === 'gable') return 4 * d * Math.hypot(w, rise);
  const short = Math.min(w, d);
  const long = Math.max(w, d);
  return 2 * (long + (long - short) + short) * Math.hypot(short, rise);
}

export function summary(b: BuildingSpec) {
  const points = footprint(b);
  const sides = walls(points);
  const floorArea = area(points);
  const perimeter = sides.reduce((sum, wall) => sum + wall.length, 0);
  const wallHeight = b.floors * b.floorHeight;
  const facadeArea = perimeter * wallHeight;
  const grossArea = floorArea * b.floors;
  const windows = openings(b, sides).length * b.floors;
  const glazingArea = windows * b.windowWidth * windowHeight(b);

  return {
    height: wallHeight + roofHeight(b),
    floorArea,
    grossArea,
    perimeter,
    facadeArea,
    glazing: glazingArea / facadeArea,
    lines: [
      {
        element: 'Storeys',
        ifc: 'IfcBuildingStorey',
        count: b.floors,
        quantity: wallHeight,
        unit: 'm',
      },
      {
        element: 'Floor slabs',
        ifc: 'IfcSlab',
        count: b.floors,
        quantity: grossArea,
        unit: 'm²',
      },
      {
        element: 'Walls',
        ifc: 'IfcWall',
        count: sides.length * b.floors,
        quantity: facadeArea - glazingArea,
        unit: 'm²',
      },
      {
        element: 'Windows',
        ifc: 'IfcWindow',
        count: windows,
        quantity: glazingArea,
        unit: 'm²',
      },
      {
        element: `Roof (${roofOf(b)})`,
        ifc: 'IfcRoof',
        count: 1,
        quantity: roofArea(b),
        unit: 'm²',
      },
    ],
  };
}

export function formatReport(b: BuildingSpec): string {
  const { height, grossArea, glazing, lines } = summary(b);
  return [
    `${b.floors} floors · ${height.toFixed(1)} m tall · ${grossArea.toFixed(1)} m² gross · ${(glazing * 100).toFixed(0)}% glazed`,
    ...lines.map(
      ({ element, ifc, count, quantity, unit }) =>
        `${element.padEnd(14)} ${ifc.padEnd(18)} ${String(count).padStart(5)}  ${quantity.toFixed(1)} ${unit}`
    ),
  ].join('\n');
}
