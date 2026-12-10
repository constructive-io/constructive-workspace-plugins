import { Card } from '@constructive-io/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@constructive-io/ui/table';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

import { PLAN_KIND } from './commands.ts';
import { FollowBar, NoBuilding } from './follow-bar.tsx';
import { normalizeBuilding, summary, type BuildingSpec } from './model.ts';

function Schedule({ building }: { building: BuildingSpec }) {
  const { height, grossArea, glazing, lines } = summary(building);
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
      <dl className="grid grid-cols-3 gap-1.5">
        {[
          ['Height', height.toFixed(1), 'm'],
          ['Gross area', grossArea.toFixed(1), 'm²'],
          ['Glazing', (glazing * 100).toFixed(1), '%'],
        ].map(([label, value, unit]) => (
          <Card
            key={label}
            variant="flat"
            className="gap-1 rounded-md border border-border bg-muted/40 px-2 py-2"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-mono text-sm font-semibold tabular-nums">
              {value}{' '}
              <span className="text-2xs font-normal text-muted-foreground">
                {unit}
              </span>
            </dd>
          </Card>
        ))}
      </dl>
      <div className="rounded-md border border-border">
        <Table aria-label="BIM quantity take-off" className="min-w-60 text-xs">
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead scope="col" className="h-7 px-1.5">
                Element
              </TableHead>
              <TableHead scope="col" className="h-7 px-1.5">
                IFC class
              </TableHead>
              <TableHead scope="col" className="h-7 px-1.5 text-right">
                Count
              </TableHead>
              <TableHead scope="col" className="h-7 px-1.5 text-right">
                Quantity
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map(({ element, ifc, count, quantity, unit }) => (
              <TableRow key={ifc}>
                <TableHead
                  scope="row"
                  className="h-auto px-1.5 py-1.5 font-medium whitespace-normal text-foreground"
                >
                  {element}
                </TableHead>
                <TableCell className="px-1.5 py-1.5 font-mono text-2xs whitespace-normal text-muted-foreground">
                  {ifc}
                </TableCell>
                <TableCell className="px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {count}
                </TableCell>
                <TableCell className="px-1.5 py-1.5 text-right font-mono tabular-nums">
                  {quantity.toFixed(1)} {unit}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function SchedulePane({ pane, store }: PaneProps) {
  const { leader } = useFollowed(pane.id);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <FollowBar pane={pane} store={store} leader={leader} />
      {leader?.kind === PLAN_KIND ? (
        <Schedule building={normalizeBuilding(leader.context)} />
      ) : (
        <NoBuilding />
      )}
    </div>
  );
}
