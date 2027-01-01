import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import {
  RiArrowRightUpLine,
  RiErrorWarningLine,
  RiSparkling2Line,
} from '@remixicon/react';
import { motion, useReducedMotion } from 'motion/react';
import { type SetStateAction, useState, useSyncExternalStore } from 'react';

import type { PiChatService, PiChatSession } from './model.ts';
import { ChatComposer } from './ui/composer.tsx';
import { QueuedPrompts } from './ui/queue.tsx';
import { ChatSessionSettings } from './ui/settings.tsx';
import { ChatTranscript } from './ui/transcript.tsx';

export type PiChatContext = { sessionId?: string };
const suggestions = [
  {
    title: 'Explore the workspace',
    prompt: 'Use the read tool to open README.md, then summarize it.',
  },
  {
    title: 'Review a change',
    prompt: 'Read README.md and edit it to add a short Quick start section.',
  },
  {
    title: 'Run a check',
    prompt: 'Use bash to run wc -l README.md and explain the result.',
  },
];

function Welcome({ onSend }: { onSend(text: string): void }) {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="my-auto space-y-6 py-7"
    >
      <div className="space-y-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-accent text-info-foreground">
          <RiSparkling2Line size={23} aria-hidden />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            Pi Harness
          </p>
          <h2 className="text-2xl font-semibold tracking-tight">
            What are we working on?
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          Explore a workspace, plan a change, or ask Pi to run a check. You
          decide which tools can run.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {suggestions.map(({ title, prompt }) => (
          <Button
            key={title}
            size="sm"
            variant="outline"
            onClick={() => onSend(prompt)}
          >
            {title}
            <RiArrowRightUpLine aria-hidden />
          </Button>
        ))}
      </div>
    </motion.div>
  );
}

function Conversation({
  session,
  mode,
  draft,
  setDraft,
}: {
  session: PiChatSession;
  mode: PiChatService['mode'];
  draft: string;
  setDraft(update: SetStateAction<string>): void;
}) {
  const state = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot
  );
  const [actionError, setActionError] = useState<string | null>(null);
  async function perform(action: () => Promise<void>) {
    setActionError(null);
    try {
      await action();
      return true;
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Pi could not complete that action.'
      );
      return false;
    }
  }
  const send = (input: string) => perform(() => session.send(input));
  const error = actionError ?? state.error;
  const previous = state.messages.findLast(
    (message) => message.role === 'user'
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ChatTranscript
        state={state}
        onDecision={async (id, approved) => {
          await perform(() => session.approve(id, approved));
        }}
      >
        <Welcome
          onSend={(text) => {
            void send(text);
          }}
        />
      </ChatTranscript>
      <div className="mx-auto w-full max-w-3xl shrink-0 space-y-2 px-4 pb-4 sm:px-7 sm:pb-5">
        {error && (
          <Alert variant="destructive">
            <RiErrorWarningLine aria-hidden />
            <AlertDescription>
              <span>{error}</span>
              {!actionError && previous?.role === 'user' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void send(previous.text)}
                >
                  Retry
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        <QueuedPrompts
          queue={state.queue}
          canSteer={state.status === 'running'}
          onSteer={(id) => {
            void perform(() => session.steer(id));
          }}
          onRemove={(id) => {
            void perform(() => session.remove(id));
          }}
        />
        <ChatComposer
          draftState={[draft, setDraft]}
          status={state.status}
          onSend={send}
          onStop={() => void perform(() => session.stop())}
          controls={
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">
                {mode === 'live' ? 'Pi · Live' : 'Pi · Demo'}
              </Badge>
              {state.settings ? (
                <ChatSessionSettings
                  settings={state.settings}
                  disabled={state.status !== 'idle'}
                  onModel={
                    session.setModel &&
                    ((value) => {
                      void perform(() => session.setModel!(value));
                    })
                  }
                  onThinking={
                    session.setThinking &&
                    ((value) => {
                      void perform(() => session.setThinking!(value));
                    })
                  }
                />
              ) : (
                <span className="hidden truncate sm:block">
                  Enter to send · Shift+Enter for a new line
                </span>
              )}
            </div>
          }
        />
      </div>
    </div>
  );
}

const noSubscription = () => () => {};

export default function PiChatPane({ pane, store }: PaneProps<PiChatContext>) {
  const [drafts, setDrafts] = useState(() => new Map<string, string>());
  const service = store.services.piChat;
  const mode = useSyncExternalStore(
    service?.subscribe ?? noSubscription,
    () => service?.mode
  );
  if (!service || !mode)
    return (
      <p className="m-auto px-5 text-sm text-muted-foreground">
        Connect a Pi chat service to start a conversation.
      </p>
    );
  const id = pane.context.sessionId ?? pane.id;
  const draftKey = `${mode}:${id}`;
  return (
    <Conversation
      key={draftKey}
      session={service.getSession(id)}
      mode={mode}
      draft={drafts.get(draftKey) ?? ''}
      setDraft={(update) => {
        setDrafts((current) => {
          const previous = current.get(draftKey) ?? '';
          const draft =
            typeof update === 'function' ? update(previous) : update;
          if (draft === previous) return current;
          const next = new Map(current);
          if (draft) next.set(draftKey, draft);
          else next.delete(draftKey);
          return next;
        });
      }}
    />
  );
}
