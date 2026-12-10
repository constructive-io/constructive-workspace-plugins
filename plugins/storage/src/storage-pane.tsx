import { durations, easings } from '@constructive-io/ui';
import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import { Label } from '@constructive-io/ui/label';
import { Progress } from '@constructive-io/ui/progress';
import { Switch } from '@constructive-io/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@constructive-io/ui/table';
import { ToneBadge, type Tone } from '@constructive-io/ui/workspace-kit';
import type { PaneProps } from '@constructive-workspace/core';
import {
  findApi,
  useConstructive,
} from '@constructive-workspace/plugin-constructive';
import { motion, useReducedMotion } from 'motion/react';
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
  type Bucket,
  type Storage,
  type StoredFile,
} from './api.ts';
import type { StorageContext } from './index.ts';

const tones: Record<StoredFile['status'], Tone> = {
  REQUESTED: 'neutral',
  UPLOADED: 'success',
  PROCESSED: 'info',
  REJECTED: 'danger',
};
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

function EmptyState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-36 place-content-center gap-1 p-6 text-center">
      <h3 className="font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

function Copy({ label, value }: { label: string; value: string }) {
  const [feedback, setFeedback] = useState('');
  return (
    <span className="inline-flex flex-col items-start">
      <Button
        aria-label={`Copy ${label}`}
        title={value}
        size="sm"
        variant="ghost"
        className="font-mono text-xs"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setFeedback('Copied');
          } catch {
            setFeedback('Copy failed');
          }
        }}
      >
        {label}
      </Button>
      <span className="text-2xs text-muted-foreground" role="status">
        {feedback}
      </span>
    </span>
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

