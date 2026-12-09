import { describe, expect, it } from 'vitest';

import { createWorkspaceStore, findPane } from '@constructive-workspace/core';

import notes from '../index.ts';
import { setText } from '../notes.tsx';

describe('the notes plugin', () => {
  it('keeps its text in the pane context, and undoes an edit', () => {
    const store = createWorkspaceStore({
      extensions: [notes],
      layout: 'notes.page',
    });
    expect(store.registry.refused).toEqual([]);
    const text = () => findPane(store.getState(), 'notes')?.context.text;
    expect(text()).toBe('');
    setText(store, 'notes', 'milk');
    expect(text()).toBe('milk');
    store.undo();
    expect(text()).toBe('');
  });
});
