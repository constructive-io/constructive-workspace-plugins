import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
  API_VERSION,
  content,
  column,
  createWorkspaceStore,
  defineExtension,
  definePane,
  pane,
  row,
  tabs,
  type WorkspaceState,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';

import inspector, { outline } from '../index.ts';
import Inspector from '../inspector.tsx';

vi.mock('@constructive-workspace/core/react', () => ({
  useWorkspace: vi.fn(),
}));

const host = defineExtension({
  id: 'host',
  apiVersion: API_VERSION,
  panes: { bar: definePane({ title: 'Bar', Visual: () => null }) },
  frames: {
    main: {
      title: 'Main',
      build: () => column(pane('host.bar', { locked: true }), content()),
    },
  },
  layouts: {
    pair: {
      title: 'Pair',
      build: () => row(pane('inspector.tree'), pane('host.bar')),
    },
    tabbed: {
      title: 'Tabbed',
      build: () => tabs(pane('inspector.tree'), pane('host.bar')),
    },
  },
});

describe('the inspector plugin', () => {
  it('outlines the frame with the content inside it', () => {
    const store = createWorkspaceStore({
      extensions: [host, inspector],
      frame: 'host.main',
      layout: 'host.pair',
    });
    expect(store.registry.refused).toEqual([]);
    expect(
      outline(store.getState()).map((line) => [line.depth, line.label])
    ).toEqual([
      [0, 'column'],
      [1, 'host.bar'],
      [1, 'content'],
      [2, 'row'],
      [3, 'inspector.tree'],
      [3, 'host.bar'],
    ]);
  });

  it('outlines a group of tabs', () => {
    const store = createWorkspaceStore({
      extensions: [host, inspector],
      layout: 'host.tabbed',
    });
    expect(
      outline(store.getState()).map((line) => [line.depth, line.label])
    ).toEqual([
      [0, 'content'],
      [1, 'tabs'],
      [2, 'inspector.tree'],
      [2, 'host.bar'],
    ]);
  });

  it('identifies the focused node in the rendered outline', () => {
    const store = createWorkspaceStore({
      extensions: [host, inspector],
      layout: 'host.pair',
    });
    const id = outline(store.getState()).find(
      (line) => line.label === 'inspector.tree'
    )!.id;
    store.run('workspace.focus', { id });

    vi.mocked(useWorkspace).mockImplementation(
      (select: (state: WorkspaceState) => unknown) => select(store.getState())
    );
    const markup = renderToStaticMarkup(createElement(Inspector));
    expect(markup).toMatch(
      /aria-current="true"[^>]*>.*?inspector\.tree.*?Focused/
    );
    expect(markup.match(/aria-current/g)).toHaveLength(1);
  });
});
