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

import studio from '../index.ts';
import { orderedFacades } from '../massing-order.ts';
import MassingPane from '../massing-pane.tsx';
import {
  DEFAULT_BUILDING,
  area,
  footprint,
  normalizeBuilding,
  openings,
  roofArea,
  roofHeight,
  roofOf,
  summary,
  walls,
  windowHeight,
  type BuildingSpec,
} from '../model.ts';
import ParametersPane from '../parameters-pane.tsx';
import PlanPane from '../plan-pane.tsx';
import SchedulePane from '../schedule-pane.tsx';

const createStore = () =>
  createWorkspaceStore({ extensions: [studio], layout: 'building.studio' });

describe('building model', () => {
  it('normalizes missing, malformed, and out-of-range context', () => {
    expect(normalizeBuilding()).toEqual(DEFAULT_BUILDING);
    expect(
      normalizeBuilding({
        plan: 'unknown',
        roof: null,
        floors: 77,
        width: -1,
        seed: 2.7,
        depth: NaN,
        bay: '2',
      })
    ).toEqual({ ...DEFAULT_BUILDING, floors: 60, width: 6, seed: 3 });
  });

  it('scales each footprint and deterministically grows a new outline from its seed', () => {
    for (const [plan, ratio] of [
      ['rectangle', 1],
      ['l', 3 / 4],
      ['u', 5 / 6],
      ['t', 2 / 3],
    ] as const) {
      expect(area(footprint({ ...DEFAULT_BUILDING, plan }))).toBeCloseTo(
        24 * 18 * ratio
      );
    }
    const building = normalizeBuilding({ plan: 'lsystem', seed: 7, growth: 4 });
    const outline = footprint(building);
    expect(footprint(building)).toEqual(outline);
    expect(footprint({ ...building, seed: 8 })).not.toEqual(outline);
    expect(area(outline)).toBeGreaterThan(0);
    expect(
      walls(outline).every(
        ({ along: [x, z], length }) => length > 0 && (x === 0 || z === 0)
      )
    ).toBe(true);
    expect(
      Math.max(...outline.map(([x]) => x)) -
        Math.min(...outline.map(([x]) => x))
    ).toBe(building.width);
    expect(area([])).toBe(0);
    expect(walls([])).toEqual([]);
  });

  it('counts BIM elements, clips glazing height, and accounts for pitched roof area', () => {
    const b = normalizeBuilding({
      plan: 'rectangle',
      floors: 2,
      width: 12,
      depth: 9,
      floorHeight: 2.4,
      windowHeight: 3,
    });
    expect(openings(b)).toHaveLength(14);
    expect(windowHeight(b)).toBeCloseTo(1);
    const takeoff = summary(b);
    expect(takeoff).toMatchObject({
      height: 4.8,
      floorArea: 108,
      grossArea: 216,
      perimeter: 42,
    });
    expect(takeoff.lines.find(({ ifc }) => ifc === 'IfcWindow')?.count).toBe(
      28
    );
    expect(takeoff.glazing).toBeCloseTo((28 * 1.4) / (42 * 4.8));
    expect(openings({ ...b, width: 6, depth: 6, bay: 12 })).toEqual([]);
    for (const roof of ['gable', 'hip'] as const) {
      const pitched = { ...b, roof };
      expect(roofHeight(pitched)).toBeCloseTo(2.7);
      expect(roofArea(pitched)).toBeGreaterThan(108);
      expect(summary(pitched).height).toBeCloseTo(7.5);
      expect(roofOf({ ...pitched, plan: 'l' })).toBe('flat');
    }
  });
});

describe('isometric facade order', () => {
  it('draws the recessed wall of a deep U before the nearer exterior wall', () => {
    const building = normalizeBuilding({ plan: 'u', width: 6, depth: 18 });
    const sides = walls(footprint(building));
    const ordered = orderedFacades(sides, [1, 1]).map(({ index }) => index);
    expect([...ordered].sort()).toEqual([1, 2, 4, 5, 6]);
    expect(ordered.indexOf(5)).toBeLessThan(ordered.indexOf(1));
    expect(orderedFacades([], [1, 1])).toEqual([]);
  });
});

