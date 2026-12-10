import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';
import {
  FollowBar,
  graphCommands,
  isLiveExecution,
  isFlow,
  type Run,
} from '@constructive-workspace/plugin-flow-graph';

export function RunStatus({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={
        status === 'failed'
          ? 'border-destructive/30 bg-destructive/10 text-destructive'
          : status === 'completed'
            ? 'border-info/30 bg-info/10 text-info-foreground'
            : ''
      }
    >
      {status.replaceAll('_', ' ')}
    </Badge>
  );
}

function RunCard({ run }: { run: Run }) {
  return (
    <Card className="gap-2 rounded-lg p-3">
      <div className="flex flex-wrap items-start justify-between gap-1.5">
        <span className="min-w-0 break-words text-xs font-medium">
          {run.message}
        </span>
        <RunStatus status={run.status} />
      </div>
      {run.output !== null && (
        <div className="grid min-w-0 gap-1 rounded-md bg-muted/60 p-2.5">
          <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
            Output
          </span>
          <pre className="whitespace-pre-wrap break-all font-mono text-sm font-semibold text-info-foreground">
            {JSON.stringify(run.output, null, 2)}
          </pre>
        </div>
      )}
      {Object.entries(run.values).length > 0 && (
        <dl className="grid gap-1 border-t border-border pt-2">
          {Object.entries(run.values).map(([name, value]) => (
            <div
              key={name}
              className="grid grid-cols-[minmax(0,1fr)_fit-content(40%)] gap-2 font-mono text-2xs"
            >
              <dt className="text-muted-foreground wrap-anywhere" title={name}>
                {name}
              </dt>
              <dd className="truncate text-right" title={JSON.stringify(value)}>
                {JSON.stringify(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

export default function RunLog({ pane, store }: PaneProps) {
  const { leader: candidate } = useFollowed(pane.id);
  const leader = candidate && isFlow(candidate) ? candidate : undefined;
  const runs = leader?.context.runs ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FollowBar pane={pane} store={store} leader={leader} />
      {leader && runs.length > 0 ? (
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
              Recent runs · {runs.length}
            </span>
            <Button
              variant="ghost"
              size="xs"
              disabled={runs.every(isLiveExecution)}
              onClick={() => store.run(graphCommands.clear, { id: leader.id })}
            >
              Clear finished
            </Button>
          </div>
          {runs.map((run) => (
            <RunCard key={run.id} run={run} />
          ))}
        </div>
      ) : (
        <Empty className="min-h-0 flex-1">
          <EmptyHeader>
            <EmptyTitle>
              {leader ? 'No runs yet' : 'No flow process selected'}
            </EmptyTitle>
            <EmptyDescription>
              {leader
                ? 'Preview this flow or start a Compute run to see its result here.'
                : 'Focus a flow or pin this log to an open flow.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
