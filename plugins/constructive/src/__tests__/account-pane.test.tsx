import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { pane } from '@constructive-workspace/core';

import Account from '../account-pane.tsx';
import { createConstructiveWorkspace } from '../index.ts';

describe('Account pane', () => {
  it('offers a route to APIs instead of a sign-in form when no auth API is configured', () => {
    const { store } = createConstructiveWorkspace({
      apis: [{ name: 'catalog', url: 'https://catalog.example.test/graphql' }],
    });
    const html = renderToStaticMarkup(
      <Account
        focused
        pane={{ ...pane('constructive.account'), id: 'account' }}
        store={store}
      />
    );

    expect(html).toContain('No auth API configured');
    expect(html).toMatch(/<button[^>]*>Open APIs<\/button>/);
    expect(html).not.toContain('<form');
  });
});
