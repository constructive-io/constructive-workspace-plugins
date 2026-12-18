import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Annotation,
  Compartment,
  EditorState,
  Text,
  Transaction,
} from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import type { PaneProps } from '@constructive-workspace/core';
import { Button } from '@constructive-io/ui/button';
import {
  ArrowUpRight,
  BookmarkPlus,
  ClipboardPaste,
  Copy,
  Download,
  GitCompareArrows,
  Sparkles,
} from 'lucide-react';
import { SelectionToolbar } from './blocks.tsx';
import {
  EmptyDraft,
  download,
  fingerprint,
  useDraft,
  type DraftContext,
} from './shared.tsx';
import { words } from './store.ts';
import { PasteVersionDialog } from './paste-dialog.tsx';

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
  const endings = useMemo(() => new Compartment(), []);
  const current = useRef({ value, onChange, onSelect, onCheckpoint });
  current.current = { value, onChange, onSelect, onCheckpoint };
  useEffect(() => {
    if (!parent.current) return;
    const editor = new EditorView({
      parent: parent.current,
      state: EditorState.create({
        doc: Text.of(current.current.value.split(/\r\n|\r|\n/)),
        extensions: [
          endings.of(
            EditorState.lineSeparator.of(lineEnding(current.current.value))
          ),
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
              current.current.onChange(update.state.sliceDoc());
            if (update.selectionSet || update.docChanged) {
              const { from, to } = update.state.selection.main;
              current.current.onSelect(
                update.state.sliceDoc(0, from).length,
                update.state.sliceDoc(0, to).length,
                update.state.sliceDoc()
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
    if (editor && editor.state.sliceDoc() !== value)
      editor.dispatch({
        changes: {
          from: 0,
          to: editor.state.doc.length,
          insert: Text.of(value.split(/\r\n|\r|\n/)),
        },
        effects: endings.reconfigure(
          EditorState.lineSeparator.of(lineEnding(value))
        ),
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
    <div className="relative flex h-full min-h-0 flex-col bg-background">
      <div className="flex flex-wrap items-center gap-1 border-b border-border/60 px-5 py-3">
        <span className="mr-auto flex items-center gap-2 text-xs text-muted-foreground">
          <span
            className={`size-1.5 rounded-full ${snapshot.error ? 'bg-destructive' : service.persistent ? 'bg-success' : 'bg-muted-foreground'}`}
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
            store.checkpoint(doc.id, 'Saved checkpoint');
            setNotice('Checkpoint saved');
          }}
        >
          <BookmarkPlus aria-hidden className="size-3.5" />
          <span className="hidden sm:inline">Checkpoint</span>
        </Button>
      </div>
      <div className="mx-auto w-full max-w-[790px] px-10 pt-9 pb-2 max-sm:px-5">
        <p className="mb-3 text-[10px] font-medium tracking-[0.2em] text-muted-foreground uppercase">
          Markdown · working draft
        </p>
        <input
          key={doc.id}
          aria-label="Draft title"
          className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring"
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
          store.checkpoint(doc.id, 'Saved checkpoint');
          setNotice('Checkpoint saved');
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
      <div className="flex shrink-0 items-center justify-between border-t border-border/60 px-5 py-2 text-[11px] text-muted-foreground">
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
