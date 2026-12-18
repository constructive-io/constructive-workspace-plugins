export type DraftVersion = {
  id: string;
  parent: string | null;
  text: string;
  message: string;
  author: string;
  at: number;
  starred: boolean;
  restoredFrom?: string;
};
export type DraftClip = {
  id: string;
  text: string;
  source: string;
  at: number;
};
export type DraftProposal = {
  id: string;
  baseText: string;
  from: number;
  to: number;
  replacement: string;
  instruction: string;
  model: string;
};
export type DraftDocument = {
  id: string;
  title: string;
  text: string;
  head: string;
  updated: number;
  versions: DraftVersion[];
  clips: DraftClip[];
  proposal?: DraftProposal;
};
export type DraftsSnapshot = {
  documents: DraftDocument[];
  activeId: string | null;
  error?: string;
  saving?: boolean;
};
export type ProposalInput = Pick<
  DraftProposal,
  'from' | 'to' | 'replacement' | 'instruction' | 'model'
>;
export type DraftsStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type DraftsStore = ReturnType<typeof createDraftsStore>;
export const words = (text: string) =>
  text.trim() ? text.trim().split(/\s+/u).length : 0;
const key = 'constructive.drafts.v1';
// getRandomValues is also available in non-secure contexts, where drafts still
// work in temporary mode even though randomUUID and Web Locks are unavailable.
const uid = () =>
  globalThis.crypto.randomUUID?.() ??
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
const welcome = `# A place for your next draft\n\nGood writing rarely arrives all at once. It starts with a thought, gets a little clearer, and becomes something worth sharing.\n\nDrafts gives each of those moments a home. Write in Markdown, select a passage to work on, and keep the versions that matter.\n\n## Make it your own\n\n- Select a sentence to ask for a different take.\n- Paste an agent’s response as a new version.\n- Compare two versions, or restore an earlier direction.\n\nYour text stays in this browser. Nothing is sent to an agent until you ask.\n`;

// Validate at the storage boundary, including nested values used by every pane.
function isDocument(value: unknown): value is DraftDocument {
  if (!value || typeof value !== 'object') return false;
  const d = value as DraftDocument;
  return (
    typeof d.id === 'string' &&
    typeof d.title === 'string' &&
    typeof d.text === 'string' &&
    typeof d.head === 'string' &&
    Number.isFinite(d.updated) &&
    Array.isArray(d.versions) &&
    d.versions.length > 0 &&
    d.versions.every(
      (v) =>
        v &&
        typeof v.id === 'string' &&
        (v.parent === null || typeof v.parent === 'string') &&
        typeof v.text === 'string' &&
        typeof v.message === 'string' &&
        typeof v.author === 'string' &&
        typeof v.starred === 'boolean' &&
        Number.isFinite(v.at)
    ) &&
    d.versions.some((v) => v.id === d.head) &&
    Array.isArray(d.clips) &&
    d.clips.every(
      (c) =>
        c &&
        typeof c.id === 'string' &&
        typeof c.text === 'string' &&
        typeof c.source === 'string' &&
        Number.isFinite(c.at)
    ) &&
    (!d.proposal ||
      (typeof d.proposal.id === 'string' &&
        typeof d.proposal.baseText === 'string' &&
        typeof d.proposal.replacement === 'string' &&
        typeof d.proposal.instruction === 'string' &&
        typeof d.proposal.model === 'string' &&
        Number.isInteger(d.proposal.from) &&
        Number.isInteger(d.proposal.to) &&
        d.proposal.from >= 0 &&
        d.proposal.to >= d.proposal.from &&
        d.proposal.to <= d.proposal.baseText.length))
  );
}

