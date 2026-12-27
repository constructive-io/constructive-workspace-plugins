import type { PaneProps } from '@constructive-workspace/core';

import { ConnectForm } from './connect-form.tsx';

export default function ConnectPane({ store }: PaneProps) {
  return <ConnectForm store={store} />;
}
