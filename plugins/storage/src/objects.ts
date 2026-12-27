import type { ObjectSort, StorageObject } from '@constructive-io/ui/storage';

import type { StoredFile } from './api.ts';

const statuses = {
  REQUESTED: 'requested',
  UPLOADED: 'uploaded',
  PROCESSED: 'processed',
  REJECTED: undefined,
} as const;

export const toObject = (
  file: StoredFile,
  isPublic = false
): StorageObject => ({
  id: file.id,
  bucketId: file.bucketId,
  key: file.key,
  filename: file.filename,
  mimeType: file.mimeType ?? 'application/octet-stream',
  size: Number(file.size ?? 0),
  isPublic,
  status: statuses[file.status],
  createdAt: file.createdAt ?? '',
});

export function visibleObjects(
  objects: StorageObject[],
  query: string,
  { column, direction }: ObjectSort
) {
  const wanted = query.trim().toLowerCase();
  const sign = direction === 'asc' ? 1 : -1;
  const value = (object: StorageObject) =>
    column === 'size' ? object.size : (object[column] ?? object.key);
  return objects
    .filter((object) =>
      (object.filename ?? object.key).toLowerCase().includes(wanted)
    )
    .sort((a, b) => {
      const left = value(a);
      const right = value(b);
      return sign * (left < right ? -1 : left > right ? 1 : 0);
    });
}
