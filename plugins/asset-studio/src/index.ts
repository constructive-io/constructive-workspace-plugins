import { lazy } from 'react';

import {
  API_VERSION,
  column,
  defineExtension,
  definePane,
  flex,
  pane,
  row,
  tabs,
} from '@constructive-workspace/core';
import {
  DEFAULT_BUILDING,
  PLAN_KIND,
} from '@constructive-workspace/plugin-building-studio';

import { INSPECTOR_KIND, attachAsset, detachAsset } from './commands.ts';
import type { LibraryContext } from './library-pane.tsx';

const LIBRARY_KIND = 'assets.library';

export default defineExtension({
  id: 'assets',
  apiVersion: API_VERSION,
  panes: {
    library: definePane<LibraryContext>({
      title: 'Asset Library',
      description: 'Browse media, content and files by storage bucket',
      targetable: false,
      Visual: lazy(() => import('./library-pane.tsx')),
    }),
    inspector: definePane({
      title: 'Asset Properties',
      description: 'Attach files to the active or pinned building process',
      targetable: false,
      Visual: lazy(() => import('./inspector-pane.tsx')),
    }),
  },
  commands: { attach: attachAsset, detach: detachAsset },
  layouts: {
    studio: {
      title: 'Digital Asset Studio',
      build: () =>
        row(
          pane(LIBRARY_KIND, {
            id: 'asset-library',
            follow: 'active',
            context: { sample: true },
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
              },
            }),
            { size: flex(3) }
          ),
          column(
            pane(INSPECTOR_KIND, { id: 'asset-properties', follow: 'active' }),
            tabs(
              pane('building.massing', { id: 'massing', follow: 'active' }),
              pane('building.parameters', { id: 'params', follow: 'active' })
            ),
            { size: flex(2.5) }
          )
        ),
    },
  },
});
