import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';

import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import { routeOf, type PaneProps } from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
import {
  useConstructive,
  type Constructive,
} from '@constructive-workspace/plugin-constructive';
import { RiFileTextLine, RiFolder3Line, RiImage2Line } from '@remixicon/react';

import { isMedia, type AssetRef } from './assets.ts';
import { attachAsset, buildingTarget } from './commands.ts';
import { DrawerCard } from './drawer-card.tsx';
import { sampleBuckets, sampleFiles } from './sample-library.ts';
import {
  STORAGE_API,
  isDatabaseId,
  listBuckets,
  listFiles,
  type Bucket,
} from './storage.ts';

export type LibraryContext = { sample?: boolean; databaseId?: string };

type Load<T> = { rows: T[] } | { error: string };

function useRows<T>(read: (signal: AbortSignal) => Promise<T[]>) {
  const [result, setResult] = useState<Load<T>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    read(controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setResult({ rows });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            error: error instanceof Error ? error.message : String(error),
          });
      }
    );
    return () => controller.abort();
  }, [read, attempt]);
  return { result, retry: () => setAttempt((value) => value + 1) };
}

function LibraryStatus({
  children,
  retry,
}: {
  children: ReactNode;
  retry?: () => void;
}) {
  return (
    <div
      className="space-y-2 rounded-xl border border-dashed bg-card px-3 py-4 text-xs text-muted-foreground"
      role={retry ? 'alert' : 'status'}
    >
      <p>{children}</p>
      {retry && (
        <Button type="button" size="xs" variant="outline" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  );
}

function BucketPicker({
  buckets,
  value,
  onChange,
}: {
  buckets: Bucket[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select
      items={buckets.map(({ id, key }) => ({ value: id, label: key }))}
      value={value}
      onValueChange={(id) => {
        if (id) onChange(id);
      }}
    >
      <SelectTrigger
        aria-label="Storage bucket"
        size="sm"
        className="w-full bg-background"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {buckets.map(({ id, key }) => (
          <SelectItem key={id} value={id}>
            {key}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

function Drawers({
  files,
  onAttach,
}: {
  files: AssetRef[];
  onAttach?: (file: AssetRef) => void;
}) {
  return (
    <>
      <DrawerCard
        title="Media Drawer"
        description="Images, audio and video"
        icon={<RiImage2Line />}
        files={files.filter(isMedia)}
        onAttach={onAttach}
      />
      <DrawerCard
        title="Content Drawer"
        description="Documents and other files"
        icon={<RiFileTextLine />}
        files={files.filter((file) => !isMedia(file))}
        onAttach={onAttach}
      />
      <DrawerCard
        title="Files & Buckets"
        description="All files in this bucket"
        icon={<RiFolder3Line />}
        files={files}
        onAttach={onAttach}
      />
    </>
  );
}

function BucketFiles({
  client,
  databaseId,
  bucketId,
  onAttach,
}: {
  client: Constructive;
  databaseId: string;
  bucketId: string;
  onAttach?: (file: AssetRef) => void;
}) {
  const read = useCallback(
    (signal: AbortSignal) => listFiles(client, databaseId, bucketId, signal),
    [client, databaseId, bucketId]
  );
  const { result, retry } = useRows(read);
  if (!result) return <LibraryStatus>Loading files…</LibraryStatus>;
  if ('error' in result)
    return <LibraryStatus retry={retry}>{result.error}</LibraryStatus>;
  return <Drawers files={result.rows} onAttach={onAttach} />;
}

function StorageDrawers({
  client,
  databaseId,
  onAttach,
}: {
  client: Constructive;
  databaseId: string;
  onAttach?: (file: AssetRef) => void;
}) {
  const [selected, setSelected] = useState<string>();
  const read = useCallback(
    (signal: AbortSignal) => listBuckets(client, databaseId, signal),
    [client, databaseId]
  );
  const { result, retry } = useRows(read);
  if (!result) return <LibraryStatus>Loading buckets…</LibraryStatus>;
  if ('error' in result)
    return <LibraryStatus retry={retry}>{result.error}</LibraryStatus>;
  if (!result.rows.length)
    return (
      <LibraryStatus>No buckets are visible for this database.</LibraryStatus>
    );
  const bucketId = selected ?? result.rows[0]!.id;
  return (
    <>
      <BucketPicker
        buckets={result.rows}
        value={bucketId}
        onChange={setSelected}
      />
      <BucketFiles
        key={bucketId}
        client={client}
        databaseId={databaseId}
        bucketId={bucketId}
        onAttach={onAttach}
      />
    </>
  );
}

export default function LibraryPane({
  pane,
  store,
}: PaneProps<LibraryContext>) {
  const { client, apis } = useConstructive(store);
  const storage = apis.find(({ name }) => name === STORAGE_API);
  const [source, setSource] = useState(
    pane.context.sample ? 'sample' : 'storage'
  );
  const [bucketId, setBucketId] = useState(sampleBuckets[0]!.id);
  const [databaseId, setDatabaseId] = useState(pane.context.databaseId ?? '');
  const [draft, setDraft] = useState(databaseId);
  const [notice, setNotice] = useState('');
  const target = useWorkspace(
    (state) => buildingTarget(state, routeOf(state, pane.id))?.id
  );
  function attach(asset: AssetRef) {
    try {
      store.run(attachAsset, { asset, from: pane.id });
      setNotice(`Added ${asset.name} to ${target}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isDatabaseId(draft.trim())) {
      setDatabaseId(draft.trim());
      setNotice('');
    } else setNotice('Enter a valid database UUID.');
  }
  const drawers = target ? attach : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-muted/30">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card px-3 py-2">
        <Badge variant="outline" className="rounded-md">
          {source === 'sample' ? 'Sample library' : 'Named storage API'}
        </Badge>
        {pane.context.sample && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setSource(source === 'sample' ? 'storage' : 'sample');
              setNotice('');
            }}
          >
            {source === 'sample' ? 'Use storage' : 'Use samples'}
          </Button>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5">
        {source === 'sample' ? (
          <>
            <BucketPicker
              buckets={sampleBuckets}
              value={bucketId}
              onChange={setBucketId}
            />
            <Drawers
              files={sampleFiles.filter((file) => file.bucketId === bucketId)}
              onAttach={drawers}
            />
          </>
        ) : storage ? (
          <>
            <form onSubmit={submit} className="flex gap-1.5">
              <Input
                type="text"
                size="sm"
                className="min-w-0 bg-background"
                placeholder="Database UUID"
                aria-label="Storage database UUID"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setNotice('');
                }}
                required
              />
              <Button type="submit" size="sm" variant="outline">
                Load
              </Button>
            </form>
            {databaseId && (
              <StorageDrawers
                key={JSON.stringify([
                  databaseId,
                  storage,
                  client.sessionFor(storage.name),
                ])}
                client={client}
                databaseId={databaseId}
                onAttach={drawers}
              />
            )}
          </>
        ) : (
          <LibraryStatus>
            Add a GraphQL API named{' '}
            <code className="font-medium text-foreground">storage</code> in
            Constructive setup to browse live buckets and files.
          </LibraryStatus>
        )}
      </div>
      <div
        className="border-t bg-card px-3 py-2 text-xs text-muted-foreground"
        aria-live="polite"
      >
        {notice ||
          (target ? (
            <>
              Drag to Asset Properties, or add to{' '}
              <code className="text-info-foreground">{target}</code>.
            </>
          ) : (
            'Focus a Floor Plan to set a workspace target.'
          ))}
      </div>
    </div>
  );
}
