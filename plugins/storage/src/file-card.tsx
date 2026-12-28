import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@constructive-io/ui/alert-dialog';
import { Button, buttonVariants } from '@constructive-io/ui/button';
import {
  FileGlyph,
  formatDateTime,
  humanizeBytes,
  objectDisplayName,
  ObjectStatusBadge,
  VisibilityBadge,
  type StorageObject,
} from '@constructive-io/ui/storage';
import { Bezel, KeyValueList } from '@constructive-io/ui/workspace-kit';
import type { DrawerInjectedProps } from '@constructive-workspace/chrome/drawers';
import { useEffect, useState } from 'react';

import type { Storage } from './api.ts';

export type FileCardProps = {
  object: StorageObject;
  api: Storage;
  onDeleted: (id: string) => void;
  // The pane that opened the card closes it when it goes away.
  register: (close: () => void) => () => void;
};

export async function saveFile(api: Storage, object: StorageObject) {
  const link = document.createElement('a');
  link.href = await api.downloadUrl(object.id);
  link.download = objectDisplayName(object);
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.click();
}

export const copyFileLink = async (api: Storage, object: StorageObject) =>
  navigator.clipboard.writeText(await api.downloadUrl(object.id));

const text = (value: string) => <span className="break-all">{value}</span>;

export function FileCard({
  object,
  api,
  onDeleted,
  register,
  card,
}: FileCardProps & DrawerInjectedProps) {
  const image = object.mimeType.startsWith('image/');
  const [preview, setPreview] = useState<{ url?: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => register(card.close), [register, card.close]);
  useEffect(() => {
    if (!image) return;
    const controller = new AbortController();
    api.downloadUrl(object.id, controller.signal).then(
      (url) => setPreview({ url }),
      () => {
        if (!controller.signal.aborted) setPreview({});
      }
    );
    return () => controller.abort();
  }, [api, object.id, image]);

  async function attempt(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  async function remove() {
    setBusy(true);
    const removed = await attempt(() => api.remove(object.id));
    setBusy(false);
    if (!removed) return;
    onDeleted(object.id);
    card.close();
  }

  const { filename, key } = object;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
      <Bezel innerClassName="grid min-h-48 place-items-center overflow-hidden">
        {preview?.url ? (
          <img
            src={preview.url}
            alt={objectDisplayName(object)}
            className="max-h-80 w-full object-contain"
          />
        ) : image && !preview ? (
          <span role="status" className="text-xs text-muted-foreground">
            Loading preview…
          </span>
        ) : (
          <FileGlyph
            mimeType={object.mimeType}
            className="size-14 [&_svg]:size-7"
          />
        )}
      </Bezel>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => void attempt(() => saveFile(api, object))}
        >
          Download
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void attempt(() => copyFileLink(api, object))}
        >
          Copy link
        </Button>
        <span className="flex-1" />
        <AlertDialog>
          <AlertDialogTrigger
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            disabled={busy}
          >
            <span className="text-destructive">
              {busy ? 'Deleting…' : 'Delete'}
            </span>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this file?</AlertDialogTitle>
              <AlertDialogDescription>
                {`"${objectDisplayName(object)}" will be permanently removed. This action cannot be undone.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className={buttonVariants({ variant: 'destructive' })}
                onClick={() => void remove()}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <KeyValueList
        items={[
          { key: 'size', label: 'Size', value: humanizeBytes(object.size) },
          { key: 'type', label: 'Type', value: text(object.mimeType) },
          {
            key: 'access',
            label: 'Access',
            value: (
              <VisibilityBadge
                visibility={object.isPublic ? 'public' : 'private'}
              />
            ),
          },
          ...(object.status
            ? [
                {
                  key: 'status',
                  label: 'Status',
                  value: <ObjectStatusBadge status={object.status} />,
                },
              ]
            : []),
          {
            key: 'created',
            label: 'Created',
            value: formatDateTime(object.createdAt),
          },
          ...(filename && filename !== key
            ? [{ key: 'filename', label: 'Filename', value: text(filename) }]
            : []),
          {
            key: 'key',
            label: 'Key',
            value: <span className="font-mono text-xs break-all">{key}</span>,
          },
        ]}
      />
    </div>
  );
}
