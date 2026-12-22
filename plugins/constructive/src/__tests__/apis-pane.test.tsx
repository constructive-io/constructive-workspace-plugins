// @vitest-environment jsdom
import { pane } from '@constructive-workspace/core';
import { WorkspaceProvider } from '@constructive-workspace/core/react';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import Apis from '../apis-pane.tsx';
import { createConstructiveWorkspace } from '../index.ts';

it('keeps the full address available and gives each remove icon an accessible name', async () => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  const root = createRoot(container);
  const url = 'https://auth.long-environment.example.test/graphql';
  const { store, dispose } = createConstructiveWorkspace({
    apis: [
      { name: 'auth', kind: 'auth', url },
      { name: 'catalog', url: 'https://catalog.example.test/graphql' },
    ],
  });
  try {
    await act(async () =>
      root.render(
        <WorkspaceProvider store={store}>
          <Apis
            focused
            pane={{ ...pane('constructive.apis'), id: 'apis' }}
            store={store}
          />
        </WorkspaceProvider>
      )
    );
    const row = container.querySelector('[data-api="auth"]');
    expect(row?.querySelector('code')?.textContent).toBe(url);
    expect(row?.querySelector('code')?.title).toBe(url);
    const remove = row?.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove auth"]'
    );
    expect(remove).toBeInstanceOf(HTMLButtonElement);
    await act(async () => remove?.click());
    expect(container.querySelector('[data-api="auth"]')).toBeNull();
    expect(container.querySelector('[data-api="catalog"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    dispose();
    vi.unstubAllGlobals();
  }
});
