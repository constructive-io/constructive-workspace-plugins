import { describe, expect, it } from 'vitest';
import {
  createWorkspaceStore,
  findPane,
  panesIn,
} from '@constructive-workspace/core';
import drafts from './index.tsx';
import { createDraftsStore } from './store.ts';
import type { DraftAgentContext } from './shared.tsx';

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
      (findPane(store.getState(), partner)!.context as DraftAgentContext)
        .contextClips;
    const include = (document: string, clip: string, included = true) =>
      store.run('drafts.includeClip', {
        id: partner,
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

    // Removed clips cannot be re-added; the next change prunes stale IDs.
    documents.unclip(first, two!.id);
    include(first, two!.id);
    include(first, one!.id);
    expect(choices()?.[first]).toEqual([one!.id]);
    documents.dispose();
  });
});
