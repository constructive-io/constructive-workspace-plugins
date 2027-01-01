import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import type { PaneProps } from '@constructive-workspace/core';
import {
  shallowEqual,
  useCommandRun,
  useFollowed,
  useWorkspace,
} from '@constructive-workspace/core/react';
import {
  EDITOR_KIND,
  FollowBar,
} from '@constructive-workspace/plugin-flow-graph';

import { type EditorContext, flowCommands, flowVersions } from './commands.ts';

export default function Versions({ pane, store }: PaneProps) {
  const { leader: followed } = useFollowed(pane.id);
  const leader = followed?.kind === EDITOR_KIND ? followed : undefined;
  const context = leader?.context as EditorContext | undefined;
  const versions = useWorkspace(
    (state) => flowVersions(state, context),
    shallowEqual
  );
  const restore = useCommandRun(flowCommands.restore);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FollowBar pane={pane} store={store} leader={leader} />
      <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
        {restore.error && (
          <p role="alert" className="text-xs text-destructive">
            {restore.error.message}
          </p>
        )}
        {leader &&
          versions.map((item) => (
            <Card key={item.id} className="gap-2 rounded-lg p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium">{item.message}</span>
                {item.id === context?.version ? (
                  <Badge variant="outline">Current</Badge>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={restore.pending}
                    onClick={() =>
                      restore.run({ id: leader.id, version: item.id })
                    }
                  >
                    Open
                  </Button>
                )}
              </div>
              <span
                className="truncate font-mono text-2xs text-muted-foreground"
                title={item.date}
              >
                {item.date}
              </span>
            </Card>
          ))}
        {!versions.length && (
          <p className="text-xs text-muted-foreground">
            Follow a Compute flow with saved versions.
          </p>
        )}
      </div>
    </div>
  );
}
