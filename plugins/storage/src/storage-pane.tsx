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
  type BucketConfigMode,
  BucketConfigSheet,
  type BucketConfigValue,
  objectDisplayName,
  type ObjectSort,
  StorageBrowser,
  type StorageObject,
  type UploadItem,
} from '@constructive-io/ui/storage';
import { useWorkspaceDrawers } from '@constructive-workspace/chrome/drawers';
import type { PaneProps } from '@constructive-workspace/core';
import {
  findApi,
  useConstructive,
} from '@constructive-workspace/plugin-constructive';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  type Bucket,
  isDatabaseId,
  liveStorage,
  type Storage,
  type StoredFile,
} from './api.ts';
import { copyFileLink, FileCard, saveFile } from './file-card.tsx';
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

function Notice({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

const visibilityOf = (bucket: Bucket) =>
  bucket.type === 'TEMP' ? 'temp' : bucket.isPublic ? 'public' : 'private';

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
  const [configuring, setConfiguring] = useState<BucketConfigMode>();
  const [saving, setSaving] = useState('');
  // What was last submitted and not saved. The sheet starts from it again.
  const [draft, setDraft] = useState<{
    error: string;
    bucketId?: string;
    value: BucketConfigValue;
  }>();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ObjectSort>({
    column: 'createdAt',
    direction: 'desc',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [failure, setFailure] = useState('');
  const drawers = useWorkspaceDrawers();
  const cards = useRef(new Set<() => void>());
  const register = useCallback((close: () => void) => {
    cards.current.add(close);
    return () => {
      cards.current.delete(close);
    };
  }, []);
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
      cards.current.forEach((close) => close());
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

  function openFile(object: StorageObject) {
    drawers.push({
      id: `storage-file:${object.id}`,
      title: objectDisplayName(object),
      // The card sits beside the workspace without dimming it.
      backdrop: { className: 'bg-transparent' },
      Component: FileCard,
      props: {
        object,
        api,
        register,
        onDeleted: (id: string) => {
          setSelectedIds((ids) => ids.filter((selected) => selected !== id));
          refresh();
        },
      },
    });
  }

  const download = (object: StorageObject) =>
    attempt(() => saveFile(api, object));

  const copyLink = (object: StorageObject) =>
    attempt(() => copyFileLink(api, object));

  const startBucket = () => {
    if (!saving) setConfiguring('create');
  };

  const draftFor = (mode: BucketConfigMode) =>
    draft && draft.bucketId === (mode === 'edit' ? bucket?.id : undefined)
      ? draft.value
      : undefined;

  async function configure(value: BucketConfigValue) {
    const mode = configuring;
    const target = mode === 'edit' ? bucket : undefined;
    setConfiguring(undefined);
    setDraft(undefined);
    const keep = (error: string) =>
      setDraft({ error, bucketId: target?.id, value });
    const keptTemp = target && visibilityOf(target) === 'temp';
    if (value.visibility === 'temp' && !keptTemp) {
      const error =
        'A temporary bucket needs a destination bucket, which cannot be set here. Choose private or public.';
      keep(error);
      setFailure(error);
      return;
    }
    const controller = new AbortController();
    const key = `bucket:${value.key}`;
    controllers.current.set(key, controller);
    setSaving(
      target ? 'Saving bucket…' : 'Waiting for the bucket to be ready…'
    );
    await attempt(async () => {
      try {
        if (target)
          await api.updateBucket(
            target.id,
            {
              ...value,
              isPublic:
                value.visibility === 'temp'
                  ? undefined
                  : value.visibility === 'public',
            },
            controller.signal
          );
        else {
          const created = await api.createBucket(
            databaseId,
            value.key.trim(),
            value.visibility === 'public',
            controller.signal,
            value
          );
          if (!controller.signal.aborted) select(created.id);
        }
      } catch (error) {
        keep(message(error));
        throw error;
      } finally {
        controllers.current.delete(key);
        if (!controller.signal.aborted) {
          setSaving('');
          refresh();
        }
      }
    });
  }

  const error = failure || buckets?.error || loaded?.error;
  const reopen =
    draft?.error === error
      ? draft?.bucketId === undefined
        ? 'create'
        : draft.bucketId === bucket?.id
          ? 'edit'
          : undefined
      : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {error && (
        <div className="p-3">
          <Notice>
            {error}
            {reopen && (
              <Button
                size="sm"
                variant="outline"
                className="ml-2"
                disabled={Boolean(saving)}
                onClick={() => setConfiguring(reopen)}
              >
                Edit again
              </Button>
            )}
          </Notice>
        </div>
      )}
      {saving && (
        <p role="status" className="px-4 py-2 text-xs text-muted-foreground">
          {saving}
        </p>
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
        className="min-h-0 flex-1 rounded-none border-0 in-[[data-slot=stack-card]]:[&_aside:not([data-collapsed])>div:first-child]:justify-end in-[[data-slot=stack-card]]:[&_aside:not([data-collapsed])>div:first-child>div:first-child]:hidden"
        buckets={(buckets?.data ?? []).map((item) => ({
          id: item.id,
          key: item.key,
          visibility: visibilityOf(item),
          isPublic: item.isPublic,
          allowCustomKeys: item.allowCustomKeys ?? false,
          provisioned: Boolean(item.physicalName),
        }))}
        selectedBucketId={bucket?.id ?? null}
        onSelectBucket={select}
        onNewBucket={startBucket}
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
          bucket ? picker.current?.click() : startBucket()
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
        onOpenObject={openFile}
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
      {bucket && (
        <div className="flex justify-end border-t px-3 py-1.5">
          <Button
            size="sm"
            variant="ghost"
            disabled={Boolean(saving)}
            onClick={() => setConfiguring('edit')}
          >
            Bucket settings
          </Button>
        </div>
      )}
      <BucketConfigSheet
        mode={configuring ?? 'create'}
        initial={
          configuring === 'edit' && bucket
            ? {
                id: bucket.id,
                key: bucket.key,
                visibility: visibilityOf(bucket),
                allowCustomKeys: bucket.allowCustomKeys ?? false,
                allowedMimeTypes: bucket.allowedMimeTypes ?? [],
                allowedOrigins: bucket.allowedOrigins ?? [],
                maxFileSize: bucket.maxFileSize
                  ? Number(bucket.maxFileSize)
                  : null,
                description: bucket.description ?? '',
                ...draftFor('edit'),
              }
            : draftFor('create')
        }
        open={Boolean(configuring)}
        onOpenChange={(open) => {
          if (open) return;
          setConfiguring(undefined);
          setDraft(undefined);
        }}
        onSubmit={(value) => void configure(value)}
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
