import { Badge } from '@constructive-io/ui/badge';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import type { PaneNode, PaneProps } from '@constructive-workspace/core';
import { shallowEqual, useWorkspace } from '@constructive-workspace/core/react';

import { buildingPanes } from './commands.ts';

export function FollowBar({
  pane,
  store,
  leader,
}: Pick<PaneProps, 'pane' | 'store'> & { leader?: PaneNode }) {
  const plans = useWorkspace(buildingPanes, shallowEqual);
  const pinned = typeof pane.follow === 'object' ? pane.follow.pane : null;
  const items = [
    { value: 'active', label: 'Follow active' },
    ...plans.map(({ id }) => ({ value: `pin:${id}`, label: `Pin to ${id}` })),
  ];

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-border bg-card px-3 py-2">
      <div className="flex min-w-0 items-center gap-2" aria-live="polite">
        <Badge
          variant="outline"
          className="shrink-0 rounded-md px-1.5 text-2xs font-medium"
        >
          {pinned
            ? 'Pinned'
            : pane.follow
              ? 'Following active'
              : 'Not following'}
        </Badge>
        {leader && (
          <span
            className="truncate font-mono text-xs text-info-foreground"
            title={leader.id}
          >
            {leader.id}
          </span>
        )}
      </div>
      <Select
        items={items}
        value={pinned ? `pin:${pinned}` : pane.follow ? 'active' : null}
        onValueChange={(value) =>
          store.run(
            'workspace.follow',
            value === 'active'
              ? { id: pane.id }
              : { id: pane.id, leader: value.slice('pin:'.length) }
          )
        }
      >
        <SelectTrigger
          aria-label="Follow a building process"
          size="sm"
          className="h-7 w-auto max-w-full text-xs"
        >
          <SelectValue placeholder="Choose process" />
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {items.map(({ label, value }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

export function NoBuilding() {
  return (
    <Empty className="min-h-0 flex-1">
      <EmptyHeader>
        <EmptyTitle>No Floor Plan selected</EmptyTitle>
        <EmptyDescription>
          Select or open a Floor Plan pane to show its building process.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
