export const ASSET_DRAG_TYPE = 'application/x-constructive-asset+json';

export type AssetRef = {
  source: 'sample' | 'storage';
  databaseId: string;
  bucketId: string;
  fileId: string;
  key: string;
  name: string;
  mimeType: string;
};

export function readAsset(value: unknown): AssetRef | undefined {
  if (!value || typeof value !== 'object') return;
  const { source, databaseId, bucketId, fileId, key, name, mimeType } =
    value as Record<string, unknown>;
  if (source !== 'sample' && source !== 'storage') return;
  const text = (field: unknown): field is string =>
    typeof field === 'string' && field.trim().length > 0;
  if (
    !text(databaseId) ||
    !text(bucketId) ||
    !text(fileId) ||
    !text(key) ||
    !text(name) ||
    !text(mimeType)
  )
    return;
  return { source, databaseId, bucketId, fileId, key, name, mimeType };
}

export const assetId = ({ source, databaseId, bucketId, fileId }: AssetRef) =>
  JSON.stringify([source, databaseId, bucketId, fileId]);

export function decodeAsset(text: string): AssetRef | undefined {
  try {
    return readAsset(JSON.parse(text));
  } catch {
    return;
  }
}

export function referencesOf(value: unknown): AssetRef[] {
  if (!Array.isArray(value)) return [];
  return value.map(readAsset).filter((asset) => asset !== undefined);
}

export const isMedia = ({ mimeType }: AssetRef) =>
  /^(image|audio|video)\//i.test(mimeType);
