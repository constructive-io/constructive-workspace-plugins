import { lazy } from 'react';

import {
  API_VERSION,
  defineExtension,
  definePane,
  pane,
} from '@constructive-workspace/core';

import type { NotesContext } from './notes.tsx';

export type { NotesContext } from './notes.tsx';

export default defineExtension({
  id: 'notes',
  apiVersion: API_VERSION,
  panes: {
    // Registered as `notes.notes`.
    notes: definePane<NotesContext>({
      title: 'Notes',
      description: 'Open a notes pane',
      initialContext: { text: '' },
      Visual: lazy(() => import('./notes.tsx')),
    }),
  },
  layouts: {
    // Registered as `notes.page`.
    page: {
      title: 'Notes',
      build: () => pane<NotesContext>('notes.notes', { context: { text: '' } }),
    },
  },
});
