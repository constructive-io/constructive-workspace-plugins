import { lazy } from 'react';
import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';
import type { InferenceService } from './model.ts';

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    inference?: InferenceService;
  }
}

export * from './model.ts';
export { ProviderConnection, useInference } from './connection.tsx';
export {
  InferenceOnboardingStep,
  InferenceSettingsSection,
} from './surfaces.tsx';

export default defineExtension({
  id: 'inference',
  apiVersion: API_VERSION,
  panes: {
    providers: definePane({
      title: 'AI Providers',
      single: true,
      Visual: lazy(() => import('./pane.tsx')),
    }),
  },
});
