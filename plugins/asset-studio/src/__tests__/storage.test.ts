import { createConstructive } from '@constructive-workspace/plugin-constructive';
import { expect, it, vi } from 'vitest';

import { listBuckets, listFiles } from '../storage.ts';

it('reads paginated scoped storage through the named API and only exposes usable references', async () => {
  const endpoint = 'https://storage.example.test/graphql';
  const databaseId = 'ae6398e7-5e40-4b21-a87d-0af468555d38';
  const bucketId = '11111111-1111-1111-1111-111111111111';
  const signal = new AbortController().signal;
  const page = (nodes: unknown[], cursor?: string) => ({
    nodes,
    pageInfo: { hasNextPage: !!cursor, endCursor: cursor ?? null },
  });
  const ready = {
    id: 'a',
    bucketId,
    key: 'a.webp',
    filename: 'Facade.webp',
    mimeType: 'image/webp',
    status: 'UPLOADED',
  };
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({
        data: { buckets: page([null, { id: bucketId, key: 'plans' }], 'next') },
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        data: { buckets: page([{ id: 'archive', key: 'archive' }]) },
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          files: page([
            ready,
            { ...ready, id: 'b', status: 'REJECTED' },
            { ...ready, id: 'c', status: 'REQUESTED' },
          ]),
        },
      })
    );
  const client = createConstructive({
    apis: [{ name: 'storage', url: endpoint }],
    fetch,
  });

  expect(await listBuckets(client, databaseId, signal)).toEqual([
    { id: bucketId, key: 'plans' },
    { id: 'archive', key: 'archive' },
  ]);
  expect(await listFiles(client, databaseId, bucketId, signal)).toEqual([
    {
      source: 'storage',
      databaseId,
      bucketId,
      fileId: 'a',
      key: 'a.webp',
      name: 'Facade.webp',
      mimeType: 'image/webp',
    },
  ]);

  expect(
    fetch.mock.calls.map(([url, init]) => [
      url,
      JSON.parse(init?.body as string).variables,
    ])
  ).toEqual([
    [endpoint, { databaseId, after: null }],
    [endpoint, { databaseId, after: 'next' }],
    [endpoint, { databaseId, bucketId, after: null }],
  ]);
  expect(fetch.mock.calls.every(([, init]) => init?.signal === signal)).toBe(
    true
  );
});
