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
  return (
    <Select
      value={value}
      onValueChange={onChange}
      disabled={disabled || !onChange || options.length === 1}
    >
      <SelectTrigger
        aria-label={name}
        size="sm"
        className="max-w-42 border-0 bg-transparent px-2 shadow-none"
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
      {context?.tokens != null && (
        <Badge
          variant="outline"
          title={`${context.tokens.toLocaleString()} of ${context.contextWindow.toLocaleString()} context tokens`}
        >
          {Math.round((context.tokens * 100) / context.contextWindow)}% context
        </Badge>
      )}
    </div>
  );
}
