import {
  allPanes,
  API_VERSION,
  arg,
  defineCommand,
  defineExtension,
  definePane,
  fixed,
  flex,
  openPane,
  pane,
  updatePane,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { Bot } from 'lucide-react';
import { lazy } from 'react';

import type { AssistantService } from './runtime.ts';

export {
  AssistantPanel,
  type AssistantPanelProps,
} from './assistant-pane.tsx';

export {
  CONFIRMATION_DECISION_SCHEMA,
  hasBulkParams,
  isBulkActionDescriptor,
  requiresConfirmation,
  wrapPluginToolsForAssistant,
  type ConfirmationDecision,
  type PendingConfirmationRequest,
  type WrapPluginToolsOptions,
} from './confirmation.ts';

export {
  buildAssistantContextSummary,
  buildAssistantSystemPrompt,
  resolveConstructiveSession,
  type AssistantActivePaneInfo,
  type AssistantCardInfo,
  type AssistantContextSummary,
  type AssistantSessionInfo,
  type BuildAssistantContextSummaryInput,
} from './context.ts';

export {
  createAssistantService,
  createLocalAssistantStreamFn,
  DEFAULT_ASSISTANT_MODEL,
  type AssistantService,
  type CreateAssistantServiceOptions,
} from './runtime.ts';

export type AssistantPaneContext = {
  collapsed?: boolean;
  queuedPrompt?: string;
};

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    assistant?: AssistantService;
  }
}

const COLLAPSED_WIDTH = 44;

function setAssistantCollapsed(
  store: WorkspaceStore,
  collapsed: boolean,
  id?: string
) {
  store.update(
    (state) => {
      const targets = allPanes(state).filter(
        (node) => node.kind === 'assistant.panel' && (!id || node.id === id)
      );
      if (targets.length === 0) return state;
      return targets.reduce(
        (updated, node) =>
          updatePane<AssistantPaneContext>(updated, node.id, (current) => ({
            ...current,
            size: collapsed ? fixed(COLLAPSED_WIDTH) : flex(2),
            context: { ...current.context, collapsed },
          })),
        state
      );
    },
    { history: false }
  );
}

const openAssistant = defineCommand({
  title: 'Open Assistant',
  history: false,
  run(store) {
    const existing = allPanes(store.getState()).find(
      (node) => node.kind === 'assistant.panel'
    );
    if (existing) {
      setAssistantCollapsed(store, false, existing.id);
      store.run('workspace.focus', { id: existing.id });
      return;
    }
    openPane(store, 'assistant.panel', {
      context: { collapsed: false },
    });
  },
});

const toggleAssistant = defineCommand({
  title: 'Toggle Assistant panel',
  history: false,
  args: {
    id: arg.string().optional().describe('Assistant pane id'),
  },
  run(store, { id }) {
    const existing = allPanes(store.getState()).find(
      (node) => node.kind === 'assistant.panel' && (!id || node.id === id)
    );
    if (!existing) {
      openPane(store, 'assistant.panel', {
        context: { collapsed: false },
      });
      return;
    }
    const currentlyCollapsed = Boolean(
      (existing.context as AssistantPaneContext).collapsed
    );
    setAssistantCollapsed(store, !currentlyCollapsed, existing.id);
  },
});

const collapseAssistant = defineCommand({
  title: 'Collapse Assistant panel',
  history: false,
  args: {
    id: arg.string().optional().describe('Assistant pane id'),
  },
  run(store, { id }) {
    setAssistantCollapsed(store, true, id);
  },
});

const expandAssistant = defineCommand({
  title: 'Expand Assistant panel',
  history: false,
  args: {
    id: arg.string().optional().describe('Assistant pane id'),
  },
  run(store, { id }) {
    setAssistantCollapsed(store, false, id);
  },
});

const promptAssistant = defineCommand({
  title: 'Send prompt to Assistant',
  history: false,
  args: {
    text: arg.string().describe('Prompt text to send to the assistant'),
  },
  run(store, { text }) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const existing = allPanes(store.getState()).find(
      (node) => node.kind === 'assistant.panel'
    );
    if (!existing) {
      openPane(store, 'assistant.panel', {
        context: { collapsed: false, queuedPrompt: trimmed },
      });
      return;
    }
    store.update(
      (state) =>
        updatePane<AssistantPaneContext>(state, existing.id, (current) => ({
          ...current,
          size: flex(2),
          context: {
            ...current.context,
            collapsed: false,
            queuedPrompt: trimmed,
          },
        })),
      { history: false }
    );
  },
});

const clearQueuedPrompt = defineCommand({
  title: 'Clear queued Assistant prompt',
  history: false,
  internal: true,
  args: {
    id: arg.string().describe('Assistant pane id'),
  },
  run(store, { id }) {
    store.update(
      (state) =>
        updatePane<AssistantPaneContext>(state, id, (current) => {
          const { queuedPrompt: _removed, ...rest } = current.context;
          return { ...current, context: rest };
        }),
      { history: false }
    );
  },
});

export default defineExtension({
  id: 'assistant',
  apiVersion: API_VERSION,
  panes: {
    panel: definePane<AssistantPaneContext>({
      title: 'Assistant',
      description:
        'Collapsible workspace chat panel powered by agentic-kit and live page context',
      icon: Bot,
      initialContext: { collapsed: false },
      single: true,
      frame: 'none',
      targetable: false,
      Visual: lazy(() => import('./assistant-pane.tsx')),
    }),
  },
  commands: {
    open: openAssistant,
    toggle: toggleAssistant,
    collapse: collapseAssistant,
    expand: expandAssistant,
    prompt: promptAssistant,
    'clear-prompt': clearQueuedPrompt,
  },
  keys: [{ key: 'mod+shift+a', command: 'assistant.toggle' }],
  layouts: {
    workspace: {
      title: 'Assistant',
      build: () =>
        pane('assistant.panel', {
          id: 'assistant-panel',
          context: { collapsed: false },
        }),
    },
  },
});
