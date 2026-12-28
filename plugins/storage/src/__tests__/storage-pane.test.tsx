// @vitest-environment jsdom
import { pane } from '@constructive-workspace/core';
import { WorkspaceProvider } from '@constructive-workspace/core/react';
import { createConstructiveWorkspace } from '@constructive-workspace/plugin-constructive';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import type { Storage } from '../api.ts';
import StoragePane from '../storage-pane.tsx';

const databaseId = '3f84179d-c128-4db3-b464-7a0b81ef4901';
const file = {
  id: 'file-1',
  bucketId: 'bucket-1',
  key: 'demo/photo.png',
  filename: 'photo.png',
  mimeType: 'image/png',
  size: 2048,
  status: 'UPLOADED',
  rejectionReason: null,
  createdAt: '2026-12-01T12:00:00Z',
};

it('gives the browser the whole pane and opens a file in the detail sheet', async () => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const { store, dispose } = createConstructiveWorkspace({ apis: [] });
  const url = 'https://objects.example.test/photo.png';
  store.services.storageDemo = {
    databaseId,
    storage: {
      listBuckets: async () => [
        { id: 'bucket-1', key: 'assets', isPublic: false, physicalName: 'a' },
      ],
      listFiles: async () => [file],
      downloadUrl: async () => url,
    } as unknown as Storage,
  };
  try {
    await act(async () =>
      root.render(
        <WorkspaceProvider store={store}>
          <StoragePane
            focused
            pane={{ ...pane('storage.browser'), id: 'storage', context: {} }}
            store={store}
          />
        </WorkspaceProvider>
      )
    );
    expect(container.textContent).not.toContain('Database ID');
    const open = await vi.waitFor(() => {
      const found = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Open details for photo.png"]'
      );
      expect(found).not.toBeNull();
      return found!;
    });
    await act(async () => open.click());
    await vi.waitFor(() => {
      const sheet = document.querySelector('[role="dialog"]');
      expect(sheet?.querySelector('img')?.getAttribute('src')).toBe(url);
      expect(sheet?.textContent).toContain('2.0 KB');
      expect(sheet?.textContent).toContain('Copy link');
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    dispose();
    vi.unstubAllGlobals();
  }
});
