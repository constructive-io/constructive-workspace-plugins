import { lazy } from 'react';
import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';

import { graphCommands } from './commands.ts';
import { makeExample, type FlowContext } from './model.ts';

export default defineExtension({
  id: 'graph',
  apiVersion: API_VERSION,
  panes: {
    canvas: definePane<FlowContext>({
      title: 'Flow Graph',
      initialContext: makeExample('Order subtotal', 24, 8),
      Visual: lazy(() => import('./canvas.tsx')),
    }),
  },
  commands: graphCommands,
});

export * from './commands.ts';
export * from './model.ts';
export * from './definitions.ts';
export { GraphCanvas } from './canvas.tsx';
export { FollowBar } from './follow-bar.tsx';
