import { lazy } from 'react';

import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';

export { outline, type OutlineLine } from './outline.ts';

export default defineExtension({
  id: 'inspector',
  apiVersion: API_VERSION,
  panes: {
    // Registered as `inspector.tree`.
    tree: definePane({
      title: 'Inspector',
      description: 'Show the workspace layout tree and focus',
      single: true,
      Visual: lazy(() => import('./inspector.tsx')),
    }),
  },
});
