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
import {
  RiAddLine,
  RiCloudLine,
  RiComputerLine,
  RiRefreshLine,
  RiServerLine,
} from '@remixicon/react';
import { useSyncExternalStore } from 'react';

import type { PiPlacement } from './continuity.ts';
import {
  noSnapshot,
  noSubscription,
  PaneBody,
  PaneError,
  usePaneAction,
} from './continuity-ui.tsx';

const icons = {
  local: RiComputerLine,
  machine: RiServerLine,
  cloud: RiCloudLine,
};

const labels = { local: 'Local', machine: 'Paired machine', cloud: 'Cloud' };
const statuses = {
  available: 'Available',
  offline: 'Offline',
  unavailable: 'Unavailable',
};

const messages = {
  loading: 'Looking for connected machines…',
  'signed-out': 'Sign in to see your paired machines.',
  ready: '',
  error: 'Could not load your machines. Refresh to try again.',
};

function placementKey(placement: PiPlacement) {
  return placement.kind === 'machine'
    ? `machine:${placement.id}`
    : placement.kind;
}

export default function MachinesPane({ store }: PaneProps) {
  const service = store.services.piChatMachines;
  const snapshot = useSyncExternalStore(
    service?.subscribe ?? noSubscription,
    service?.getSnapshot ?? noSnapshot,
    noSnapshot
  );
  const { pending, error, run } = usePaneAction();

  return (
    <PaneBody>
      <Card className="gap-3 py-4">
        <CardHeader className="gap-1 px-4">
          <CardTitle className="text-sm">Execution targets</CardTitle>
          <CardDescription>
            Choose a machine when you start a new conversation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4">
          {!service || !snapshot ? (
            <p className="text-sm text-muted-foreground">
              This workspace doesn’t provide machine placement.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {snapshot.targets.map(({ placement, label, status }) => {
                  const Icon = icons[placement.kind];
                  return (
                    <li
                      key={placementKey(placement)}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                        <Icon aria-hidden className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium">
                          {label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {labels[placement.kind]}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="gap-1.5 border-transparent bg-muted text-xs font-normal text-muted-foreground"
                      >
                        <span
                          aria-hidden
                          className={`size-1.5 rounded-full ${status === 'available' ? 'bg-primary' : 'bg-muted-foreground/50'}`}
                        />
                        {statuses[status]}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`New chat on ${label}`}
                        disabled={pending || status !== 'available'}
                        onClick={() =>
                          void run(async () => {
                            const session =
                              await service.createSession(placement);
                            await store.run('pi-chat.select', {
                              session: session.id,
                              focus: true,
                            });
                          }, 'Could not start a conversation on this machine.')
                        }
                      >
                        <RiAddLine aria-hidden />
                        New chat
                      </Button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p role="status" className="text-xs text-muted-foreground">
                  {messages[snapshot.status] ||
                    (!snapshot.targets.some(
                      ({ placement }) => placement.kind === 'machine'
                    )
                      ? 'No paired machines'
                      : '')}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={
                    pending ||
                    snapshot.status === 'loading' ||
                    snapshot.status === 'signed-out'
                  }
                  onClick={() =>
                    void run(
                      () => service.refresh(),
                      'Could not refresh machines.'
                    )
                  }
                >
                  <RiRefreshLine aria-hidden />
                  Refresh
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      {error && <PaneError>{error}</PaneError>}
    </PaneBody>
  );
}
