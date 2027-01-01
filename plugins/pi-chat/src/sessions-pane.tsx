import { Button } from '@constructive-io/ui/button';
import { findPane, type PaneProps } from '@constructive-workspace/core';
import { RiAddLine, RiChat3Line } from '@remixicon/react';
import { useSyncExternalStore } from 'react';

import type { PiChatSummary } from './model.ts';
import type { PiChatContext } from './pane.tsx';

const none: PiChatSummary[] = [];
const empty = () => none;
const noop = () => () => {};

export default function SessionsPane({ store }: PaneProps) {
  const service = store.services.piChat;
  const sessions = useSyncExternalStore(
    service?.subscribe ?? noop,
    service?.listSessions ?? empty,
    empty
  );
  const active = useSyncExternalStore(
    store.subscribe,
    () =>
      (
        findPane(store.getState(), 'pi-chat-transcript')?.context as
          PiChatContext | undefined
      )?.sessionId
  );
  function select(id: string) {
    void store.run('pi-chat.select', { session: id });
  }
  return (
    <nav
      aria-label="Pi sessions"
      className="@container min-h-0 min-w-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto p-[clamp(0.25rem,10%,0.75rem)]"
    >
      <Button
        size="sm"
        variant="outline"
        className="w-full min-w-0 justify-start @max-[5rem]:justify-center @max-[5rem]:px-1"
        title="New chat"
        disabled={!service}
        onClick={() => {
          if (service) select(service.createSession().id);
        }}
      >
        <RiAddLine aria-hidden className="shrink-0" />
        <span className="min-w-0 truncate @max-[5rem]:sr-only">New chat</span>
      </Button>
      <div>
        <p className="mb-1 break-words px-1 text-xs text-muted-foreground">
          {sessions.length ? 'Recent sessions' : 'No conversations yet'}
        </p>
        {sessions.map(({ id, title }) => (
          <Button
            key={id}
            size="sm"
            variant={active === id ? 'secondary' : 'ghost'}
            aria-current={active === id ? 'true' : undefined}
            className="w-full min-w-0 justify-start @max-[5rem]:px-1"
            onClick={() => select(id)}
          >
            <RiChat3Line aria-hidden className="shrink-0" />{' '}
            <span className="min-w-0 truncate">{title}</span>
          </Button>
        ))}
      </div>
    </nav>
  );
}
