import { useMemo } from 'react';

import type { PaneNode, PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

import { PLAN_KIND } from './commands.ts';
import { NoCity } from './follow.tsx';
import { extent, lots, normalizeCity } from './model.ts';

export default function PlanPane({ pane }: PaneProps) {
  const { leader } = useFollowed(pane.id);
  return leader?.kind === PLAN_KIND ? <Plan pane={leader} /> : <NoCity />;
}

// Top-down street plan: blocks drawn as lots, darker where towers rise.
function Plan({ pane }: { pane: PaneNode }) {
  const { city, all, size, peak } = useMemo(() => {
    const city = normalizeCity(pane.context);
    const all = lots(city);
    return {
      city,
      all,
      size: extent(city),
      peak: Math.max(1, ...all.map((lot) => lot.floors)),
    };
  }, [pane.context]);
  const lot = city.blockSize / city.lots;
  const half = size / 2;
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-5">
      <svg
        role="img"
        aria-label={`${pane.title ?? 'City'} street plan, ${city.blocks} by ${city.blocks} blocks`}
        viewBox={`${-half} ${-half} ${size} ${size}`}
        className="aspect-square max-h-full max-w-full"
      >
        <rect
          x={-half}
          y={-half}
          width={size}
          height={size}
          rx={size * 0.015}
          className="fill-muted"
        />
        {all.map((l) =>
          l.park ? (
            <rect
              key={l.id}
              x={l.x - lot / 2}
              y={l.z - lot / 2}
              width={lot}
              height={lot}
              className="fill-success/35"
            />
          ) : (
            <rect
              key={l.id}
              x={l.x - l.width / 2}
              y={l.z - l.depth / 2}
              width={l.width}
              height={l.depth}
              rx={lot * 0.04}
              className="fill-foreground"
              fillOpacity={0.12 + 0.78 * (l.floors / peak)}
            >
              <title>{`${l.floors} floors`}</title>
            </rect>
          )
        )}
      </svg>
    </div>
  );
}
