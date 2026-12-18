import {
  arg,
  defineCommand,
  panesIn,
  updatePane,
  type WorkspaceState,
} from '@constructive-workspace/core';

export const SCENE_KIND = 'constructive-3d.scene';
export type SceneContext = { text: string };

export const scenePanes = (state: WorkspaceState) =>
  panesIn(state.content).filter((pane) => pane.kind === SCENE_KIND);

export const setSource = defineCommand({
  title: 'Set 3D scene source',
  args: {
    id: arg
      .string()
      .optional()
      .describe('3D Scene pane ID; defaults to the active pane')
      .options((store) => scenePanes(store.getState()).map(({ id }) => id)),
    text: arg.string().describe('Constructive3D scene text'),
  },
  run(store, { id, text }) {
    store.update((state) => {
      const target = id ?? state.active;
      const pane = scenePanes(state).find((pane) => pane.id === target);
      if (!pane) throw new Error('Select or open a 3D Scene pane.');
      if (pane.context.text === text) return state;
      return updatePane<SceneContext>(state, pane.id, (pane) => ({
        ...pane,
        context: { ...pane.context, text },
      }));
    });
  },
});
