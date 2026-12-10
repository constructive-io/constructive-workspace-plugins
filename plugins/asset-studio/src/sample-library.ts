import type { AssetRef } from './assets.ts';
import type { Bucket } from './storage.ts';

export const sampleBuckets: Bucket[] = [
  { id: 'design-library', key: 'design-library' },
  { id: 'project-archive', key: 'project-archive' },
];

function sampleFile(
  bucketId: string,
  name: string,
  mimeType: string
): AssetRef {
  return {
    source: 'sample',
    databaseId: 'studio-demo',
    bucketId,
    fileId: name,
    key: name,
    name,
    mimeType,
  };
}

export const sampleFiles = [
  sampleFile('design-library', 'Facade study.webp', 'image/webp'),
  sampleFile('design-library', 'Glazing palette.png', 'image/png'),
  sampleFile('design-library', 'Material brief.pdf', 'application/pdf'),
  sampleFile('design-library', 'Site notes.md', 'text/markdown'),
  sampleFile('project-archive', 'Site survey.jpg', 'image/jpeg'),
  sampleFile('project-archive', 'Planning constraints.pdf', 'application/pdf'),
];
