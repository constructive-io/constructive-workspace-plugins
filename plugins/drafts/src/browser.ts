import { createBrowserPiChatSession } from '@constructive-workspace/plugin-pi-chat/browser';

import { createDraftsAgent } from './agent.ts';
import { createDraftsStore } from './store.ts';
export { createDraftsAgent } from './agent.ts';
export { createDraftsStore } from './store.ts';

export function createBrowserDrafts(endpoint = '/__drafts') {
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    /* Host may deny storage. */
  }
  const locks = globalThis.navigator?.locks;
  const store = createDraftsStore({
    storage,
    withWriteLock: locks
      ? (write) => locks.request('constructive.drafts.v1', write)
      : async () => {
          throw new Error(
            'Safe browser storage is unavailable. Export a backup before leaving.'
          );
        },
  });
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (store.getSnapshot().saving) event.preventDefault();
  };
  window.addEventListener('beforeunload', beforeUnload);
  const documents = {
    ...store,
    dispose() {
      window.removeEventListener('beforeunload', beforeUnload);
      store.dispose();
    },
  };
  return {
    documents,
    agent: createDraftsAgent(() =>
      createBrowserPiChatSession(`${endpoint}/${crypto.randomUUID()}`)
    ),
    persistent: Boolean(storage && locks),
  };
}
