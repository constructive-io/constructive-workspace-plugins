import {
  createStorage,
  delay,
  type Bucket,
  type StorageTransport,
  type StoredFile,
} from '@constructive-workspace/plugin-storage';

const databaseId = '3f84179d-c128-4db3-b464-7a0b81ef4901';
const stamp = '2026-12-01T12:00:00Z';
const bucketId = 'dd5d54fa-dc51-4529-99bb-6438d34347e1';
const fixtureId = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

export function createDemoStorage() {
  let next = 3;
  const buckets = new Map<string, Bucket[]>([
    [
      databaseId,
      [
        {
          id: bucketId,
          key: 'project-files',
          isPublic: false,
          physicalName: 'demo-project-files',
        },
        {
          id: fixtureId(0),
          key: 'public-assets',
          isPublic: true,
          physicalName: 'demo-public-assets',
        },
      ],
    ],
  ]);
  const files: StoredFile[] = ['release-notes.txt', 'archive.reject'].map(
    (filename, index) => ({
      id: fixtureId(index + 1),
      bucketId,
      key: `demo/${filename}`,
      filename,
      mimeType: 'text/plain',
      size: 1240 - 640 * index,
      createdAt: stamp,
      status: index ? 'REJECTED' : 'UPLOADED',
      rejectionReason: index
        ? 'This file type is not allowed by the demo bucket.'
        : null,
    })
  );
  const confirmations = new Map<string, number>();
  const provisions = new Map<string, number>();
  const hashes = new Map<string, StoredFile>();
  const dbBuckets = (id: string) => buckets.get(id) ?? [];
  const connection = <T>(nodes: T[]) => ({
    nodes,
    pageInfo: { hasNextPage: false, endCursor: null },
  });

  const request: StorageTransport['request'] = async <Data>(
    name: string,
    document: string,
    variables?: Parameters<StorageTransport['request']>[2],
    options?: Parameters<StorageTransport['request']>[3]
  ) => {
    await delay(75, options?.signal);
    const operation = /^(query|mutation) (\w+)/.exec(document)?.[2];
    function response(value: unknown) {
      return value as Data;
    }
    if (name === 'fixture-auth' && operation === 'StorageCurrentUser')
      return response({ currentUser: { id: fixtureId(99) } });
    if (name !== 'fixture-storage') throw new Error('Unknown fixture API.');
    switch (operation) {
      case 'StorageBuckets':
        return response({
          buckets: connection(dbBuckets(String(variables?.databaseId))),
        });
      case 'StorageFiles':
        return response({
          files: connection(
            files.filter(({ bucketId }) => bucketId === variables?.bucketId)
          ),
        });
      case 'StorageCreateBucket': {
        const { bucket: input } = variables?.input as {
          bucket: Partial<Bucket> & {
            databaseId: string;
            key: string;
            isPublic: boolean;
          };
        };
        const items = dbBuckets(input.databaseId);
        if (items.some(({ key }) => key === input.key))
          throw new Error('A bucket with this key already exists.');
        const { databaseId: _databaseId, ...columns } = input;
        const bucket: Bucket = {
          ...columns,
          id: fixtureId(next++),
          physicalName: null,
        };
        buckets.set(input.databaseId, [bucket, ...items]);
        provisions.set(bucket.id, 2);
        return response({ createBucket: { bucket } });
      }
      case 'StorageUpdateBucket': {
        const { id, bucketPatch } = variables?.input as {
          id: string;
          bucketPatch: Partial<Bucket>;
        };
        const bucket = [...buckets.values()]
          .flat()
          .find((item) => item.id === id);
        if (!bucket) throw new Error('No bucket with that ID.');
        Object.assign(bucket, bucketPatch);
        return response({ updateBucket: { bucket: { id } } });
      }
      case 'StorageBucket': {
        const bucket = [...buckets.values()]
          .flat()
          .find(({ id }) => id === variables?.id);
        if (!bucket) return response({ buckets: connection([]) });
        const remaining = provisions.get(bucket.id) ?? 0;
        if (remaining > 0) provisions.set(bucket.id, remaining - 1);
        else bucket.physicalName ??= `demo-${bucket.key}`;
        return response({ buckets: connection([{ ...bucket }]) });
      }
      case 'StorageUploadFile': {
        const input = variables?.input as {
          databaseId: string;
          bucketKey: string;
          filename: string;
          contentType: string;
          size: number;
          contentHash: string;
        };
        const bucket = dbBuckets(input.databaseId).find(
          ({ key }) => key === input.bucketKey
        );
        if (!bucket?.physicalName)
          throw new Error('The bucket is not provisioned.');
        const checksum = `${bucket.id}/${input.contentHash}`;
        const prior = hashes.get(checksum);
        if (prior && prior.status === 'UPLOADED')
          return response({
            uploadFile: { fileId: prior.id, deduplicated: true },
          });
        const file: StoredFile = {
          id: fixtureId(next++),
          bucketId: bucket.id,
          key: `${bucket.key}/${input.filename}`,
          filename: input.filename,
          mimeType: input.contentType,
          size: input.size,
          createdAt: stamp,
          status: 'REQUESTED',
          rejectionReason: null,
        };
        hashes.set(checksum, file);
        files.unshift(file);
        return response({
          uploadFile: {
            fileId: file.id,
            deduplicated: false,
            uploadUrl: `https://storage-fixture.invalid/${file.id}`,
            uploadHeaders: {},
          },
        });
      }
      case 'StorageFile': {
        const file = files.find(({ id }) => id === variables?.id);
        if (!file) return response({ files: connection([]) });
        const remaining = confirmations.get(file.id);
        if (remaining !== undefined) {
          if (remaining > 0) confirmations.set(file.id, remaining - 1);
          else {
            const rejected = file.filename?.endsWith('.reject');
            file.status = rejected ? 'REJECTED' : 'UPLOADED';
            file.rejectionReason = rejected
              ? 'This file type is not allowed by the demo bucket.'
              : null;
            confirmations.delete(file.id);
          }
        }
        return response({ files: connection([{ ...file }]) });
      }
      default:
        throw new Error(`Unsupported Storage fixture operation: ${operation}`);
    }
  };

  const storage = createStorage({
    request,
    apiName: 'fixture-storage',
    authName: () => 'fixture-auth',
    pollMs: 350,
    put: async (url, _file, _headers, progress, signal) => {
      const id = new URL(url).pathname.slice(1);
      if (!files.some((file) => file.id === id))
        throw new Error('Fixture upload not found.');
      for (const percent of [20, 45, 70, 100]) {
        await delay(200, signal);
        progress?.(percent);
      }
      confirmations.set(id, 2);
    },
  });
  return {
    databaseId,
    storage: {
      ...storage,
      async remove() {
        throw new Error('The demo files cannot be deleted.');
      },
      async downloadUrl() {
        throw new Error('The demo files have no download URL.');
      },
    },
  };
}
