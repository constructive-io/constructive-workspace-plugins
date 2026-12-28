import { storage as storageSdk } from '@constructive-io/sdk';
import {
  authApiFor,
  findApi,
  type Constructive,
} from '@constructive-workspace/plugin-constructive';

export type Bucket = {
  id: string;
  key: string;
  isPublic: boolean;
  physicalName: string | null;
  type?: 'PUBLIC' | 'PRIVATE' | 'TEMP' | null;
  allowCustomKeys?: boolean | null;
  allowedMimeTypes?: string[] | null;
  allowedOrigins?: string[] | null;
  maxFileSize?: string | null;
  description?: string | null;
};
export type BucketSettings = {
  allowCustomKeys: boolean;
  allowedMimeTypes: string[];
  allowedOrigins: string[];
  maxFileSize: number | null;
  description: string;
};
export type FileStatus = 'REQUESTED' | 'UPLOADED' | 'PROCESSED' | 'REJECTED';
export type StoredFile = {
  id: string;
  bucketId: string;
  key: string;
  filename: string | null;
  mimeType: string | null;
  size: number | string | null;
  status: FileStatus;
  rejectionReason: string | null;
  createdAt: string | null;
};
type Ticket = {
  uploadUrl: string | null;
  uploadHeaders: Record<string, string> | null;
  fileId: string;
  deduplicated: boolean;
};
type Connection<T> = {
  nodes: (T | null)[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};
type Request = Constructive['request'];
type Progress = (percentage: number) => void;
export type Put = (
  url: string,
  file: Blob,
  headers: Record<string, string>,
  onProgress?: Progress,
  signal?: AbortSignal
) => Promise<void>;

export const isDatabaseId = (value: string) =>
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export async function hashFile(file: Blob) {
  if (!globalThis.crypto?.subtle)
    throw new Error(
      'Storage uploads require a secure context (HTTPS or localhost).'
    );
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  );
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    ''
  );
}

export const browserPut: Put = (url, file, headers, onProgress, signal) => {
  const endpoint = new URL(url);
  if (
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password
  )
    return Promise.reject(new Error('Storage issued an invalid upload URL.'));
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers))
      xhr.setRequestHeader(name, value);
    const abort = () => xhr.abort();
    signal?.addEventListener('abort', abort, { once: true });
    xhr.onloadend = () => signal?.removeEventListener('abort', abort);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress?.(Math.round((event.loaded * 100) / event.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else
        reject(
          new Error(
            `The object store refused the upload (HTTP ${xhr.status})${xhr.responseText ? `: ${xhr.responseText}` : '.'}`
          )
        );
    };
    xhr.onerror = () =>
      reject(
        new Error(
          'Could not reach the object store. Check the connection and whether its CORS policy allows uploads from this workspace.'
        )
      );
    xhr.onabort = () =>
      reject(
        signal?.reason ?? new DOMException('Upload canceled.', 'AbortError')
      );
    xhr.send(file);
  });
};

export function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

const bucketFields =
  'id key isPublic physicalName type allowCustomKeys allowedMimeTypes allowedOrigins maxFileSize description';
const fileFields =
  'id bucketId key filename mimeType size status rejectionReason createdAt';
const pages = 'pageInfo { hasNextPage endCursor }';
const newest = 'orderBy: [CREATED_AT_DESC], first: 100, after: $after';
const documents = {
  listBuckets: `query StorageBuckets($databaseId: UUID!, $after: Cursor) { buckets(where: {databaseId: {equalTo: $databaseId}}, ${newest}) { nodes { ${bucketFields} } ${pages} } }`,
  listFiles: `query StorageFiles($bucketId: UUID!, $databaseId: UUID!, $after: Cursor) { files(where: {bucketId: {equalTo: $bucketId}, databaseId: {equalTo: $databaseId}}, ${newest}) { nodes { ${fileFields} } ${pages} } }`,
  bucket: `query StorageBucket($id: UUID!) { buckets(where: {id: {equalTo: $id}}, first: 1) { nodes { ${bucketFields} } } }`,
  file: `query StorageFile($id: UUID!) { files(where: {id: {equalTo: $id}}, first: 1) { nodes { ${fileFields} } } }`,
  currentUser: 'query StorageCurrentUser { currentUser { id } }',
  createBucket: `mutation StorageCreateBucket($input: CreateBucketInput!) { createBucket(input: $input) { bucket { ${bucketFields} } } }`,
  updateBucket:
    'mutation StorageUpdateBucket($input: UpdateBucketInput!) { updateBucket(input: $input) { bucket { id } } }',
  upload:
    'mutation StorageUploadFile($input: UploadFileInput!) { uploadFile(input: $input) { uploadUrl uploadHeaders fileId deduplicated } }',
};

