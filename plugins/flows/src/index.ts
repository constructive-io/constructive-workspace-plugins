import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import {
  type CatalogContext,
  type EditorContext,
  flowCommands,
} from './commands.ts';

export default defineExtension({
  id: 'flows',
  apiVersion: API_VERSION,
  panes: {
    catalog: definePane<CatalogContext>({
      title: 'Flow Catalog',
      targetable: false,
      initialContext: { entries: [], loaded: false },
      Visual: lazy(() => import('./catalog.tsx')),
    }),
    editor: definePane<EditorContext>({
      title: 'Compute Flow',
      internal: true,
      initialContext: {
        graph: { name: 'Untitled flow', nodes: [], edges: [] },
        source: null,
        version: null,
        versions: [],
        runs: [],
        scope: [],
      },
      Visual: lazy(() => import('./editor.tsx')),
    }),
    versions: definePane({
      title: 'Flow Versions',
      internal: true,
      targetable: false,
      Visual: lazy(() => import('./versions.tsx')),
    }),
    executions: definePane({
      title: 'Compute Executions',
      internal: true,
      targetable: false,
      Visual: lazy(() => import('./executions.tsx')),
    }),
  },
  commands: flowCommands,
});

export {
  createComputeAdapter,
  type FlowAdapter,
  type FlowSummary,
} from './adapter.ts';
export {
  type CatalogContext,
  type EditorContext,
  flowCommands,
} from './commands.ts';
