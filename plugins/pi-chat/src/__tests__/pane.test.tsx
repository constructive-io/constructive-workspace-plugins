// @vitest-environment jsdom
import {
  createWorkspaceStore,
  findPane,
  openPane,
  type PaneNode,
} from '@constructive-workspace/core';
import { act, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { createDemoPiChat } from '../demo.ts';
import extension from '../index.ts';
import type { PiChatService } from '../model.ts';
import PiChatPane, { type PiChatContext } from '../pane.tsx';
import SessionsPane from '../sessions-pane.tsx';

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
      id: 'pi-chat-transcript',
      context: { sessionId: 'welcome' },
    });
    function ChatLayout() {
      const pane = useSyncExternalStore(store.subscribe, () =>
        findPane(store.getState(), 'pi-chat-transcript')
      ) as PaneNode<PiChatContext>;
      return (
        <>
          <SessionsPane pane={pane} store={store} focused={false} />
          <PiChatPane pane={pane} store={store} focused />
        </>
      );
    }
    await act(async () => root.render(<ChatLayout />));
    const button = (label: string) =>
      [...container.querySelectorAll('button')].find((node) =>
        node.textContent?.includes(label)
      )!;
    const model = () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Model"]')!;
    expect(model().disabled).toBe(false);
    await act(async () => button('New chat').click());
    expect(
      container.querySelector('nav')?.querySelectorAll('button')
    ).toHaveLength(1);
    await act(async () => button('Explore the workspace').click());
    await act(() => vi.advanceTimersByTimeAsync(790).then(() => undefined));
    expect(container.textContent).toContain('Allow Pi to read this file?');
    expect(
      container
        .querySelector('nav')
        ?.querySelector('[aria-current]')
        ?.textContent?.trim()
    ).toMatch(/^Use the read tool/);
    expect(model().disabled).toBe(true);
    expect(container.textContent).toContain('Settings locked during turn');
    expect(
      document.getElementById(model().getAttribute('aria-describedby') ?? '')
        ?.textContent
    ).toBe('Settings locked during turn');
    await act(async () => button('Deny').click());
    await act(() => vi.advanceTimersByTimeAsync(530).then(() => undefined));
    expect(container.textContent).toContain('I skipped the file.');
    expect(container.textContent).not.toContain('Approval required');
    expect(model().disabled).toBe(false);
    expect(model().hasAttribute('aria-describedby')).toBe(false);
    const textarea = () => container.querySelector('textarea')!;
    const setValue = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )!.set!;
    await act(async () => {
      setValue.call(textarea(), 'Stay in this chat');
      textarea().dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('New chat').click());
    expect(textarea().value).toBe('');
    await act(async () => button('Use the read tool').click());
    expect(textarea().value).toBe('Stay in this chat');
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('reacts to a live chat service without remounting the pane', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const demo = createDemoPiChat();
  const live = createDemoPiChat();
  const listeners = new Set<() => void>();
  let mode: PiChatService['mode'] = 'demo';
  const getSession = vi.fn((id: string) =>
    (mode === 'demo' ? demo : live).getSession(id)
  );
  const service: PiChatService = {
    ...demo,
    get mode() {
      return mode;
    },
    getSession,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  try {
    const store = createWorkspaceStore({
      extensions: [extension],
      services: { piChat: service },
    });
    openPane(store, 'pi-chat.chat', { id: 'chat' });
    const pane = findPane(store.getState(), 'chat') as PaneNode<PiChatContext>;
    await act(async () =>
      root.render(<PiChatPane pane={pane} store={store} focused />)
    );
    expect(container.textContent).toContain('Pi · Demo');
    expect(getSession).toHaveLastReturnedWith(demo.getSession('chat'));
    await act(async () => {
      mode = 'live';
      listeners.forEach((listener) => listener());
    });
    expect(container.textContent).toContain('Pi · Live');
    expect(getSession).toHaveLastReturnedWith(live.getSession('chat'));
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
