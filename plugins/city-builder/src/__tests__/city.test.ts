import { compileScene } from '@constructive-3d/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  createWorkspaceStore,
  findPane,
  followed,
  type PaneNode,
} from '@constructive-workspace/core';
import { WorkspaceProvider } from '@constructive-workspace/core/react';

import city from '../index.ts';
import {
  DEFAULT_CITY,
  extent,
  floorArea,
  lots,
  normalizeCity,
  summary,
  type CitySpec,
} from '../model.ts';
import ParametersPane from '../parameters-pane.tsx';
import PlanPane from '../plan-pane.tsx';
import { citySceneText } from '../scene.ts';

const createStore = () =>
  createWorkspaceStore({ extensions: [city], layout: 'city.builder' });

const contextOf = (store: ReturnType<typeof createStore>, id: string) =>
  normalizeCity(findPane(store.getState(), id)?.context);

describe('city model', () => {
  it('normalizes missing, malformed and out-of-range context', () => {
    expect(normalizeCity()).toEqual(DEFAULT_CITY);
    expect(
      normalizeCity({
        blocks: 40,
        lots: 2.6,
        parks: -1,
        seed: 'x',
        sprawl: NaN,
      })
    ).toEqual({ ...DEFAULT_CITY, blocks: 9, lots: 3, parks: 0 });
  });

  it('lays out the same lots for the same seed', () => {
    const all = lots(DEFAULT_CITY);
    expect(all).toHaveLength(DEFAULT_CITY.blocks ** 2 * DEFAULT_CITY.lots ** 2);
    expect(lots(DEFAULT_CITY)).toEqual(all);
    expect(lots({ ...DEFAULT_CITY, seed: 8 })).not.toEqual(all);
    const half = extent(DEFAULT_CITY) / 2;
    for (const lot of all) {
      expect(Math.abs(lot.x)).toBeLessThan(half);
      expect(Math.abs(lot.z)).toBeLessThan(half);
      expect(lot.floors).toBeLessThanOrEqual(DEFAULT_CITY.maxFloors);
    }
  });

  it('builds taller toward the centre', () => {
    const all = lots({ ...DEFAULT_CITY, parks: 0 });
    const reach = (l: (typeof all)[number]) => Math.hypot(l.x, l.z);
    const sorted = [...all].sort((a, b) => reach(a) - reach(b));
    const mean = (list: typeof all) =>
      list.reduce((sum, l) => sum + l.floors, 0) / list.length;
    expect(mean(sorted.slice(0, 20))).toBeGreaterThan(
      mean(sorted.slice(-20)) * 2
    );
  });

  it('summarises buildings, parks and floor area', () => {
    const s = summary({ ...DEFAULT_CITY, parks: 0 });
    expect(s.parks).toBe(0);
    expect(s.buildings).toBe(144);
    expect(s.floorArea).toBeGreaterThan(0);
  });

  it('counts tower floors at their narrower footprint', () => {
    const lot = { id: 'a', x: 0, z: 0, width: 10, depth: 10, park: false };
    expect(floorArea({ ...lot, floors: 12 })).toBe(1200);
    expect(floorArea({ ...lot, floors: 23 })).toBeCloseTo(
      300 + 20 * 100 * 0.68 ** 2
    );
  });
});

describe('city scene', () => {
  it.each<Partial<CitySpec>>([{}, { blocks: 9, lots: 4 }, { parks: 0.5 }])(
    'compiles to a Constructive3D scene for %o',
    (patch) => {
      const result = compileScene({
        path: 'city.c3d',
        text: citySceneText(normalizeCity({ ...DEFAULT_CITY, ...patch })),
      });
      expect('diagnostics' in result ? result.diagnostics : []).toEqual([]);
    }
  );
});

describe('city commands', () => {
  it('sets, clamps, resets and reports the active plan', () => {
    const store = createStore();
    store.run('workspace.focus', { id: 'harbor' });
    store.run('city.set', { blocks: 99, maxFloors: 30 });
    expect(contextOf(store, 'harbor')).toMatchObject({
      blocks: 9,
      maxFloors: 30,
    });
    expect(contextOf(store, 'midtown')).toEqual(DEFAULT_CITY);
    const report = store.run('city.report');
    expect(String(report)).toMatch(/buildings/);
    store.run('city.reset');
    expect(contextOf(store, 'harbor')).toEqual(DEFAULT_CITY);
  });

  it('targets a named plan and rejects other panes', () => {
    const store = createStore();
    store.run('city.set', { id: 'midtown', seed: 3 });
    expect(contextOf(store, 'midtown').seed).toBe(3);
    expect(() => store.run('city.set', { id: 'city-view', seed: 4 })).toThrow(
      /not a City Plan/
    );
  });

  it('keeps followers on the active plan', () => {
    const store = createStore();
    store.run('workspace.focus', { id: 'harbor' });
    expect(followed(store.getState(), 'city-view').leader?.id).toBe('harbor');
    expect(followed(store.getState(), 'city-parameters').leader?.id).toBe(
      'harbor'
    );
  });
});

describe('city panes', () => {
  const render = (
    store: ReturnType<typeof createStore>,
    Pane: typeof PlanPane | typeof ParametersPane,
    id: string
  ) =>
    renderToStaticMarkup(
      createElement(WorkspaceProvider, {
        store,
        children: createElement(Pane, {
          pane: findPane(store.getState(), id) as PaneNode<never>,
          store,
          focused: false,
        }),
      })
    );

  it('renders a parameter form for the followed plan', () => {
    const html = render(createStore(), ParametersPane, 'city-parameters');
    expect(html).toContain('Blocks per side');
    expect(html).toContain('Midtown');
  });

  it('draws the street plan', () => {
    const html = render(createStore(), PlanPane, 'midtown');
    expect(html).toContain('Midtown street plan, 6 by 6 blocks');
  });
});
