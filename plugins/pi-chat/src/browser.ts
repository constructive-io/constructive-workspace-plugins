import { createCatalog } from './catalog.ts';
import { emptyChat, type ChatState, type PiChatSession } from './model.ts';

export function createBrowserPiChatSession(url: string): PiChatSession {
  let snapshot = emptyChat;
  let source: EventSource | undefined;
  const listeners = new Set<() => void>();
  function publish(state: ChatState) {
    snapshot = state;
    listeners.forEach((listener) => listener());
  }
  async function action(body: Record<string, unknown>) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`Pi session request failed (HTTP ${response.status}).`);
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      if (!source) {
        source = new EventSource(url);
        source.onmessage = ({ data }) => {
          publish(JSON.parse(data) as ChatState);
        };
        source.onerror = () =>
          publish({
            ...snapshot,
            error: 'Pi connection interrupted. Reconnecting…',
          });
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          source?.close();
          source = undefined;
        }
      };
    },
    send: (text) => action({ action: 'send', text }),
    stop: () => action({ action: 'stop' }),
    steer: (id) => action({ action: 'steer', id }),
    remove: (id) => action({ action: 'remove', id }),
    approve: (id, approved) => action({ action: 'approve', id, approved }),
    setModel: (id) => action({ action: 'model', id }),
    setThinking: (id) => action({ action: 'thinking', id }),
  };
}

export const createBrowserPiChat = (base: string) =>
  createCatalog('live', (id) =>
    createBrowserPiChatSession(`${base}/${encodeURIComponent(id)}`)
  );
