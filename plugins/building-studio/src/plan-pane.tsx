import { useId, useMemo } from 'react';

import { Badge } from '@constructive-io/ui/badge';
import type { PaneNode, PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

import { PLAN_KIND } from './commands.ts';
import { NoBuilding } from './follow-bar.tsx';
import { footprint, normalizeBuilding, openings, summary } from './model.ts';
import { PLAN_LABELS } from './plan-labels.ts';

export default function PlanPane({ pane }: PaneProps) {
  const { leader } = useFollowed(pane.id);
  return leader?.kind === PLAN_KIND ? (
    <FloorPlan pane={leader} />
  ) : (
    <NoBuilding />
  );
}

function FloorPlan({ pane }: { pane: PaneNode }) {
  const grid = useId();
  const { b, outline, windows, quantities } = useMemo(() => {
    const b = normalizeBuilding(pane.context);
    return {
      b,
      outline: footprint(b),
      windows: openings(b),
      quantities: summary(b),
    };
  }, [pane.context]);
  const scale = 200 / Math.max(b.width, b.depth);
  const w = b.width * scale;
  const d = b.depth * scale;
  const x = -w / 2;
  const z = -d / 2;
  const gridStep = (b.width > 60 || b.depth > 60 ? 10 : 5) * scale;
  const dimensionX = x + w + 22;
  const dimensionZ = z + d + 20;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-card px-3 py-2 text-xs">
        <span className="font-mono text-info-foreground">{pane.id}</span>
        <Badge variant="outline" className="rounded-md">
          {PLAN_LABELS[b.plan]}
        </Badge>
        <span className="font-mono text-muted-foreground">
          {b.width} × {b.depth} m
        </span>
        <span className="text-muted-foreground">
          <b className="font-mono font-medium text-foreground">
            {quantities.floorArea.toFixed(1)} m²
          </b>{' '}
          floor
        </span>
        <span className="text-muted-foreground">
          <b className="font-mono font-medium text-foreground">
            {quantities.perimeter.toFixed(1)} m
          </b>{' '}
          perimeter
        </span>
      </div>
      <div className="min-h-0 flex-1 bg-muted/35 p-2.5">
        <svg
          aria-label={`Floor plan for ${pane.id}`}
          role="img"
          viewBox={`${x - 25} ${z - 20} ${w + 64} ${d + 58}`}
          className="block size-full"
        >
          <defs>
            <pattern
              id={grid}
              width={gridStep}
              height={gridStep}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M${gridStep} 0H0V${gridStep}`}
                className="fill-none stroke-muted-foreground/20"
                strokeWidth="0.65"
              />
            </pattern>
          </defs>
          <rect
            x={x - 25}
            y={z - 20}
            width={w + 64}
            height={d + 58}
            fill={`url(#${grid})`}
          />
          <polygon
            points={outline
              .map(([x, z]) => `${x * scale},${z * scale}`)
              .join(' ')}
            className="fill-card stroke-foreground/85"
            strokeWidth="2.4"
            strokeLinejoin="miter"
          />
          {windows.map(({ at: [x, z], along: [dx, dz] }) => {
            const half = (b.windowWidth * scale) / 2;
            return (
              <line
                key={`${x},${z}`}
                x1={x * scale - dx * half}
                y1={z * scale - dz * half}
                x2={x * scale + dx * half}
                y2={z * scale + dz * half}
                className="stroke-info"
                strokeWidth="3"
              />
            );
          })}
          <g className="fill-none stroke-muted-foreground" strokeWidth="0.65">
            <path
              d={`M${x} ${z + d + 6}V${dimensionZ + 4}m${w} 0V${z + d + 6}M${x} ${dimensionZ}h${w}`}
            />
            <path
              d={`M${x + w + 6} ${z}H${dimensionX + 4}m0 ${d}H${x + w + 6}M${dimensionX} ${z}v${d}`}
            />
          </g>
          <g
            className="fill-muted-foreground font-mono"
            textAnchor="middle"
            fontSize="9"
          >
            <text x="0" y={dimensionZ + 11}>
              {b.width} m
            </text>
            <text transform={`translate(${dimensionX + 11} 0) rotate(-90)`}>
              {b.depth} m
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
