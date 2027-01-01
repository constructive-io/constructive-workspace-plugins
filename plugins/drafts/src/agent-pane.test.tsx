// @vitest-environment jsdom
import type { PaneProps } from '@constructive-workspace/core';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import Agent from './agent-pane.tsx';
import { fingerprint, readSelection, useDraft } from './shared.tsx';
import { createDraftsStore } from './store.ts';

vi.mock('./shared.tsx', async (original) => ({
  ...(await original<typeof import('./shared.tsx')>()),
  useDraft: vi.fn(),
}));

let documents: ReturnType<typeof createDraftsStore>;
let id: string;
let selection: ReturnType<typeof readSelection>;
let root: ReturnType<typeof createRoot>;
let container: HTMLDivElement;
const propose = vi.fn();
const run = vi.fn();
const connection = { configured: true, ready: true, providers: [] };
const pane = { id: 'agent', follow: { pane: 'editor' } } as PaneProps['pane'];
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === label
  )!;
const render = () =>
  root.render(<Agent pane={pane} focused store={{} as PaneProps['store']} />);
const typeInstruction = async (text: string) => {
  const input = container.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const capture = (from: number, to: number) => {
  const text = documents.document(id)!.text;
  selection = {
    documentId: id,
    from,
    to,
    text: text.slice(from, to),
    fingerprint: fingerprint(text),
  };
};

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  propose.mockReset().mockResolvedValue({ text: 'Improved.', model: 'Test' });
  run.mockReset();
  selection = undefined;
  documents = createDraftsStore({ sample: false });
  id = documents.create('Test', 'Keep. Improve. End.');
  vi.mocked(useDraft).mockImplementation(() => {
    const snapshot = React.useSyncExternalStore(
      documents.subscribe,
      documents.getSnapshot
    );
    return {
      workspace: {
        services: {
          inference: {
            getSnapshot: () => connection,
            subscribe: () => () => {},
          },
        },
        run,
      },
      service: { documents, agent: { propose } },
      store: documents,
      snapshot,
      doc: snapshot.documents.find((doc) => doc.id === id),
      selection,
    } as unknown as ReturnType<typeof useDraft>;
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  documents.dispose();
  container.remove();
  vi.unstubAllGlobals();
});

it('ignores collapsed selection reports rather than sending an empty target', () => {
  capture(0, 0);
  expect(readSelection([JSON.stringify(selection)])).toBeUndefined();
  capture(6, 14);
  expect(readSelection([JSON.stringify(selection)])?.text).toBe('Improve.');
});

it('clears the selected context and old prompt after accepting a scoped suggestion', async () => {
  capture(6, 14);
  documents.propose(id, {
    from: 6,
    to: 14,
    replacement: 'Better.',
    instruction: 'Improve this',
    model: 'Test',
  });
  await act(async () => render());
  await typeInstruction('Improve this');
  await act(async () => button('Accept').click());
  expect(documents.document(id)!.text).toBe('Keep. Better. End.');
  expect(run).toHaveBeenCalledWith('workspace.select', {
    id: 'agent',
    items: [],
  });
  expect(container.querySelector('textarea')?.value).toBe('');
});

it('preserves a new unsent follow-up prompt when accepting a suggestion', async () => {
  documents.propose(id, {
    from: 6,
    to: 14,
    replacement: 'Better.',
    instruction: 'Improve this',
    model: 'Test',
  });
  await act(async () => render());
  await typeInstruction('Now make the ending warmer');
  await act(async () => button('Accept').click());
  expect(container.querySelector('textarea')?.value).toBe(
    'Now make the ending warmer'
  );
});

it('retries a stale whole-draft proposal against the latest draft without requiring selection', async () => {
  const text = documents.document(id)!.text;
  documents.propose(id, {
    from: 0,
    to: text.length,
    replacement: 'Old result',
    instruction: 'Improve',
    model: 'Test',
  });
  documents.edit(id, 'My new draft.');
  capture(0, 2);
  await act(async () => render());
  expect(button('Accept').disabled).toBe(true);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    'latest draft'
  );
  await act(async () => button('Retry').click());
  expect(propose.mock.calls[0]![0]).toMatchObject({
    document: 'My new draft.',
    from: 0,
    to: 13,
    instruction: 'Improve',
  });
  expect(documents.document(id)!.text).toBe('My new draft.');
});

it('never widens a stale passage retry to the whole draft', async () => {
  documents.propose(id, {
    from: 6,
    to: 14,
    replacement: 'Old result',
    instruction: 'Improve',
    model: 'Test',
  });
  documents.edit(id, 'New. Improve. End.');
  await act(async () => render());
  await act(async () => button('Retry').click());
  expect(propose).not.toHaveBeenCalled();
  capture(5, 13);
  await act(async () => render());
  await act(async () => button('Retry').click());
  expect(propose.mock.calls[0]![0]).toMatchObject({ from: 5, to: 13 });
});

it('cancels Stop activation without resubmitting when the pending request ends', async () => {
  propose.mockImplementationOnce(
    (_request, signal: AbortSignal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason))
      )
  );
  await act(async () => render());
  await typeInstruction('Make clearer');
  await act(async () =>
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  );
  const stop = button('Stop');
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  await act(async () => stop.dispatchEvent(click));
  expect(click.defaultPrevented).toBe(true);
  expect(stop.isConnected).toBe(false);
  expect(propose).toHaveBeenCalledTimes(1);
  expect(propose.mock.calls[0]![1].aborted).toBe(true);
  expect(
    container.querySelector('[aria-label="Request suggestion"]')
  ).not.toBeNull();
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(documents.document(id)!.proposal).toBeUndefined();
  expect(documents.document(id)!.text).toBe('Keep. Improve. End.');
  expect(container.querySelector('textarea')?.value).toBe('Make clearer');
});

it('offers an inline retry after failure and retains the original request scope', async () => {
  capture(6, 14);
  propose.mockRejectedValueOnce(
    new Error('Connection failed. Your draft is unchanged.')
  );
  await act(async () => render());
  const input = container.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )!.set!.call(input, 'Make clearer');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () =>
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  );
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    'Connection failed'
  );
  capture(0, 5);
  await act(async () => render());
  await act(async () => button('Try again').click());
  expect(propose).toHaveBeenCalledTimes(2);
  expect(propose.mock.calls[1]![0]).toMatchObject({
    from: 6,
    to: 14,
    instruction: 'Make clearer',
  });
  expect(documents.document(id)!.text).toBe('Keep. Improve. End.');
  expect(container.querySelector('[role="alert"]')).toBeNull();
});
