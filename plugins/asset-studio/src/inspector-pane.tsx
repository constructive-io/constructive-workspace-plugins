import { useState } from 'react';

import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';
import { PLAN_KIND } from '@constructive-workspace/plugin-building-studio';
import {
  FollowBar,
  NoBuilding,
} from '@constructive-workspace/plugin-building-studio/followers';
import { RiAttachment2, RiCloseLine } from '@remixicon/react';

import {
  ASSET_DRAG_TYPE,
  assetId,
  decodeAsset,
  referencesOf,
} from './assets.ts';
import { attachAsset, detachAsset } from './commands.ts';

function AssetProperties({
  pane,
  store,
  leader,
}: PaneProps & {
  leader: NonNullable<ReturnType<typeof useFollowed>['leader']>;
}) {
  const [hover, setHover] = useState(false);
  const [notice, setNotice] = useState('');
  const assets = referencesOf(leader.context.assetReferences);

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Attached files</h2>
          <p className="text-xs text-muted-foreground">
            References saved on this building process.
          </p>
        </div>
        <Badge variant="secondary" className="rounded-md tabular-nums">
          {assets.length}
        </Badge>
      </div>
      <div
        aria-label="Asset reference drop zone"
        data-asset-drop-zone=""
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(ASSET_DRAG_TYPE)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setHover(true);
        }}
        onDragLeave={(event) => {
          if (!(
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          ))
            setHover(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.types.includes(ASSET_DRAG_TYPE)) return;
          event.preventDefault();
          setHover(false);
          const asset = decodeAsset(
            event.dataTransfer.getData(ASSET_DRAG_TYPE)
          );
          if (!asset) {
            setNotice('This drag did not include a valid file reference.');
            return;
          }
          try {
            store.run(attachAsset, { asset, to: pane.id });
            setNotice(`${asset.name} attached to ${leader.id}.`);
          } catch (error) {
            setNotice(error instanceof Error ? error.message : String(error));
          }
        }}
        className={`flex items-center gap-3 rounded-xl border border-dashed p-3 transition-colors ${hover ? 'border-primary bg-primary/10' : 'border-input bg-muted/40'}`}
      >
        <span className="grid size-9 shrink-0 place-content-center rounded-lg bg-primary/10 text-info-foreground">
          <RiAttachment2 aria-hidden="true" className="size-4" />
        </span>
        <div>
          <p className="text-sm font-medium">Drop a file from any drawer</p>
          <p className="text-xs text-muted-foreground">
            Stores a reference, not a copy.
          </p>
        </div>
      </div>
      {assets.length > 0 && (
        <ul
          aria-label="Attached files"
          className="divide-y rounded-xl border bg-card px-2"
        >
          {assets.map((asset) => (
            <li
              key={assetId(asset)}
              className="flex min-w-0 items-center gap-2 px-1 py-1.5"
            >
              <RiAttachment2
                aria-hidden="true"
                className="size-4 shrink-0 text-info-foreground"
              />
              <div className="grid min-w-0 flex-1">
                <span
                  className="truncate text-xs font-medium"
                  title={asset.name}
                >
                  {asset.name}
                </span>
                <span
                  className="truncate text-xs text-muted-foreground"
                  title={asset.key}
                >
                  {asset.source === 'sample' ? 'Sample' : 'Storage'} ·{' '}
                  {asset.key}
                </span>
              </div>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Detach ${asset.name}`}
                onClick={() => {
                  store.run(detachAsset, {
                    reference: assetId(asset),
                    to: pane.id,
                  });
                  setNotice(`${asset.name} detached.`);
                }}
              >
                <RiCloseLine />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <span className="sr-only" role="status">
        {notice}
      </span>
    </div>
  );
}

export default function InspectorPane(props: PaneProps) {
  const { pane, store } = props;
  const { leader } = useFollowed(pane.id);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <FollowBar pane={pane} store={store} leader={leader} />
      {leader?.kind === PLAN_KIND ? (
        <AssetProperties key={leader.id} {...props} leader={leader} />
      ) : (
        <NoBuilding />
      )}
    </div>
  );
}
