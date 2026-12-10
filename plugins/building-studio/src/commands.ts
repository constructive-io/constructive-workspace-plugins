import {
  arg,
  defineCommand,
  findPane,
  leaderOf,
  panesIn,
  updatePane,
  type WorkspaceState,
} from '@constructive-workspace/core';

import {
  DEFAULT_BUILDING,
  PLANS,
  ROOFS,
  formatReport,
  normalizeBuilding,
  type BuildingSpec,
} from './model.ts';

export const PLAN_KIND = 'building.plan';
export const buildingPanes = (state: WorkspaceState) =>
  panesIn(state.content).filter((pane) => pane.kind === PLAN_KIND);

function buildingPane(state: WorkspaceState, id?: string) {
  const focused = !id && state.focus ? findPane(state, state.focus) : undefined;
  const target =
    id ?? (focused?.follow ? leaderOf(state, focused.id)?.id : state.active);
  if (!target) throw new Error('Select or open a Floor Plan pane.');
  const pane = buildingPanes(state).find((pane) => pane.id === target);
  if (!pane) throw new Error(`Pane "${target}" is not a Floor Plan pane.`);
  return pane;
}

const idArg = arg
  .string()
  .optional()
  .describe(
    'Floor Plan process ID; defaults to the active or focused following process'
  )
  .options((store) => buildingPanes(store.getState()).map(({ id }) => id));

export const setBuilding = defineCommand({
  title: 'Set building parameters',
  args: {
    id: idArg,
    floors: arg.number().optional(),
    floorHeight: arg.number().optional(),
    plan: arg.enum(PLANS).optional(),
    width: arg.number().optional(),
    depth: arg.number().optional(),
    seed: arg.number().optional(),
    growth: arg.number().optional(),
    windowWidth: arg.number().optional(),
    windowHeight: arg.number().optional(),
    bay: arg.number().optional(),
    roof: arg.enum(ROOFS).optional(),
  },
  run(store, { id, ...patch }) {
    store.update((state) => {
      const pane = buildingPane(state, id);
      const context = normalizeBuilding({
        ...pane.context,
        ...Object.fromEntries(
          Object.entries(patch).filter(([, value]) => value !== undefined)
        ),
      });
      return updatePane<BuildingSpec>(state, pane.id, (pane) =>
        Object.entries(context).every(
          ([name, value]) => pane.context[name as keyof BuildingSpec] === value
        )
          ? pane
          : { ...pane, context: { ...pane.context, ...context } }
      );
    });
  },
});

export const resetBuilding = defineCommand({
  title: 'Reset building parameters',
  args: { id: idArg },
  run(store, { id }) {
    store.update((state) => {
      const { id: target, context } = buildingPane(state, id);
      const building = normalizeBuilding(context);
      if (
        Object.entries(DEFAULT_BUILDING).every(
          ([name, value]) => building[name as keyof BuildingSpec] === value
        )
      )
        return state;
      return updatePane(state, target, (pane) => ({
        ...pane,
        context: { ...pane.context, ...DEFAULT_BUILDING },
      }));
    });
  },
});

export const reportBuilding = defineCommand({
  title: 'Report building quantities',
  args: { id: idArg },
  history: false,
  run(store, { id }) {
    return formatReport(
      normalizeBuilding(buildingPane(store.getState(), id).context)
    );
  },
});
