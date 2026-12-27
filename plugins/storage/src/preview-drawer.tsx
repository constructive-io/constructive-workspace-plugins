import type { StorageObject } from '@constructive-io/ui/storage';
import type { DrawerSpec } from '@constructive-workspace/chrome/drawers';
import { useEffect, useState } from 'react';

import type { Storage } from './api.ts';

type Props = { api: Storage; object: StorageObject };

function Preview({ api, object }: Props) {
  const [result, setResult] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    api.downloadUrl(object.id, controller.signal).then(
      (url) => setResult({ url }),
      (error: Error) => setResult({ error: error.message })
    );
    return () => controller.abort();
  }, [api, object.id]);
  const name = object.filename ?? object.key;
  const { url, error } = result;
  return (
    <div className="grid content-start gap-3 overflow-auto p-6 text-sm">
      {error && <p className="text-destructive">{error}</p>}
      {url && object.mimeType.startsWith('image/') && (
        <img src={url} alt={name} className="max-w-full rounded-md" />
      )}
      {url && object.mimeType.startsWith('video/') && (
        <video src={url} controls className="max-w-full rounded-md" />
      )}
      {url && object.mimeType.startsWith('audio/') && (
        <audio src={url} controls />
      )}
      <p className="text-muted-foreground">
        {object.mimeType} · {object.size} bytes
      </p>
      <p className="font-mono text-xs break-all">{object.key}</p>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="text-primary underline"
        >
          Open {name}
        </a>
      )}
    </div>
  );
}

export const previewDrawer = (props: Props): DrawerSpec<Props> => ({
  id: `storage-file-${props.object.id}`,
  title: props.object.filename ?? props.object.key,
  Component: Preview,
  props,
});
