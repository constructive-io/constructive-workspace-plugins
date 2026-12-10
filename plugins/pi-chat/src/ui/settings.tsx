import { Badge } from '@constructive-io/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import type { ChatSettings } from '../model.ts';

function Picker({
  name,
  value,
  options,
  disabled,
  onChange,
}: {
  name: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  onChange?: (value: string) => void;
}) {
  if (!options.length) return null;
  if (!onChange || options.length === 1)
    return (
      <span className="px-2 text-foreground">
        {options.find((option) => option.value === value)?.label}
      </span>
    );
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        aria-label={name}
        size="sm"
        className="w-auto min-w-0 max-w-full border-0 bg-transparent px-2 text-foreground shadow-none hover:not-data-disabled:bg-accent"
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
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Picker
        name="Model"
        value={settings.model}
        options={settings.models}
        disabled={disabled}
        onChange={onModel}
      />
      <Picker
        name="Thinking level"
        value={settings.thinking}
        options={thinking}
        disabled={disabled}
        onChange={onThinking}
      />
      {lockSettings && (
        <span className="px-1 text-xs text-muted-foreground">
          Settings locked during turn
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
