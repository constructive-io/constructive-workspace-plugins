import type { PaneProps } from '@constructive-workspace/core';

import type { SceneContext } from './commands.ts';
import { SAMPLE_SCENE } from './sample.ts';
import { Viewport } from './viewport.tsx';

export default function ScenePane({ pane }: PaneProps<SceneContext>) {
  return (
    <Viewport
      text={pane.context.text ?? SAMPLE_SCENE}
      label={pane.title ?? '3D Scene'}
    />
  );
}
