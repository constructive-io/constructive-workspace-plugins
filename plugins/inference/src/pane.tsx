import type { PaneProps } from '@constructive-workspace/core';

import { ProviderConnection } from './connection.tsx';
import { Unavailable } from './surfaces.tsx';

export default function InferencePane({ store }: PaneProps) {
  const service = store.services.inference;
  return (
    <div className="min-h-0 flex-1 overflow-auto p-6">
      <div className="mx-auto w-full max-w-md">
        {service ? <ProviderConnection service={service} /> : <Unavailable />}
      </div>
    </div>
  );
}
