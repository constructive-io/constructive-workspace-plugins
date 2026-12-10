// @vitest-environment jsdom

import { act, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  findPane,
  pane,
  type PaneNode,
} from '@constructive-workspace/core';

import notes from '../index.ts';
import Notes, { type NotesContext } from '../notes.tsx';

const host = defineExtension({
  id: 'host',
  apiVersion: API_VERSION,
  layouts: {
    overview: {
      title: 'Overview',
      build: () => pane('notes.notes'),
    },
  },
});

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function mountNotes() {
  const store = createWorkspaceStore({
    extensions: [notes, host],
    layout: 'host.overview',
  });

  function TestPane() {
    const state = useSyncExternalStore(store.subscribe, store.getState);
    const node = findPane(state, 'notes') as PaneNode<NotesContext>;
    return <Notes pane={node} store={store} focused />;
  }

  act(() => root.render(<TestPane />));
  return { store, textarea: container.querySelector('textarea')! };
}

function typeText(textarea: HTMLTextAreaElement, text: string) {
  const { set } = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value'
  )!;
  act(() => {
    set!.call(textarea, text);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('Notes pane', () => {
  it('clears the textarea when undo restores a layout pane without text', () => {
    const { store, textarea } = mountNotes();
    const saved = () => findPane(store.getState(), 'notes')?.context.text;
    expect(saved()).toBeUndefined();
    expect(textarea.value).toBe('');

    act(() => textarea.focus());
    typeText(textarea, 'First edit');
    act(() => textarea.blur());
    expect(saved()).toBe('First edit');

    act(() => void store.undo());
    expect(saved()).toBeUndefined();
    expect(textarea.value).toBe('');
  });

  it('keeps native undo and redo local until an edit ends', () => {
    const { textarea } = mountNotes();
    const workspaceKey = vi.fn();
    window.addEventListener('keydown', workspaceKey);

    function press(key: string, modifiers: KeyboardEventInit) {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...modifiers,
      });
      textarea.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }

    try {
      act(() => textarea.focus());
      press('z', { ctrlKey: true });
      expect(workspaceKey).toHaveBeenCalledTimes(1);

      typeText(textarea, 'Draft');
      press('z', { ctrlKey: true });
      expect(workspaceKey).toHaveBeenCalledTimes(1);

      // Native undo may return to the saved value, but redo still belongs here.
      typeText(textarea, '');
      press('Z', { metaKey: true, shiftKey: true });
      expect(workspaceKey).toHaveBeenCalledTimes(1);
      press('k', { ctrlKey: true });
      expect(workspaceKey).toHaveBeenCalledTimes(2);

      act(() => textarea.blur());
      act(() => textarea.focus());
      press('z', { metaKey: true });
      expect(workspaceKey).toHaveBeenCalledTimes(3);
    } finally {
      window.removeEventListener('keydown', workspaceKey);
    }
  });
});
