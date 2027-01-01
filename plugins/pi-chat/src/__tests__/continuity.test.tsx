// @vitest-environment jsdom
import {
  createWorkspaceStore,
  findPane,
  openPane,
  type PaneNode,
} from '@constructive-workspace/core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type {
  PiChatMachinesSnapshot,
  PiChatSyncSnapshot,
} from '../continuity.ts';
import ContinuityPane from '../continuity-pane.tsx';
import { createDemoPiChat } from '../demo.ts';
import extension from '../index.ts';
import MachinesPane from '../machines-pane.tsx';
import type { PiChatSummary } from '../model.ts';
import type { PiChatContext } from '../pane.tsx';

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

function button(label: string) {
  return [...container.querySelectorAll('button')].find(
    (node) =>
      (node.getAttribute('aria-label') ?? node.textContent?.trim()) === label
  )!;
}

it('starts a chat on the selected machine only after the host accepts the placement', async () => {
  const placement = { kind: 'machine', id: 'studio' } as const;
  const snapshot: PiChatMachinesSnapshot = {
    status: 'ready',
    targets: [
      { placement, label: 'Studio', status: 'available' },
      {
        placement: { kind: 'machine', id: 'build' },
        label: 'Build',
        status: 'offline',
      },
    ],
  };
  const createSession = vi
    .fn<() => Promise<PiChatSummary>>()
    .mockRejectedValueOnce(new Error('Host unavailable'))
    .mockResolvedValueOnce({ id: 'on-studio', title: 'New chat' });
  const refresh = vi.fn(async () => {});
  const store = createWorkspaceStore({
    extensions: [extension],
    services: {
      piChatMachines: {
        getSnapshot: () => snapshot,
        subscribe: () => () => {},
        createSession,
        refresh,
      },
    },
  });
  await act(async () => {
    openPane(store, 'pi-chat.machines', { id: 'machines' });
    const pane = findPane(store.getState(), 'machines')!;
    root.render(<MachinesPane store={store} pane={pane} focused />);
  });
  expect(button('New chat on Build').disabled).toBe(true);
  await act(async () => button('Refresh').click());
  expect(refresh).toHaveBeenCalledOnce();
  await act(async () => button('New chat on Studio').click());
  expect(container.textContent).toContain('Could not start a conversation');
  expect(findPane(store.getState(), 'pi-chat-transcript')).toBeUndefined();
  await act(async () => button('New chat on Studio').click());
  expect(createSession).toHaveBeenLastCalledWith(placement);
  expect(findPane(store.getState(), 'pi-chat-transcript')?.context).toEqual({
    sessionId: 'on-studio',
  });
});

it('syncs through the host, displays incoming sessions, and opens one for resume', async () => {
  const chat = createDemoPiChat();
  let snapshot: PiChatSyncSnapshot = { status: 'signed-out' };
  let sessions: PiChatSummary[] = [{ id: 'local', title: 'Local chat' }];
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const publish = () => listeners.forEach((listener) => listener());
  const syncNow = vi.fn(async () => {
    snapshot = { status: 'ready', lastSyncedAt: 0 };
    sessions = [
      ...sessions,
      { id: 'remote', title: 'From my laptop', source: 'remote' },
    ];
    publish();
  });
  const store = createWorkspaceStore({
    extensions: [extension],
    services: {
      piChat: { ...chat, listSessions: () => sessions, subscribe },
      piChatSync: { getSnapshot: () => snapshot, subscribe, syncNow },
    },
  });
  await act(async () => {
    openPane(store, 'pi-chat.chat', {
      id: 'pi-chat-transcript',
      context: { sessionId: 'local' },
    });
    openPane(store, 'pi-chat.continuity', { id: 'continuity' });
    const pane = findPane(store.getState(), 'continuity')!;
    root.render(<ContinuityPane store={store} pane={pane} focused />);
  });
  expect(button('Sync now').disabled).toBe(true);
  expect(button('Resume Local chat').textContent).toContain('This device');
  await act(async () => {
    snapshot = { status: 'ready' };
    publish();
  });
  await act(async () => button('Sync now').click());
  expect(syncNow).toHaveBeenCalledOnce();
  expect(container.textContent).toContain('Last synced');
  expect(button('Resume From my laptop').textContent).toContain('Other device');
  await act(async () => button('Resume From my laptop').click());
  const pane = findPane(
    store.getState(),
    'pi-chat-transcript'
  ) as PaneNode<PiChatContext>;
  expect(pane.context.sessionId).toBe('remote');
  expect(store.getState().focus).toBe('pi-chat-transcript');
});
