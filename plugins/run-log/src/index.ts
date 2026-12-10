import { lazy } from 'react';
import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';

export default defineExtension({
  id: 'run-log',
  apiVersion: API_VERSION,
  panes: {
    log: definePane({
      title: 'Run Log',
      targetable: false,
      Visual: lazy(() => import('./log.tsx')),
    }),
  },
});
