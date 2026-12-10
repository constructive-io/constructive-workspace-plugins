export type Lot = {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  floors: number;
  park: boolean;
};

export const FLOOR_HEIGHT = 3.4;

export const CITY_LIMITS = {
  blocks: { min: 2, max: 9, step: 1 },
  blockSize: { min: 30, max: 120, step: 5 },
  streetWidth: { min: 6, max: 30, step: 1 },
  lots: { min: 1, max: 4, step: 1 },
  maxFloors: { min: 2, max: 80, step: 1 },
  sprawl: { min: 0.15, max: 1.5, step: 0.05 },
  coverage: { min: 0.4, max: 0.95, step: 0.05 },
  parks: { min: 0, max: 0.5, step: 0.01 },
  seed: { min: 0, max: 9999, step: 1 },
};

export type CitySpec = Record<keyof typeof CITY_LIMITS, number>;

export const DEFAULT_CITY: CitySpec = {
  blocks: 6,
  blockSize: 60,
  streetWidth: 12,
  lots: 2,
  maxFloors: 42,
  sprawl: 0.6,
  coverage: 0.75,
  parks: 0.1,
  seed: 7,
};

const INTEGERS = new Set<keyof CitySpec>([
  'blocks',
  'lots',
  'maxFloors',
  'seed',
]);

export function normalizeCity(
  partial?: Partial<Record<keyof CitySpec, unknown>>
): CitySpec {
  const city = { ...DEFAULT_CITY };
  for (const name of Object.keys(CITY_LIMITS) as (keyof CitySpec)[]) {
    const value = partial?.[name];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const { min, max } = CITY_LIMITS[name];
    city[name] = Math.min(
      max,
      Math.max(min, INTEGERS.has(name) ? Math.round(value) : value)
    );
  }
  return city;
}

// mulberry32: small, fast and the same on every platform.
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const extent = (c: CitySpec) =>
  c.blocks * c.blockSize + (c.blocks + 1) * c.streetWidth;

export function lots(c: CitySpec): Lot[] {
  const next = random(c.seed * 7919 + 17);
  const half = extent(c) / 2;
  const lot = c.blockSize / c.lots;
  const result: Lot[] = [];
  for (let bx = 0; bx < c.blocks; bx++)
    for (let bz = 0; bz < c.blocks; bz++) {
      const left = -half + c.streetWidth + bx * (c.blockSize + c.streetWidth);
      const top = -half + c.streetWidth + bz * (c.blockSize + c.streetWidth);
      const park = next() < c.parks;
      for (let i = 0; i < c.lots; i++)
        for (let j = 0; j < c.lots; j++) {
          const x = left + (i + 0.5) * lot;
          const z = top + (j + 0.5) * lot;
          const reach = Math.hypot(x, z) / Math.max(half, 1);
          const core = Math.exp(-((reach / c.sprawl) ** 2));
          const noise = 0.45 + 0.55 * next();
          result.push({
            id: `${bx}-${bz}-${i}-${j}`,
            x,
            z,
            width: lot * c.coverage,
            depth: lot * c.coverage,
            floors: park
              ? 0
              : Math.max(1, Math.round(1 + (c.maxFloors - 1) * core * noise)),
            park,
          });
        }
    }
  return result;
}

export const PODIUM_FLOORS = 3;
export const TOWER_FROM = 12;
export const TOWER_INSET = 0.68;

// Towers above TOWER_FROM floors narrow to TOWER_INSET of their podium.
export const floorArea = (lot: Lot) =>
  lot.width *
  lot.depth *
  (lot.floors > TOWER_FROM
    ? PODIUM_FLOORS + (lot.floors - PODIUM_FLOORS) * TOWER_INSET ** 2
    : lot.floors);

export function summary(c: CitySpec) {
  const all = lots(c);
  const built = all.filter((lot) => !lot.park);
  const area = built.reduce((sum, lot) => sum + floorArea(lot), 0);
  return {
    buildings: built.length,
    parks: all.length - built.length,
    tallest: built.reduce((max, lot) => Math.max(max, lot.floors), 0),
    floorArea: area,
    extent: extent(c),
  };
}
