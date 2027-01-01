import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import type { PaneProps } from '@constructive-workspace/core';
import { useCommandRun } from '@constructive-workspace/core/react';

import { type CatalogContext, flowCommands } from './commands.ts';

export default function Catalog({ pane }: PaneProps<CatalogContext>) {
  const refresh = useCommandRun(flowCommands.catalog);
  const open = useCommandRun(flowCommands.open);
  return (
    <div className="min-h-0 flex-1 space-y-2.5 overflow-auto p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
          Compute flows
        </span>
        <Button
          variant="outline"
          size="xs"
          disabled={refresh.pending}
          onClick={() => refresh.run({ id: pane.id })}
        >
          {refresh.pending ? 'Loading…' : 'Refresh'}
        </Button>
      </div>
      {(refresh.error || open.error) && (
        <p role="alert" className="break-words text-xs text-destructive">
          {refresh.error?.message ?? open.error?.message}
        </p>
      )}
      {pane.context.entries.map((item) => (
        <Card key={item.id} className="gap-0 rounded-lg p-1">
          <Button
            variant="ghost"
            className="h-auto w-full justify-start p-2 text-left"
            disabled={open.pending}
            onClick={() => open.run({ id: pane.id, flow: item.id })}
          >
            <span className="min-w-0 truncate">{item.name}</span>
          </Button>
        </Card>
      ))}
      {pane.context.entries.length === 0 && (
        <p className="text-xs text-muted-foreground">
          {pane.context.loaded
            ? 'No flows available.'
            : 'Refresh to load your Compute flows.'}
        </p>
      )}
    </div>
  );
}
