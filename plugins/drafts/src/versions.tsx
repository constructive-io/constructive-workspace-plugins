import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import { VersionList } from '@constructive-workspace/text-review';
import {
  ClipboardPaste,
  GitBranch,
  GitCompareArrows,
  History,
} from 'lucide-react';
import { useState } from 'react';

import { PasteVersionDialog } from './paste-dialog.tsx';
import { EmptyDraft, shortTime, useDraft } from './shared.tsx';
import { words } from './store.ts';
export default function Versions({ pane }: PaneProps) {
  const { workspace, store, doc } = useDraft(pane.id);
  const [selection, setSelection] = useState<{ doc: string; ids: string[] }>();
  const [paste, setPaste] = useState(false);
  if (!doc) return <EmptyDraft />;
  const selected =
    selection?.doc === doc.id
      ? selection.ids.filter((id) => doc.versions.some((v) => v.id === id))
      : [];
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <History className="size-4" aria-hidden />
          <span>
            {doc.versions.length}{' '}
            {doc.versions.length === 1 ? 'moment' : 'moments'}, nothing
            overwritten.
          </span>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Select a version to compare with your draft. Shift-click to compare
          two versions.
        </p>
        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={!selected.length}
            onClick={() => {
              const ordered = doc.versions.filter((v) =>
                selected.includes(v.id)
              );
              workspace.run('drafts.compare', {
                document: doc.id,
                before: ordered[0]!.id,
                after: ordered.length > 1 ? ordered[1]!.id : 'working',
              });
            }}
          >
            <GitCompareArrows aria-hidden className="size-3.5" />
            Compare
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPaste(true)}>
            <ClipboardPaste aria-hidden className="size-3.5" />
            Paste version
          </Button>
          {selected.length === 1 && (
            <Button
              size="sm"
              variant="ghost"
              title="Branch the selected version into a separate draft"
              onClick={() => {
                const id = store.branch(doc.id, selected[0]!);
                workspace.run('drafts.open', { document: id });
              }}
            >
              <GitBranch aria-hidden className="size-3.5" />
              Branch draft
            </Button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <VersionList
          selected={selected}
          onSelect={(id, extend) =>
            setSelection({
              doc: doc.id,
              ids: extend
                ? [...selected.filter((v) => v !== id).slice(-1), id]
                : [id],
            })
          }
          onStar={(id) => store.star(doc.id, id)}
          onRestore={(id) => store.restore(doc.id, id)}
          versions={[...doc.versions].reverse().map((v, i) => {
            const parent = doc.versions.find((p) => p.id === v.parent);
            const delta = words(v.text) - words(parent?.text ?? '');
            return {
              id: v.id,
              title: `v${doc.versions.length - i} · ${v.message}${v.id === doc.head ? ' · current' : ''}`,
              author: v.author,
              time: shortTime(v.at),
              starred: v.starred,
              wordDelta: delta,
              depth: v.restoredFrom ? 1 : 0,
            };
          })}
        />
      </div>
      <PasteVersionDialog
        open={paste}
        onClose={() => setPaste(false)}
        onPaste={(text) => store.pasteVersion(doc.id, text)}
      />
    </div>
  );
}
