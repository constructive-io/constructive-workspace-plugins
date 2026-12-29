// @vitest-environment jsdom
import { pane } from '@constructive-workspace/core';
import { WorkspaceProvider } from '@constructive-workspace/core/react';
import {
  useWorkspaceDrawers,
  WorkspaceDrawerProvider,
} from '@constructive-workspace/chrome/drawers';
import { createConstructiveWorkspace } from '@constructive-workspace/plugin-constructive';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Storage } from '../api.ts';
import StoragePane from '../storage-pane.tsx';

const databaseId = '3f84179d-c128-4db3-b464-7a0b81ef4901';
const url = 'https://objects.example.test/photo.png';
const file = {
  id: 'file-1',
  bucketId: 'bucket-1',
  key: 'demo/photo.png',
  filename: 'photo.png',
  mimeType: 'image/png',
  size: 2048,
  status: 'UPLOADED' as const,
  rejectionReason: null,
  createdAt: '2026-12-01T12:00:00Z',
};
const bucket = {
  id: 'bucket-1',
  key: 'assets',
  isPublic: false,
  physicalName: 'a',
  maxFileSize: '4096',
  description: 'Team files',
};

let cleanup: (() => Promise<void>) | undefined;

beforeEach(() => {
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
});

afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
  vi.unstubAllGlobals();
});

async function mount(storage: Partial<Storage>) {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const { store, dispose } = createConstructiveWorkspace({ apis: [] });
  store.services.storageDemo = {
    databaseId,
    storage: {
      listBuckets: async () => [bucket],
      listFiles: async () => [file],
      downloadUrl: async () => url,
      ...storage,
    } as Storage,
  };
  const render = (open: boolean) =>
    act(async () =>
      root.render(
        <WorkspaceProvider store={store}>
          <WorkspaceDrawerProvider>
            {open && (
              <StoragePane
                focused
                pane={{
                  ...pane('storage.browser'),
                  id: 'storage',
                  context: {},
                }}
                store={store}
              />
            )}
          </WorkspaceDrawerProvider>
        </WorkspaceProvider>
      )
    );
  await render(true);
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
    dispose();
  };
  return { container, closePane: () => render(false) };
}

const find = <E extends Element>(selector: string, text?: string) =>
  vi.waitFor(() => {
    const found = [...document.querySelectorAll<E>(selector)].find(
      (element) => !text || element.textContent?.trim() === text
    );
    expect(found).toBeDefined();
    return found!;
  });
const click = async (element: HTMLElement) => act(async () => element.click());
const openFile = async (name = 'photo.png') =>
  click(await find(`button[aria-label="Open details for ${name}"]`));
const card = () => find<HTMLElement>('[role="dialog"]');

it('opens a file in an undimmed stack card and closes it with the pane', async () => {
  const { container, closePane } = await mount({});
  expect(container.textContent).not.toContain('Database ID');
  await openFile();
  await vi.waitFor(async () => {
    const dialog = await card();
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe(url);
    expect(dialog.textContent).toContain('2.0 KB');
    expect(dialog.textContent).toContain('Copy link');
    expect(dialog.textContent).toContain('Keydemo/photo.png');
    expect(dialog.textContent).toContain('Filenamephoto.png');
  });
  expect(
    document.querySelector('.bg-transparent.fixed.inset-0')
  ).not.toBeNull();
  expect(document.querySelector('[class*="bg-black/25"]')).toBeNull();

  await closePane();
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  );
});

it('names a file once when its filename is its key', async () => {
  await mount({
    listFiles: async () => [{ ...file, key: 'photo.png' }],
  });
  await openFile();
  const dialog = await card();
  expect(dialog.textContent).toContain('Keyphoto.png');
  expect(dialog.textContent).not.toContain('Filename');
});

it('confirms before deleting from the card, then closes it', async () => {
  const remove = vi.fn(async () => {});
  await mount({ remove });
  await openFile();
  await click(await find('[role="dialog"] button', 'Delete'));
  expect(remove).not.toHaveBeenCalled();

  const confirm = await find<HTMLElement>('[role="alertdialog"]');
  await act(async () => {
    confirm.querySelector('button')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
  );
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();

  await click(await find('[role="dialog"] button', 'Delete'));
  await click(await find('[role="alertdialog"] button', 'Delete'));
  expect(remove).toHaveBeenCalledWith('file-1');
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  );
});

