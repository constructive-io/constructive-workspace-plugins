import { useSyncExternalStore } from 'react';

import type { WorkspaceStore } from '@constructive-workspace/core';

import type { Constructive, ConstructiveSnapshot } from './client.ts';
import { constructiveOf } from './commands.ts';

// The APIs and sessions of a store's Constructive client, kept current.
export function useConstructive(
  store: WorkspaceStore
): ConstructiveSnapshot & { client: Constructive } {
  const client = constructiveOf(store);
  const snapshot = useSyncExternalStore(
    client.subscribe,
    client.getSnapshot,
    client.getSnapshot
  );
  return { ...snapshot, client };
}
