import {
  API_VERSION,
  column,
  defineExtension,
  definePane,
  flex,
  pane,
  row,
} from '@constructive-workspace/core';
import { lazy } from 'react';

const PageContextInspectorPane = lazy(() =>
  import('./page-context-pane.tsx').then((m) => ({
    default: m.PageContextInspectorPane,
  }))
);

export default defineExtension({
  id: 'kitchen-sink',
  apiVersion: API_VERSION,
  panes: {
    'page-context': definePane({
      title: 'Page Context',
      initialContext: {},
      Visual: PageContextInspectorPane,
    }),
  },
  layouts: {
    overview: {
      title: 'Kitchen Sink (Forms + Assistant + Page Context)',
      build: () =>
        row(
          pane('forms.list', {
            id: 'kitchen-sink-forms',
            title: 'Forms',
            size: flex(3),
          }),
          column(
            pane('kitchen-sink.page-context', {
              id: 'kitchen-sink-page-context',
              title: 'Page Context',
              size: flex(3),
            }),
            pane('notes.notes', {
              id: 'kitchen-sink-notes',
              title: 'Notes',
              size: flex(2),
            }),
            { size: flex(2) }
          ),
          pane('assistant.panel', {
            id: 'kitchen-sink-assistant',
            title: 'Assistant',
            size: flex(2),
          })
        ),
    },
    all: {
      title: 'All Plugins Overview',
      build: () =>
        column(
          row(
            pane('forms.list', { size: flex(2) }),
            pane('kitchen-sink.page-context', { size: flex(1.5) }),
            pane('assistant.panel', { size: flex(1.5) }),
            { size: flex(3) }
          ),
          row(
            pane('constructive.apis', { size: flex(2) }),
            pane('constructive.account', { size: flex(1) }),
            pane('inspector.tree', { size: flex(1) }),
            pane('notes.notes', { size: flex(1) }),
            { size: flex(2) }
          )
        ),
    },
  },
});
