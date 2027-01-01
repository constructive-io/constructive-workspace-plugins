import { Button } from '@constructive-io/ui/button';
import { RiArrowDownLine } from '@remixicon/react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';

import type { ChatState } from '../model.ts';
import { AssistantMessage, UserMessage } from './message.tsx';

export function ChatTranscript({
  state,
  children,
  onDecision,
}: {
  state: ChatState;
  children?: ReactNode;
  onDecision(id: string, approved: boolean): Promise<void>;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const [atLatest, setAtLatest] = useState(true);
  function scrollToLatest() {
    const el = surface.current;
    if (el) el.scrollTop = el.scrollHeight;
  }
  useLayoutEffect(() => {
    if (pinned.current) scrollToLatest();
  }, [state]);
  useLayoutEffect(() => {
    if (!content.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (pinned.current) scrollToLatest();
    });
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);
  const tools = new Map(state.tools.map((tool) => [tool.id, tool]));

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={surface}
        className="h-full overflow-y-auto overscroll-contain"
        onScroll={(event) => {
          const el = event.currentTarget;
          pinned.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 40;
          setAtLatest(pinned.current);
        }}
      >
        <div
          ref={content}
          role="log"
          aria-label="Conversation"
          aria-live="off"
          className="mx-auto flex min-h-full max-w-3xl flex-col gap-6 px-4 py-5 sm:px-7"
        >
          {!state.messages.length && children}
          {state.messages.map((message) =>
            message.role === 'user' ? (
              <UserMessage key={message.id} message={message} />
            ) : (
              <AssistantMessage
                key={message.id}
                message={message}
                tools={tools}
                onDecision={onDecision}
              />
            )
          )}
        </div>
      </div>
      {!atLatest && (
        <Button
          variant="outline"
          size="sm"
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full shadow-sm"
          onClick={() => {
            pinned.current = true;
            scrollToLatest();
            setAtLatest(true);
          }}
        >
          <RiArrowDownLine aria-hidden /> Latest
        </Button>
      )}
    </div>
  );
}
