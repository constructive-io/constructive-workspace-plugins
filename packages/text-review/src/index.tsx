// Domain-specific review components compose Blocks primitives; diff belongs
// to this package, not to the shared Blocks UI library.
'use client';

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { diffArrays, diffLines, diffSentences } from 'diff';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import { Button } from '@constructive-io/ui/button';
import { cn } from '@constructive-io/ui';

export type TextGranularity = 'words' | 'sentences' | 'lines';
export type TextDiffView = 'inline' | 'unified' | 'split';
export type TextReviewDecision = 'keep' | 'discard';
export type TextChange = {
  id: string;
  before: string;
  after: string;
  beforeStart: number;
  afterStart: number;
  changed: boolean;
};

/** Offsets are UTF-16 offsets, matching DOM and CodeMirror ranges. */
export function textChanges(
  before: string,
  after: string,
  granularity: TextGranularity = 'words'
): TextChange[] {
  // A bounded Myers diff avoids quadratic allocations on unrelated large texts.
  const options = { timeout: 150, maxEditLength: 3000 };
  // Unicode word boundaries handle both Cyrillic and unspaced CJK prose.
  // Separate line breaks from horizontal whitespace for independent reviews.
  const tokens = (text: string) => {
    const parts =
      typeof Intl.Segmenter === 'function'
        ? Array.from(
            new Intl.Segmenter(undefined, { granularity: 'word' }).segment(
              text
            ),
            (part) => part.segment
          )
        : (text.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu) ?? []);
    return parts.flatMap((part) =>
      /^\s+$/u.test(part)
        ? (part.match(/\r\n|[\r\n]|[^\S\r\n]+/gu) ?? [])
        : [part]
    );
  };
  const parts =
    granularity === 'words'
      ? diffArrays(tokens(before), tokens(after), options)?.map((part) => ({
          ...part,
          value: part.value.join(''),
        }))
      : (granularity === 'lines' ? diffLines : diffSentences)(
          before,
          after,
          options
        );
  if (!parts)
    return [
      {
        id: '0:0',
        before,
        after,
        beforeStart: 0,
        afterStart: 0,
        changed: before !== after,
      },
    ];
  const result: TextChange[] = [];
  let oldOffset = 0;
  let newOffset = 0;
  for (const part of parts) {
    const changed = Boolean(part.added || part.removed);
    let last = result.at(-1);
    if (!last || last.changed !== changed) {
      last = {
        id: `${oldOffset}:${newOffset}`,
        before: '',
        after: '',
        beforeStart: oldOffset,
        afterStart: newOffset,
        changed,
      };
      result.push(last);
    }
    if (!part.added) {
      last.before += part.value;
      oldOffset += part.value.length;
    }
    if (!part.removed) {
      last.after += part.value;
      newOffset += part.value.length;
    }
  }
  return result;
}

export type TextDiffProps = {
  before: string;
  after: string;
  granularity?: TextGranularity;
  view?: TextDiffView;
  onKeep?(change: TextChange): void;
  onDiscard?(change: TextChange): void;
  /** Controlled decisions, keyed by TextChange.id. Omit for an undecided diff. */
  decisions?: Readonly<Record<string, TextReviewDecision>>;
  /** Label these for the direction of the host's comparison. */
  keepLabel?: string;
  discardLabel?: string;
  className?: string;
};

