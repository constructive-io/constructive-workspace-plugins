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
  CITY_LIMITS,
  DEFAULT_CITY,
  normalizeCity,
  summary,
  type CitySpec,
} from './model.ts';

export const PLAN_KIND = 'city.plan';
export const cityPanes = (state: WorkspaceState) =>
  panesIn(state.content).filter((pane) => pane.kind === PLAN_KIND);

function cityPane(state: WorkspaceState, id?: string) {
  const focused = !id && state.focus ? findPane(state, state.focus) : undefined;
  const target =
    id ?? (focused?.follow ? leaderOf(state, focused.id)?.id : state.active);
  if (!target) throw new Error('Select or open a City Plan pane.');
  const pane = cityPanes(state).find((pane) => pane.id === target);
  if (!pane) throw new Error(`Pane "${target}" is not a City Plan pane.`);
  return pane;
}

const idArg = arg
  .string()
  .optional()
  .describe('City Plan pane ID; defaults to the active or focused follower')
  .options((store) => cityPanes(store.getState()).map(({ id }) => id));

const same = (a: CitySpec, b: CitySpec) =>
  (Object.keys(CITY_LIMITS) as (keyof CitySpec)[]).every(
    (name) => a[name] === b[name]
  );

function write(state: WorkspaceState, id: string, city: CitySpec) {
  return updatePane<CitySpec>(state, id, (pane) =>
    same(normalizeCity(pane.context), city)
      ? pane
      : { ...pane, context: { ...pane.context, ...city } }
  );
}

export const setCity = defineCommand({
  title: 'Set city parameters',
  args: {
    id: idArg,
    blocks: arg.number().optional(),
    blockSize: arg.number().optional(),
    streetWidth: arg.number().optional(),
    lots: arg.number().optional(),
    maxFloors: arg.number().optional(),
    sprawl: arg.number().optional(),
    coverage: arg.number().optional(),
    parks: arg.number().optional(),
    seed: arg.number().optional(),
  },
  run(store, { id, ...patch }) {
    store.update((state) => {
      const pane = cityPane(state, id);
      const defined = Object.fromEntries(
        Object.entries(patch).filter(([, value]) => value !== undefined)
      );
      return write(
        state,
        pane.id,
        normalizeCity({ ...pane.context, ...defined })
      );
    });
  },
});

export const resetCity = defineCommand({
  title: 'Reset city parameters',
  args: { id: idArg },
  run(store, { id }) {
    store.update((state) => write(state, cityPane(state, id).id, DEFAULT_CITY));
  },
});

export const reportCity = defineCommand({
  title: 'Report city quantities',
  args: { id: idArg },
  history: false,
  run(store, { id }) {
    const s = summary(normalizeCity(cityPane(store.getState(), id).context));
    return [
      `${s.buildings} buildings, ${s.parks} park lots`,
      `Tallest ${s.tallest} floors`,
      `Floor area ${Math.round(s.floorArea).toLocaleString('en-US')} m²`,
      `Site ${Math.round(s.extent)} m square`,
    ].join('\n');
  },
});
