import { Button } from '@constructive-io/ui/button';
import { Textarea } from '@constructive-io/ui/textarea';
import type { PaneProps } from '@constructive-workspace/core';
import { initialInference } from '@constructive-workspace/plugin-inference';
import {
  ContextChip,
  ProposalBar,
  TextDiff,
} from '@constructive-workspace/text-review';
import { ArrowUp, Link2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { EmptyDraft, fingerprint, useDraft } from './shared.tsx';
import { type DraftProposal, words } from './store.ts';

type RetryTarget = Pick<
  DraftProposal,
  'baseText' | 'from' | 'to' | 'instruction'
>;

const noSubscribe = () => () => {};
export default function Agent({ pane }: PaneProps) {
  const { workspace, service, store, doc, selection, session } = useDraft(
    pane.id
  );
  const inference = workspace.services.inference;
  const connection = useSyncExternalStore(
    inference?.subscribe ?? noSubscribe,
    inference?.getSnapshot ?? (() => initialInference),
    () => initialInference
  );
  const [instruction, setInstruction] = useState('');
  const [pending, setPending] = useState(false);
  const [stream, setStream] = useState('');
  const [error, setError] = useState('');
  const [failed, setFailed] = useState<RetryTarget>();
  // Session state survives tab and layout unmounts. Keep choices per draft,
  // and ignore removed clips rather than counting stale IDs.
  const contexts = (session?.contextClips?.[doc?.id ?? ''] ?? []).filter((id) =>
    doc?.clips.some((clip) => clip.id === id)
  );
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    setError('');
    setFailed(undefined);
    setStream('');
    return () => {
      controller.current?.abort();
    };
  }, [doc?.id]);
  if (!doc) return <EmptyDraft />;
  const range =
    selection &&
    selection.fingerprint === fingerprint(doc.text) &&
    selection.from >= 0 &&
    selection.to <= doc.text.length
      ? selection
      : undefined;
  const proposal = doc.proposal;
  const stale = proposal && proposal.baseText !== doc.text;
  const wholeDraft = (target: RetryTarget) =>
    target.from === 0 && target.to === target.baseText.length;
  async function ask(text: string, prior?: RetryTarget) {
    if (!doc || pending || !text.trim()) return;
    if (!connection.configured || !service.agent) {
      workspace.run('chrome.settings', { section: 'inference.providers' });
      return;
    }
    if (prior && prior.baseText !== doc.text && !wholeDraft(prior) && !range) {
      setError('The draft changed. Select the passage again before retrying.');
      return;
    }
    // Retry the captured target, not an unrelated selection made during review.
    // A stale passage needs a new selection; a whole-draft retry uses current text.
    const target =
      prior && wholeDraft(prior)
        ? undefined
        : prior?.baseText === doc.text
          ? prior
          : range;
    const from = target?.from ?? 0;
    const to = target?.to ?? doc.text.length;
    const base = doc.text;
    const id = doc.id;
    const abort = new AbortController();
    controller.current = abort;
    setPending(true);
    setError('');
    setFailed(undefined);
    setStream('');
    try {
      const result = await service.agent.propose(
        {
          document: base,
          from,
          to,
          instruction: text,
          context: doc.clips
            .filter((c) => contexts.includes(c.id))
            .map((c) => c.text),
        },
        abort.signal,
        setStream
      );
      abort.signal.throwIfAborted();
      store.propose(
        id,
        {
          from,
          to,
          replacement: result.text,
          instruction: text,
          model: result.model,
        },
        base
      );
      setStream('');
    } catch (cause) {
      if (!abort.signal.aborted) {
        setFailed({ baseText: base, from, to, instruction: text });
        setError(
          cause instanceof Error
            ? cause.message
            : 'Could not create a suggestion. Your draft is unchanged.'
        );
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setPending(false);
      }
    }
  }
  return (
    <div
      className="drafts-partner flex h-full min-h-0 flex-col"
      data-idle={!proposal && !pending && !error}
    >
      <div className="drafts-partner-output min-h-0 flex-1 overflow-auto p-5">
        {!proposal && !pending && !error && (
          <div className="py-7">
            <div className="mb-6 text-foreground">
              <Sparkles aria-hidden className="size-5" />
            </div>
            <p className="mb-3 text-xs font-medium text-muted-foreground">
              A second pair of eyes
            </p>
            <h2 className="text-base font-medium tracking-tight">
              A fresh perspective.
            </h2>
            <p className="mt-4 text-xs leading-6 text-muted-foreground">
              Select a passage, or work on the whole draft. Every suggestion is
              yours to accept, change, or leave behind.
            </p>
          </div>
        )}
        {pending && (
          <div className="space-y-4">
            <p
              role="status"
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              <Sparkles
                aria-hidden
                className="size-3.5 animate-pulse motion-reduce:animate-none"
              />
              Writing a suggestion…
            </p>
            <p className="whitespace-pre-wrap text-sm leading-7">
              {stream || 'Your draft stays untouched.'}
            </p>
          </div>
        )}
        {proposal && !pending && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Suggested edit · {proposal.model}
              </p>
              <h3 className="text-sm font-medium">{proposal.instruction}</h3>
            </div>
            <TextDiff
              before={proposal.baseText.slice(proposal.from, proposal.to)}
              after={proposal.replacement}
            />
            {stale && (
              <p
                role="alert"
                className="rounded-lg bg-destructive/5 p-3 text-xs leading-5 text-destructive"
              >
                The draft changed while this suggestion was being written. It
                cannot overwrite your newer work.{' '}
                {wholeDraft(proposal)
                  ? 'Retry to get a suggestion for your latest draft.'
                  : 'Select the passage again and retry.'}
              </p>
            )}
            <ProposalBar
              disabled={Boolean(stale)}
              onAccept={() => {
                try {
                  store.accept(doc.id);
                  if (pane.follow)
                    workspace.run('workspace.select', {
                      id: pane.id,
                      items: [],
                    });
                  setInstruction((current) =>
                    current === proposal.instruction ? '' : current
                  );
                  setError('');
                } catch (cause) {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : 'Could not apply this edit.'
                  );
                }
              }}
              onReject={() => {
                store.reject(doc.id);
                setStream('');
              }}
              onRetry={() => {
                void ask(proposal.instruction, proposal);
              }}
            />
          </div>
        )}
      </div>
      {!proposal &&
        !pending &&
        !error &&
        inference &&
        connection.configured && (
          <div className="flex shrink-0 flex-wrap gap-1.5 px-5 py-2">
            {[
              'Make this clearer',
              'A little shorter',
              'Try another opening',
            ].map((text) => (
              <Button
                key={text}
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => setInstruction(text)}
              >
                {text}
              </Button>
            ))}
          </div>
        )}
      <div className="drafts-partner-composer min-h-0 space-y-4 overflow-y-auto p-5">
        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-destructive/5 p-3 text-xs leading-5">
            <p role="alert" className="min-w-0 flex-1 text-destructive">
              {error}
            </p>
            {failed && !pending && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0"
                onClick={() => void ask(failed.instruction, failed)}
              >
                Try again
              </Button>
            )}
          </div>
        )}
        <div className="min-w-0">
          {range ? (
            <ContextChip
              text={range.text}
              words={words(range.text)}
              onRemove={() => {
                if (pane.follow)
                  workspace.run('workspace.select', { id: pane.id, items: [] });
              }}
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Context: whole draft · {words(doc.text)} words
            </p>
          )}
        </div>
        {doc.clips.length > 0 && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer py-1">
              Include saved clips ({contexts.length})
            </summary>
            <div className="mt-2 max-h-28 space-y-2 overflow-auto">
              <p className="leading-5">
                Include several passages together. Save more with Clip in the
                selection bar.
              </p>
              {doc.clips.map((c) => (
                <label key={c.id} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={contexts.includes(c.id)}
                    onChange={(e) =>
                      workspace.run('drafts.includeClip', {
                        document: doc.id,
                        clip: c.id,
                        included: e.target.checked,
                      })
                    }
                  />
                  <span className="line-clamp-2">{c.text}</span>
                </label>
              ))}
            </div>
          </details>
        )}
        {!inference ? (
          <div className="rounded-xl bg-muted/50 p-3">
            <p className="text-xs font-medium">Write and review here.</p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Live suggestions need the local app, where your provider
              connection stays on your machine. This preview never asks for a
              key.
            </p>
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-primary">
                Run Drafts locally
              </summary>
              <p className="mt-3 leading-5 text-muted-foreground">
                In the Drafts source checkout, install dependencies and start
                the app. Provider login will then be available in Settings.
              </p>
              <pre className="mt-3 overflow-auto rounded-lg bg-background p-3 text-xs">
                {'pnpm install --frozen-lockfile\npnpm dev'}
              </pre>
              <p className="mt-2 leading-5 text-muted-foreground">
                Open Drafts on the local server address shown in your terminal.
              </p>
            </details>
          </div>
        ) : !connection.configured && !pending ? (
          <div className="rounded-xl bg-muted/50 p-3">
            <p className="mb-3 text-xs leading-5 text-muted-foreground">
              Connect an API key or subscription to ask for a suggestion.
              Writing and versioning are always available.
            </p>
            <Button
              size="sm"
              className="w-full"
              onClick={() =>
                workspace.run('chrome.settings', {
                  section: 'inference.providers',
                })
              }
            >
              <Link2 aria-hidden className="size-3.5" />
              Connect a writing partner
            </Button>
          </div>
        ) : (
          <form
            className="scroll-my-2 overflow-hidden rounded-2xl bg-muted/40 focus-within:inset-ring-2 focus-within:inset-ring-ring"
            onFocusCapture={(event) => {
              event.currentTarget.scrollIntoView({
                block: 'nearest',
                inline: 'nearest',
              });
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void ask(instruction);
            }}
          >
            <Textarea
              aria-label="Ask your writing partner"
              placeholder={
                range
                  ? 'What should change in this passage?'
                  : 'What would make this draft better?'
              }
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              className="border-0 bg-transparent shadow-none has-focus-visible:ring-0 [&>textarea]:min-h-20 [&>textarea]:resize-none [&>textarea]:text-xs"
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void ask(instruction);
                }
              }}
            />
            <div className="flex items-center justify-between px-2 pb-2">
              <span className="px-1 text-xs text-muted-foreground">
                Suggestions, never silent edits.
              </span>
              {pending ? (
                <Button
                  key="stop"
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={(event) => {
                    // Abort can render Submit before this click's default action.
                    event.preventDefault();
                    controller.current?.abort();
                  }}
                >
                  Stop
                </Button>
              ) : (
                <Button
                  key="submit"
                  type="submit"
                  size="icon-sm"
                  aria-label="Request suggestion"
                  disabled={!instruction.trim() || !doc.text.trim()}
                >
                  <ArrowUp aria-hidden className="size-4" />
                </Button>
              )}
            </div>
          </form>
        )}
        <p className="text-xs leading-5 text-muted-foreground">
          Only sent when you ask: this draft and the clips you include.
        </p>
      </div>
    </div>
  );
}
