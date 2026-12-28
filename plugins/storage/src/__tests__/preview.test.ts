import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Storage } from '../api.ts';
import {
  Preview,
  PREVIEW_DRAWER_WIDTH,
  previewDrawer,
} from '../preview-drawer.tsx';

const sampleObject = {
  id: 'file-1',
  bucketId: 'bucket-1',
  key: 'k',
  filename: 'a.txt',
  mimeType: 'text/plain',
  size: 1,
  isPublic: false,
  createdAt: '',
};

describe('file preview', () => {
  it('shows the ids a flow refers to a file by', () => {
    const html = renderToStaticMarkup(
      createElement(Preview, {
        api: {} as Storage,
        object: sampleObject,
      })
    );
    expect(html).toContain('Copy file_id');
    expect(html).toContain('bucket-1');
  });

  it('opens the preview drawer at the comfortable 560px record-drawer width', () => {
    const spec = previewDrawer({
      api: {} as Storage,
      object: sampleObject,
    });
    expect(spec.id).toBe('storage-file-file-1');
    expect(spec.title).toBe('a.txt');
    expect(spec.width).toBe(PREVIEW_DRAWER_WIDTH);
    expect(spec.width).toBe(560);
  });
});
