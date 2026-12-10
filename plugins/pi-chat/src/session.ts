import {
  emptyChat,
  reduceChat,
  type ChatEvent,
  type ChatState,
  type PiChatSession,
  type Prompt,
} from './model.ts';

export function createSession(
  driver: {
    prompt(prompt: Prompt, signal: AbortSignal): Promise<void>;
    steer(prompt: Prompt): Promise<boolean>;
    stop(): Promise<void>;
    approve(toolId: string, approved: boolean): Promise<void>;
  },
  initial: ChatState = emptyChat
) {
  let snapshot = initial;
  let active: AbortController | undefined;
  let stopping: Promise<void> | undefined;
  let sequence = 0;
  let closed = false;
  let steering = false;
  let advance: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const emit = (event: ChatEvent) => {
    snapshot = reduceChat(snapshot, event);
    listeners.forEach((listener) => listener());
  };

  async function run(prompt: Prompt) {
    const controller = new AbortController();
    active = controller;
    emit({ type: 'run', status: 'running' });
    let error: string | undefined;
    try {
      await driver.prompt(prompt, controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted)
        error =
          cause instanceof Error
            ? cause.message
            : 'Pi could not finish the turn.';
    } finally {
      if (steering)
        await new Promise<void>((resolve) => {
          advance = resolve;
        });
      await stopping?.catch(() => undefined);
      active = undefined;
      emit({ type: 'run', status: 'idle', error });
      const next = snapshot.queue[0];
      if (!closed && !error && next) {
        emit({ type: 'dequeued', id: next.id });
        void run(next);
      }
    }
  }

  const session: PiChatSession = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async send(text) {
      text = text.trim();
      if (!text || closed) return;
      const prompt = { id: `prompt-${++sequence}`, text };
      if (active) emit({ type: 'queued', prompt });
      else void run(prompt);
    },
    async stop() {
      if (!active || active.signal.aborted) return;
      active.abort();
      emit({ type: 'run', status: 'stopping' });
      stopping = driver.stop();
      try {
        await stopping;
      } finally {
        stopping = undefined;
      }
    },
    async steer(id) {
      const prompt = snapshot.queue.find((item) => item.id === id);
      if (!prompt || !active || active.signal.aborted || steering) return;
      steering = true;
      try {
        if (await driver.steer(prompt)) emit({ type: 'dequeued', id });
      } finally {
        steering = false;
        advance?.();
        advance = undefined;
      }
    },
    async remove(id) {
      if (!steering) emit({ type: 'dequeued', id });
    },
    async approve(id, approved) {
      if (snapshot.tools.some((tool) => tool.id === id && tool.approval))
        await driver.approve(id, approved);
    },
  };
  return {
    session,
    emit,
    async close() {
      closed = true;
      await session.stop();
      listeners.clear();
    },
  };
}
