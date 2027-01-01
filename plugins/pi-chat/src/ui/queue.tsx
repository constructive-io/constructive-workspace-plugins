import { Button } from '@constructive-io/ui/button';
import { RiCloseLine, RiCornerUpRightLine } from '@remixicon/react';

import type { Prompt } from '../model.ts';

export function QueuedPrompts({
  queue,
  canSteer,
  onSteer,
  onRemove,
}: {
  queue: Prompt[];
  canSteer: boolean;
  onSteer(id: string): void;
  onRemove(id: string): void;
}) {
  if (!queue.length) return null;
  return (
    <div className="space-y-1 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
      <p className="text-xs font-semibold text-muted-foreground">
        Queued prompts
      </p>
      <ul className="max-h-32 overflow-auto">
        {queue.map((prompt) => (
          <li key={prompt.id} className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate">{prompt.text}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canSteer}
              onClick={() => onSteer(prompt.id)}
            >
              <RiCornerUpRightLine aria-hidden /> Steer
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Remove queued prompt: ${prompt.text}`}
              onClick={() => onRemove(prompt.id)}
            >
              <RiCloseLine aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
