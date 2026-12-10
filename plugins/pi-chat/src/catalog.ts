import type { PiChatService, PiChatSession, PiChatSummary } from './model.ts';

export function createCatalog(
  mode: PiChatService['mode'],
  factory: (id: string) => PiChatSession
): PiChatService {
  let summaries: PiChatSummary[] = [{ id: 'welcome', title: 'Welcome chat' }];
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
            summaries = summaries.map((summary) =>
              summary.id === id
                ? {
                    ...summary,
                    title: text.trim().replace(/\s+/g, ' ').slice(0, 60),
                  }
                : summary
            );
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
      const summary = { id: crypto.randomUUID(), title: 'New chat' };
      summaries = [summary, ...summaries];
      publish();
      return summary;
    },
  };
}
