import type { Json } from '@constructive-workspace/core';
import { useState } from 'react';

import { formatParameterValue, parseParameterValue } from './model.ts';

export function hasInlineValueChanged(next: Json, value: Json) {
  return JSON.stringify(next) !== JSON.stringify(value);
}

export function InlineValue({
  label,
  value,
  format,
  onChange,
}: {
  label: string;
  value: Json;
  format?: Parameters<typeof formatParameterValue>[1];
  onChange: (value: Json) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  return (
    <input
      aria-label={label}
      aria-invalid={!!error}
      title={error || label}
      value={draft ?? formatParameterValue(value, format)}
      className="h-full min-w-0 w-12 rounded bg-transparent px-0.5 text-right font-mono text-2xs text-foreground outline-none hover:bg-muted focus:bg-muted focus:ring-1 focus:ring-ring aria-invalid:text-destructive"
      onChange={(event) => {
        setDraft(event.target.value);
        setError('');
      }}
      onBlur={() => {
        if (draft === null) return;
        try {
          const next = parseParameterValue(draft, value, format);
          if (hasInlineValueChanged(next, value)) onChange(next);
          setDraft(null);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : 'Invalid value.');
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          setDraft(null);
          setError('');
        }
        event.stopPropagation();
      }}
    />
  );
}
