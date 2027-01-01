import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { Annotation, EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import { SelectionToolbar } from '@constructive-workspace/text-review';
import {
  ArrowUpRight,
  BookmarkPlus,
  ClipboardPaste,
  Copy,
  Download,
  GitCompareArrows,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { PasteVersionDialog } from './paste-dialog.tsx';
import {
  download,
  type DraftContext,
  EmptyDraft,
  fingerprint,
  useDraft,
} from './shared.tsx';
import { words } from './store.ts';

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    color: 'var(--foreground)',
    background: 'transparent',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-sans, system-ui)',
    fontSize: '15px',
    lineHeight: '1.9',
    overflow: 'auto',
  },
  '.cm-content': {
    padding: '32px 40px 180px',
    maxWidth: '790px',
    margin: '0 auto',
    minHeight: '100%',
    caretColor: 'var(--primary)',
  },
  '.cm-line': { padding: '0' },
  '.cm-focused': { outline: 'none' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--primary)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    background: 'color-mix(in oklch, var(--primary) 20%, transparent)',
  },
  '.cm-content ::selection': {
    background: 'color-mix(in oklch, var(--primary) 24%, transparent)',
  },
  '.cm-placeholder': { color: 'var(--muted-foreground)' },
  '@media (max-width: 700px)': {
    '.cm-content': { padding: '24px 20px 120px' },
  },
});
const externalText = Annotation.define<boolean>();
const lineEnding = (text: string) => text.match(/\r\n|\r|\n/)?.[0] ?? '\n';
const sourceText = (
  state: EditorState,
  original: string,
  from = 0,
  to = state.doc.length
) => state.doc.sliceString(from, to, lineEnding(original));

function MarkdownSource({
  id,
  value,
  onChange,
  onSelect,
  onCheckpoint,
}: {
  id: string;
  value: string;
  onChange(text: string): void;
  onSelect(from: number, to: number, text: string): void;
  onCheckpoint(): void;
}) {
  const parent = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const current = useRef({ value, onChange, onSelect, onCheckpoint });
  current.current = { value, onChange, onSelect, onCheckpoint };
  useEffect(() => {
    if (!parent.current) return;
    const editor = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: current.current.value,
        extensions: [
          history(),
          markdown(),
          EditorView.lineWrapping,
          editorTheme,
          placeholder('Start with a thought…'),
          EditorView.contentAttributes.of({
            'aria-label': 'Markdown source',
            spellcheck: 'true',
          }),
          keymap.of([
            {
              key: 'Mod-s',
              run() {
                current.current.onCheckpoint();
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((t) => t.annotation(externalText))
            )
              current.current.onChange(
                sourceText(update.state, current.current.value)
              );
            if (update.selectionSet || update.docChanged) {
              const { from, to } = update.state.selection.main;
              current.current.onSelect(
                sourceText(update.state, current.current.value, 0, from).length,
                sourceText(update.state, current.current.value, 0, to).length,
                sourceText(update.state, current.current.value)
              );
            }
          }),
        ],
      }),
    });
    view.current = editor;
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [id]);
  useEffect(() => {
    const editor = view.current;
    if (editor && sourceText(editor.state, value) !== value)
      editor.dispatch({
        changes: {
          from: 0,
          to: editor.state.doc.length,
          insert: value,
        },
        annotations: [
          Transaction.addToHistory.of(false),
          externalText.of(true),
        ],
      });
  }, [value]);
  return <div ref={parent} className="min-h-0 flex-1" />;
}

