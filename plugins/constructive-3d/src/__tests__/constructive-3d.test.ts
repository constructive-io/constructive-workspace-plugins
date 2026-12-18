import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  findPane,
  pane,
} from '@constructive-workspace/core';

import constructive3d, { compile, SCENE_KIND } from '../index.ts';
import { SAMPLE_SCENE } from '../sample.ts';

const host = defineExtension({
  id: 'test',
  apiVersion: API_VERSION,
  layouts: {
    scene: { title: 'Scene', build: () => pane(SCENE_KIND, { id: 'scene' }) },
  },
});

describe('constructive-3d', () => {
  it('compiles the sample scene', () => {
    expect(compile(SAMPLE_SCENE).error).toBeUndefined();
  });

  it('reports diagnostics with line numbers', () => {
    expect(compile('add geo\nnot-a-command').error).toMatch(/Line 2/);
  });

  it('sets the source of a scene pane', () => {
    const store = createWorkspaceStore({
      extensions: [constructive3d, host],
      layout: 'test.scene',
    });
    store.run('constructive-3d.source', { id: 'scene', text: 'add cube' });
    expect(findPane(store.getState(), 'scene')?.context).toEqual({
      text: 'add cube',
    });
    expect(() =>
      store.run('constructive-3d.source', { id: 'missing', text: '' })
    ).toThrow(/3D Scene/);
  });
});
