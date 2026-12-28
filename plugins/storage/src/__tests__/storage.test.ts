import { toObject, visibleObjects } from '../objects.ts';
import { describe, expect, it, vi } from 'vitest';

import {
  createStorage,
  hashFile,
  isDatabaseId,
  type StorageTransport,
} from '../api.ts';

const db = '3f84179d-c128-4db3-b464-7a0b81ef4901';
const ticket = {
  uploadUrl: 'https://object.example.com/issued?signature=test',
  uploadHeaders: { 'x-amz-checksum-sha256': 'checksum' },
  fileId: 'f1',
  deduplicated: false,
};
const docName = (document: string) => document.split(' ')[1]?.split('(')[0];
function fixture(
  responses: Record<string, unknown[]>,
  put = vi.fn().mockResolvedValue(undefined),
  timeoutMs = 50
) {
  const call = vi.fn((name: string, document: string, variables: unknown) => {
    const queue = responses[docName(document) ?? ''];
    if (!queue?.length)
      throw new Error(
        `Unexpected ${name} call: ${document} ${JSON.stringify(variables)}`
      );
    return queue.length > 1 ? queue.shift() : queue[0];
  });
  const request: StorageTransport['request'] = async <Data>(
    name: string,
    document: string,
    variables?: unknown
  ) => call(name, document, variables) as Data;
  return {
    storage: createStorage({
      request,
      put,
      apiName: 'media',
      authName: () => 'identity',
      pollMs: 1,
      timeoutMs,
    }),
    put,
    call,
  };
}