export default function Editor({ pane }: PaneProps<DraftContext>) {
  const { workspace, store, snapshot, doc, selection, service } = useDraft(
    pane.id
  );
  const [paste, setPaste] = useState(false);
  const [notice, setNotice] = useState('');
  if (!doc) return <EmptyDraft />;
  const selected =
    selection &&
    selection.to > selection.from &&
    selection.fingerprint === fingerprint(doc.text)
      ? selection
      : undefined;
  const compare = () =>
    workspace.run('drafts.compare', {
      document: doc.id,
      before: doc.versions.at(-2)?.id ?? doc.head,
      after: 'working',
    });
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 px-5 py-4">
        <span className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span
            className={`size-1.5 rounded-full ${snapshot.error ? 'bg-destructive' : 'bg-muted-foreground/50'}`}
          />
          <span className="hidden sm:inline">
            {snapshot.error
              ? 'Not saved · export a backup'
              : snapshot.saving
                ? 'Saving…'
                : service.persistent
                  ? 'Saved in this browser'
                  : 'Temporary · export before leaving'}
          </span>
          <span className="sm:hidden">
            {snapshot.error
              ? 'Not saved'
              : snapshot.saving
                ? 'Saving…'
                : service.persistent
                  ? 'Saved locally'
                  : 'Temporary session'}
          </span>
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Paste as new version"
            title="Paste as new version"
            onClick={() => setPaste(true)}
          >
            <ClipboardPaste aria-hidden className="size-4" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Compare versions"
            title="Compare versions"
            onClick={compare}
          >
            <GitCompareArrows aria-hidden className="size-4" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Export Markdown"
            title="Export Markdown"
            onClick={() =>
              download(
                doc.text,
                `${doc.title.replace(/[^\p{L}\p{N} -]/gu, '') || 'draft'}.md`
              )
            }
          >
            <Download aria-hidden className="size-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label="Checkpoint"
            title="Save checkpoint (⌘ / Ctrl S)"
            className="max-sm:w-8 max-sm:px-0"
            onClick={() => {
              const saved = store.checkpoint(doc.id, 'Saved checkpoint');
              setNotice(saved ? 'Checkpoint saved' : 'Already checkpointed');
            }}
          >
            <BookmarkPlus aria-hidden className="size-3.5" />
            <span className="hidden sm:inline">Checkpoint</span>
          </Button>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[790px] px-10 pt-9 pb-2 max-sm:px-5">
        <p className="mb-3 text-xs font-medium text-muted-foreground">
          Markdown · working draft
        </p>
        <input
          key={doc.id}
          aria-label="Draft title"
          title={doc.title}
          className="w-full truncate bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:text-muted-foreground focus:text-clip focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring sm:text-2xl"
          value={doc.title}
          onChange={(e) => store.rename(doc.id, e.target.value)}
          onBlur={() =>
            store.rename(doc.id, doc.title.trim() || 'Untitled draft')
          }
        />
      </div>
      <MarkdownSource
        id={doc.id}
        value={doc.text}
        onChange={(text) => {
          if (text !== doc.text) store.edit(doc.id, text);
        }}
        onCheckpoint={() => {
          const saved = store.checkpoint(doc.id, 'Saved checkpoint');
          setNotice(saved ? 'Checkpoint saved' : 'Already checkpointed');
        }}
        onSelect={(from, to, text) =>
          workspace.run('drafts.selection', {
            id: pane.id,
            ...(from !== to
              ? {
                  range: JSON.stringify({
                    documentId: doc.id,
                    from,
                    to,
                    text: text.slice(from, to),
                    fingerprint: fingerprint(text),
                  }),
                }
              : {}),
          })
        }
      />
      {selected && (
        <div className="absolute right-4 bottom-14 left-4 z-10 flex justify-center">
          <SelectionToolbar>
            <span className="px-2 text-xs text-muted-foreground">
              {words(selected.text)} words
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => workspace.run('drafts.ask')}
            >
              <Sparkles aria-hidden className="size-3.5" />
              Ask
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                store.clip(doc.id, selected.text);
                setNotice('Selection saved to Clips');
              }}
            >
              <ArrowUpRight aria-hidden className="size-3.5" />
              Clip
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard
                  .writeText(selected.text)
                  .then(() => setNotice('Copied selection'))
                  .catch(() =>
                    setNotice(
                      'Clipboard unavailable. Use your keyboard to copy.'
                    )
                  );
              }}
            >
              <Copy aria-hidden className="size-3.5" />
              Copy
            </Button>
          </SelectionToolbar>
        </div>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-5 py-4 text-xs text-muted-foreground">
        <span>
          {words(doc.text)} words <span className="mx-1 opacity-40">/</span>{' '}
          {doc.text.length} characters
        </span>
        <span role="status">{notice || 'Select a passage to work on it.'}</span>
      </div>
      <PasteVersionDialog
        open={paste}
        onClose={() => setPaste(false)}
        onPaste={(text) => store.pasteVersion(doc.id, text)}
      />
    </div>
  );
}
