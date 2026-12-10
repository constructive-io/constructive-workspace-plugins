import { useState } from 'react';
import type { Json } from '@constructive-workspace/core';

const display = (value: Json) =>
  typeof value === 'string' ? value : JSON.stringify(value);

export function parseInlineValue(text: string, value: Json): Json {
  if (typeof value === 'string') return text;
  if (typeof value === 'number') {
    const number = Number(text);
    if (!text.trim() || !Number.isFinite(number))
      throw new Error('Enter a finite number.');
    return number;
  }
  return JSON.parse(text) as Json;
}

export function hasInlineValueChanged(next: Json, value: Json) {
  return JSON.stringify(next) !== JSON.stringify(value);
}

export function InlineValue({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Json;
  onChange: (value: Json) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  return (
    <input
      aria-label={label}
      aria-invalid={!!error}
      title={error || label}
      value={draft ?? display(value)}
      className="h-full min-w-0 w-12 rounded bg-transparent px-0.5 text-right font-mono text-2xs text-foreground outline-none hover:bg-muted focus:bg-muted focus:ring-1 focus:ring-ring aria-invalid:text-destructive"
      onChange={(event) => {
        setDraft(event.target.value);
        setError('');
      }}
      onBlur={() => {
        if (draft === null) return;
        try {
          const next = parseInlineValue(draft, value);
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