describe('Building Studio workspace', () => {
  it('changes one process in one undo step and reports without creating history', () => {
    const store = createStore();
    expect(store.registry.refused).toEqual([]);
    const context = (id: string) => findPane(store.getState(), id)?.context;
    const initialA = context('tower-a');
    const initialB = context('tower-b');

    store.run('building.report');
    expect(store.canUndo()).toBe(false);
    store.run('building.set', {
      id: 'tower-a',
      floors: 8,
      plan: 'rectangle',
      roof: 'hip',
    });
    expect(context('tower-a')).toMatchObject({
      floors: 8,
      plan: 'rectangle',
      roof: 'hip',
      width: 24,
    });
    expect(context('tower-b')).toBe(initialB);
    expect(store.run('building.report', { id: 'tower-a' })).toMatch(
      /8 floors[\s\S]+IfcRoof/
    );
    store.undo();
    expect(context('tower-a')).toEqual(initialA);
    expect(store.canUndo()).toBe(false);
    store.redo();
    expect(context('tower-a')?.floors).toBe(8);
    store.run('building.reset', { id: 'tower-a' });
    expect(context('tower-a')).toEqual(DEFAULT_BUILDING);
    store.undo();
    expect(context('tower-a')?.floors).toBe(8);
  });

  it('preserves redo when resetting a building already at defaults', () => {
    const store = createStore();
    store.run('building.set', { id: 'tower-a', floors: 9 });
    store.undo();
    const defaults = store.getState();
    store.run('building.reset', { id: 'tower-a' });
    expect(store.getState()).toBe(defaults);
    expect(store.canRedo()).toBe(true);
    store.redo();
    expect(findPane(store.getState(), 'tower-a')?.context.floors).toBe(9);
  });

  it('tracks active plans and routes commands from a focused, pinned follower to its leader', () => {
    const store = createStore();
    const followerIds = ['params', 'massing', 'schedule'];
    const leaders = () =>
      followerIds.map((id) => followed(store.getState(), id).leader?.id);
    store.run('workspace.focus', { id: 'tower-a' });
    expect(leaders()).toEqual(['tower-a', 'tower-a', 'tower-a']);
    store.run('workspace.focus', { id: 'tower-b' });
    expect(leaders()).toEqual(['tower-b', 'tower-b', 'tower-b']);
    store.run('building.set', { floors: 11 });
    expect(findPane(store.getState(), 'tower-b')?.context.floors).toBe(11);
    store.run('workspace.follow', { id: 'params', leader: 'tower-a' });
    expect(findPane(store.getState(), 'params')?.follow).toEqual({
      pane: 'tower-a',
    });
    store.run('workspace.focus', { id: 'params' });
    expect(leaders()).toEqual(['tower-a', 'tower-b', 'tower-b']);
    store.run('building.set', { floors: 9 });
    expect(findPane(store.getState(), 'tower-a')?.context.floors).toBe(9);
    expect(findPane(store.getState(), 'tower-b')?.context.floors).toBe(11);
    store.run('workspace.follow', { id: 'params' });
    expect(leaders()).toEqual(['tower-b', 'tower-b', 'tower-b']);
  });

  it('refuses missing or incompatible targets and invalid typed arguments', () => {
    const store = createStore();
    const initial = store.getState();
    expect(() =>
      store.run('building.set', { id: 'params', floors: 8 })
    ).toThrow('not a Floor Plan pane');
    expect(() => store.run('building.reset', { id: 'missing' })).toThrow(
      'not a Floor Plan pane'
    );
    expect(() => store.run('building.set', { plan: 'triangle' })).toThrow(
      /plan/
    );
    expect(store.getState()).toBe(initial);

    const empty = createWorkspaceStore({ extensions: [studio] });
    expect(() => empty.run('building.report')).toThrow(
      'Select or open a Floor Plan pane.'
    );
  });

  it('renders a followed floor plan using the leader ID and geometry', () => {
    const store = createStore();
    const renderPlan = () =>
      renderToStaticMarkup(
        createElement(WorkspaceProvider, {
          store,
          children: createElement(PlanPane, {
            pane: findPane(store.getState(), 'tower-b')!,
            store,
            focused: false,
          }),
        })
      );

    expect(renderPlan()).toContain('Floor plan for tower-b');
    store.run('workspace.follow', { id: 'tower-b', leader: 'tower-a' });
    const markup = renderPlan();
    expect(markup).toContain('Floor plan for tower-a');
    expect(markup).toContain('L-shape');
    expect(markup).not.toContain('L-system');

    store.run('workspace.unfollow', { id: 'params' });
    store.run('workspace.follow', { id: 'tower-b', leader: 'params' });
    expect(renderPlan()).toContain('No Floor Plan selected');
  });

  it('renders each pane and the empty state in SSR', () => {
    const store = createStore();
    store.run('workspace.focus', { id: 'tower-a' });
    store.run('workspace.follow', { id: 'params', leader: 'tower-b' });
    const props = (id: string) => ({
      pane: findPane(store.getState(), id)!,
      store,
      focused: false,
    });
    const render = (child: ReturnType<typeof createElement>) =>
      renderToStaticMarkup(
        createElement(WorkspaceProvider, { store, children: child })
      );

    expect(
      render(
        createElement(PlanPane, {
          ...props('tower-a'),
          pane: props('tower-a').pane as PaneNode<BuildingSpec>,
        })
      )
    ).toContain('Floor plan for tower-a');
    const params = render(createElement(ParametersPane, props('params')));
    expect(params).toContain('Pinned');
    expect(params).toContain('tower-b');
    expect(params).toContain('Grow another');
    expect(render(createElement(MassingPane, props('massing')))).toContain(
      'Isometric massing from SE'
    );
    expect(render(createElement(SchedulePane, props('schedule')))).toContain(
      'IfcBuildingStorey'
    );

    store.run('workspace.close', { id: 'tower-a' });
    store.run('workspace.close', { id: 'tower-b' });
    for (const [Pane, id] of [
      [ParametersPane, 'params'],
      [MassingPane, 'massing'],
      [SchedulePane, 'schedule'],
    ] as const) {
      expect(render(createElement(Pane, props(id)))).toContain(
        'No Floor Plan selected'
      );
    }
  });
});
