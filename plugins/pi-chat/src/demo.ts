import { createCatalog } from './catalog.ts';
import {
  emptyChat,
  type ChatSettings,
  type Part,
  type Prompt,
} from './model.ts';
import { createSession } from './session.ts';

function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export function createDemoSession(step = 260) {
  let settings: ChatSettings = {
    model: 'demo-fast',
    models: [
      { value: 'demo-fast', label: 'Demo Fast' },
      { value: 'demo-thorough', label: 'Demo Thorough' },
    ],
    thinking: 'medium',
    thinkingLevels: ['off', 'medium'],
  };
  let steers: Prompt[] = [];
  let decision: ((approved: boolean) => void) | undefined;
  const { session, emit } = createSession(
    {
      async prompt(prompt, signal) {
        steers = [];
        const id = `pi-${prompt.id}`;
        const toolId = `tool-${prompt.id}`;
        const thinking: Part = {
          type: 'thinking',
          text: 'Inspect the sample README first so the recommendation reflects the project.',
        };
        const interval = settings.model === 'demo-thorough' ? step * 2 : step;
        const assistant = (parts: Part[], streaming = true) =>
          emit({
            type: 'message',
            message: {
              id,
              role: 'assistant',
              parts:
                settings.thinking === 'off'
                  ? parts.filter((part) => part.type !== 'thinking')
                  : parts,
              streaming,
            },
          });
        emit({ type: 'message', message: { ...prompt, role: 'user' } });
        await delay(interval, signal);
        assistant([thinking]);
        await delay(interval, signal);
        const intro: Part = {
          type: 'text',
          text: 'I’ll start by checking the project notes.',
        };
        assistant([thinking, intro]);
        await delay(interval, signal);
        const input = 'README.md';
        emit({
          type: 'tool',
          tool: {
            id: toolId,
            name: 'read',
            status: 'running',
            input,
            approval: { title: 'Allow Pi to read this file?', detail: input },
          },
        });
        assistant([thinking, intro, { type: 'tool', id: toolId }]);
        const approved = await new Promise<boolean>((resolve) => {
          decision = resolve;
        });
        decision = undefined;
        signal.throwIfAborted();
        await delay(interval, signal);
        emit({
          type: 'tool',
          tool: {
            id: toolId,
            name: 'read',
            status: approved ? 'done' : 'denied',
            input,
            output: approved
              ? '# Workspace starter\n\nRun pnpm dev to open the workspace.'
              : 'You declined the read request.',
          },
        });
        const text = approved
          ? 'The README describes a **Workspace starter**. Run `pnpm dev` to open it.'
          : 'I skipped the file. You can still describe the project here.';
        assistant([
          thinking,
          intro,
          { type: 'tool', id: toolId },
          { type: 'text', text: text.slice(0, 29) },
        ]);
        await delay(interval, signal);
        assistant(
          [
            thinking,
            intro,
            { type: 'tool', id: toolId },
            { type: 'text', text },
          ],
          false
        );
        for (const steer of steers) {
          emit({
            type: 'message',
            message: { ...steer, role: 'user', steered: true },
          });
          emit({
            type: 'message',
            message: {
              id: `pi-${steer.id}`,
              role: 'assistant',
              streaming: false,
              parts: [
                {
                  type: 'text',
                  text: 'I’ve incorporated your follow-up into this turn.',
                },
              ],
            },
          });
        }
      },
      async steer(prompt) {
        steers.push(prompt);
        return true;
      },
      async stop() {
        decision?.(false);
      },
      async approve(_id, approved) {
        decision?.(approved);
      },
    },
    { ...emptyChat, settings }
  );
  function update(patch: Partial<ChatSettings>) {
    if (session.getSnapshot().status !== 'idle') return;
    settings = { ...settings, ...patch };
    emit({ type: 'settings', settings });
  }
  return {
    ...session,
    async setModel(model: string) {
      if (settings.models.some(({ value }) => value === model))
        update({ model });
    },
    async setThinking(thinking: string) {
      if (settings.thinkingLevels.includes(thinking)) update({ thinking });
    },
  };
}

export const createDemoPiChat = () =>
  createCatalog('demo', () => createDemoSession());
