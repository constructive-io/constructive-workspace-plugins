import { lazy } from 'react';

import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';

import { setSource, type SceneContext } from './commands.ts';
import { SAMPLE_SCENE } from './sample.ts';

export { SCENE_KIND, setSource, type SceneContext } from './commands.ts';
export { compile, type Compiled } from './compile.ts';

export default defineExtension({
  id: 'constructive-3d',
  apiVersion: API_VERSION,
  panes: {
    scene: definePane<SceneContext>({
      title: '3D Scene',
      initialContext: { text: SAMPLE_SCENE },
      Visual: lazy(() => import('./scene-pane.tsx')),
    }),
  },
  commands: { source: setSource },
});
