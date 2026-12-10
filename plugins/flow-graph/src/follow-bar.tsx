import { Badge } from '@constructive-io/ui/badge';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import type { PaneNode, PaneProps } from '@constructive-workspace/core';
import { shallowEqual, useWorkspace } from '@constructive-workspace/core/react';

import { flowPanes } from './commands.ts';
import { EDITOR_KIND, type FlowContext } from './model.ts';

export function pinOptions(flows: PaneNode<FlowContext>[]) {
  const options = flows.map(({ id, title, kind, context }) => ({
    id,
    label: `Pin to ${title ?? context.graph.name} · ${kind === EDITOR_KIND ? 'editor' : 'graph'}`,
  }));
  return options.map(({ id, label }) => ({
    value: `pin:${id}`,
    label: options.some((other) => other.id !== id && other.label === label)
      ? `${label} (${id})`
      : label,
  }));
}

export function FollowBar({
  pane,
  store,
  leader,
}: Pick<PaneProps, 'pane' | 'store'> & { leader?: PaneNode }) {
  const flows = useWorkspace(flowPanes, shallowEqual);
  const pin = typeof pane.follow === 'object' ? pane.follow.pane : null;
  const items = [
    { value: 'active', label: 'Follow active' },
    ...pinOptions(flows),
  ];
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2">
      <div className="flex min-w-0 items-center gap-2" aria-live="polite">
        <Badge variant="outline" className="shrink-0 text-2xs">
          {pin ? 'Pinned' : pane.follow ? 'Active' : 'Not following'}
        </Badge>
        {leader && (
          <span
            className="truncate font-mono text-2xs text-info-foreground"
            title={leader.id}
          >
            {leader.id}
          </span>
        )}
      </div>
      <Select
        items={items}
        value={pin ? `pin:${pin}` : pane.follow ? 'active' : null}
        onValueChange={(value) => {
          if (value)
            store.run(
              'workspace.follow',
              value === 'active'
                ? { id: pane.id }
                : { id: pane.id, leader: value.slice(4) }
            );
        }}
      >
        <SelectTrigger
          size="sm"
          aria-label="Follow a flow process"
          className="h-auto w-auto min-w-0 max-w-full py-1 text-xs"
        >
          <SelectValue
            className="min-w-0 overflow-visible leading-snug whitespace-normal [overflow-wrap:anywhere]"
            placeholder="Choose process"
          />
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {items.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}
