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

import { PLAN_KIND, reportCity, resetCity, setCity } from './commands.ts';
import { DEFAULT_CITY, type CitySpec } from './model.ts';

export { PLAN_KIND } from './commands.ts';
export { DEFAULT_CITY, type CitySpec } from './model.ts';

export default defineExtension({
  id: 'city',
  apiVersion: API_VERSION,
  panes: {
    plan: definePane<CitySpec>({
      title: 'City Plan',
      initialContext: DEFAULT_CITY,
      Visual: lazy(() => import('./plan-pane.tsx')),
    }),
    parameters: definePane({
      title: 'City Parameters',
      targetable: false,
      Visual: lazy(() => import('./parameters-pane.tsx')),
    }),
    view: definePane({
      title: 'City View',
      targetable: false,
      Visual: lazy(() => import('./view-pane.tsx')),
    }),
  },
  commands: { set: setCity, reset: resetCity, report: reportCity },
  layouts: {
    builder: {
      title: 'City Builder',
      build: () =>
        row(
          pane('city.parameters', {
            id: 'city-parameters',
            follow: 'active',
            size: flex(2.2),
          }),
          column(
            pane(PLAN_KIND, {
              id: 'midtown',
              title: 'Midtown',
              context: DEFAULT_CITY,
            }),
            pane(PLAN_KIND, {
              id: 'harbor',
              title: 'Harbor',
              context: {
                ...DEFAULT_CITY,
                blocks: 8,
                blockSize: 45,
                streetWidth: 10,
                maxFloors: 16,
                sprawl: 1.1,
                parks: 0.18,
                seed: 31,
              },
            }),
            { size: flex(1.8) }
          ),
          pane('city.view', {
            id: 'city-view',
            follow: 'active',
            size: flex(5),
          })
        ),
    },
  },
});
