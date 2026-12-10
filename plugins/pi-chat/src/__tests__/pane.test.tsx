// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import {
  createWorkspaceStore,
  openPane,
  findPane,
  type PaneNode,
} from '@constructive-workspace/core';
import extension from '../index.ts';
import { createDemoPiChat } from '../demo.ts';
import PiChatPane, { type PiChatContext } from '../pane.tsx';

it('opens a registered chat, shows approval, and renders the denial', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    const store = createWorkspaceStore({
      extensions: [extension],
      services: { piChat: createDemoPiChat() },
    });
    openPane(store, 'pi-chat.chat', {
      id: 'test',
      context: { sessionId: 'welcome' },
    });
    const pane = findPane(store.getState(), 'test') as PaneNode<PiChatContext>;
    await act(async () =>
      root.render(<PiChatPane pane={pane} store={store} focused />)
    );
    const button = (label: string) =>
      [...container.querySelectorAll('button')].find((node) =>
        node.textContent?.includes(label)
      )!;
    await act(async () => button('Explore the workspace').click());
    await act(() => vi.advanceTimersByTimeAsync(790).then(() => undefined));
    expect(container.textContent).toContain('Allow Pi to read this file?');
    await act(async () => button('Deny').click());
    await act(() => vi.advanceTimersByTimeAsync(530).then(() => undefined));
    expect(container.textContent).toContain('I skipped the file.');
    expect(container.textContent).not.toContain('Approval required');
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
