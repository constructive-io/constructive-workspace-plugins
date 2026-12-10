import {
  API_VERSION,
  column,
  defineExtension,
  flex,
  pane,
  row,
} from '@constructive-workspace/core';

export default defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  layouts: {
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
