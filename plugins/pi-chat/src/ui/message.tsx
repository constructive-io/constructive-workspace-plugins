import { RiSparkling2Line } from '@remixicon/react';

import type { Message, Tool } from '../model.ts';
import { StreamingMarkdown } from './markdown.tsx';
import { ThinkingBlock } from './thinking.tsx';
import { ToolCard } from './tool.tsx';

export function UserMessage({
  message,
}: {
  message: Extract<Message, { role: 'user' }>;
}) {
  return (
    <article
      aria-label={message.steered ? 'Your steering message' : 'Your message'}
      className="ml-auto max-w-[90%] space-y-1"
    >
      {message.steered && (
        <p className="text-right text-xs font-medium text-muted-foreground">
          Steering
        </p>
      )}
      <p className="whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-muted px-4 py-3 text-sm leading-relaxed">
        {message.text}
      </p>
    </article>
  );
}

export function AssistantMessage({
  message,
  tools,
  onDecision,
}: {
  message: Extract<Message, { role: 'assistant' }>;
  tools: ReadonlyMap<string, Tool>;
  onDecision(id: string, approved: boolean): Promise<void>;
}) {
  if (!message.parts.length) return null;
  return (
    <article aria-label="Pi message" className="flex items-start gap-3">
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-info-foreground">
        <RiSparkling2Line size={17} aria-hidden />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex h-8 items-center gap-2 text-sm font-semibold">
          Pi{' '}
          {message.streaming && (
            <span className="text-xs font-normal text-muted-foreground">
              Working…
            </span>
          )}
        </div>
        {message.parts.map((part, i) => {
          if (part.type === 'text')
            return <StreamingMarkdown key={i} text={part.text} />;
          if (part.type === 'thinking')
            return <ThinkingBlock key={i} text={part.text} />;
          if (part.type === 'tool') {
            const tool = tools.get(part.id);
            return (
              tool && (
                <ToolCard key={tool.id} tool={tool} onDecision={onDecision} />
              )
            );
          }
        })}
      </div>
    </article>
  );
}
