import type { Constructive } from '@constructive-workspace/plugin-constructive';

import { readAsset, type AssetRef } from './assets.ts';

export const STORAGE_API = 'storage';
export const isDatabaseId = (value: string) =>
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export type Bucket = { id: string; key: string };

type Connection<T> = {
  nodes: (T | null)[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

const BUCKETS = `
  query AssetBuckets($databaseId: UUID!, $after: Cursor) {
    buckets(where: {databaseId: {equalTo: $databaseId}}, orderBy: [CREATED_AT_DESC], first: 100, after: $after) {
      nodes { id key }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const FILES = `
  query AssetFiles($databaseId: UUID!, $bucketId: UUID!, $after: Cursor) {
    files(where: {databaseId: {equalTo: $databaseId}, bucketId: {equalTo: $bucketId}}, orderBy: [CREATED_AT_DESC], first: 100, after: $after) {
      nodes { id bucketId key filename mimeType status }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

type FileRow = {
  id: string;
  bucketId: string;
  key: string;
  filename: string | null;
  mimeType: string | null;
  status: string;
};

async function readPages<T>(
  read: (after: string | null) => Promise<Connection<T>>,
  signal: AbortSignal
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let after: string | null = null;
  for (;;) {
    signal.throwIfAborted();
    const page = await read(after);
    for (const row of page.nodes) if (row !== null) rows.push(row);
    if (!page.pageInfo.hasNextPage) return rows;
    after = page.pageInfo.endCursor;
    if (!after || seen.has(after))
      throw new Error('Storage did not return the next page.');
    seen.add(after);
  }
}

export function listBuckets(
  client: Constructive,
  databaseId: string,
  signal: AbortSignal
) {
  return readPages(async (after) => {
    const data = await client.request<{ buckets: Connection<Bucket> }>(
      STORAGE_API,
      BUCKETS,
      { databaseId, after },
      { signal }
    );
    return data.buckets;
  }, signal);
}

export async function listFiles(
  client: Constructive,
  databaseId: string,
  bucketId: string,
  signal: AbortSignal
): Promise<AssetRef[]> {
  const rows = await readPages(async (after) => {
    const data = await client.request<{ files: Connection<FileRow> }>(
      STORAGE_API,
      FILES,
      { databaseId, bucketId, after },
      { signal }
    );
    return data.files;
  }, signal);
  return rows.flatMap((row) => {
    if (row.status !== 'UPLOADED' && row.status !== 'PROCESSED') return [];
    const asset = readAsset({
      source: STORAGE_API,
      databaseId,
      bucketId: row.bucketId,
      fileId: row.id,
      key: row.key,
      name: row.filename || row.key,
      mimeType: row.mimeType || 'application/octet-stream',
    });
    return asset ? [asset] : [];
  });
}
