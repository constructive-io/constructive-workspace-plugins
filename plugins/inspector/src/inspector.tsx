import { useMemo } from 'react';

import { Badge } from '@constructive-io/ui/badge';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import { ScrollArea } from '@constructive-io/ui/scroll-area';
import { useWorkspace } from '@constructive-workspace/core/react';

import { outline } from './outline.ts';

export default function Inspector() {
  const state = useWorkspace((current) => current);
  const lines = useMemo(() => outline(state), [state]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <dl className="flex flex-wrap gap-x-4 gap-y-1 border-b px-4 py-3 text-xs">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="text-muted-foreground">Frame</dt>
          <dd className="font-medium wrap-anywhere">
            {state.frameName ?? 'None'}
          </dd>
        </div>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <dt className="text-muted-foreground">Layout</dt>
          <dd className="font-medium wrap-anywhere">
            {state.layoutName ?? 'None'}
          </dd>
        </div>
      </dl>
      <ScrollArea className="min-h-0 flex-1">
        {lines.length ? (
          <ul
            aria-label="Workspace layout tree"
            className="grid gap-0.5 p-2 font-mono text-xs"
          >
            {lines.map((line) => (
              <li
                key={line.id}
                aria-current={line.focused || undefined}
                className="rounded-md hover:bg-muted aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
              >
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 pe-2"
                  style={{
                    paddingInlineStart: `${line.depth * 0.75 + 0.5}rem`,
                  }}
                >
                  <span className="font-medium wrap-anywhere">
                    {line.label}
                  </span>
                  <span className="text-muted-foreground wrap-anywhere">
                    {line.id}
                  </span>
                  {line.focused && (
                    <Badge variant="outline" className="font-sans">
                      Focused
                    </Badge>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty className="m-3 border border-dashed">
            <EmptyHeader>
              <EmptyTitle>No layout nodes</EmptyTitle>
              <EmptyDescription>
                Open a pane to inspect the workspace.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </ScrollArea>
    </div>
  );
}
