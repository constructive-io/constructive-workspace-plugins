import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { Button } from '@constructive-io/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import { Input } from '@constructive-io/ui/input';
import { Label } from '@constructive-io/ui/label';
import {
  ObjectDetailSheet,
  StorageBrowser,
  type ObjectSort,
  type StorageObject,
  type UploadItem,
} from '@constructive-io/ui/storage';
import { Switch } from '@constructive-io/ui/switch';
import type { PaneProps } from '@constructive-workspace/core';
import {
  findApi,
  useConstructive,
} from '@constructive-workspace/plugin-constructive';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  isDatabaseId,
  liveStorage,
  type Storage,
  type StoredFile,
} from './api.ts';
import type { StorageContext } from './index.ts';
import { toObject, visibleObjects } from './objects.ts';

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const inputClass = 'border-transparent bg-muted/70 shadow-none';

function useLoad<T>(
  read: (signal: AbortSignal) => Promise<T>,
  scope?: Storage
) {
  const [result, setResult] = useState<{
    read: typeof read;
    scope?: Storage;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ read, scope, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            read,
            scope,
            data:
              scope && previous?.scope === scope ? previous.data : undefined,
            error: message(error),
          }));
      }
    );
    return () => controller.abort();
  }, [read, scope]);
  if (result?.read === read) return result;
  if (scope && result?.scope === scope && result.data !== undefined)
    return { data: result.data, error: undefined };
  return undefined;
}

function useOperation() {
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  return operation;
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

function NewBucket({
  create,
}: {
  create: (
    key: string,
    isPublic: boolean,
    signal: AbortSignal
  ) => Promise<void>;
}) {
  const [key, setKey] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useOperation();
  const publicId = useId();
  return (
    <form
      className="grid gap-2 rounded-xl bg-muted/45 p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!key.trim() || operation.current) return;
        const controller = new AbortController();
        operation.current = controller;
        setError('');
        setBusy(true);
        try {
          await create(key.trim(), isPublic, controller.signal);
          if (!controller.signal.aborted) setKey('');
        } catch (error) {
          if (!controller.signal.aborted) setError(message(error));
        } finally {
          operation.current = null;
          if (!controller.signal.aborted) setBusy(false);
        }
      }}
    >
      <Input
        aria-label="Bucket key"
        placeholder="Bucket key"
        value={key}
        className={inputClass}
        onChange={(event) => setKey(event.target.value)}
        disabled={busy}
      />
      <div className="flex items-center justify-between gap-1">
        <Label htmlFor={publicId} className="text-xs">
          Public bucket
        </Label>
        <Switch
          id={publicId}
          checked={isPublic}
          onCheckedChange={setIsPublic}
          disabled={busy}
        />
      </div>
      <Button type="submit" size="sm" disabled={busy || !key.trim()}>
        {busy ? 'Provisioning…' : 'Create bucket'}
      </Button>
      {busy && (
        <span role="status" className="text-xs text-muted-foreground">
          Waiting for the bucket to be ready
        </span>
      )}
      {error && <Notice>{error}</Notice>}
    </form>
  );
}

