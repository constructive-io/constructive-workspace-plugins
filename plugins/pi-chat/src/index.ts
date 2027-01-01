import {
  API_VERSION,
  arg,
  defineCommand,
  defineExtension,
  definePane,
  findPane,
  openPane,
  updatePane,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import type { PiChatMachinesService, PiChatSyncService } from './continuity.ts';
import type { PiChatService } from './model.ts';
import type { PiChatContext } from './pane.tsx';

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    piChat?: PiChatService;
    piChatMachines?: PiChatMachinesService;
    piChatSync?: PiChatSyncService;
  }
}

export type { PiChatContext };
export type * from './continuity.ts';
export * from './model.ts';
export { ChatComposer } from './ui/composer.tsx';
export { StreamingMarkdown } from './ui/markdown.tsx';
export { AssistantMessage, UserMessage } from './ui/message.tsx';
export { QueuedPrompts } from './ui/queue.tsx';
export { ChatSessionSettings } from './ui/settings.tsx';
export { ThinkingBlock } from './ui/thinking.tsx';
export { ToolCard } from './ui/tool.tsx';
export { ChatTranscript } from './ui/transcript.tsx';

export default defineExtension({
  id: 'pi-chat',
  apiVersion: API_VERSION,
  panes: {
    chat: definePane<PiChatContext>({
      title: 'Pi Chat',
      description: 'Chat with a Pi agent session',
      initialContext: {},
      Visual: lazy(() => import('./pane.tsx')),
    }),
    sessions: definePane({
      title: 'Pi Sessions',
      targetable: false,
      Visual: lazy(() => import('./sessions-pane.tsx')),
    }),
    machines: definePane({
      title: 'Machines',
      description: 'Choose where a new conversation runs',
      single: true,
      Visual: lazy(() => import('./machines-pane.tsx')),
    }),
    continuity: definePane({
      title: 'Session Continuity',
      description: 'Resume conversations and sync across devices',
      single: true,
      Visual: lazy(() => import('./continuity-pane.tsx')),
    }),
  },
  commands: {
    select: defineCommand({
      title: 'Open a Pi session',
      args: { session: arg.string(), focus: arg.boolean().optional() },
      run(store, { session, focus }) {
        const id = 'pi-chat-transcript';
        const state = store.getState();
        if (findPane(state, id)?.kind !== 'pi-chat.chat') {
          openPane(store, 'pi-chat.chat', {
            id,
            context: { sessionId: session },
          });
          return;
        }
        store.update((current) => {
          const next = updatePane<PiChatContext>(current, id, (node) => ({
            ...node,
            context: { sessionId: session },
          }));
          return focus ? { ...next, focus: id } : next;
        });
      },
    }),
  },
});
