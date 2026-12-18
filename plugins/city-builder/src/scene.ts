import {
  FLOOR_HEIGHT,
  PODIUM_FLOORS,
  TOWER_FROM,
  TOWER_INSET,
  extent,
  lots,
  type CitySpec,
} from './model.ts';
import { toneOf } from './tone.ts';

type Mesh = { positions: number[]; indices: number[] };
type Rgb = readonly [number, number, number];

const round = (value: number) => Math.round(value * 100) / 100;

// The five visible faces of an axis-aligned box, four vertices each so faces
// shade flat.
function box(
  mesh: Mesh,
  [x, z]: [number, number],
  [width, depth]: [number, number],
  base: number,
  height: number
) {
  const [x0, x1] = [x - width / 2, x + width / 2];
  const [z0, z1] = [z - depth / 2, z + depth / 2];
  const [y0, y1] = [base, base + height];
  const faces = [
    [
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
    ],
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    [
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
    ],
    [
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
    ],
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ],
  ];
  for (const face of faces) {
    const n = mesh.positions.length / 3;
    for (const point of face) mesh.positions.push(...point.map(round));
    mesh.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
}

function object(name: string, mesh: Mesh, [r, g, b]: Rgb, shininess = 8) {
  if (!mesh.indices.length) return [];
  return [
    `add /geo/${name} mesh`,
    `set /geo/${name}/positions ${JSON.stringify(mesh.positions)}`,
    `set /geo/${name}/indices ${JSON.stringify(mesh.indices)}`,
    'add geo',
    `name ${name}`,
    `diffuse ${r} ${g} ${b} 1`,
    `ambient ${round(r * 0.5)} ${round(g * 0.5)} ${round(b * 0.5)} 1`,
    `specular 0.12 0.12 0.12 1`,
    `shininess ${shininess}`,
    `connect /geo/${name}/geometry /obj/${name}/geometry`,
  ];
}

export const TONES = {
  street: [0.36, 0.37, 0.39],
  block: [0.8, 0.79, 0.76],
  park: [0.47, 0.63, 0.4],
  low: [0.89, 0.83, 0.74],
  mid: [0.84, 0.85, 0.86],
  tall: [0.58, 0.68, 0.79],
} as const satisfies Record<string, Rgb>;

// The city as Constructive3D scene text: one mesh per material, so a large grid still
// compiles to a handful of objects.
export function citySceneText(c: CitySpec): string {
  const size = extent(c);
  const meshes = {
    block: { positions: [], indices: [] },
    park: { positions: [], indices: [] },
    low: { positions: [], indices: [] },
    mid: { positions: [], indices: [] },
    tall: { positions: [], indices: [] },
  } satisfies Record<string, Mesh>;
  const street: Mesh = { positions: [], indices: [] };
  box(street, [0, 0], [size, size], -0.4, 0.4);
  const lot = c.blockSize / c.lots;
  let peak = 0;
  for (const l of lots(c)) {
    box(l.park ? meshes.park : meshes.block, [l.x, l.z], [lot, lot], 0, 0.25);
    if (l.park) continue;
    const height = l.floors * FLOOR_HEIGHT;
    peak = Math.max(peak, height);
    const mesh = meshes[toneOf(l.floors)];
    if (l.floors > TOWER_FROM) {
      const podium = PODIUM_FLOORS * FLOOR_HEIGHT;
      box(mesh, [l.x, l.z], [l.width, l.depth], 0.25, podium);
      box(
        mesh,
        [l.x, l.z],
        [l.width * TOWER_INSET, l.depth * TOWER_INSET],
        0.25 + podium,
        height - podium
      );
    } else box(mesh, [l.x, l.z], [l.width, l.depth], 0.25, height);
  }
  const reach = Math.max(size, peak);
  return [
    ...object('street', street, TONES.street),
    ...object('blocks', meshes.block, TONES.block),
    ...object('parks', meshes.park, TONES.park),
    ...object('low', meshes.low, TONES.low),
    ...object('mid', meshes.mid, TONES.mid),
    ...object('tall', meshes.tall, TONES.tall, 32),
    'add light',
    'name sun',
    'light directional',
    `position ${round(-reach * 0.6)} ${round(reach * 1.1)} ${round(reach * 0.8)}`,
    'add cam',
    'name overview',
    'fovy 40',
    `znear 1`,
    `zfar ${round(reach * 8)}`,
    `position ${round(size * 1.2)} ${round(size * 0.7 + peak * 0.5)} ${round(size * 1.38)}`,
    `camera lookat 0 ${round(peak * 0.18)} 0`,
    'view camera overview',
  ].join('\n');
}
