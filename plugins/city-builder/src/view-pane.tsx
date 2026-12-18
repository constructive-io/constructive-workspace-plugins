import { useMemo } from 'react';

import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';
import { Viewport } from '@constructive-workspace/plugin-constructive-3d/viewport';

import { PLAN_KIND } from './commands.ts';
import { FollowLine, NoCity } from './follow.tsx';
import { normalizeCity } from './model.ts';
import { citySceneText } from './scene.ts';

export default function ViewPane({ pane, store }: PaneProps) {
  const { leader } = useFollowed(pane.id);
  const text = useMemo(
    () =>
      leader?.kind === PLAN_KIND
        ? citySceneText(normalizeCity(leader.context))
        : undefined,
    [leader?.kind, leader?.context]
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {text ? (
        <Viewport text={text} label={`${leader?.title ?? 'City'} in 3D`}>
          <FollowLine
            pane={pane}
            store={store}
            leader={leader}
            className="pointer-events-none absolute inset-x-0 top-0 z-10 pr-12 pl-4 pt-2.5 [&>*]:pointer-events-auto"
          />
        </Viewport>
      ) : (
        <>
          <FollowLine
            pane={pane}
            store={store}
            leader={leader}
            className="px-4 pt-2.5"
          />
          <NoCity />
        </>
      )}
    </div>
  );
}