// An empty control means "no limit", which the schema writes as null.
const settingsColumns = (settings: BucketSettings) => ({
  allowCustomKeys: settings.allowCustomKeys,
  allowedMimeTypes: settings.allowedMimeTypes.length
    ? settings.allowedMimeTypes
    : null,
  allowedOrigins: settings.allowedOrigins.length
    ? settings.allowedOrigins
    : null,
  maxFileSize:
    settings.maxFileSize === null ? null : String(settings.maxFileSize),
  description: settings.description.trim() || null,
});

async function list<T>(
  read: (after: string | null) => Promise<Connection<T>>,
  signal?: AbortSignal
) {
  const rows: T[] = [];
  let after: string | null = null;
  const seen = new Set<string>();
  for (;;) {
    signal?.throwIfAborted();
    const { nodes, pageInfo } = await read(after);
    rows.push(...nodes.filter((row): row is T => row !== null));
    if (!pageInfo.hasNextPage) return rows;
    after = pageInfo.endCursor;
    if (!after || seen.has(after))
      throw new Error('Storage did not return the next page.');
    seen.add(after);
  }
}

export type StorageTransport = {
  request: Request;
  put?: Put;
  authName: () => string;
  apiName: string;
  pollMs?: number;
  timeoutMs?: number;
};

