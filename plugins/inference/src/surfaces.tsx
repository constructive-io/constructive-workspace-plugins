import {
  SectionHeading,
  SettingsGroup,
  SettingsRow,
} from '@constructive-workspace/chrome/settings';
import type {
  OnboardingStepProps,
  SettingsSectionProps,
} from '@constructive-workspace/core';
import { useEffect } from 'react';

import { ProviderConnection, useInference } from './connection.tsx';
import type { InferenceService } from './model.ts';

function ConnectedStep({
  service,
  setNavigation,
}: {
  service: InferenceService;
  setNavigation: OnboardingStepProps['setNavigation'];
}) {
  const { ready, configured } = useInference(service);
  useEffect(() => {
    setNavigation({
      disabled: !ready || !configured,
      async onNext() {
        const current = service.getSnapshot();
        return current.ready && current.configured;
      },
    });
  }, [ready, configured, service, setNavigation]);
  return <ProviderConnection service={service} surface="onboarding" />;
}

export function InferenceOnboardingStep({
  store,
  setNavigation,
}: OnboardingStepProps) {
  const service = store.services.inference;
  useEffect(() => {
    if (!service) setNavigation({ disabled: false });
  }, [service, setNavigation]);
  return service ? (
    <ConnectedStep service={service} setNavigation={setNavigation} />
  ) : (
    <Unavailable />
  );
}

export function Unavailable() {
  return (
    <p className="text-sm text-muted-foreground">
      This app has not configured inference.
    </p>
  );
}

function ConnectedSettings({ service }: { service: InferenceService }) {
  const { configured, ready } = useInference(service);
  return (
    <div className="space-y-6">
      <SectionHeading
        title="Inference"
        description="Connect AI model providers for workspace agents and chat."
      />
      <SettingsGroup title="Status" divided>
        <SettingsRow
          title="Connection status"
          description={
            !ready
              ? 'Checking provider connections…'
              : configured
                ? 'A provider is connected to Workspace.'
                : 'Connect a provider to use AI in Workspace.'
          }
        />
      </SettingsGroup>
      <ProviderConnection service={service} surface="settings" />
    </div>
  );
}

export function InferenceSettingsSection({ store }: SettingsSectionProps) {
  const service = store.services.inference;
  return service ? <ConnectedSettings service={service} /> : <Unavailable />;
}
