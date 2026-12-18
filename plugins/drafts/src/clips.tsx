import { useState } from 'react';
import type { PaneProps } from '@constructive-workspace/core';
import { Button } from '@constructive-io/ui/button';
import { Copy, Quote, Trash2 } from 'lucide-react';
import { EmptyDraft, shortTime, useDraft } from './shared.tsx';
export default function Clips({ pane }: PaneProps) {
  const { store, doc } = useDraft(pane.id);
  const [notice, setNotice] = useState('');
  if (!doc) return <EmptyDraft />;
  return (
    <div className="h-full overflow-auto p-5">
      <p className="mb-5 text-xs leading-5 text-muted-foreground">
        Keep passages close. Include them as context in Writing partner, or copy
        them anywhere.
      </p>
      {!doc.clips.length && (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <Quote aria-hidden className="size-7 text-muted-foreground/40" />
          <p className="text-sm">A home for the good bits.</p>
          <p className="max-w-48 text-xs leading-5 text-muted-foreground">
            Select text in your draft and choose Clip.
          </p>
        </div>
      )}
      <div className="space-y-3">
        {[...doc.clips].reverse().map((c) => (
          <article key={c.id} className="rounded-xl bg-muted/40 p-4">
            <p className="whitespace-pre-wrap text-xs leading-6">{c.text}</p>
            <div className="mt-3 flex items-center gap-1">
              <span className="mr-auto min-w-0 truncate text-[10px] text-muted-foreground">
                {shortTime(c.at)}
              </span>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Copy clip"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(c.text)
                    .then(() => setNotice('Clip copied'))
                    .catch(() =>
                      setNotice('Use your keyboard to copy this clip.')
                    );
                }}
              >
                <Copy aria-hidden className="size-3" />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Remove clip"
                onClick={() => store.unclip(doc.id, c.id)}
              >
                <Trash2 aria-hidden className="size-3" />
              </Button>
            </div>
          </article>
        ))}
      </div>
      <p role="status" className="mt-4 text-xs text-muted-foreground">
        {notice}
      </p>
    </div>
  );
}
