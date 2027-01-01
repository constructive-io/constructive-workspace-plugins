import { Button } from '@constructive-io/ui/button';
import {
  useFollowed,
  useWorkspace,
  useWorkspaceStore,
} from '@constructive-workspace/core/react';
import { FilePenLine } from 'lucide-react';
import { useSyncExternalStore } from 'react';

import type { DraftAgent } from './agent.ts';
import type { DraftsSession } from './session.ts';
import type { DraftsStore } from './store.ts';

export type DraftsService = {
  documents: DraftsStore;
  agent?: DraftAgent;
  persistent?: boolean;
};
export type DraftContext = {
  documentId?: string;
  before?: string;
  after?: string;
};
export type DraftSelection = {
  documentId: string;
  from: number;
  to: number;
  text: string;
  fingerprint: string;
};
export const fingerprint = (text: string) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}:${hash >>> 0}`;
};
export function readSelection(
  items: readonly string[]
): DraftSelection | undefined {
  try {
    const value = JSON.parse(items[0] ?? 'null') as DraftSelection | null;
    if (
      value &&
      typeof value.documentId === 'string' &&
      Number.isInteger(value.from) &&
      Number.isInteger(value.to) &&
      value.from >= 0 &&
      value.to > value.from &&
      typeof value.text === 'string' &&
      typeof value.fingerprint === 'string'
    )
      return value;
  } catch {
    /* Other pane selections are not text ranges. */
  }
}
export function useDraft(paneId: string) {
  const workspace = useWorkspaceStore();
  const session = useWorkspace((state) => state.transient.drafts) as
    DraftsSession | undefined;
  const service = workspace.services.drafts;
  if (!service)
    throw new Error(
      'Configure services.drafts with createBrowserDrafts() before opening Drafts panes.'
    );
  const snapshot = useSyncExternalStore(
    service.documents.subscribe,
    service.documents.getSnapshot,
    service.documents.getSnapshot
  );
  const process = useFollowed(paneId);
  const context =
    process.leader?.kind === 'drafts.editor'
      ? (process.leader.context as DraftContext)
      : {};
  const doc =
    snapshot.documents.find((d) => d.id === context.documentId) ??
    snapshot.documents.find((d) => d.id === snapshot.activeId);
  const selected = readSelection(process.selection);
  const selection = selected?.documentId === doc?.id ? selected : undefined;
  return {
    workspace,
    service,
    store: service.documents,
    snapshot,
    doc,
    selection,
    process,
    session,
  };
}
export function EmptyDraft() {
  const workspace = useWorkspaceStore();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <FilePenLine className="size-9 text-muted-foreground/50" aria-hidden />
      <div>
        <h2 className="font-medium">A little space to think.</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Create a draft, or choose one from your library.
        </p>
      </div>
      <Button size="sm" onClick={() => workspace.run('drafts.create')}>
        New draft
      </Button>
    </div>
  );
}
export function download(
  text: string,
  filename: string,
  type = 'text/plain;charset=utf-8'
) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const shortTime = (at: number) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(at);
