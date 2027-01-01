import { describe, expect, it, vi } from 'vitest';

import { createDraftsStore } from './store.ts';

// Public store contract: snapshots must survive reload, restores must append,
// stale proposals must never overwrite typing, and a failed write must be visible.
const memory = () => {
  let data: string | null = null;
  return {
    getItem: () => data,
    setItem: (_key: string, value: string) => {
      data = value;
    },
  };
};
describe('Drafts editing lifecycle', () => {
  it('reports when a checkpoint is new versus already captured by autosave', () => {
    vi.useFakeTimers();
    const store = createDraftsStore({ sample: false });
    const id = store.create('An essay', 'First');
    store.edit(id, 'Second');
    const saved = store.checkpoint(id, 'Saved checkpoint');
    expect(saved).toBe(store.document(id)!.head);
    expect(saved).toBeTypeOf('string');
    expect(store.checkpoint(id, 'Saved checkpoint')).toBeUndefined();
    store.edit(id, 'Third');
    vi.advanceTimersByTime(2500);
    expect(store.checkpoint(id, 'Saved checkpoint')).toBeUndefined();
    expect(store.document(id)!.versions.map((v) => v.text)).toEqual([
      'First',
      'Second',
      'Third',
    ]);
    store.dispose();
    vi.useRealTimers();
  });
  it('imports backup copies without replacing existing text or history', () => {
    const storage = memory();
    const store = createDraftsStore({ storage, sample: false });
    const original = store.create('Essay', 'First thought');
    store.edit(original, 'Working copy');
    store.checkpoint(original, 'Revision');
    store.clip(original, 'Working');
    const before = store.document(original)!;
    const imported = store.importLibrary(store.exportLibrary());
    expect(imported).toHaveLength(1);
    expect(imported[0]).not.toBe(original);
    expect(store.document(original)).toEqual(before);
    expect(store.document(imported[0]!)).toEqual({
      ...before,
      id: imported[0],
      title: 'Essay · imported',
    });
    const reloaded = createDraftsStore({ storage, sample: false });
    expect(reloaded.getSnapshot().documents).toEqual(
      store.getSnapshot().documents
    );
    store.dispose();
    reloaded.dispose();
  });
  it.each(['null', '{invalid', '[]', '{}', '{"version":1,"documents":[null]}'])(
    'rejects invalid backup %s with a useful message and no library changes',
    (source) => {
      const store = createDraftsStore({ sample: false });
      store.create('Keep me', 'Existing writing');
      const before = store.exportLibrary();
      expect(() => store.importLibrary(source)).toThrow(/not a Drafts backup/);
      expect(store.exportLibrary()).toBe(before);
      store.dispose();
    }
  );
  it('accepts an empty backup without clearing existing drafts', () => {
    const store = createDraftsStore({ sample: false });
    const original = store.create('Keep me', 'Existing writing');
    expect(store.importLibrary('{"version":1,"documents":[]}')).toEqual([]);
    expect(store.getSnapshot().documents.map((d) => d.id)).toEqual([original]);
    store.dispose();
  });
  it('serializes overlapping tab saves and retains the losing writer for recovery', async () => {
    const storage = memory();
    let queue = Promise.resolve();
    const withWriteLock = (write: () => void) => {
      const result = queue.then(write);
      queue = result.catch(() => {});
      return result;
    };
    const seed = createDraftsStore({ storage, withWriteLock, sample: false });
    const id = seed.create('Shared', 'Original');
    await seed.whenSaved();
    seed.dispose();
    const first = createDraftsStore({ storage, withWriteLock });
    const second = createDraftsStore({ storage, withWriteLock });
    first.edit(id, 'First writer');
    second.edit(id, 'Second writer');
    expect(first.getSnapshot().saving).toBe(true);
    await Promise.all([first.whenSaved(), second.whenSaved()]);
    const reloaded = createDraftsStore({ storage, sample: false });
    expect(reloaded.document(id)?.text).toBe('First writer');
    expect(first.getSnapshot().saving).toBe(false);
    expect(first.getSnapshot().error).toBeUndefined();
    expect(second.getSnapshot().error).toMatch(/another tab changed/i);
    expect(second.document(id)?.text).toBe('Second writer');
    first.dispose();
    second.dispose();
    reloaded.dispose();
  });
  it('keeps working copies across reload and restores without overwriting history', () => {
    const storage = memory();
    const store = createDraftsStore({ storage, sample: false });
    const id = store.create('An essay', 'First draft');
    const first = store.getSnapshot().documents[0]!.head;
    store.edit(id, 'A better draft');
    store.checkpoint(id, 'Tighten the thought');
    store.edit(id, 'Not yet checkpointed');
    store.dispose();
    const reloaded = createDraftsStore({ storage });
    expect(reloaded.document(id)?.text).toBe('Not yet checkpointed');
    reloaded.restore(id, first);
    const restored = reloaded.document(id)!;
    expect(restored.text).toBe('First draft');
    expect(restored.versions.some((v) => v.text === 'A better draft')).toBe(
      true
    );
    expect(
      restored.versions.some((v) => v.text === 'Not yet checkpointed')
    ).toBe(true);
    expect(restored.versions.at(-1)?.restoredFrom).toBe(first);
    expect(restored.versions[0]?.text).toBe('First draft');
    reloaded.dispose();
  });
  it('accepts only the selected range, preserving the rest, and refuses stale proposals', () => {
    const store = createDraftsStore({ sample: false });
    const id = store.create('Scope', 'Keep. Fix this. Keep too.');
    store.propose(id, {
      from: 6,
      to: 15,
      replacement: 'Fixed.',
      instruction: 'Fix',
      model: 'Test',
    });
    store.accept(id);
    expect(store.document(id)?.text).toBe('Keep. Fixed. Keep too.');
    expect(store.document(id)?.versions.at(-1)?.message).toBe('Fix');
    store.propose(id, {
      from: 0,
      to: 5,
      replacement: 'Changed.',
      instruction: 'Change',
      model: 'Test',
    });
    store.edit(id, 'User typed something else.');
    expect(() => store.accept(id)).toThrow(/changed/);
    expect(store.document(id)?.text).toBe('User typed something else.');
    store.dispose();
  });
  it('groups typing into an automatic version, while reporting persistence failures', () => {
    vi.useFakeTimers();
    const store = createDraftsStore({
      sample: false,
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('Quota');
        },
      },
    });
    const id = store.create('Local', 'One');
    store.edit(id, 'One two');
    store.edit(id, 'One two three');
    vi.advanceTimersByTime(2500);
    expect(store.document(id)?.versions.map((v) => v.text)).toEqual([
      'One',
      'One two three',
    ]);
    expect(store.getSnapshot().error).toMatch(/could not be saved/i);
    store.dispose();
    vi.useRealTimers();
  });
  it('does not replace unreadable or externally changed storage', () => {
    let saved = '{invalid';
    const storage = {
      getItem: () => saved,
      setItem: (_key: string, value: string) => {
        saved = value;
      },
    };
    const store = createDraftsStore({ storage });
    store.create('Recoverable', 'In memory');
    expect(saved).toBe('{invalid');
    expect(store.getSnapshot().error).toMatch(/read/);
    store.dispose();
  });
});
