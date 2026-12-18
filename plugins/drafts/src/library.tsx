import { useRef, useState } from 'react';
import type { PaneProps } from '@constructive-workspace/core';
import { Button } from '@constructive-io/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@constructive-io/ui/dialog';
import { Download, FileText, Plus, Search, Trash2, Upload } from 'lucide-react';
import { download, shortTime, useDraft } from './shared.tsx';
import { words } from './store.ts';
export default function Library({ pane }: PaneProps) {
  const { workspace, store, snapshot, doc } = useDraft(pane.id);
  const [search, setSearch] = useState('');
  const [remove, setRemove] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const documents = snapshot.documents.filter((d) =>
    `${d.title} ${d.text}`.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div className="flex h-full min-h-0 flex-col bg-muted/25">
      <div className="space-y-4 px-4 pt-5 pb-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            Your writing{' '}
            <span className="ml-1 opacity-60">{snapshot.documents.length}</span>
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="New draft"
            title="New draft"
            onClick={() => {
              setSearch('');
              setNotice('');
              workspace.run('drafts.create');
            }}
          >
            <Plus aria-hidden className="size-4" />
          </Button>
        </div>
        <label className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2.5 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
          <Search aria-hidden className="size-3.5 shrink-0" />
          <input
            aria-label="Search drafts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a draft…"
            className="w-full min-w-0 bg-transparent text-xs outline-none"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-4">
        <p className="px-3 py-3 text-xs font-medium text-muted-foreground">
          All drafts
        </p>
        {!documents.length && (
          <p className="p-3 text-xs leading-5 text-muted-foreground">
            {search
              ? 'No drafts match your search.'
              : 'Start a draft. Every version has a home here.'}
          </p>
        )}
        {documents.map((d) => (
          <div
            key={d.id}
            className={`group relative mb-2 rounded-xl transition-colors ${doc?.id === d.id ? 'bg-muted/60' : 'hover:bg-muted/40'}`}
          >
            <button
              className="w-full rounded-xl p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-current={doc?.id === d.id ? 'page' : undefined}
              onClick={() => workspace.run('drafts.open', { document: d.id })}
            >
              <div className="flex items-start gap-2">
                <FileText
                  aria-hidden
                  className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                />
                <div className="min-w-0 flex-1 pr-3">
                  <span className="block truncate text-xs font-medium">
                    {d.title}
                  </span>
                  <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {d.text.replace(/[#*_`]/g, '').trim() ||
                      'An unwritten possibility.'}
                  </span>
                  <span className="mt-2 block text-xs text-muted-foreground">
                    {words(d.text)} words · {shortTime(d.updated)}
                  </span>
                </div>
              </div>
            </button>
            <Button
              size="icon-xs"
              variant="ghost"
              className="absolute top-2 right-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              aria-label={`Delete ${d.title}`}
              onClick={() => setRemove(d.id)}
            >
              <Trash2 aria-hidden className="size-3" />
            </Button>
          </div>
        ))}
      </div>
      {(error || snapshot.error) && (
        <p role="alert" className="px-4 py-2 text-xs text-destructive">
          {error || snapshot.error}
        </p>
      )}
      {notice && (
        <p role="status" className="px-4 py-2 text-xs text-muted-foreground">
          {notice}
        </p>
      )}
      <div className="space-y-1 px-3 py-5">
        <Button
          size="sm"
          variant="ghost"
          className="w-full justify-start text-xs text-muted-foreground"
          onClick={() => input.current?.click()}
        >
          <Upload aria-hidden className="size-3.5" />
          Import text or backup
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="w-full justify-start text-xs text-muted-foreground"
          onClick={() =>
            download(
              store.exportLibrary(),
              'drafts-backup.json',
              'application/json'
            )
          }
        >
          <Download aria-hidden className="size-3.5" />
          Export library
        </Button>
        <p className="px-2 pt-3 text-xs leading-5 text-muted-foreground">
          Private to this browser.
          <br />
          Export a backup to keep it elsewhere.
        </p>
      </div>
      <input
        ref={input}
        type="file"
        accept=".md,.txt,.markdown,.json,text/plain,text/markdown,application/json"
        aria-label="Import file"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setError('');
          setNotice('');
          const backup = /\.json$/i.test(file.name);
          if (!backup && file.size > 5_000_000) {
            setError('Choose a text file smaller than 5 MB.');
            return;
          }
          void file
            .text()
            .then((text) => {
              if (backup) {
                const ids = store.importLibrary(text);
                setSearch('');
                setNotice(
                  ids.length
                    ? `Imported ${ids.length} ${ids.length === 1 ? 'draft' : 'drafts'}. Existing drafts were kept.`
                    : 'This backup contains no drafts.'
                );
                if (ids[0]) workspace.run('drafts.open', { document: ids[0] });
              } else {
                const id = store.create(
                  file.name.replace(/\.(md|txt|markdown)$/i, ''),
                  text
                );
                setSearch('');
                setNotice('Text imported as a new draft.');
                workspace.run('drafts.open', { document: id });
              }
            })
            .catch((cause) =>
              setError(
                cause instanceof Error
                  ? cause.message
                  : 'Could not import this file.'
              )
            );
        }}
      />
      <Dialog
        open={Boolean(remove)}
        onOpenChange={(open) => {
          if (!open) setRemove(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this draft?</DialogTitle>
            <DialogDescription>
              All versions and clips in this draft will be removed from this
              browser. Export a backup first if you may need them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemove(undefined)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (remove) {
                  const wasActive = snapshot.activeId === remove;
                  store.remove(remove);
                  const nextId = store.getSnapshot().activeId;
                  if (wasActive && nextId)
                    workspace.run('drafts.open', { document: nextId });
                  setNotice('Draft deleted.');
                }
                setRemove(undefined);
              }}
            >
              Delete draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
