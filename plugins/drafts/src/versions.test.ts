import { describe, expect, it } from 'vitest';
import {
  createWorkspaceStore,
  panesIn,
  updatePane,
  walk,
} from '@constructive-workspace/core';
import drafts from './index.tsx';
import { createDraftsStore } from './store.ts';

describe('Drafts version navigation', () => {
  it('preserves the chosen pair when reopening the current draft in Review', () => {
    const documents = createDraftsStore({ sample: false });
    const original = documents.create('Harbor', 'Original');
    const first = documents.document(original)!.head;
    documents.pasteVersion(original, 'Revised');
    const second = documents.document(original)!.head;
    const workspace = createWorkspaceStore({
      extensions: [drafts],
      layout: 'drafts.review',
      services: { drafts: { documents } },
    });
    const comparison = panesIn(workspace.getState().content).find(
      (p) => p.kind === 'drafts.compare'
    )!;
    workspace.update((state) =>
      updatePane(state, comparison.id, (p) => ({
        ...p,
        context: { before: first, after: second },
      }))
    );
    workspace.run('drafts.open', { document: original });
    expect(
      panesIn(workspace.getState().content).find((p) => p.id === comparison.id)!
        .context
    ).toEqual({ before: first, after: second });
    documents.dispose();
  });
  it('stacks the writing surface with Compare and resets reviews when branching', () => {
    const documents = createDraftsStore({ sample: false });
    const original = documents.create('Harbor', 'Opens in June');
    const first = documents.document(original)!.head;
    documents.pasteVersion(original, 'Opens in July');
    const second = documents.document(original)!.head;
    const workspace = createWorkspaceStore({
      extensions: [drafts],
      layout: 'drafts.write',
      services: { drafts: { documents } },
    });
    workspace.run('drafts.open', { document: original });
    workspace.run('drafts.compare', {
      document: original,
      before: first,
      after: second,
    });
    const compare = () =>
      panesIn(workspace.getState().content).find(
        (p) => p.kind === 'drafts.compare'
      )!;
    expect(
      [...walk(workspace.getState().content)].some(
        (node) =>
          node.type === 'split' &&
          node.direction === 'column' &&
          panesIn(node).some((p) => p.kind === 'drafts.editor') &&
          panesIn(node).some((p) => p.kind === 'drafts.compare')
      )
    ).toBe(true);

    documents.restore(original, first);
    const alternate = documents.branch(original, second);
    workspace.run('drafts.open', { document: alternate });
    expect(compare().context).toEqual({ documentId: alternate });
    expect(documents.document(original)!.text).toBe('Opens in June');
    expect(documents.document(alternate)!.text).toBe('Opens in July');
    expect(
      panesIn(workspace.getState().content).filter(
        (p) => p.kind === 'drafts.compare'
      )
    ).toHaveLength(1);
    documents.dispose();
  });

  it.each(['drafts.review', 'drafts.compactReview'])(
    'opens a branch in %s without adding an editor or squeezing Compare',
    (layout) => {
      const documents = createDraftsStore({ sample: false });
      const original = documents.create('Harbor', 'Original');
      const workspace = createWorkspaceStore({
        extensions: [drafts],
        layout,
        services: { drafts: { documents } },
      });
      workspace.run('drafts.compare', {
        document: original,
        before: documents.document(original)!.head,
      });
      const alternate = documents.branch(
        original,
        documents.document(original)!.head
      );
      workspace.run('drafts.open', { document: alternate });
      const comparison = panesIn(workspace.getState().content).find(
        (p) => p.kind === 'drafts.compare'
      )!;
      expect(
        panesIn(workspace.getState().content).find(
          (p) => p.kind === 'drafts.editor'
        )
      ).toBeUndefined();
      expect(workspace.getState().focus).toBe(comparison.id);
      expect(comparison.context).toEqual({ documentId: alternate });
      expect(documents.getSnapshot().activeId).toBe(alternate);
      workspace.run('workspace.layout', { name: 'drafts.write' });
      workspace.run('drafts.open', { document: alternate });
      expect(
        panesIn(workspace.getState().content).find(
          (p) => p.kind === 'drafts.editor'
        )?.context.documentId
      ).toBe(alternate);
      documents.dispose();
    }
  );
});
