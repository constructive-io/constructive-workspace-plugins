import {
  arg,
  defineCommand,
  findPane,
  leaderOf,
  routeOf,
  updatePane,
  type WorkspaceState,
} from '@constructive-workspace/core';
import { PLAN_KIND } from '@constructive-workspace/plugin-building-studio';

import { assetId, readAsset, referencesOf, type AssetRef } from './assets.ts';

export const INSPECTOR_KIND = 'assets.inspector';

export function buildingTarget(state: WorkspaceState, id: string | null) {
  const pane = id ? findPane(state, id) : undefined;
  if (pane?.kind !== INSPECTOR_KIND && pane?.kind !== PLAN_KIND) return;
  const leader = leaderOf(state, pane.id);
  return leader?.kind === PLAN_KIND ? leader : undefined;
}

export const attachAsset = defineCommand({
  title: 'Attach an asset reference',
  args: {
    asset: arg.json<AssetRef>().describe('Storage file reference'),
    to: arg
      .string()
      .optional()
      .describe('Floor Plan or Asset Properties pane ID'),
    from: arg
      .string()
      .optional()
      .describe('Drawer pane ID, for workspace targeting'),
  },
  run(store, { asset, to, from }) {
    const reference = readAsset(asset);
    if (!reference) throw new Error('Choose a valid file reference to attach.');
    store.update((state) => {
      const target = buildingTarget(state, to ?? routeOf(state, from));
      if (!target)
        throw new Error(
          'Choose a Floor Plan or an Asset Properties pane that follows one.'
        );
      const references = referencesOf(target.context.assetReferences);
      if (references.some((item) => assetId(item) === assetId(reference)))
        return state;
      return updatePane(state, target.id, (pane) => ({
        ...pane,
        context: {
          ...pane.context,
          assetReferences: [...references, reference],
        },
      }));
    });
  },
});

export const detachAsset = defineCommand({
  title: 'Detach an asset reference',
  args: {
    reference: arg.string().describe('Attached file reference ID'),
    to: arg.string().describe('Floor Plan or Asset Properties pane ID'),
  },
  run(store, { reference, to }) {
    store.update((state) => {
      const target = buildingTarget(state, to);
      if (!target)
        throw new Error(
          'Choose a Floor Plan or an Asset Properties pane that follows one.'
        );
      const references = referencesOf(target.context.assetReferences);
      const kept = references.filter((asset) => assetId(asset) !== reference);
      if (kept.length === references.length) return state;
      return updatePane(state, target.id, (pane) => ({
        ...pane,
        context: { ...pane.context, assetReferences: kept },
      }));
    });
  },
});