function Files({
  api,
  databaseId,
  bucket,
}: {
  api: Storage;
  databaseId: string;
  bucket: Bucket;
}) {
  const [version, setVersion] = useState(0);
  const [progress, setProgress] = useState<{
    name: string;
    percent: number | null;
  }>();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const operation = useOperation();
  const picker = useRef<HTMLInputElement>(null);
  const reducedMotion = useReducedMotion();
  const refresh = () => setVersion((value) => value + 1);
  const loadFiles = useMemo(
    () => (signal: AbortSignal) => api.listFiles(databaseId, bucket.id, signal),
    [api, databaseId, bucket.id, version]
  );
  const files = useLoad(loadFiles, api);

  async function upload(file: File) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setError('');
    setFeedback('');
    setProgress({ name: file.name, percent: null });
    try {
      const answer = await api.upload(
        databaseId,
        bucket.key,
        file,
        (percent) => setProgress({ name: file.name, percent }),
        controller.signal
      );
      if (!controller.signal.aborted)
        setFeedback(
          answer.file.status === 'REJECTED'
            ? `${file.name} was rejected.`
            : answer.deduplicated
              ? `${file.name} already exists. Reused the stored file.`
              : `${file.name} confirmed.`
        );
    } catch (error) {
      if (!controller.signal.aborted) setError(message(error));
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) {
        setProgress(undefined);
        refresh();
      }
    }
  }

  return (
    <motion.section
      initial={reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: durations.fast, ease: easings.easeOut }}
      className="flex min-w-0 flex-1 flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold">{bucket.key}</h3>
          <p className="break-all font-mono text-xs text-muted-foreground">
            {bucket.physicalName ?? 'Not provisioned yet'}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-1">
          <Copy key={bucket.id} label="bucket_id" value={bucket.id} />
          <Button size="sm" variant="ghost" onClick={refresh}>
            Refresh files
          </Button>
          <input
            ref={picker}
            type="file"
            hidden
            aria-label="File to upload"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void upload(file);
            }}
          />
          <Button
            size="sm"
            disabled={Boolean(progress) || !bucket.physicalName}
            onClick={() => picker.current?.click()}
          >
            Upload file
          </Button>
        </div>
      </div>
      {progress && (
        <div className="space-y-1.5 rounded-md bg-muted/50 px-3 py-2">
          <p role="status" className="text-xs">
            {progress.percent === null
              ? 'Preparing'
              : progress.percent === 100
                ? 'Confirming'
                : 'Uploading'}{' '}
            {progress.name}
            {progress.percent !== null && progress.percent < 100
              ? ` · ${progress.percent}%`
              : '…'}
          </p>
          <Progress aria-label="Upload progress" value={progress.percent} />
        </div>
      )}
      {feedback && (
        <p role="status" className="rounded-md bg-muted/50 px-3 py-2 text-xs">
          {feedback}
        </p>
      )}
      {error && <Notice>{error}</Notice>}
      {!files && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading files…
        </p>
      )}
      {files?.error && (
        <Notice>
          {files.error}{' '}
          <Button size="sm" variant="ghost" onClick={refresh}>
            Retry
          </Button>
        </Notice>
      )}
      {files?.data?.length === 0 && (
        <EmptyState title="No files yet">
          Upload a file to get a storage reference.
        </EmptyState>
      )}
      {files?.data && files.data.length > 0 && (
        <Table aria-label="Stored files" className="text-xs">
          <TableHeader>
            <TableRow>
              {[
                'File',
                'Status',
                'Type',
                'Bytes',
                'Created',
                'Copy references',
              ].map((name) => (
                <TableHead key={name}>{name}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {files.data.map((file) => (
              <TableRow key={file.id}>
                <TableCell className="font-medium">
                  {file.filename ?? file.key}
                </TableCell>
                <TableCell>
                  <ToneBadge tone={tones[file.status]}>
                    {file.status.toLowerCase()}
                  </ToneBadge>
                  {file.rejectionReason && (
                    <p className="mt-1 whitespace-normal text-destructive">
                      {file.rejectionReason}
                    </p>
                  )}
                </TableCell>
                <TableCell>{file.mimeType}</TableCell>
                <TableCell>{file.size}</TableCell>
                <TableCell>
                  {file.createdAt
                    ? new Date(file.createdAt).toLocaleString()
                    : ''}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Copy label="file_id" value={file.id} />
                    <Copy label="key" value={file.key} />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </motion.section>
  );
}

function Buckets({ api, databaseId }: { api: Storage; databaseId: string }) {
  const [selected, select] = useState<string>();
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((value) => value + 1);
  const loadBuckets = useMemo(
    () => (signal: AbortSignal) => api.listBuckets(databaseId, signal),
    [api, databaseId, version]
  );
  const buckets = useLoad(loadBuckets, api);
  const bucket = buckets?.data?.find(({ id }) => id === selected);
  return (
    <div className="flex flex-col gap-5 md:flex-row">
      <aside
        className="flex w-full shrink-0 flex-col gap-2 md:w-52"
        aria-label="Bucket management"
      >
        <div className="flex items-center justify-between gap-1">
          <h3 className="font-semibold">Buckets</h3>
          <Button size="sm" variant="ghost" onClick={refresh}>
            Refresh buckets
          </Button>
        </div>
        <NewBucket
          create={async (key, isPublic, signal) => {
            try {
              const bucket = await api.createBucket(
                databaseId,
                key,
                isPublic,
                signal
              );
              if (!signal.aborted) select(bucket.id);
            } finally {
              if (!signal.aborted) refresh();
            }
          }}
        />
        {!buckets && (
          <p role="status" className="p-2 text-sm text-muted-foreground">
            Loading buckets…
          </p>
        )}
        {buckets?.error && (
          <Notice>
            {buckets.error}{' '}
            <Button size="sm" variant="ghost" onClick={refresh}>
              Retry
            </Button>
          </Notice>
        )}
        <ul className="space-y-1" aria-label="Buckets">
          {buckets?.data?.map((item) => (
            <li key={item.id}>
              <Button
                size="sm"
                aria-pressed={item.id === selected}
                variant={item.id === selected ? 'secondary' : 'ghost'}
                className="w-full justify-between"
                onClick={() => select(item.id)}
              >
                <span className="truncate">{item.key}</span>
                <span className="text-2xs text-muted-foreground">
                  {item.isPublic ? 'public' : 'private'}
                </span>
              </Button>
            </li>
          ))}
          {buckets?.data?.length === 0 && (
            <li className="p-2 text-sm text-muted-foreground">
              No buckets yet.
            </li>
          )}
        </ul>
      </aside>
      {bucket ? (
        <Files
          key={bucket.id}
          api={api}
          databaseId={databaseId}
          bucket={bucket}
        />
      ) : (
        <div className="flex-1 rounded-xl bg-muted/35">
          <EmptyState title="Choose a bucket">
            Pick a bucket to browse files and upload new ones.
          </EmptyState>
        </div>
      )}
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
  const fixed = pane.context.databaseId;
  const candidate = fixed ?? (typed.trim() || demo?.databaseId || '');
  const databaseId = isDatabaseId(candidate) ? candidate : '';
  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              {demo ? 'Demo data' : 'Constructive Storage'}
            </Badge>
          </div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            Database files
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage buckets, upload files, and copy references for your flows.
          </p>
        </div>
        <div className="w-full max-w-80 space-y-1.5">
          <Label htmlFor={id} className="text-xs">
            Database ID
          </Label>
          <Input
            id={id}
            readOnly={Boolean(fixed)}
            value={fixed ?? typed}
            placeholder={demo?.databaseId ?? 'Enter a database UUID'}
            className={`${inputClass} font-mono text-xs`}
            onChange={(event) => setTyped(event.target.value)}
            aria-invalid={Boolean(candidate && !databaseId)}
          />
          {candidate && !databaseId && (
            <p role="alert" className="text-xs text-destructive">
              Not a database ID.
            </p>
          )}
        </div>
      </header>
      {demo && (
        <p className="rounded-lg bg-muted/45 px-3 py-2 text-xs text-muted-foreground">
          Try uploading any file twice to see deduplication. Use a filename
          ending in <code>.reject</code> to see a rejected upload.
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
