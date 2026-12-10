import type { Point, walls } from './model.ts';

export function orderedFacades(
  sides: ReturnType<typeof walls>,
  [dx, dz]: Point
) {
  const screenX = ([x, z]: Point) => dz * x - dx * z;
  const depth = ([x, z]: Point) => dx * x + dz * z;
  const faces = sides.flatMap((wall, index) => {
    if (depth(wall.out) <= 0) return [];
    const x0 = screenX(wall.from);
    const x1 = screenX(wall.to);
    const d0 = depth(wall.from);
    const slope = (depth(wall.to) - d0) / (x1 - x0);
    return [
      {
        wall,
        index,
        left: Math.min(x0, x1),
        right: Math.max(x0, x1),
        depthAt: (x: number) => d0 + (x - x0) * slope,
        nearer: [] as number[],
        behind: 0,
      },
    ];
  });

  for (const [i, a] of faces.entries()) {
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j]!;
      const left = Math.max(a.left, b.left);
      const right = Math.min(a.right, b.right);
      if (left >= right) continue;
      // Non-crossing walls retain their relative depth throughout the overlap.
      const x = (left + right) / 2;
      if (a.depthAt(x) < b.depthAt(x)) {
        a.nearer.push(j);
        b.behind++;
      } else {
        b.nearer.push(i);
        a.behind++;
      }
    }
  }

  const ready = faces.filter((face) => !face.behind);
  const ordered: { wall: (typeof sides)[number]; index: number }[] = [];
  for (const { wall, index, nearer } of ready) {
    ordered.push({ wall, index });
    for (const next of nearer) {
      const face = faces[next]!;
      if (--face.behind === 0) ready.push(face);
    }
  }
  return ordered;
}
