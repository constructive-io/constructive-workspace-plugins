import { lazy } from 'react';
import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';
import { RiKey2Line } from '@remixicon/react';
import type { InferenceService } from './model.ts';
import {
  InferenceOnboardingStep,
  InferenceSettingsSection,
} from './surfaces.tsx';

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    inference?: InferenceService;
  }
}

export * from './model.ts';
export { ProviderConnection, useInference } from './connection.tsx';
export { InferenceOnboardingStep, InferenceSettingsSection };

export default defineExtension({
  id: 'inference',
  apiVersion: API_VERSION,
  onboardingSteps: {
    providers: {
      title: 'Connect your AI subscription',
      description:
        'Sign in to a provider you already use, or connect with an API key.',
      icon: RiKey2Line,
      Visual: InferenceOnboardingStep,
    },
  },
  settingsSections: {
    providers: {
      title: 'AI Providers',
      description:
        'Manage the subscriptions and API keys Workspace uses for inference.',
      icon: RiKey2Line,
      group: 'Agent',
      keywords: ['api key', 'model', 'provider', 'subscription', 'inference'],
      Visual: InferenceSettingsSection,
    },
  },
  panes: {
    providers: definePane({
      title: 'AI Providers',
      single: true,
      Visual: lazy(() => import('./pane.tsx')),
    }),
  },
});
