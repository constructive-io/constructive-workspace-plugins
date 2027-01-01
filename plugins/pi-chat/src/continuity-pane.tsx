import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import type { PaneProps } from '@constructive-workspace/core';
import { RiChat3Line, RiRefreshLine } from '@remixicon/react';
import { useSyncExternalStore } from 'react';

import {
  noSnapshot,
  noSubscription,
  PaneBody,
  PaneError,
  usePaneAction,
} from './continuity-ui.tsx';
import type { PiChatSummary } from './model.ts';

const emptySessions: PiChatSummary[] = [];
const noSessions = () => emptySessions;
const sources = {
  local: 'This device',
  synced: 'Synced',
  remote: 'Other device',
};

const syncMessages = {
  'signed-out': 'Sign in to sync conversations across devices.',
  ready: 'Your conversations can be synced across devices.',
  syncing: 'Syncing conversations…',
  error: 'Sync couldn’t finish. Try again.',
};

export default function ContinuityPane({ store }: PaneProps) {
  const chat = store.services.piChat;
  const sync = store.services.piChatSync;
  const sessions = useSyncExternalStore(
    chat?.subscribe ?? noSubscription,
    chat?.listSessions ?? noSessions,
    noSessions
  );
  const snapshot = useSyncExternalStore(
    sync?.subscribe ?? noSubscription,
    sync?.getSnapshot ?? noSnapshot,
    noSnapshot
  );
  const { pending, error, run } = usePaneAction();

  return (
    <PaneBody>
      <Card className="gap-3 py-4">
        <CardHeader className="gap-1 px-4">
          <CardTitle className="text-sm">Device sync</CardTitle>
          <CardDescription role="status">
            {snapshot
              ? syncMessages[snapshot.status]
              : 'This workspace doesn’t provide cross-device sync.'}
          </CardDescription>
        </CardHeader>
        {sync && snapshot && (
          <CardContent className="flex flex-wrap items-center justify-between gap-2 px-4">
            <p className="text-xs text-muted-foreground">
              {snapshot.lastSyncedAt !== undefined &&
                `Last synced ${new Date(snapshot.lastSyncedAt).toLocaleString()}`}
            </p>
            <Button
              size="sm"
              disabled={
                pending ||
                snapshot.status === 'signed-out' ||
                snapshot.status === 'syncing'
              }
              onClick={() =>
                void run(() => sync.syncNow(), 'Could not sync conversations.')
              }
            >
              <RiRefreshLine aria-hidden />
              Sync now
            </Button>
          </CardContent>
        )}
      </Card>
      {error && <PaneError>{error}</PaneError>}
      <Card className="gap-3 py-4">
        <CardHeader className="gap-1 px-4">
          <CardTitle className="text-sm">Recent conversations</CardTitle>
          <CardDescription>Pick up where you left off.</CardDescription>
        </CardHeader>
        <CardContent className="px-4">
          {sessions.length ? (
            <ul className="divide-y divide-border">
              {sessions.map(({ id, title, source = 'local' }) => (
                <li key={id} className="py-1 first:pt-0 last:pb-0">
                  <Button
                    variant="ghost"
                    aria-label={`Resume ${title}`}
                    className="h-auto w-full min-w-0 justify-start gap-2 px-2 py-2 text-left"
                    onClick={() =>
                      void store.run('pi-chat.select', {
                        session: id,
                        focus: true,
                      })
                    }
                  >
                    <RiChat3Line
                      aria-hidden
                      className="shrink-0 text-muted-foreground"
                    />
                    <span className="min-w-0 flex-1 truncate" title={title}>
                      {title}
                    </span>
                    <Badge
                      variant="outline"
                      className="border-transparent bg-muted text-xs font-normal text-muted-foreground"
                    >
                      {sources[source]}
                    </Badge>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No conversations yet.
            </p>
          )}
        </CardContent>
      </Card>
    </PaneBody>
  );
}
