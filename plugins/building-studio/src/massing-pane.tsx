import { useMemo, useState } from 'react';

import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

import { PLAN_KIND } from './commands.ts';
import { FollowBar, NoBuilding } from './follow-bar.tsx';
import {
  EAVES,
  SILL,
  footprint,
  normalizeBuilding,
  openings,
  roofHeight,
  roofOf,
  walls,
  windowHeight,
  type BuildingSpec,
  type Point,
} from './model.ts';

const VIEWS = {
  NE: [1, -1],
  SE: [1, 1],
  SW: [-1, 1],
  NW: [-1, -1],
} satisfies Record<string, Point>;
type View = keyof typeof VIEWS;
type Vertex = [x: number, z: number, elevation: number];

const atHeight = ([x, z]: Point, height: number): Vertex => [x, z, height];
const wallFace = (from: Point, to: Point, bottom: number, top: number) => [
  atHeight(from, bottom),
  atHeight(to, bottom),
  atHeight(to, top),
  atHeight(from, top),
];

function roofFaces(
  b: BuildingSpec,
  outline: Point[],
  elevation: number
): Vertex[][] {
  const kind = roofOf(b);
  if (kind === 'flat') return [outline.map((p) => atHeight(p, elevation))];
  const w = b.width / 2 + EAVES;
  const d = b.depth / 2 + EAVES;
  const high = elevation + roofHeight(b);
  const a: Vertex = [-w, -d, elevation];
  const c: Vertex = [w, -d, elevation];
  const e: Vertex = [w, d, elevation];
  const g: Vertex = [-w, d, elevation];
  if (kind === 'gable') {
    const ridgeStart: Vertex = [0, -d, high];
    const ridgeEnd: Vertex = [0, d, high];
    return [
      [a, c, ridgeStart],
      [c, e, ridgeEnd, ridgeStart],
      [e, g, ridgeEnd],
      [g, a, ridgeStart, ridgeEnd],
    ];
  }
  if (w >= d) {
    const left: Vertex = [d - w, 0, high];
    const right: Vertex = [w - d, 0, high];
    return [
      [a, c, right, left],
      [c, e, right],
      [e, g, left, right],
      [g, a, left],
    ];
  }
  const back: Vertex = [0, w - d, high];
  const front: Vertex = [0, d - w, high];
  return [
    [a, c, back],
    [c, e, front, back],
    [e, g, front],
    [g, a, back, front],
  ];
}

function Massing({ building: b }: { building: BuildingSpec }) {
  const [view, setView] = useState<View>('SE');
  const { outline, sides, windows } = useMemo(() => {
    const outline = footprint(b);
    const sides = walls(outline);
    const windows = sides.map(() => [] as ReturnType<typeof openings>);
    for (const opening of openings(b, sides)) {
      windows[opening.wall]!.push(opening);
    }
    return { outline, sides, windows };
  }, [b]);
  const [dx, dz] = VIEWS[view];
  const elevation = b.floors * b.floorHeight;
  const project = ([x, z, y]: Vertex): Point => [
    (dz * x - dx * z) * (Math.sqrt(3) / 2),
    (dx * x + dz * z) * 0.5 - y,
  ];
  const facing = (points: Vertex[]) => {
    const [a, c, e] = points.map(project);
    return (
      a &&
      c &&
      e &&
      (c[0] - a[0]) * (e[1] - a[1]) - (c[1] - a[1]) * (e[0] - a[0]) > 0
    );
  };
  const polygon = (points: Vertex[]) =>
    points.map((p) => project(p).join(',')).join(' ');
  const depth = ([x, z]: Point) => dx * x + dz * z;
  const facades = sides
    .map((wall, index) => ({ wall, index }))
    .filter(({ wall }) => depth(wall.out) > 0)
    .sort(
      (a, b) =>
        depth(a.wall.from) +
        depth(a.wall.to) -
        depth(b.wall.from) -
        depth(b.wall.to)
    );
  const ground = outline.map((p) => atHeight(p, 0));
  const roof = roofFaces(b, outline, elevation);
  const limits = [...ground, ...roof.flat()].map(project);
  const xs = limits.map(([x]) => x);
  const ys = limits.map(([, y]) => y);
  const [left, right, top, bottom] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const margin = Math.max(right - left, bottom - top) * 0.09;
  const roofTones = [
    'fill-muted',
    'fill-accent',
    'fill-card',
    'fill-muted',
  ] as const;

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 px-3 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          {b.floors} storeys · {roofOf(b)} roof
        </span>
        <div className="flex gap-0.5" role="group" aria-label="View angle">
          {(Object.keys(VIEWS) as View[]).map((angle) => (
            <Button
              key={angle}
              size="xs"
              variant={view === angle ? 'secondary' : 'ghost'}
              aria-pressed={view === angle}
              onClick={() => setView(angle)}
            >
              {angle}
            </Button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 bg-muted/35 p-1.5">
        <svg
          role="img"
          aria-label={`Isometric massing from ${view}`}
          viewBox={`${left - margin} ${top - margin} ${right - left + margin * 2} ${bottom - top + margin * 2}`}
          className="block size-full"
        >
          <polygon
            points={polygon(ground)}
            className="fill-foreground/10"
            transform={`translate(0 ${margin * 0.32})`}
          />
          {facades.map(({ wall, index }) => (
            <g key={index}>
              {Array.from({ length: b.floors }, (_, floor) => {
                const base = floor * b.floorHeight;
                const top = base + b.floorHeight;
                return (
                  <g key={floor}>
                    <polygon
                      points={polygon(wallFace(wall.from, wall.to, base, top))}
                      className={
                        wall.out[0]
                          ? 'fill-muted stroke-foreground/35'
                          : 'fill-card stroke-foreground/35'
                      }
                      strokeWidth="0.75"
                      vectorEffect="non-scaling-stroke"
                    />
                    {windows[index]?.map(({ at: [x, z], along: [ax, az] }) => {
                      const half = b.windowWidth / 2;
                      return (
                        <polygon
                          key={`${x},${z}`}
                          className={
                            wall.out[0] ? 'fill-info/60' : 'fill-info/85'
                          }
                          points={polygon(
                            wallFace(
                              [x - ax * half, z - az * half],
                              [x + ax * half, z + az * half],
                              base + SILL,
                              base + SILL + windowHeight(b)
                            )
                          )}
                        />
                      );
                    })}
                  </g>
                );
              })}
            </g>
          ))}
          {roof.map(
            (face, index) =>
              (roof.length === 1 || facing(face)) && (
                <polygon
                  key={index}
                  points={polygon(face)}
                  className={`${roofTones[index]} stroke-foreground/55`}
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )
          )}
        </svg>
      </div>
    </>
  );
}

export default function MassingPane({ pane, store }: PaneProps) {
  const { leader } = useFollowed(pane.id);
  const context = leader?.context;
  const building = useMemo(() => normalizeBuilding(context), [context]);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <FollowBar pane={pane} store={store} leader={leader} />
      {leader?.kind === PLAN_KIND ? (
        <Massing building={building} />
      ) : (
        <NoBuilding />
      )}
    </div>
  );
}
