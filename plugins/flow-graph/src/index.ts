import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import { graphCommands } from './commands.ts';
import { type FlowContext, makeExample } from './model.ts';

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

export { GraphCanvas } from './canvas.tsx';
export * from './commands.ts';
export * from './definitions.ts';
export { FollowBar } from './follow-bar.tsx';
export * from './model.ts';
