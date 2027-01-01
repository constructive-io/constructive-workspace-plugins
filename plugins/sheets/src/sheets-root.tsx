import {
  createPostGraphileAdapter,
  type SheetsConfig,
  SheetsProvider,
} from '@constructive-io/sheets/containers';
import type { WorkspaceStore } from '@constructive-workspace/core';
import {
  type Constructive,
  useConstructive,
} from '@constructive-workspace/plugin-constructive';
import { QueryClient } from '@tanstack/react-query';
import { type ReactNode, useMemo } from 'react';

const queries = new WeakMap<WorkspaceStore, QueryClient>();

export function sheetsQueries(store: WorkspaceStore) {
  let queryClient = queries.get(store);
  if (!queryClient) queries.set(store, (queryClient = new QueryClient()));
  return queryClient;
}

export function sheetsConfig(client: Constructive): SheetsConfig | null {
  const { apis } = client.getSnapshot();
  const data = apis.find((api) => api.name === 'api');
  if (!data) return null;
  const storage = apis.find((api) => api.name === 'storage');
  const databaseId = data.metadata?.databaseId;
  return {
    adapter: createPostGraphileAdapter(),
    endpoint: data.url,
    ...(typeof databaseId === 'string' ? { databaseId } : {}),
    ...(storage ? { storage: { endpoint: storage.url } } : {}),
    auth: {
      mode: 'embedded',
      getToken: () =>
        client.endpoint('api').headers.Authorization?.slice('Bearer '.length) ??
        null,
      getIdentityKey: () => client.sessionFor('api')?.userId ?? null,
    },
  };
}

export function SheetsRoot({
  store,
  children,
}: {
  store: WorkspaceStore;
  children: ReactNode;
}) {
  const { client, apis, sessions } = useConstructive(store);
  const config = useMemo(() => sheetsConfig(client), [client, apis, sessions]);
  if (!config) return null;
  return (
    <SheetsProvider
      key={JSON.stringify([
        config.endpoint,
        config.databaseId,
        config.auth.mode === 'embedded' && config.auth.getIdentityKey?.(),
      ])}
      config={{ ...config, queryClient: sheetsQueries(store) }}
    >
      {children}
    </SheetsProvider>
  );
}
