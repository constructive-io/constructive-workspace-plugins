import type { PaneProps } from '@constructive-workspace/core';
import { InferenceSettingsSection } from './surfaces.tsx';

export default function InferencePane({ store }: PaneProps) {
  return (
    <div className="min-h-0 flex-1 overflow-auto p-6">
      <div className="mx-auto w-full max-w-md">
        <InferenceSettingsSection store={store} />
      </div>
    </div>
  );
}