export function createStorage({
  request,
  put = browserPut,
  authName,
  apiName,
  pollMs = 1000,
  timeoutMs = 60_000,
}: StorageTransport) {
  const read: Request = (name, document, variables, options) =>
    request(name, document, variables, options);
  const call = <Data>(
    document: string,
    variables?: Parameters<Request>[2],
    signal?: AbortSignal
  ) => read<Data>(apiName, document, variables, { signal });

  async function poll<T>(
    read: () => Promise<T>,
    done: (row: T) => boolean,
    error: string,
    signal?: AbortSignal
  ) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      signal?.throwIfAborted();
      const row = await read();
      if (done(row)) return row;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(error);
      await delay(Math.min(remaining, pollMs), signal);
    }
  }

  // The generated SDK writes these documents; `request` still carries them.
  const sdk = (signal?: AbortSignal) =>
    storageSdk.createClient({
      adapter: {
        execute: async (
          document: string,
          variables?: Record<string, unknown>
        ) => ({
          ok: true as const,
          data: (await call(
            document,
            variables as Parameters<Request>[2],
            signal
          )) as never,
          errors: undefined,
        }),
      },
    });

  return {
    async remove(id: string, signal?: AbortSignal) {
      await sdk(signal)
        .file.delete({ where: { id }, select: { id: true } })
        .unwrap();
    },
    async downloadUrl(id: string, signal?: AbortSignal) {
      const { files } = await sdk(signal)
        .file.findMany({
          where: { id: { equalTo: id } },
          first: 1,
          select: { downloadUrl: { args: {} } },
        })
        .unwrap();
      const url = files.nodes[0]?.downloadUrl;
      if (!url || !/^https?:/.test(url))
        throw new Error('Storage issued no download URL for this file.');
      return url;
    },
    listBuckets(databaseId: string, signal?: AbortSignal) {
      return list(
        async (after) =>
          (
            await call<{ buckets: Connection<Bucket> }>(
              documents.listBuckets,
              { databaseId, after },
              signal
            )
          ).buckets,
        signal
      );
    },
    listFiles(databaseId: string, bucketId: string, signal?: AbortSignal) {
      return list(
        async (after) =>
          (
            await call<{ files: Connection<StoredFile> }>(
              documents.listFiles,
              { databaseId, bucketId, after },
              signal
            )
          ).files,
        signal
      );
    },
    async createBucket(
      databaseId: string,
      key: string,
      isPublic: boolean,
      signal?: AbortSignal,
      settings?: BucketSettings
    ) {
      const { currentUser } = await read<{
        currentUser: { id: string } | null;
      }>(authName(), documents.currentUser, {}, { signal });
      if (!currentUser)
        throw new Error('Sign in to your Constructive account to use Storage.');
      const { createBucket } = await call<{
        createBucket: { bucket: Bucket | null } | null;
      }>(
        documents.createBucket,
        {
          input: {
            bucket: {
              databaseId,
              key,
              isPublic,
              type: isPublic ? 'PUBLIC' : 'PRIVATE',
              actorId: currentUser.id,
              ...(settings &&
                Object.fromEntries(
                  Object.entries(settingsColumns(settings)).filter(
                    ([, value]) => value !== null && value !== false
                  )
                )),
            },
          },
        },
        signal
      );
      const id = createBucket?.bucket?.id;
      if (!id) throw new Error('Storage did not return the new bucket.');
      return poll(
        async () => {
          const { buckets } = await call<{
            buckets: Pick<Connection<Bucket>, 'nodes'>;
          }>(documents.bucket, { id }, signal);
          const bucket = buckets.nodes[0];
          if (!bucket)
            throw new Error(`Bucket ${key} is not visible to this account.`);
          return bucket;
        },
        (bucket) => Boolean(bucket.physicalName),
        `Bucket ${key} was created but is not provisioned yet. Refresh the bucket list in a moment.`,
        signal
      );
    },
    // Without `isPublic` the bucket keeps the visibility and type it has.
    // With it the bucket is permanent, which must not have staging columns.
    async updateBucket(
      id: string,
      settings: BucketSettings & { isPublic?: boolean },
      signal?: AbortSignal
    ) {
      const { isPublic } = settings;
      const { updateBucket } = await call<{
        updateBucket: { bucket: { id: string } | null } | null;
      }>(
        documents.updateBucket,
        {
          input: {
            id,
            bucketPatch: {
              ...settingsColumns(settings),
              ...(isPublic !== undefined && {
                isPublic,
                type: isPublic ? 'PUBLIC' : 'PRIVATE',
                destinationBucketId: null,
                stagingTtl: null,
              }),
            },
          },
        },
        signal
      );
      if (!updateBucket?.bucket)
        throw new Error('Storage did not update the bucket.');
    },
    async upload(
      databaseId: string,
      bucketKey: string,
      file: File,
      onProgress?: Progress,
      signal?: AbortSignal
    ) {
      const contentHash = await hashFile(file);
      signal?.throwIfAborted();
      const { uploadFile: ticket } = await call<{ uploadFile: Ticket | null }>(
        documents.upload,
        {
          input: {
            databaseId,
            bucketKey,
            filename: file.name,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
            contentHash,
          },
        },
        signal
      );
      if (!ticket)
        throw new Error('The storage service did not answer the upload.');
      if (!ticket.deduplicated) {
        if (!ticket.uploadUrl)
          throw new Error('The storage service issued no upload URL.');
        await put(
          ticket.uploadUrl,
          file,
          ticket.uploadHeaders ?? {},
          onProgress,
          signal
        );
      }
      return {
        deduplicated: ticket.deduplicated,
        file: await poll(
          async () => {
            const { files } = await call<{
              files: Pick<Connection<StoredFile>, 'nodes'>;
            }>(documents.file, { id: ticket.fileId }, signal);
            const file = files.nodes[0];
            if (!file)
              throw new Error(
                `File ${ticket.fileId} is not visible to this account.`
              );
            return file;
          },
          (file) => file.status !== 'REQUESTED',
          `File ${ticket.fileId} did not finish uploading in ${Math.round(timeoutMs / 1000)} s.`,
          signal
        ),
      };
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;

export function liveStorage(client: Constructive, apiName: string) {
  return createStorage({
    apiName,
    request: client.request,
    authName: () => {
      const { apis } = client.getSnapshot();
      const storage = findApi(apis, apiName);
      const auth = storage && authApiFor(apis, storage);
      if (!auth)
        throw new Error(
          `No auth API is linked to "${apiName}". Configure it in Constructive APIs.`
        );
      return auth.name;
    },
  });
}
