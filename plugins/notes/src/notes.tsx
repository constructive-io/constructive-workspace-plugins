import { useEffect, useState } from 'react';

import { Textarea } from '@constructive-io/ui/textarea';
import {
  updateNode,
  type PaneNode,
  type PaneProps,
  type SplitNode,
  type WorkspaceStore,
} from '@constructive-workspace/core';

export type NotesContext = { text?: string };

// Writes the text into the pane's context as one change, so one undo
// brings back what was there before.
export function setText(store: WorkspaceStore, id: string, text: string) {
  store.update((state) => ({
    ...state,
    content: updateNode(state.content, id, (node) =>
      node.type === 'pane' ? { ...node, context: { text } } : node
    ) as PaneNode | SplitNode | null,
  }));
}

// Typing stays in the component; the text goes into the workspace state
// when the field is left, so undo steps are whole edits, not keystrokes.
export default function Notes({ pane, store }: PaneProps<NotesContext>) {
  const saved = pane.context.text ?? '';
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  return (
    <div className="flex min-h-0 flex-1 flex-col p-1">
      <Textarea
        aria-label="Notes"
        value={draft}
        placeholder="Write something."
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== saved) setText(store, pane.id, draft);
        }}
        className="min-h-0 flex-1 leading-relaxed [&>textarea]:field-sizing-fixed [&>textarea]:max-h-none [&>textarea]:min-h-0 [&>textarea]:resize-none"
      />
    </div>
  );
}