function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function Buckets({ api, databaseId }: { api: Storage; databaseId: string }) {
  const [chosen, choose] = useState<string>();
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((value) => value + 1);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ObjectSort>({
    column: 'createdAt',
    direction: 'desc',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [failure, setFailure] = useState('');
  const [openedId, setOpenedId] = useState<string>();
  const [preview, setPreview] = useState<{ id: string; url?: string }>();
  const select = (id: string) => {
    choose(id);
    setSelectedIds([]);
  };
  const picker = useRef<HTMLInputElement>(null);
  const open = useRef(true);
  const controllers = useRef(new Map<string, AbortController>());
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      controllers.current.forEach((item) => item.abort());
    };
  }, []);

  const loadBuckets = useMemo(
    () => (signal: AbortSignal) => api.listBuckets(databaseId, signal),
    [api, databaseId, version]
  );
  const buckets = useLoad(loadBuckets, api);
  const bucket =
    buckets?.data?.find(({ id }) => id === chosen) ?? buckets?.data?.[0];
  const loadFiles = useMemo(
    () => async (signal: AbortSignal) => ({
      bucketId: bucket?.id,
      rows: bucket
        ? await api.listFiles(databaseId, bucket.id, signal)
        : ([] as StoredFile[]),
    }),
    [api, databaseId, bucket?.id, version]
  );
  const loaded = useLoad(loadFiles, api);
  // A reload of another bucket must not show the files of the last one.
  const files =
    loaded?.data && loaded.data.bucketId === bucket?.id
      ? loaded.data.rows
      : undefined;
  const allObjects = (files ?? []).map((file) =>
    toObject(file, bucket?.isPublic)
  );
  const objects = visibleObjects(allObjects, query, sort);
  const opened = allObjects.find(({ id }) => id === openedId);
  const imageId = opened?.mimeType.startsWith('image/') ? opened.id : undefined;
  useEffect(() => {
    if (!imageId) return;
    const controller = new AbortController();
    api.downloadUrl(imageId, controller.signal).then(
      (url) => setPreview({ id: imageId, url }),
      () => {
        if (!controller.signal.aborted) setPreview({ id: imageId });
      }
    );
    return () => {
      controller.abort();
      setPreview(undefined);
    };
  }, [api, imageId]);

  const update = (id: string, patch: Partial<UploadItem>) =>
    setUploads((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  const dismiss = (id: string) =>
    setUploads((items) => items.filter((item) => item.id !== id));

  async function upload(list: FileList) {
    if (!bucket) return;
    for (const file of Array.from(list)) {
      if (!open.current) return;
      const id = crypto.randomUUID();
      const controller = new AbortController();
      controllers.current.set(id, controller);
      setUploads((items) => [
        ...items,
        {
          id,
          filename: file.name,
          size: file.size,
          progress: 0,
          status: 'uploading',
        },
      ]);
      try {
        const result = await api.upload(
          databaseId,
          bucket.key,
          file,
          (progress) => update(id, { progress }),
          controller.signal
        );
        update(
          id,
          result.file.status === 'REJECTED'
            ? {
                status: 'error',
                error: result.file.rejectionReason ?? 'Rejected.',
              }
            : { status: 'done', progress: 100 }
        );
      } catch (error) {
        if (!controller.signal.aborted)
          update(id, { status: 'error', error: message(error) });
      } finally {
        controllers.current.delete(id);
        refresh();
      }
    }
  }

  async function attempt(action: () => Promise<unknown>) {
    setFailure('');
    try {
      await action();
    } catch (error) {
      setFailure(message(error));
      // The notice sits behind the sheet.
      setOpenedId(undefined);
    }
  }

  async function remove(ids: string[]) {
    if (!window.confirm(`Delete ${ids.length} file(s)? This cannot be undone.`))
      return;
    await attempt(async () => {
      for (const id of ids) await api.remove(id);
    });
    setSelectedIds([]);
    refresh();
  }

  // The detail sheet confirms a deletion itself.
  async function removeOpened(id: string) {
    setOpenedId(undefined);
    await attempt(() => api.remove(id));
    setSelectedIds((ids) => ids.filter((selected) => selected !== id));
    refresh();
  }

  const download = (object: StorageObject) =>
    attempt(async () => {
      const link = document.createElement('a');
      link.href = await api.downloadUrl(object.id);
      link.download = object.filename ?? object.key;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.click();
    });

  const copyLink = (object: StorageObject) =>
    attempt(async () =>
      navigator.clipboard.writeText(await api.downloadUrl(object.id))
    );

  const error = failure || buckets?.error || loaded?.error;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {error && (
        <div className="p-3">
          <Notice>{error}</Notice>
        </div>
      )}
      {(creating || buckets?.data?.length === 0) && (
        <div className="p-3">
          <NewBucket
            create={async (key, isPublic, signal) => {
              try {
                const created = await api.createBucket(
                  databaseId,
                  key,
                  isPublic,
                  signal
                );
                if (signal.aborted) return;
                select(created.id);
                setCreating(false);
              } finally {
                if (!signal.aborted) refresh();
              }
            }}
          />
        </div>
      )}
      <input
        ref={picker}
        type="file"
        multiple
        aria-label="Files to upload"
        className="hidden"
        onChange={(event) => {
          if (event.target.files) void upload(event.target.files);
        }}
      />
      <StorageBrowser
        className="min-h-0 flex-1 rounded-none border-0"
        buckets={(buckets?.data ?? []).map((item) => ({
          id: item.id,
          key: item.key,
          visibility: item.isPublic ? 'public' : 'private',
          isPublic: item.isPublic,
          allowCustomKeys: false,
          provisioned: Boolean(item.physicalName),
        }))}
        selectedBucketId={bucket?.id ?? null}
        onSelectBucket={select}
        onNewBucket={() => setCreating(true)}
        objects={objects}
        isLoading={!buckets || Boolean(bucket && !files && !loaded?.error)}
        emptyState={
          buckets?.data && !bucket
            ? 'no-buckets'
            : files && !files.length
              ? 'empty-bucket'
              : null
        }
        onEmptyStateAction={() =>
          bucket ? picker.current?.click() : setCreating(true)
        }
        query={query}
        onQueryChange={setQuery}
        sort={sort}
        onSortChange={setSort}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        onClearSelection={() => setSelectedIds([])}
        onBulkDelete={(ids) => void remove(ids)}
        onDelete={(object) => void remove([object.id])}
        onDownload={(object) => void download(object)}
        onCopyLink={(object) => void copyLink(object)}
        onOpenObject={(object) => setOpenedId(object.id)}
        onUpload={() => picker.current?.click()}
        onDropFiles={(list) => void upload(list)}
        isUploading={uploads.some((item) => item.status === 'uploading')}
        uploads={uploads}
        onCancelUpload={(id) => {
          controllers.current.get(id)?.abort();
          dismiss(id);
        }}
        onDismissUpload={dismiss}
      />
      <ObjectDetailSheet
        object={
          opened
            ? {
                ...opened,
                downloadUrl:
                  preview?.id === opened.id ? preview.url : undefined,
              }
            : null
        }
        open={Boolean(opened)}
        onOpenChange={(open) => {
          if (!open) setOpenedId(undefined);
        }}
        isPreviewLoading={Boolean(imageId && preview?.id !== imageId)}
        onDownload={(object) => void download(object)}
        onCopyLink={(object) => void copyLink(object)}
        onDelete={(id) => void removeOpened(id)}
      />
    </div>
  );
}