/** Presentational prose diff. The host owns every review decision and mutation. */
export function TextDiff({
  before,
  after,
  granularity = 'words',
  view = 'inline',
  onKeep,
  onDiscard,
  decisions,
  keepLabel = 'Keep change',
  discardLabel = 'Discard change',
  className,
}: TextDiffProps) {
  const changes = useMemo(
    () => textChanges(before, after, granularity),
    [before, after, granularity]
  );
  const hasChanges = changes.some((change) => change.changed);
  const visibleText = (text: string) =>
    text && !text.trim() ? (
      <span
        title="Whitespace change"
        data-whitespace={text
          .replace(/ /g, '·')
          .replace(/\t/g, '⇥')
          .replace(/\n/g, '↵\n')}
        className="relative after:pointer-events-none after:absolute after:inset-0 after:select-none after:content-[attr(data-whitespace)]"
      >
        {text}
      </span>
    ) : (
      text
    );
  const actions = (change: TextChange) => {
    const decision = decisions?.[change.id];
    return (
      (onKeep || onDiscard) && (
        <span className="mx-1 inline-flex items-center gap-0.5 align-middle select-none">
          {decision && (
            <span
              className="px-1 text-xs font-medium text-primary"
              role="status"
            >
              {decision === 'keep' ? 'Kept' : 'Discarded'}
            </span>
          )}
          {onKeep && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={keepLabel}
              title={keepLabel}
              aria-pressed={decisions ? decision === 'keep' : undefined}
              className={cn(
                decision === 'keep' &&
                  'bg-primary/10 text-primary hover:bg-primary/15'
              )}
              onClick={() => onKeep(change)}
            >
              <Check aria-hidden className="size-3" />
            </Button>
          )}
          {onDiscard && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={discardLabel}
              title={discardLabel}
              aria-pressed={decisions ? decision === 'discard' : undefined}
              className={cn(
                decision === 'discard' &&
                  'bg-primary/10 text-primary hover:bg-primary/15'
              )}
              onClick={() => onDiscard(change)}
            >
              <X aria-hidden className="size-3" />
            </Button>
          )}
        </span>
      )
    );
  };
  const side = (key: 'before' | 'after') => (
    <div className="min-w-0 whitespace-pre-wrap break-words p-4 leading-8">
      {changes.map((change) => (
        <span
          key={change.id}
          className={cn(
            change.changed &&
              (key === 'before'
                ? 'bg-destructive/10 text-foreground'
                : 'bg-success/15 text-foreground')
          )}
        >
          {change.changed ? visibleText(change[key]) : change[key]}
        </span>
      ))}
    </div>
  );
  return (
    <div data-slot="text-diff" className={cn('text-sm', className)}>
      {!hasChanges && (
        <p className="mb-3 text-xs text-muted-foreground">
          No changes between these texts.
        </p>
      )}
      {view === 'split' ? (
        <>
          <div className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border border-border">
            <div>
              <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
                Before
              </div>
              {side('before')}
            </div>
            <div>
              <div className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
                After
              </div>
              {side('after')}
            </div>
          </div>
          {(onKeep || onDiscard) && (
            <ol className="mt-3 space-y-2">
              {changes
                .filter((change) => change.changed)
                .map((change, i) => (
                  <li
                    key={change.id}
                    className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2"
                  >
                    <span className="truncate">
                      Change {i + 1}: {change.after || change.before}
                    </span>
                    {actions(change)}
                  </li>
                ))}
            </ol>
          )}
        </>
      ) : (
        <div className="whitespace-pre-wrap break-words leading-8">
          {changes.map((change) =>
            !change.changed ? (
              <span key={change.id}>{change.after}</span>
            ) : (
              <span
                key={change.id}
                className={cn(
                  'rounded-sm',
                  view === 'unified' &&
                    'my-3 block rounded-lg border border-border p-3'
                )}
              >
                {change.before && (
                  <del
                    className={cn(
                      'bg-destructive/10 text-foreground decoration-destructive/50',
                      view === 'unified' && 'block'
                    )}
                  >
                    {visibleText(change.before)}
                  </del>
                )}
                {change.after && (
                  <ins
                    className={cn(
                      'bg-success/15 text-foreground no-underline',
                      view === 'unified' && 'block'
                    )}
                  >
                    {visibleText(change.after)}
                  </ins>
                )}
                {actions(change)}
              </span>
            )
          )}
        </div>
      )}
    </div>
  );
}

export function ContextChip({
  text,
  words,
  changed,
  onRemove,
  onClick,
}: {
  text: string;
  words?: number;
  changed?: boolean;
  onRemove?(): void;
  onClick?(): void;
}) {
  return (
    <span
      data-slot="context-chip"
      className="inline-flex max-w-full items-center gap-1 rounded-lg border border-border bg-muted/60 py-1 pr-1 pl-2 text-xs"
    >
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className="min-w-0 truncate text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={text}
      >
        “{text}”
        {words !== undefined && (
          <span className="ml-1 text-muted-foreground"> · {words} words</span>
        )}
        {changed && <span className="ml-1 text-warning"> · changed</span>}
      </button>
      {onRemove && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Remove context"
          onClick={onRemove}
        >
          <X aria-hidden className="size-3" />
        </Button>
      )}
    </span>
  );
}

export function SelectionToolbar({
  children,
  label = 'Selection actions',
  style,
  className,
}: {
  children: ReactNode;
  label?: string;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      data-slot="selection-toolbar"
      style={style}
      className={cn(
        'flex max-w-full flex-wrap items-center gap-0.5 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg',
        className
      )}
    >
      {children}
    </div>
  );
}

