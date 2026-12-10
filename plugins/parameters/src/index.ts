import { lazy } from 'react';
import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';

export default defineExtension({
  id: 'parameters',
  apiVersion: API_VERSION,
  panes: {
    inspector: definePane({
      title: 'Parameters',
      targetable: false,
      Visual: lazy(() => import('./inspector.tsx')),
    }),
  },
});
