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

import { PLAN_KIND, cityPanes } from './commands.ts';

// The city this pane shows, as a quiet menu: follow the active plan or pin one.
export function FollowLine({
  pane,
  store,
  leader,
  className = '',
}: Pick<PaneProps, 'pane' | 'store'> & {
  leader?: PaneNode;
  className?: string;
}) {
  const cities = useWorkspace(cityPanes, shallowEqual);
  const pinned = typeof pane.follow === 'object' ? pane.follow.pane : null;
  const items = [
    { value: 'active', label: 'Follow the active plan' },
    ...cities.map(({ id, title }) => ({
      value: `pin:${id}`,
      label: `Pin to ${title ?? id}`,
    })),
  ];
  return (
    <div className={`flex min-w-0 shrink-0 items-center ${className}`}>
      <Select
        items={items}
        value={pinned ? `pin:${pinned}` : pane.follow ? 'active' : null}
        onValueChange={(value) =>
          store.run(
            'workspace.follow',
            value === 'active'
              ? { id: pane.id }
              : { id: pane.id, leader: String(value).slice('pin:'.length) }
          )
        }
      >
        <SelectTrigger
          aria-label="Choose which city to follow"
          size="sm"
          className="-ml-2 h-8 w-auto max-w-full min-w-0 gap-1.5 border-transparent bg-transparent px-2 text-sm dark:bg-transparent font-medium shadow-none before:hidden hover:bg-muted/60 dark:hover:bg-muted/60"
        >
          <SelectValue>
            {() =>
              leader?.kind === PLAN_KIND
                ? (leader.title ?? leader.id)
                : 'Choose a city'
            }
          </SelectValue>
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

export function NoCity() {
  return (
    <Empty className="min-h-0 flex-1">
      <EmptyHeader>
        <EmptyTitle>No city selected</EmptyTitle>
        <EmptyDescription>
          Select a City Plan pane to shape its streets and skyline.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
