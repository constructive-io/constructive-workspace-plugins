import {
  API_VERSION,
  defineExtension,
  definePane,
  pane,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import type { Storage } from './api.ts';

export { createStorage, delay } from './api.ts';
export type {
  Bucket,
  BucketSettings,
  Storage,
  StorageTransport,
  StoredFile,
} from './api.ts';
export type StorageContext = { databaseId?: string; apiName?: string };

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    storageDemo?: { databaseId: string; storage: Storage };
  }
}

export default defineExtension({
  id: 'storage',
  apiVersion: API_VERSION,
  panes: {
    browser: definePane<StorageContext>({
      title: 'Storage',
      description: 'Browse database buckets, upload files and copy file links',
      Visual: lazy(() => import('./storage-pane.tsx')),
    }),
  },
  layouts: {
    browser: {
      title: 'Storage',
      build: () => pane('storage.browser', { id: 'storage' }),
    },
  },
});