/** Browser-first implementation of the document store; no Workspace state or keys. */
export function createDraftsStore(
  options: {
    storage?: DraftsStorage;
    sample?: boolean;
    /** Serialize the complete read/compare/write operation across writers. */
    withWriteLock?: (write: () => void) => Promise<void>;
  } = {}
) {
  let snapshot: DraftsSnapshot = { documents: [], activeId: null };
  let lastSaved: string | null = null;
  let blocked = false;
  let pendingWrites = Promise.resolve();
  let revision = 0;
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const notify = () => listeners.forEach((fn) => fn());
  function publish(next: DraftsSnapshot) {
    snapshot = next;
    if (options.storage && !blocked) {
      const currentRevision = ++revision;
      const write = () => {
        if (blocked) return;
        if (options.storage!.getItem(key) !== lastSaved) {
          blocked = true;
          throw new Error(
            'Another tab changed your library. Export your work here, then reload to use that library.'
          );
        }
        const encoded = JSON.stringify({
          version: 1,
          documents: next.documents,
          activeId: next.activeId,
        });
        options.storage!.setItem(key, encoded);
        lastSaved = encoded;
        if (currentRevision === revision)
          snapshot = { ...snapshot, saving: false, error: undefined };
      };
      const fail = (error: unknown) => {
        snapshot = {
          ...snapshot,
          saving: false,
          error: `Your changes could not be saved. ${error instanceof Error ? error.message : 'Export a backup before leaving.'}`,
        };
      };
      if (options.withWriteLock) {
        snapshot = { ...snapshot, saving: true };
        pendingWrites = pendingWrites.then(async () => {
          try {
            await options.withWriteLock!(write);
          } catch (error) {
            fail(error);
          }
          notify();
        });
      } else {
        try {
          write();
        } catch (error) {
          fail(error);
        }
      }
    }
    notify();
  }
  const document = (id: string) => snapshot.documents.find((d) => d.id === id);
  function update(id: string, change: (doc: DraftDocument) => DraftDocument) {
    if (!document(id)) throw new Error('This document no longer exists.');
    publish({
      ...snapshot,
      documents: snapshot.documents.map((d) =>
        d.id === id ? { ...change(d), updated: Date.now() } : d
      ),
    });
  }
  function checkpoint(
    id: string,
    message = 'Writing checkpoint',
    author = 'You',
    restoredFrom?: string
  ) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    const doc = document(id);
    if (
      !doc ||
      (!restoredFrom &&
        doc.versions.find((v) => v.id === doc.head)?.text === doc.text)
    )
      return;
    const version: DraftVersion = {
      id: uid(),
      parent: doc.head,
      text: doc.text,
      message,
      author,
      at: Date.now(),
      starred: false,
      ...(restoredFrom ? { restoredFrom } : {}),
    };
    update(id, (d) => ({
      ...d,
      head: version.id,
      versions: [...d.versions, version],
    }));
    return version.id;
  }
  function create(title = 'Untitled draft', text = '') {
    const id = uid();
    const version: DraftVersion = {
      id: uid(),
      parent: null,
      text,
      message: 'First draft',
      author: 'You',
      at: Date.now(),
      starred: false,
    };
    const doc: DraftDocument = {
      id,
      title,
      text,
      head: version.id,
      updated: Date.now(),
      versions: [version],
      clips: [],
    };
    if (snapshot.activeId) checkpoint(snapshot.activeId);
    publish({
      ...snapshot,
      documents: [doc, ...snapshot.documents],
      activeId: id,
    });
    return id;
  }
  try {
    lastSaved = options.storage?.getItem(key) ?? null;
    if (lastSaved) {
      const data: unknown = JSON.parse(lastSaved);
      const saved = data as {
        version: number;
        documents: unknown[];
        activeId: unknown;
      };
      if (
        !saved ||
        saved.version !== 1 ||
        !Array.isArray(saved.documents) ||
        !saved.documents.every(isDocument)
      )
        throw new Error('Unsupported or invalid library.');
      const ids = new Set(saved.documents.map((d) => d.id));
      if (ids.size !== saved.documents.length)
        throw new Error('Duplicate document ids.');
      snapshot = {
        documents: saved.documents,
        activeId:
          typeof saved.activeId === 'string' && ids.has(saved.activeId)
            ? saved.activeId
            : (saved.documents[0]?.id ?? null),
      };
    } else if (options.sample !== false)
      create('A place for your next draft', welcome);
  } catch {
    blocked = true;
    snapshot = {
      ...snapshot,
      error:
        'Your saved library could not be read. It has not been replaced. Export any work from this session before reloading.',
    };
  }
  return {
    /** Wait for already-queued writes; errors remain visible in the snapshot. */
    whenSaved: () => pendingWrites,
    getSnapshot: () => snapshot,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    document,
    create,
    checkpoint,
    open(id: string) {
      if (!document(id)) return;
      if (snapshot.activeId) checkpoint(snapshot.activeId);
      publish({ ...snapshot, activeId: id });
    },
    edit(id: string, text: string) {
      update(id, (d) => ({ ...d, text }));
      clearTimeout(timers.get(id));
      timers.set(
        id,
        setTimeout(() => checkpoint(id), 2000)
      );
    },
    rename(id: string, title: string) {
      update(id, (d) => ({ ...d, title }));
    },
    remove(id: string) {
      clearTimeout(timers.get(id));
      timers.delete(id);
      const documents = snapshot.documents.filter((d) => d.id !== id);
      publish({
        ...snapshot,
        documents,
        activeId:
          snapshot.activeId === id
            ? (documents[0]?.id ?? null)
            : snapshot.activeId,
      });
    },
    pasteVersion(id: string, text: string, message = 'Pasted version') {
      checkpoint(id);
      update(id, (d) => ({ ...d, text, proposal: undefined }));
      checkpoint(id, message, message === 'Pasted version' ? 'Pasted' : 'You');
    },
    restore(id: string, versionId: string) {
      const version = document(id)?.versions.find((v) => v.id === versionId);
      if (!version) throw new Error('This version no longer exists.');
      checkpoint(id);
      update(id, (d) => ({ ...d, text: version.text, proposal: undefined }));
      checkpoint(id, `Restored: ${version.message}`, 'You', versionId);
    },
    branch(id: string, versionId: string) {
      const doc = document(id);
      const version = doc?.versions.find((v) => v.id === versionId);
      if (!doc || !version) throw new Error('This version no longer exists.');
      const branchId = create(`${doc.title} · alternate`, version.text);
      update(branchId, (d) => ({
        ...d,
        versions: [
          {
            ...d.versions[0]!,
            message: `Branched from ${doc.title}: ${version.message}`,
          },
        ],
      }));
      return branchId;
    },
    star(id: string, versionId: string) {
      update(id, (d) => ({
        ...d,
        versions: d.versions.map((v) =>
          v.id === versionId ? { ...v, starred: !v.starred } : v
        ),
      }));
    },
    clip(id: string, text: string) {
      if (text)
        update(id, (d) => ({
          ...d,
          clips: [
            ...d.clips,
            { id: uid(), text, source: d.title, at: Date.now() },
          ],
        }));
    },
    unclip(id: string, clipId: string) {
      update(id, (d) => ({
        ...d,
        clips: d.clips.filter((c) => c.id !== clipId),
      }));
    },
    propose(id: string, input: ProposalInput, baseText?: string) {
      const doc = document(id);
      const base = baseText ?? doc?.text ?? '';
      if (
        !doc ||
        input.from < 0 ||
        input.to < input.from ||
        input.to > base.length
      )
        throw new Error('The selected passage is no longer available.');
      update(id, (d) => ({
        ...d,
        proposal: { id: uid(), baseText: base, ...input },
      }));
    },
    reject(id: string) {
      update(id, (d) => ({ ...d, proposal: undefined }));
    },
    accept(id: string, replacement?: string) {
      const doc = document(id);
      const p = doc?.proposal;
      if (!doc || !p) return;
      if (p.baseText !== doc.text)
        throw new Error(
          'The draft changed after this proposal. Retry with the current text.'
        );
      checkpoint(id);
      update(id, (d) => ({
        ...d,
        text:
          p.baseText.slice(0, p.from) +
          (replacement ?? p.replacement) +
          p.baseText.slice(p.to),
        proposal: undefined,
      }));
      checkpoint(id, p.instruction, p.model);
    },
    exportLibrary: () =>
      JSON.stringify(
        {
          version: 1,
          documents: snapshot.documents,
          activeId: snapshot.activeId,
        },
        null,
        2
      ),
    importLibrary(source: string) {
      const invalidBackup =
        'That file is not a Drafts backup. Choose a JSON file exported from Drafts.';
      let parsed: { version?: unknown; documents?: unknown } | null;
      try {
        parsed = JSON.parse(source);
      } catch {
        throw new Error(invalidBackup);
      }
      if (
        !parsed ||
        parsed.version !== 1 ||
        !Array.isArray(parsed.documents) ||
        !parsed.documents.every(isDocument)
      )
        throw new Error(invalidBackup);
      // Copies get fresh document ids so import cannot overwrite existing work.
      const imported = parsed.documents.map((d) => ({
        ...d,
        id: uid(),
        title: `${d.title} · imported`,
      }));
      publish({
        ...snapshot,
        documents: [...imported, ...snapshot.documents],
      });
      return imported.map((d) => d.id);
    },
    dispose() {
      timers.forEach(clearTimeout);
      timers.clear();
      listeners.clear();
    },
  };
}
