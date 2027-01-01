import { Badge } from '@constructive-io/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import { useId } from 'react';

import type { ChatSettings } from '../model.ts';

function Picker({
  name,
  value,
  options,
  disabled,
  describedBy,
  onChange,
}: {
  name: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  describedBy?: string;
  onChange?: (value: string) => void;
}) {
  if (!options.length) return null;
  if (!onChange || options.length === 1)
    return (
      <span className="min-w-0 truncate px-2 text-foreground">
        {options.find((option) => option.value === value)?.label}
      </span>
    );
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        aria-label={name}
        aria-describedby={describedBy}
        size="sm"
        className="w-auto min-w-0 border-0 bg-transparent px-2 text-foreground shadow-none hover:not-data-disabled:bg-accent [&>[data-slot=select-icon]]:shrink-0"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ChatSessionSettings({
  settings,
  disabled,
  onModel,
  onThinking,
}: {
  settings: ChatSettings;
  disabled: boolean;
  onModel?: (value: string) => void;
  onThinking?: (value: string) => void;
}) {
  const hintId = useId();
  const thinking = settings.thinkingLevels.map((value) => ({
    value,
    label: value === 'off' ? 'Thinking off' : `Thinking: ${value}`,
  }));
  const context = settings.context;
  const percent =
    context?.tokens && context.contextWindow > 0
      ? (context.tokens * 100) / context.contextWindow
      : 0;
  const lockSettings =
    disabled &&
    ((onModel && settings.models.length > 1) ||
      (onThinking && thinking.length > 1));
  const lockHint = lockSettings ? 'Settings locked during turn' : undefined;
  return (
    <div className="flex min-w-0 items-center gap-1" title={lockHint}>
      <Picker
        name="Model"
        value={settings.model}
        options={settings.models}
        disabled={disabled}
        describedBy={lockHint ? hintId : undefined}
        onChange={onModel}
      />
      <Picker
        name="Thinking level"
        value={settings.thinking}
        options={thinking}
        disabled={disabled}
        describedBy={lockHint ? hintId : undefined}
        onChange={onThinking}
      />
      {lockHint && (
        <span id={hintId} className="sr-only">
          {lockHint}
        </span>
      )}
      {context?.tokens != null && percent > 0 && (
        <Badge
          variant="outline"
          title={`${context.tokens.toLocaleString()} of ${context.contextWindow.toLocaleString()} context tokens`}
        >
          {percent < 1 ? '<1' : Math.round(percent)}% context
        </Badge>
      )}
    </div>
  );
}
