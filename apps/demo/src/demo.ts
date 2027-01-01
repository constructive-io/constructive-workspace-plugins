import {
  API_VERSION,
  column,
  defineExtension,
  flex,
  pane,
  row,
} from '@constructive-workspace/core';

import { demoCatalog, order, revenue } from './demo-flows.ts';

export default defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  layouts: {
    devices: {
      title: 'Devices',
      build: () => row(pane('pi-chat.machines'), pane('pi-chat.continuity')),
    },
    inference: {
      title: 'AI Providers',
      build: () => pane('inference.providers'),
    },
    'pi-chat': {
      title: 'Pi Harness Chat',
      build: () =>
        row(
          pane('pi-chat.sessions', { size: flex(1) }),
          pane('pi-chat.chat', {
            id: 'pi-chat-transcript',
            size: flex(4),
            context: { sessionId: 'welcome' },
          })
        ),
    },
    flows: {
      title: 'Flow Studio',
      build: () =>
        row(
          column(
            pane('parameters.inspector', {
              id: 'flow-parameters',
              follow: 'active',
              size: flex(3),
            }),
            pane('flows.catalog', {
              id: 'flow-catalog',
              follow: 'active',
              context: { entries: demoCatalog, loaded: true },
              link: 'order-flow',
              size: flex(2),
            }),
            { size: flex(2.4) }
          ),
          column(
            pane('graph.canvas', {
              id: 'order-flow',
              title: 'Order Flow',
              context: structuredClone(order),
              size: flex(1),
            }),
            pane('graph.canvas', {
              id: 'revenue-flow',
              title: 'Revenue Flow',
              context: structuredClone(revenue),
              size: flex(1),
            }),
            { size: flex(5) }
          ),
          pane('run-log.log', {
            id: 'flow-log',
            follow: { pane: 'revenue-flow' },
            size: flex(2),
          })
        ),
    },
    overview: {
      title: 'Overview',
      build: () =>
        column(
          row(pane('notes.notes'), pane('inspector.tree'), { size: flex(2) }),
          row(pane('constructive.apis'), pane('constructive.account'), {
            size: flex(3),
          })
        ),
    },
  },
});
