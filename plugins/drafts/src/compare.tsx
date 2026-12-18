import { useMemo, useState } from 'react';
import type { PaneProps } from '@constructive-workspace/core';
import { Button } from '@constructive-io/ui/button';
import { Check, GitCompareArrows } from 'lucide-react';
import {
  TextDiff,
  textChanges,
  type TextDiffView,
  type TextGranularity,
} from './blocks.tsx';
import {
  EmptyDraft,
  shortTime,
  useDraft,
  type DraftContext,
} from './shared.tsx';

const picker =
  'max-w-full min-w-0 rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring';
function Review({
  before,
  after,
  save,
}: {
  before: string;
  after: string;
  save(text: string): void;
}) {
  const [view, setView] = useState<TextDiffView>('inline');
  const [granularity, setGranularity] = useState<TextGranularity>('words');
  const [decisions, setDecisions] = useState<
    Record<string, 'keep' | 'discard'>
  >({});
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
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-5 py-3">
        <select
          aria-label="Diff view"
          className={picker}
          value={view}
          onChange={(e) => setView(e.target.value as TextDiffView)}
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
            setGranularity(e.target.value as TextGranularity);
            setDecisions({});
          }}
        >
          <option value="words">Words</option>
          <option value="sentences">Sentences</option>
          <option value="lines">Lines</option>
        </select>
        <span className="ml-auto text-xs text-muted-foreground">
          {changed.length} changes
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-6 py-6">
        <TextDiff
          before={before}
          after={after}
          view={view}
          granularity={granularity}
          onKeep={(c) => setDecisions((d) => ({ ...d, [c.id]: 'keep' }))}
          onDiscard={(c) => setDecisions((d) => ({ ...d, [c.id]: 'discard' }))}
        />
        {Object.keys(decisions).length > 0 && (
          <div className="mt-6 space-y-2 border-t border-border pt-4">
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
      <div className="flex flex-wrap items-center gap-3 border-t border-border/60 px-5 py-3">
        <span role="status" className="mr-auto text-xs text-muted-foreground">
          {changed.filter((c) => decisions[c.id] === 'discard').length}{' '}
          discarded · nothing applied yet
        </span>
        <Button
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
  const { store, snapshot } = useDraft(pane.id);
  const doc = snapshot.documents.find(
    (d) => d.id === (pane.context.documentId ?? snapshot.activeId)
  );
  const [pair, setPair] = useState<{
    doc: string;
    before: string;
    after: string;
  }>();
  const [notice, setNotice] = useState('');
  if (!doc) return <EmptyDraft />;
  const beforeId =
    pair?.doc === doc.id
      ? pair.before
      : (pane.context.before ?? doc.versions.at(-2)?.id ?? doc.head);
  const afterId =
    pair?.doc === doc.id ? pair.after : (pane.context.after ?? 'working');
  const before = doc.versions.find((v) => v.id === beforeId)?.text ?? '';
  const after =
    afterId === 'working'
      ? doc.text
      : (doc.versions.find((v) => v.id === afterId)?.text ?? '');
  const options = doc.versions.map((v) => (
    <option key={v.id} value={v.id}>
      {v.message} · {shortTime(v.at)}
    </option>
  ));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 border-b border-border/60 px-5 py-4">
        <div className="flex items-center gap-2">
          <GitCompareArrows aria-hidden className="size-4 text-primary" />
          <h2 className="truncate text-sm font-medium">{doc.title}</h2>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <select
            className={picker}
            aria-label="Before version"
            value={beforeId}
            onChange={(e) =>
              setPair({ doc: doc.id, before: e.target.value, after: afterId })
            }
          >
            {options}
          </select>
          <span className="text-xs text-muted-foreground">→</span>
          <select
            className={picker}
            aria-label="After version"
            value={afterId}
            onChange={(e) =>
              setPair({ doc: doc.id, before: beforeId, after: e.target.value })
            }
          >
            <option value="working">Working draft</option>
            {options}
          </select>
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
        save={(text) => {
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
