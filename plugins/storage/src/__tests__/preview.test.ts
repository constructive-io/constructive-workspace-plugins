import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Storage } from '../api.ts';
import { Preview } from '../preview-drawer.tsx';

describe('file preview', () => {
  it('shows the ids a flow refers to a file by', () => {
    const html = renderToStaticMarkup(
      createElement(Preview, {
        api: {} as Storage,
        object: {
          id: 'file-1',
          bucketId: 'bucket-1',
          key: 'k',
          filename: 'a.txt',
          mimeType: 'text/plain',
          size: 1,
          isPublic: false,
          createdAt: '',
        },
      })
    );
    expect(html).toContain('Copy file_id');
    expect(html).toContain('bucket-1');
  });
});
