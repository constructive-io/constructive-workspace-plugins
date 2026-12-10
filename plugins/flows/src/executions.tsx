import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import type { PaneProps } from '@constructive-workspace/core';
import { useCommandRun, useFollowed } from '@constructive-workspace/core/react';
import {
  EDITOR_KIND,
  FollowBar,
} from '@constructive-workspace/plugin-flow-graph';
import { flowCommands, type EditorContext } from './commands.ts';

export default function Executions({ pane, store }: PaneProps) {
  const { leader: followed } = useFollowed(pane.id);
  const leader = followed?.kind === EDITOR_KIND ? followed : undefined;
  const context = leader?.context as EditorContext | undefined;
  const refresh = useCommandRun(flowCommands.refresh);
  const cancel = useCommandRun(flowCommands.cancel);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FollowBar pane={pane} store={store} leader={leader} />
      <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
        {(refresh.error || cancel.error) && (
          <p role="alert" className="text-xs text-destructive">
            {refresh.error?.message ?? cancel.error?.message}
          </p>
        )}
        {leader &&
          context?.runs
            .filter((item) => item.kind === 'compute')
            .map((item) => (
              <Card key={item.id} className="gap-2 rounded-lg p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all text-xs font-medium">
                    {item.message}
                  </span>
                  <Badge variant="outline">{item.status}</Badge>
                </div>
                <span
                  className="truncate font-mono text-2xs text-muted-foreground"
                  title={item.id}
                >
                  {item.id}
                </span>
                {item.output !== null && (
                  <pre className="whitespace-pre-wrap break-all rounded-md bg-muted p-2 font-mono text-xs">
                    {JSON.stringify(item.output, null, 2)}
                  </pre>
                )}
                {!!item.steps?.length && (
                  <ul className="grid gap-1.5 border-t border-border pt-2">
                    {item.steps.map((step) => (
                      <li key={step.id} className="grid gap-1 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="min-w-0 break-words">
                            {step.name}
                          </span>
                          <Badge variant="outline">{step.status}</Badge>
                        </div>
                        {step.error && (
                          <p className="break-words text-destructive">
                            {step.error}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {['queued', 'pending', 'running', 'waiting'].includes(
                  item.status
                ) && (
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={refresh.pending || cancel.pending}
                      onClick={() =>
                        refresh.run({ id: leader.id, run: item.id })
                      }
                    >
                      Refresh
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={refresh.pending || cancel.pending}
                      onClick={() =>
                        cancel.run({ id: leader.id, run: item.id })
                      }
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </Card>
            ))}
        {!context?.runs.some((item) => item.kind === 'compute') && (
          <p className="text-xs text-muted-foreground">
            Follow a Compute flow and start an execution to inspect the result.
          </p>
        )}
      </div>
    </div>
  );
}
