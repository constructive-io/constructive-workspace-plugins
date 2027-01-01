import { createWorkspaceStore, panesIn } from '@constructive-workspace/core';
import { describe, expect, it } from 'vitest';

import drafts from './index.tsx';
import { type DraftsSession, readReview } from './session.ts';
import { createDraftsStore } from './store.ts';

describe('Drafts session context', () => {
  it('retains multiple included passages through tab and document switches', () => {
    const documents = createDraftsStore({ sample: false });
    const first = documents.create('First', 'One. Two.');
    documents.clip(first, 'One.');
    documents.clip(first, 'Two.');
    const second = documents.create('Second', 'Other.');
    documents.clip(second, 'Other.');
    const store = createWorkspaceStore({
      extensions: [drafts],
      layout: 'drafts.write',
      services: { drafts: { documents } },
    });
    const panes = panesIn(store.getState().content);
    const partner = panes.find((p) => p.kind === 'drafts.agent')!.id;
    const clips = panes.find((p) => p.kind === 'drafts.clips')!.id;
    const choices = () =>
      (store.getState().transient.drafts as DraftsSession | undefined)
        ?.contextClips;
    const include = (document: string, clip: string, included = true) =>
      store.run('drafts.includeClip', {
        document,
        clip,
        included,
      });
    const [one, two] = documents.document(first)!.clips;
    const other = documents.document(second)!.clips[0]!;

    store.run('drafts.open', { document: first });
    include(first, one!.id);
    include(first, two!.id);
    include(first, one!.id); // A repeated include must not duplicate context.
    store.run('workspace.focus', { id: clips });
    store.run('workspace.focus', { id: partner });
    expect(choices()?.[first]).toEqual([one!.id, two!.id]);

    store.run('drafts.open', { document: second });
    expect(choices()?.[second]).toBeUndefined();
    include(second, other.id);
    store.run('drafts.open', { document: first });
    expect(choices()?.[first]).toEqual([one!.id, two!.id]);
    include(first, one!.id, false);
    expect(choices()?.[first]).toEqual([two!.id]);
    expect(choices()?.[second]).toEqual([other.id]);

    store.run('workspace.layout', { name: 'drafts.review' });
    store.run('workspace.layout', { name: 'drafts.write' });
    expect(choices()?.[first]).toEqual([two!.id]);
    expect(choices()?.[second]).toEqual([other.id]);

    // Removed clips cannot be re-added; the next change prunes stale IDs.
    documents.unclip(first, two!.id);
    include(first, two!.id);
    include(first, one!.id);
    expect(choices()?.[first]).toEqual([one!.id]);
    documents.dispose();
  });

  it('retains review decisions across compact tabs and modes, but never against changed text', () => {
    const documents = createDraftsStore({ sample: false });
    const id = documents.create('Review', 'Old text');
    const before = documents.document(id)!.head;
    documents.pasteVersion(id, 'New text');
    const after = documents.document(id)!.head;
    documents.pasteVersion(id, 'Another text');
    const store = createWorkspaceStore({
      extensions: [drafts],
      layout: 'drafts.compactReview',
      services: { drafts: { documents } },
    });
    const session = () =>
      store.getState().transient.drafts as DraftsSession | undefined;
    const review = {
      ...readReview(session(), documents.document(id)!, { before, after }),
      decisions: { '0:0': 'discard' as const },
    };
    store.run('drafts.reviewState', { document: id, review });
    const panes = panesIn(store.getState().content);
    store.run('workspace.focus', {
      id: panes.find((p) => p.kind === 'drafts.versions')!.id,
    });
    store.run('workspace.focus', {
      id: panes.find((p) => p.kind === 'drafts.compare')!.id,
    });
    expect(readReview(session(), documents.document(id)!)).toEqual(review);
    store.run('workspace.layout', { name: 'drafts.compact' });
    store.run('workspace.layout', { name: 'drafts.compactReview' });
    // A new pane has no context: the exact non-default version pair survives.
    expect(readReview(session(), documents.document(id)!)).toEqual(review);
    expect(
      readReview(session(), documents.document(id)!, {
        before,
        after: 'working',
      }).decisions
    ).toEqual({});
    const second = documents.create('Another draft', 'Different text');
    store.run('drafts.open', { document: second });
    expect(
      readReview(session(), documents.document(second)!).decisions
    ).toEqual({});
    store.run('drafts.open', { document: id });
    expect(readReview(session(), documents.document(id)!)).toEqual(review);
    // Text imports create a draft; backups select a freshly imported copy.
    const importedText = documents.create('Imported text', 'Imported content');
    store.run('drafts.open', { document: importedText });
    store.run('drafts.open', { document: id });
    expect(readReview(session(), documents.document(id)!)).toEqual(review);
    const imported = documents.importLibrary(documents.exportLibrary());
    store.run('drafts.open', { document: imported[0]! });
    expect(
      readReview(session(), documents.document(imported[0]!)!).decisions
    ).toEqual({});
    store.run('drafts.open', { document: id });
    expect(readReview(session(), documents.document(id)!)).toEqual(review);
    documents.dispose();
  });

  it('does not revive discards after changing and returning to a comparison', () => {
    const documents = createDraftsStore({ sample: false });
    const id = documents.create('Review', 'Old text');
    const before = documents.document(id)!.head;
    documents.edit(id, 'New text');
    const store = createWorkspaceStore({
      extensions: [drafts],
      layout: 'drafts.review',
      services: { drafts: { documents } },
    });
    const session = () =>
      store.getState().transient.drafts as DraftsSession | undefined;
    const read = () =>
      readReview(session(), documents.document(id)!, {
        before,
        after: 'working',
      });
    store.run('drafts.reviewState', {
      document: id,
      review: { ...read(), decisions: { '0:0': 'discard' } },
    });
    expect(read().decisions).toEqual({ '0:0': 'discard' });
    documents.edit(id, 'Newer text');
    // Compare synchronizes an empty decision map even without a button click.
    store.run('drafts.reviewState', { document: id, review: read() });
    documents.edit(id, 'New text');
    expect(read().decisions).toEqual({});
    documents.dispose();
  });

  it('advances automatic baselines after saving without moving an explicitly selected pair', () => {
    const documents = createDraftsStore({ sample: false });
    const id = documents.create('Review', 'First');
    const first = documents.document(id)!.head;
    documents.pasteVersion(id, 'Second');
    const second = documents.document(id)!.head;
    const automatic = readReview(undefined, documents.document(id)!);
    const selected = readReview(undefined, documents.document(id)!, {
      before: first,
      after: second,
    });
    documents.pasteVersion(id, 'Third');
    expect(
      readReview({ reviews: { [id]: automatic } }, documents.document(id)!)
        .beforeId
    ).toBe(second);
    expect(
      readReview({ reviews: { [id]: selected } }, documents.document(id)!)
    ).toEqual(selected);
    documents.dispose();
  });

  it('preserves decisions when the same automatic pair is explicitly reopened', () => {
    const documents = createDraftsStore({ sample: false });
    const id = documents.create('Review', 'Before');
    documents.edit(id, 'After');
    const automatic = {
      ...readReview(undefined, documents.document(id)!),
      decisions: { '0:0': 'discard' as const },
      view: 'split' as const,
    };
    const pinned = readReview(
      { reviews: { [id]: automatic } },
      documents.document(id)!,
      { before: automatic.beforeId, after: 'working' }
    );
    expect(pinned).toEqual({ ...automatic, pinnedPair: true });
    documents.dispose();
  });
});
