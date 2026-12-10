import { lazy } from 'react';

import {
  API_VERSION,
  column,
  defineExtension,
  definePane,
  flex,
  pane,
  row,
} from '@constructive-workspace/core';

import {
  PLAN_KIND,
  reportBuilding,
  resetBuilding,
  setBuilding,
} from './commands.ts';
import { DEFAULT_BUILDING, type BuildingSpec } from './model.ts';

export { PLAN_KIND } from './commands.ts';
export { DEFAULT_BUILDING } from './model.ts';

export default defineExtension({
  id: 'building',
  apiVersion: API_VERSION,
  panes: {
    plan: definePane<BuildingSpec>({
      title: 'Floor Plan',
      initialContext: DEFAULT_BUILDING,
      Visual: lazy(() => import('./plan-pane.tsx')),
    }),
    parameters: definePane({
      title: 'Building Parameters',
      targetable: false,
      Visual: lazy(() => import('./parameters-pane.tsx')),
    }),
    massing: definePane({
      title: 'Isometric Massing',
      targetable: false,
      Visual: lazy(() => import('./massing-pane.tsx')),
    }),
    schedule: definePane({
      title: 'BIM Schedule',
      targetable: false,
      Visual: lazy(() => import('./schedule-pane.tsx')),
    }),
  },
  commands: { set: setBuilding, reset: resetBuilding, report: reportBuilding },
  layouts: {
    studio: {
      title: 'Building Studio',
      build: () =>
        row(
          pane('building.parameters', {
            id: 'params',
            follow: 'active',
            size: flex(2),
          }),
          column(
            pane(PLAN_KIND, {
              id: 'tower-a',
              title: 'Tower A · Floor Plan',
              context: DEFAULT_BUILDING,
            }),
            pane(PLAN_KIND, {
              id: 'tower-b',
              title: 'Tower B · Floor Plan',
              context: {
                ...DEFAULT_BUILDING,
                plan: 'lsystem',
                floors: 10,
                width: 32,
                depth: 26,
                seed: 7,
                growth: 3,
              },
            }),
            { size: flex(3) }
          ),
          column(
            pane('building.massing', { id: 'massing', follow: 'active' }),
            pane('building.schedule', { id: 'schedule', follow: 'active' }),
            { size: flex(2) }
          )
        ),
    },
  },
});
