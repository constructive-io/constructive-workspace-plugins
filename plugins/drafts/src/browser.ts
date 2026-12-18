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
  const documents = createDraftsStore({ storage });
  return {
    documents,
    agent: createDraftsAgent(() =>
      createBrowserPiChatSession(`${endpoint}/${crypto.randomUUID()}`)
    ),
    persistent: Boolean(storage),
  };
}