export default function StoragePane({
  pane,
  store,
}: PaneProps<StorageContext>) {
  const { client, apis, sessions } = useConstructive(store);
  const apiName = pane.context.apiName ?? 'storage';
  const configured = findApi(apis, apiName);
  const demo =
    !configured && !pane.context.apiName
      ? store.services.storageDemo
      : undefined;
  const api = useMemo(
    () => demo?.storage ?? liveStorage(client, apiName),
    [demo, client, apiName, apis, sessions]
  );
  const [typed, setTyped] = useState('');
  const id = useId();
  const connected = configured?.metadata?.databaseId;
  const fixed =
    pane.context.databaseId ??
    (typeof connected === 'string' ? connected : undefined);
  const candidate = fixed ?? demo?.databaseId ?? typed.trim();
  const databaseId = isDatabaseId(candidate) ? candidate : '';
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {!fixed && !demo && (
        <div className="space-y-1.5 p-3">
          <Label htmlFor={id} className="text-xs">
            Database ID
          </Label>
          <Input
            id={id}
            value={typed}
            placeholder="Enter a database UUID"
            className={`${inputClass} max-w-80 font-mono text-xs`}
            onChange={(event) => setTyped(event.target.value)}
            aria-invalid={Boolean(candidate && !databaseId)}
          />
        </div>
      )}
      {candidate && !databaseId && (
        <p role="alert" className="px-3 pb-3 text-xs text-destructive">
          Not a database ID.
        </p>
      )}
      {!configured && !demo ? (
        <EmptyState title="Configure a Storage API">
          Add <code>{apiName}</code> in Constructive APIs and sign in to its
          linked auth API.
        </EmptyState>
      ) : databaseId ? (
        <Buckets
          key={`${databaseId}:${configured?.url ?? 'demo'}`}
          api={api}
          databaseId={databaseId}
        />
      ) : (
        <EmptyState title="Choose a database">
          Enter a database ID to see its buckets.
        </EmptyState>
      )}
    </div>
  );
}
