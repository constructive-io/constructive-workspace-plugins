import { describe, expect, it } from 'vitest';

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
} from '@constructive-workspace/core';

import inspector, { outline } from '../index.ts';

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
});