export function ProposalBar({
  onAccept,
  onReject,
  onRetry,
  pending,
  disabled,
  alternative,
  alternatives,
  onPrevious,
  onNext,
  label = 'Suggested edit',
}: {
  onAccept(): void;
  onReject(): void;
  onRetry?(): void;
  pending?: boolean;
  disabled?: boolean;
  alternative?: number;
  alternatives?: number;
  onPrevious?(): void;
  onNext?(): void;
  label?: string;
}) {
  return (
    <div
      data-slot="proposal-bar"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 p-2"
    >
      <span
        role="status"
        className="mr-auto px-1 text-xs text-muted-foreground"
      >
        {pending ? 'Writing a suggestion…' : label}
      </span>
      {alternatives !== undefined && alternatives > 1 && (
        <span className="flex items-center gap-1 text-xs">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Previous alternative"
            disabled={!onPrevious}
            onClick={onPrevious}
          >
            <ChevronLeft aria-hidden />
          </Button>
          {alternative ?? 1}/{alternatives}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Next alternative"
            disabled={!onNext}
            onClick={onNext}
          >
            <ChevronRight aria-hidden />
          </Button>
        </span>
      )}
      {onRetry && (
        <Button variant="ghost" size="sm" disabled={pending} onClick={onRetry}>
          <RotateCcw aria-hidden className="size-3.5" />
          Retry
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={onReject}>
        {pending ? 'Stop' : 'Reject'}
      </Button>
      <Button size="sm" disabled={pending || disabled} onClick={onAccept}>
        <Check aria-hidden className="size-3.5" />
        Accept
      </Button>
    </div>
  );
}

export type ReviewVersion = {
  id: string;
  title: string;
  author: string;
  time: string;
  starred?: boolean;
  added?: number;
  removed?: number;
  /** Net word-count change, not an added/deleted word diff. */
  wordDelta?: number;
  depth?: number;
};
export function VersionList({
  versions,
  selected = [],
  onSelect,
  onRestore,
  onStar,
  empty = 'Your checkpoints will appear here.',
}: {
  versions: readonly ReviewVersion[];
  selected?: readonly string[];
  onSelect(id: string, extend: boolean): void;
  onRestore?(id: string): void;
  onStar?(id: string): void;
  empty?: string;
}) {
  const [filter, setFilter] = useState<'all' | 'starred'>('all');
  const visible = versions.filter(
    (version) => filter === 'all' || version.starred
  );
  return (
    <div data-slot="version-list">
      <div
        className="mb-3 flex gap-1"
        role="group"
        aria-label="Filter versions"
      >
        {(['all', 'starred'] as const).map((value) => (
          <Button
            key={value}
            variant={filter === value ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value === 'all' ? 'All versions' : 'Starred'}
          </Button>
        ))}
      </div>
      {!visible.length && (
        <p className="py-6 text-sm text-muted-foreground">
          {filter === 'starred' ? 'No starred versions yet.' : empty}
        </p>
      )}
      <ol className="space-y-1">
        {visible.map((version) => (
          <li
            key={version.id}
            style={{ marginLeft: `${Math.min(version.depth ?? 0, 4) * 12}px` }}
            className={cn(
              'group rounded-xl p-2.5 transition-colors',
              selected.includes(version.id)
                ? 'bg-primary/10'
                : 'hover:bg-muted/70'
            )}
          >
            <div className="flex items-start gap-2">
              <button
                type="button"
                title={version.title}
                aria-pressed={selected.includes(version.id)}
                onClick={(event) =>
                  onSelect(
                    version.id,
                    event.metaKey || event.ctrlKey || event.shiftKey
                  )
                }
                className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="block truncate text-sm font-medium">
                  {version.title}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {version.author} · {version.time}
                </span>
                {version.wordDelta !== undefined && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {version.wordDelta > 0 ? '+' : ''}
                    {version.wordDelta} words net
                  </span>
                )}
                {(version.added !== undefined ||
                  version.removed !== undefined) && (
                  <span className="mt-1 block text-xs">
                    <span className="text-success">+{version.added ?? 0}</span>
                    <span className="ml-2 text-destructive">
                      −{version.removed ?? 0}
                    </span>
                    <span className="ml-1 text-muted-foreground">words</span>
                  </span>
                )}
              </button>
              {onStar && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={
                    version.starred ? 'Unstar version' : 'Star version'
                  }
                  aria-pressed={Boolean(version.starred)}
                  onClick={() => onStar(version.id)}
                >
                  <Star
                    aria-hidden
                    className={cn(
                      'size-3.5',
                      version.starred && 'fill-primary text-primary'
                    )}
                  />
                </Button>
              )}
            </div>
            {selected.includes(version.id) && onRestore && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 text-xs"
                onClick={() => onRestore(version.id)}
              >
                <RotateCcw aria-hidden className="size-3" />
                Restore as new version
              </Button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
