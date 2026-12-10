import {
  createWorkspaceStore,
  findPane,
  leaderOf,
} from '@constructive-workspace/core';
import building from '@constructive-workspace/plugin-building-studio';
import { describe, expect, it } from 'vitest';

import { assetId, decodeAsset } from '../assets.ts';
import { attachAsset, detachAsset } from '../commands.ts';
import studio from '../index.ts';
import { sampleFiles } from '../sample-library.ts';

const [facade, , brief] = sampleFiles;
const createStore = () =>
  createWorkspaceStore({
    extensions: [building, studio],
    layout: 'assets.studio',
  });
const context = (store: ReturnType<typeof createStore>, id: string) =>
  findPane(store.getState(), id)?.context;

describe('Digital Asset Studio', () => {
  it('drops on the active building, then on the pinned building without changing the workspace target', () => {
    const store = createStore();
    const to = 'asset-properties';
    store.run('workspace.focus', { id: 'tower-a' });
    store.run(attachAsset, { to, asset: facade! });
    expect(context(store, 'tower-a')?.assetReferences).toEqual([facade]);
    expect(context(store, 'tower-b')?.assetReferences).toBeUndefined();

    store.run('workspace.follow', { id: to, leader: 'tower-a' });
    store.run('workspace.focus', { id: 'tower-b' });
    store.run('workspace.focus', { id: 'asset-library' });
    expect(store.getState()).toMatchObject({
      active: 'tower-b',
      target: 'tower-b',
    });
    store.run(attachAsset, { to, asset: brief! });
    expect(context(store, 'tower-a')?.assetReferences).toEqual([facade, brief]);
    expect(context(store, 'tower-b')?.assetReferences).toBeUndefined();

    store.run(attachAsset, { from: 'asset-library', asset: brief! });
    expect(context(store, 'tower-b')?.assetReferences).toEqual([brief]);
    store.run('workspace.close', { id: 'tower-a' });
    expect(leaderOf(store.getState(), to)?.id).toBe('tower-b');
  });

  it('preserves references through geometry edits and resets, deduplicates and undoes detach', () => {
    const store = createStore();
    const to = 'tower-a';
    const asset = facade!;
    store.run(attachAsset, { to, asset });
    store.run(attachAsset, { to, asset });
    store.run('building.set', { id: to, floors: 12 });
    expect(context(store, to)).toMatchObject({
      floors: 12,
      assetReferences: [facade],
    });
    store.run('building.reset', { id: to });
    expect(context(store, to)).toMatchObject({
      floors: 6,
      assetReferences: [facade],
    });
    store.run(detachAsset, { to, reference: assetId(asset) });
    expect(context(store, to)?.assetReferences).toEqual([]);
    store.undo();
    expect(context(store, to)?.assetReferences).toEqual([facade]);
  });

  it('refuses invalid drag data and does not silently retarget an explicit drop', () => {
    expect(decodeAsset('not JSON')).toBeUndefined();
    expect(
      decodeAsset(JSON.stringify({ ...facade, fileId: 4 }))
    ).toBeUndefined();
    expect(decodeAsset(JSON.stringify(facade))).toEqual(facade);
    const store = createStore();
    expect(() =>
      store.run(attachAsset, { to: 'asset-library', asset: facade! })
    ).toThrow('Choose a Floor Plan');
  });
});