it('creates a bucket through the Blocks configuration sheet', async () => {
  const createBucket = vi.fn(async () => ({ ...bucket, id: 'bucket-2' }));
  await mount({ listBuckets: async () => [], createBucket });
  await click(await find('button', 'New bucket'));
  await type(await find('[role="dialog"] input'), 'reports');
  await click(await find('[role="dialog"] button', 'Create bucket'));
  expect(createBucket).toHaveBeenCalledWith(
    databaseId,
    'reports',
    false,
    expect.any(AbortSignal),
    expect.objectContaining({ key: 'reports', visibility: 'private' })
  );
});

const type = async (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('keeps what was typed when a bucket fails to save', async () => {
  const createBucket = vi
    .fn()
    .mockRejectedValueOnce(new Error('A bucket with this key already exists.'))
    .mockResolvedValue({ ...bucket, id: 'bucket-2' });
  await mount({ listBuckets: async () => [], createBucket });
  await click(await find('button', 'New bucket'));
  await type(await find('[role="dialog"] input'), 'reports');
  await click(await find('[role="dialog"] button', 'Create bucket'));
  await find('[role="alert"] *', 'Edit again');
  expect(document.body.textContent).toContain('already exists');

  await click(await find('button', 'Edit again'));
  const input = await find<HTMLInputElement>('[role="dialog"] input');
  expect(input.value).toBe('reports');
  await type(input, 'reports-2');
  await click(await find('[role="dialog"] button', 'Create bucket'));
  expect(createBucket.mock.calls[1]?.[1]).toBe('reports-2');

  await click(await find('button', 'New bucket'));
  expect((await find<HTMLInputElement>('[role="dialog"] input')).value).toBe(
    ''
  );
});

it('configures the open bucket', async () => {
  const updateBucket = vi.fn(async () => {});
  await mount({ updateBucket });
  await click(await find('button', 'Bucket settings'));
  await click(await find('[role="dialog"] button', 'Save changes'));
  expect(updateBucket).toHaveBeenCalledWith(
    'bucket-1',
    expect.objectContaining({
      isPublic: false,
      maxFileSize: 4096,
      description: 'Team files',
    }),
    expect.any(AbortSignal)
  );
});

it('stacks file preview cards directly on top of a Storage card in the same CardStack', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const { store, dispose } = createConstructiveWorkspace({ apis: [] });
  store.services.storageDemo = {
    databaseId,
    storage: {
      listBuckets: async () => [bucket],
      listFiles: async () => [file],
      downloadUrl: async () => url,
    } as unknown as Storage,
  };
  function StorageCard() {
    return (
      <StoragePane
        focused
        pane={{ ...pane('storage.browser'), id: 'storage-card', context: {} }}
        store={store}
      />
    );
  }
  function Opener() {
    const drawers = useWorkspaceDrawers();
    return (
      <button
        type="button"
        onClick={() =>
          drawers.push({
            id: 'storage.browser',
            title: 'Storage',
            width: 'min(960px, 85vw)',
            Component: StorageCard,
          })
        }
      >
        Files
      </button>
    );
  }
  await act(async () =>
    root.render(
      <WorkspaceProvider store={store}>
        <WorkspaceDrawerProvider>
          <Opener />
        </WorkspaceDrawerProvider>
      </WorkspaceProvider>
    )
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
    dispose();
  };

  await click(await find('button', 'Files'));
  await vi.waitFor(() => {
    const cards = document.querySelectorAll('[data-slot="stack-card"]');
    expect(cards).toHaveLength(1);
    expect(cards[0]?.getAttribute('aria-label')).toBe('Storage');
  });

  await openFile();
  await vi.waitFor(() => {
    const cards = [...document.querySelectorAll('[data-slot="stack-card"]')];
    expect(cards).toHaveLength(2);
    expect(cards.map((el) => el.getAttribute('aria-label'))).toEqual([
      'Storage',
      'photo.png',
    ]);
    expect(cards[0]?.getAttribute('data-is-top')).toBe('false');
    expect(cards[1]?.getAttribute('data-is-top')).toBe('true');
  });
});