describe('Storage', () => {
  it('validates database IDs and computes the lower-case SHA-256 checksum', async () => {
    expect(isDatabaseId(db)).toBe(true);
    expect(isDatabaseId('not-a-uuid')).toBe(false);
    expect(await hashFile(new Blob(['abc']))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('attributes creation to the signed-in user and waits for physical provisioning', async () => {
    const { storage, call } = fixture({
      StorageCurrentUser: [{ currentUser: { id: 'actor' } }],
      StorageCreateBucket: [{ createBucket: { bucket: { id: 'b1' } } }],
      StorageBucket: [
        { buckets: { nodes: [{ id: 'b1', physicalName: null }] } },
        { buckets: { nodes: [{ id: 'b1', physicalName: 'provisioned' }] } },
      ],
    });
    expect(await storage.createBucket(db, 'team-files', true)).toMatchObject({
      physicalName: 'provisioned',
    });
    expect(call.mock.calls[0]?.[0]).toBe('identity');
    expect(call.mock.calls[1]).toEqual([
      'media',
      expect.stringMatching(/^mutation /),
      {
        input: {
          bucket: {
            databaseId: db,
            key: 'team-files',
            actorId: 'actor',
            isPublic: true,
            type: 'PUBLIC',
          },
        },
      },
    ]);
    expect(call).toHaveBeenCalledTimes(4);
  });

  it('creates a bucket with its settings, leaving out the unset ones', async () => {
    const { storage, call } = fixture({
      StorageCurrentUser: [{ currentUser: { id: 'actor' } }],
      StorageCreateBucket: [{ createBucket: { bucket: { id: 'b1' } } }],
      StorageBucket: [
        { buckets: { nodes: [{ id: 'b1', physicalName: 'provisioned' }] } },
      ],
    });
    await storage.createBucket(db, 'docs', false, undefined, {
      allowCustomKeys: false,
      allowedMimeTypes: ['application/pdf'],
      allowedOrigins: [],
      maxFileSize: 1024,
      description: ' Reports ',
    });
    expect(call.mock.calls[1]?.[2]).toEqual({
      input: {
        bucket: {
          databaseId: db,
          key: 'docs',
          actorId: 'actor',
          isPublic: false,
          type: 'PRIVATE',
          allowedMimeTypes: ['application/pdf'],
          maxFileSize: '1024',
          description: 'Reports',
        },
      },
    });
  });

  it('updates bucket settings and keeps the type unless visibility is given', async () => {
    const { storage, call } = fixture({
      StorageUpdateBucket: [
        { updateBucket: { bucket: { id: 'b1' } } },
        { updateBucket: { bucket: { id: 'b1' } } },
        { updateBucket: { bucket: null } },
      ],
    });
    const settings = {
      allowCustomKeys: false,
      allowedMimeTypes: [],
      allowedOrigins: [],
      maxFileSize: null,
      description: '',
    };
    const cleared = {
      allowCustomKeys: false,
      allowedMimeTypes: null,
      allowedOrigins: null,
      maxFileSize: null,
      description: null,
    };
    await storage.updateBucket('b1', { ...settings, isPublic: true });
    await storage.updateBucket('b1', settings);
    expect(call.mock.calls.map(([, , variables]) => variables)).toEqual([
      {
        input: {
          id: 'b1',
          bucketPatch: {
            ...cleared,
            isPublic: true,
            type: 'PUBLIC',
            destinationBucketId: null,
            stagingTtl: null,
          },
        },
      },
      { input: { id: 'b1', bucketPatch: cleared } },
    ]);
    await expect(storage.updateBucket('b1', settings)).rejects.toThrow(
      'did not update'
    );
  });

  it('clears the staging columns when a bucket becomes private', async () => {
    const { storage, call } = fixture({
      StorageUpdateBucket: [{ updateBucket: { bucket: { id: 'b1' } } }],
    });
    await storage.updateBucket('b1', {
      allowCustomKeys: false,
      allowedMimeTypes: [],
      allowedOrigins: [],
      maxFileSize: null,
      description: '',
      isPublic: false,
    });
    expect(call.mock.calls[0]?.[2]).toMatchObject({
      input: {
        bucketPatch: {
          type: 'PRIVATE',
          destinationBucketId: null,
          stagingTtl: null,
        },
      },
    });
  });

  it('reports a created but unprovisioned bucket and refuses creation when signed out', async () => {
    const { storage } = fixture(
      {
        StorageCurrentUser: [{ currentUser: { id: 'actor' } }],
        StorageCreateBucket: [{ createBucket: { bucket: { id: 'b1' } } }],
        StorageBucket: [
          { buckets: { nodes: [{ id: 'b1', physicalName: null }] } },
        ],
      },
      undefined,
      0
    );
    await expect(storage.createBucket(db, 'photos', false)).rejects.toThrow(
      'was created but is not provisioned yet'
    );
    const signedOut = fixture({ StorageCurrentUser: [{ currentUser: null }] });
    await expect(
      signedOut.storage.createBucket(db, 'photos', false)
    ).rejects.toThrow('Sign in');
    expect(signedOut.call).toHaveBeenCalledTimes(1);
  });

  it('PUTs the bytes with the exact signed URL and headers, then returns a rejected file and its reason', async () => {
    const { storage, put, call } = fixture({
      StorageUploadFile: [{ uploadFile: ticket }],
      StorageFile: [
        { files: { nodes: [{ status: 'REQUESTED' }] } },
        {
          files: {
            nodes: [
              { status: 'REJECTED', rejectionReason: 'Bad content type' },
            ],
          },
        },
      ],
    });
    const file = new File(['abc'], 'a.txt', { type: 'text/plain' });
    const progress = vi.fn();
    expect(await storage.upload(db, 'team-files', file, progress)).toEqual({
      deduplicated: false,
      file: { status: 'REJECTED', rejectionReason: 'Bad content type' },
    });
    expect(put).toHaveBeenCalledWith(
      ticket.uploadUrl,
      file,
      ticket.uploadHeaders,
      progress,
      undefined
    );
    expect(call.mock.calls[0]?.[2]).toEqual({
      input: {
        bucketKey: 'team-files',
        databaseId: db,
        filename: 'a.txt',
        contentType: 'text/plain',
        size: 3,
        contentHash: await hashFile(file),
      },
    });
  });

  it('deduplicates without a PUT and surfaces transport failures without polling', async () => {
    const file = new File(['abc'], 'a.txt');
    const duplicate = fixture({
      StorageUploadFile: [
        { uploadFile: { ...ticket, uploadUrl: null, deduplicated: true } },
      ],
      StorageFile: [{ files: { nodes: [{ status: 'UPLOADED' }] } }],
    });
    expect(await duplicate.storage.upload(db, 'bucket', file)).toEqual({
      deduplicated: true,
      file: { status: 'UPLOADED' },
    });
    expect(duplicate.put).not.toHaveBeenCalled();
    const failure = fixture(
      { StorageUploadFile: [{ uploadFile: ticket }] },
      vi.fn().mockRejectedValue(new Error('HTTP 403'))
    );
    await expect(failure.storage.upload(db, 'bucket', file)).rejects.toThrow(
      'HTTP 403'
    );
    expect(failure.call).toHaveBeenCalledTimes(1);
  });

  it('reports a file confirmation timeout and pages all file statuses in server order', async () => {
    const { storage, call } = fixture(
      {
        StorageUploadFile: [{ uploadFile: ticket }],
        StorageFile: [{ files: { nodes: [{ status: 'REQUESTED' }] } }],
        StorageFiles: [
          {
            files: {
              nodes: [{ id: 'new', status: 'REJECTED' }, null],
              pageInfo: { hasNextPage: true, endCursor: 'next' },
            },
          },
          {
            files: {
              nodes: [{ id: 'old', status: 'PROCESSED' }],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        ],
      },
      undefined,
      0
    );
    await expect(
      storage.upload(db, 'bucket', new File(['abc'], 'a.txt'))
    ).rejects.toThrow('File f1 did not finish uploading');
    expect(await storage.listFiles(db, 'b1')).toEqual([
      { id: 'new', status: 'REJECTED' },
      { id: 'old', status: 'PROCESSED' },
    ]);
    expect(call).toHaveBeenLastCalledWith(
      'media',
      expect.stringContaining('CREATED_AT_DESC'),
      { databaseId: db, bucketId: 'b1', after: 'next' }
    );
  });
});

describe('delete, download and listing', () => {
  const client = (data: unknown) => {
    const request = vi.fn(async () => data);
    return {
      request,
      storage: createStorage({
        request: request as never,
        authName: () => 'auth',
        apiName: 'storage',
      }),
    };
  };

  it('deletes through the storage API with a generated document', async () => {
    const { request, storage } = client({ deleteFile: { file: { id: 'f' } } });
    await storage.remove('f');
    expect(request).toHaveBeenCalledWith(
      'storage',
      expect.stringContaining('deleteFile'),
      expect.anything(),
      expect.anything()
    );
  });

  it('gives a web download URL and refuses anything else', async () => {
    const url = 'https://files.test/a';
    const ok = client({ files: { nodes: [{ downloadUrl: url }] } });
    expect(await ok.storage.downloadUrl('f')).toBe(url);
    expect(ok.request.mock.calls[0]).toEqual([
      'storage',
      expect.stringContaining('downloadUrl'),
      expect.anything(),
      expect.anything(),
    ]);
    await expect(
      client({ files: { nodes: [] } }).storage.downloadUrl('f')
    ).rejects.toThrow('no download URL');
  });

  it('filters and sorts what the browser shows', () => {
    const file = (filename: string, size: number) =>
      toObject({
        id: filename,
        bucketId: 'b',
        key: filename,
        filename,
        mimeType: null,
        size: String(size),
        status: 'UPLOADED',
        rejectionReason: null,
        createdAt: null,
      });
    const all = [file('a.txt', 10), file('b.txt', 2), file('c.png', 1)];
    expect(
      visibleObjects(all, 'TXT', { column: 'size', direction: 'asc' }).map(
        (o) => o.filename
      )
    ).toEqual(['b.txt', 'a.txt']);
  });
});
