import type { PiChatService, PiChatSession, PiChatSummary } from './model.ts';

export function createCatalog(
  mode: PiChatService['mode'],
  factory: (id: string) => PiChatSession
): PiChatService {
  let summaries: PiChatSummary[] = [];
  let draft: PiChatSummary | undefined;
  const sessions = new Map<string, PiChatSession>();
  const listeners = new Set<() => void>();
  const publish = () => listeners.forEach((listener) => listener());
  return {
    mode,
    getSession(id) {
      let session = sessions.get(id);
      if (!session) {
        const created = factory(id);
        let titled = false;
        session = {
          ...created,
          async send(text) {
            await created.send(text);
            if (titled || !text.trim()) return;
            titled = true;
            if (draft?.id === id) draft = undefined;
            summaries = [
              { id, title: text.trim().replace(/\s+/g, ' ').slice(0, 60) },
              ...summaries,
            ];
            publish();
          },
        };
        sessions.set(id, session);
      }
      return session;
    },
    listSessions: () => summaries,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    createSession() {
      return (draft ??= { id: crypto.randomUUID(), title: 'Untitled chat' });
    },
  };
}
