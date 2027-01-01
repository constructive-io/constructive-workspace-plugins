import { Button } from '@constructive-io/ui/button';
import { type PaneProps, updatePane } from '@constructive-workspace/core';
import {
  textChanges,
  TextDiff,
  type TextDiffView,
  type TextGranularity,
} from '@constructive-workspace/text-review';
import { Check, GitCompareArrows } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { type DraftReviewSession, readReview } from './session.ts';
import {
  type DraftContext,
  EmptyDraft,
  shortTime,
  useDraft,
} from './shared.tsx';

const picker =
  'max-w-full min-w-0 rounded-lg border-0 bg-muted/40 px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring';
function Review({
  before,
  after,
  review,
  onReview,
  save,
}: {
  before: string;
  after: string;
  review: DraftReviewSession;
  onReview(review: DraftReviewSession): void;
  save(text: string): void;
}) {
  const { view, granularity, decisions } = review;
  const setDecisions = (
    change: (
      current: DraftReviewSession['decisions']
    ) => DraftReviewSession['decisions']
  ) => onReview({ ...review, decisions: change(decisions) });
  const changes = useMemo(
    () => textChanges(before, after, granularity),
    [before, after, granularity]
  );
  const changed = changes.filter((c) => c.changed);
  const result = changes
    .map((c) =>
      c.changed && decisions[c.id] === 'discard' ? c.before : c.after
    )
    .join('');
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2 px-5 py-4">
        <select
          aria-label="Diff view"
          className={picker}
          value={view}
          onChange={(e) =>
            onReview({ ...review, view: e.target.value as TextDiffView })
          }
        >
          <option value="inline">In text</option>
          <option value="unified">Unified</option>
          <option value="split">Side by side</option>
        </select>
        <select
          aria-label="Diff granularity"
          className={picker}
          value={granularity}
          onChange={(e) => {
            onReview({
              ...review,
              granularity: e.target.value as TextGranularity,
              decisions: {},
            });
          }}
        >
          <option value="words">Words</option>
          <option value="sentences">Sentences</option>
          <option value="lines">Lines</option>
        </select>
        <span className="ml-auto text-xs text-muted-foreground">
          {changed.length} {changed.length === 1 ? 'change' : 'changes'}
        </span>
      </div>
      <div className="min-h-32 grow shrink-0 px-6 py-6">
        <TextDiff
          before={before}
          after={after}
          view={view}
          granularity={granularity}
          decisions={decisions}
          onKeep={(c) => setDecisions((d) => ({ ...d, [c.id]: 'keep' }))}
          onDiscard={(c) => setDecisions((d) => ({ ...d, [c.id]: 'discard' }))}
        />
        {Object.keys(decisions).length > 0 && (
          <div className="mt-6 space-y-2 pt-4">
            <h3 className="text-xs font-medium text-muted-foreground">
              Review decisions
            </h3>
            {changed
              .filter((c) => decisions[c.id])
              .map((c, i) => (
                <div key={c.id} className="flex items-center gap-2 text-xs">
                  <Check className="size-3 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">
                    {decisions[c.id] === 'keep' ? 'Keep' : 'Discard'}:{' '}
                    {c.after || c.before || `Change ${i + 1}`}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setDecisions((d) => {
                        const next = { ...d };
                        delete next[c.id];
                        return next;
                      })
                    }
                  >
                    Undo
                  </Button>
                </div>
              ))}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 px-5 py-4">
        <span role="status" className="mr-auto text-xs text-muted-foreground">
          {changed.filter((c) => decisions[c.id] === 'discard').length}{' '}
          discarded in this review
        </span>
        <Button
          className="scroll-my-2"
          size="sm"
          disabled={!changed.length}
          onClick={() => save(result)}
        >
          Save reviewed version
        </Button>
      </div>
    </>
  );
}
export default function Compare({ pane }: PaneProps<DraftContext>) {
  const { workspace, store, snapshot, session } = useDraft(pane.id);
  const doc = snapshot.documents.find(
    (d) => d.id === (pane.context.documentId ?? snapshot.activeId)
  );
  const [notice, setNotice] = useState('');
  useEffect(
    () => setNotice(''),
    [doc?.id, pane.context.before, pane.context.after]
  );
  const review = doc ? readReview(session, doc, pane.context) : undefined;
  useEffect(() => {
    // Commit resets too: returning to an earlier pair must not revive discards.
    if (
      doc &&
      doc.id === snapshot.activeId &&
      review &&
      review !== session?.reviews?.[doc.id]
    )
      workspace.run('drafts.reviewState', { document: doc.id, review });
  }, [doc?.id, snapshot.activeId, review, session, workspace]);
  if (!doc || !review) return <EmptyDraft />;
  const { beforeId, afterId, before, after } = review;
  if (doc.id !== snapshot.activeId)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="text-sm text-muted-foreground">
          This comparison belongs to {doc.title}. Open it to continue reviewing.
        </p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => workspace.run('drafts.open', { document: doc.id })}
        >
          Open this draft
        </Button>
      </div>
    );
  const choose = (before: string, after: string) => {
    setNotice('');
    workspace.update((state) =>
      updatePane<DraftContext>(state, pane.id, (p) => ({
        ...p,
        context: { ...p.context, before, after },
      }))
    );
  };
  const options = doc.versions.map((v, i) => (
    <option key={v.id} value={v.id}>
      v{i + 1} · {v.message} · {shortTime(v.at)}
    </option>
  ));
  return (
    <div className="flex h-full min-h-0 scroll-py-2 flex-col overflow-y-auto">
      <div className="shrink-0 space-y-4 px-5 py-5">
        <div className="flex items-center gap-2">
          <GitCompareArrows
            aria-hidden
            className="size-4 text-muted-foreground"
          />
          <h2 className="truncate text-sm font-medium">{doc.title}</h2>
        </div>
        <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <label className="min-w-0">
            <span className="mb-1 block text-xs text-muted-foreground sm:sr-only">
              Before
            </span>
            <select
              className={`${picker} w-full`}
              aria-label="Before version"
              value={beforeId}
              onChange={(e) => choose(e.target.value, afterId)}
            >
              {options}
            </select>
          </label>
          <span
            aria-hidden
            className="hidden text-xs text-muted-foreground sm:block"
          >
            →
          </span>
          <label className="min-w-0">
            <span className="mb-1 block text-xs text-muted-foreground sm:sr-only">
              After
            </span>
            <select
              className={`${picker} w-full`}
              aria-label="After version"
              value={afterId}
              onChange={(e) => choose(beforeId, e.target.value)}
            >
              <option value="working">Working draft</option>
              {options}
            </select>
          </label>
        </div>
        {notice && (
          <p role="status" className="text-xs text-primary">
            {notice}
          </p>
        )}
      </div>
      <Review
        key={`${doc.id}:${beforeId}:${afterId}:${afterId === 'working' ? doc.text : ''}`}
        before={before}
        after={after}
        review={review}
        onReview={(review) =>
          workspace.run('drafts.reviewState', { document: doc.id, review })
        }
        save={(text) => {
          if (store.getSnapshot().activeId !== doc.id) return;
          if (store.document(doc.id)?.text === text) {
            setNotice(
              'Your draft already matches this review. No new version was needed.'
            );
            return;
          }
          store.pasteVersion(doc.id, text, 'Reviewed version');
          setNotice(
            'Reviewed text saved as a new version. Earlier versions are unchanged.'
          );
        }}
      />
    </div>
  );
}
