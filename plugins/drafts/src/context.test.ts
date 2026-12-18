import { describe, expect, it } from 'vitest';
import { createWorkspaceStore, panesIn } from '@constructive-workspace/core';
import drafts from './index.tsx';
import { createDraftsStore } from './store.ts';
import { readReview, type DraftsSession } from './session.ts';

describe('Writing partner clip context', () => {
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
    const store = createWorkspaceStore({
      extensions: [drafts],
      layout: 'drafts.compactReview',
      services: { drafts: { documents } },
    });
    const session = () =>
      store.getState().transient.drafts as DraftsSession | undefined;
    const review = {
      ...readReview(session(), id, 'Old text', 'New text'),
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
    expect(readReview(session(), id, 'Old text', 'New text')).toEqual(review);
    store.run('workspace.layout', { name: 'drafts.compact' });
    store.run('workspace.layout', { name: 'drafts.compactReview' });
    expect(readReview(session(), id, 'Old text', 'New text')).toEqual(review);
    expect(
      readReview(session(), id, 'Other old text', 'New text').decisions
    ).toEqual({});
    expect(
      readReview(session(), id, 'Old text', 'Newer text').decisions
    ).toEqual({});
    expect(
      readReview(session(), 'another-draft', 'Old text', 'New text').decisions
    ).toEqual({});
    documents.dispose();
  });
});
