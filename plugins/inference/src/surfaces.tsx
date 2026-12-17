import { useEffect } from 'react';
import type { WorkspaceStore } from '@constructive-workspace/core';
import { ProviderConnection, useInference } from './connection.tsx';
import type { InferenceService } from './model.ts';

type Navigation = (navigation: { disabled: boolean }) => void;

function ConnectedStep({
  service,
  setNavigation,
}: {
  service: InferenceService;
  setNavigation: Navigation;
}) {
  const { ready, configured } = useInference(service);
  useEffect(() => {
    setNavigation({ disabled: !ready || !configured });
  }, [ready, configured, setNavigation]);
  return <ProviderConnection service={service} />;
}

export function InferenceOnboardingStep({
  store,
  setNavigation,
}: {
  store: WorkspaceStore;
  setNavigation: Navigation;
}) {
  const service = store.services.inference;
  useEffect(() => {
    if (!service) setNavigation({ disabled: true });
  }, [service, setNavigation]);
  return service ? (
    <ConnectedStep service={service} setNavigation={setNavigation} />
  ) : (
    <Unavailable />
  );
}

function Unavailable() {
  return (
    <p className="text-sm text-muted-foreground">
      This app has not configured inference.
    </p>
  );
}

export function InferenceSettingsSection({ store }: { store: WorkspaceStore }) {
  const service = store.services.inference;
  return service ? <ProviderConnection service={service} /> : <Unavailable />;
}
