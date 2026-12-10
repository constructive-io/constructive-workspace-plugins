import type { ReactNode } from 'react';

import { Button } from '@constructive-io/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import {
  RiAddLine,
  RiDraggable,
  RiFileLine,
  RiImageLine,
} from '@remixicon/react';

import { ASSET_DRAG_TYPE, assetId, isMedia, type AssetRef } from './assets.ts';

export function DrawerCard({
  title,
  description,
  icon,
  files,
  onAttach,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  files: readonly AssetRef[];
  onAttach?: (file: AssetRef) => void;
}) {
  return (
    <Card className="gap-2 rounded-xl py-3 shadow-none">
      <CardHeader className="flex items-center gap-2.5 px-3">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-content-center rounded-lg bg-primary/10 text-info-foreground [&>svg]:size-4"
        >
          {icon}
        </span>
        <div className="min-w-0">
          <CardTitle className="text-sm">{title}</CardTitle>
          <CardDescription className="text-xs">{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-2">
        {files.length ? (
          <ul aria-label={title} className="space-y-0.5">
            {files.map((file) => {
              const Icon = isMedia(file) ? RiImageLine : RiFileLine;
              return (
                <li
                  key={assetId(file)}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'copy';
                    event.dataTransfer.setData(
                      ASSET_DRAG_TYPE,
                      JSON.stringify(file)
                    );
                  }}
                  className="group flex min-h-8 cursor-grab items-center gap-1.5 rounded-md px-1.5 hover:bg-accent active:cursor-grabbing"
                >
                  <RiDraggable
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                  <Icon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-info-foreground"
                  />
                  <span className="flex-1 truncate text-xs" title={file.name}>
                    {file.name}
                  </span>
                  {onAttach && (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Attach ${file.name} to workspace target`}
                      onClick={() => onAttach(file)}
                    >
                      <RiAddLine />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            No files of this kind in the bucket.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
