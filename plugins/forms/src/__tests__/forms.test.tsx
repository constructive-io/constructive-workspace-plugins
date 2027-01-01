// @vitest-environment jsdom
import { createEmptyFormDocument } from '@constructive-forms/builder';
import { CardStackProvider } from '@constructive-io/ui/stack';
import { createWorkspaceStore } from '@constructive-workspace/core';
import {
  createPageContextRegistry,
  PageContextProvider,
} from '@constructive-workspace/page-context';
import type { MetaTable } from 'meta-to-blocks';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';

import FormsPane from '../forms-pane.tsx';
import formsExtension, {
  createFormsService,
  createInMemoryFormPageAdapter,
  toFormPageContent,
} from '../index.ts';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const CONTACTS_TABLE: MetaTable = {
  name: 'contacts',
  fields: [
    { name: 'id', type: { pgType: 'uuid' }, isNotNull: true, hasDefault: true },
    { name: 'full_name', type: { pgType: 'text' }, isNotNull: true },
    { name: 'email', type: { pgType: 'text' }, isNotNull: true },
  ],
  constraints: {
    primaryKey: { fields: [{ name: 'id' }] },
  },
};

describe('@constructive-workspace/forms', () => {
  it('saves, lists, and publishes forms with /forms/<slug> share URLs via commands', async () => {
    const doc = createEmptyFormDocument({
      id: 'contact-intake',
      title: 'Contact Intake',
      tableName: 'contacts',
    });
    const adapter = createInMemoryFormPageAdapter({
      siteOrigin: 'https://acme.example.com',
      initialPages: [
        {
          slug: 'contact-intake',
          content: toFormPageContent(doc, {
            title: 'Contact Intake',
            tableName: 'contacts',
          }),
        },
      ],
    });
    const service = createFormsService({
      adapter,
      tables: [CONTACTS_TABLE],
    });
    const store = createWorkspaceStore({
      extensions: [formsExtension],
      layout: 'forms.workspace',
      services: { forms: service },
    });

    const publishOutput = await store.run('forms.publish', {
      slug: 'contact-intake',
    });
    expect(publishOutput).toBe(
      'Published at https://acme.example.com/forms/contact-intake.'
    );

    const activeCommit = await adapter.getActiveCommitId?.();
    expect(activeCommit).toBeTruthy();

    const link = await store.run('forms.copy-link', {
      slug: 'contact-intake',
    });
    expect(link).toBe('https://acme.example.com/forms/contact-intake');
  });

  it('renders per-table Forms view and registers live Page Context + agentic-kit actions', async () => {
    const doc = createEmptyFormDocument({
      id: 'support-requests',
      title: 'Support Request',
      tableName: 'support_requests',
    });
    const adapter = createInMemoryFormPageAdapter({
      siteOrigin: 'https://acme.example.com',
      initialPages: [
        {
          slug: 'support-requests',
          content: toFormPageContent(doc, {
            title: 'Support Request',
            tableName: 'support_requests',
          }),
        },
      ],
    });
    const service = createFormsService({
      adapter,
      tables: [CONTACTS_TABLE],
    });
    const store = createWorkspaceStore({
      extensions: [formsExtension],
      layout: 'forms.workspace',
      services: { forms: service },
    });
    const registry = createPageContextRegistry();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          <PageContextProvider
            registry={registry}
            scope={{ databaseId: 'db-1' }}
          >
            <CardStackProvider>
              <FormsPane
                pane={{
                  type: 'pane',
                  id: 'forms-list',
                  kind: 'forms.list',
                  context: {},
                }}
                store={store}
                focused
              />
            </CardStackProvider>
          </PageContextProvider>
        );
      });

      // Flush async listFormPages effect
      await act(async () => {
        await Promise.resolve();
      });

      expect(host.textContent).toContain('Support Request');
      expect(host.textContent).toContain(
        'https://acme.example.com/forms/support-requests'
      );

      const snapshot = registry.getSnapshot(host);
      expect(snapshot.dom.views.some((v) => v.view === 'forms.list')).toBe(
        true
      );
      expect(snapshot.plugins.some((p) => p.pluginId === 'forms')).toBe(true);
      expect(snapshot.actions.map((a) => a.name)).toContain('forms_publish');

      const publishResult = await registry.invokeAction('forms_publish', {
        slug: 'support-requests',
      });
      expect(publishResult.content[0]).toEqual({
        type: 'text',
        text: 'Published "Support Request" at https://acme.example.com/forms/support-requests.',
      });
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('preserves published snapshots across draft saves, multi-form publishes, slug collisions, and renames', async () => {
    const firstDoc = createEmptyFormDocument({
      id: 'first',
      title: 'First Form',
      tableName: 'contacts',
    });
    const secondDoc = createEmptyFormDocument({
      id: 'second',
      title: 'Second Form',
      tableName: 'contacts',
    });
    const adapter = createInMemoryFormPageAdapter({
      siteOrigin: 'https://acme.example.com',
      initialPages: [
        {
          slug: 'first',
          content: toFormPageContent(firstDoc, { title: 'First Form' }),
          published: true,
        },
        {
          slug: 'second',
          content: toFormPageContent(secondDoc, { title: 'Second Form' }),
          published: false,
        },
      ],
    });

    // Duplicate slug on a new form is rejected rather than overwriting
    await expect(
      adapter.saveFormPage({
        slug: 'first',
        content: toFormPageContent(secondDoc, { title: 'Collision' }),
      })
    ).rejects.toThrow(/already exists/i);

    // Publishing the second form keeps the first form Published at activeCommitId
    const pagesBefore = await adapter.listFormPages!();
    const second = pagesBefore.find((p) => p.formSlug === 'second')!;
    await adapter.publishFormPage({
      pageId: second.id,
      slug: second.slug,
      commitId: second.commitId!,
    });
    const activeAfterSecond = await adapter.getActiveCommitId?.();
    const pagesAfterSecond = await adapter.listFormPages!();
    expect(
      pagesAfterSecond.every((p) => p.commitId === activeAfterSecond)
    ).toBe(true);

    // Saving a new draft on the first form keeps its published snapshot live
    const first = pagesAfterSecond.find((p) => p.formSlug === 'first')!;
    await adapter.saveFormPage({
      id: first.id,
      slug: 'first',
      content: toFormPageContent(firstDoc, { title: 'First Form Draft' }),
    });
    const liveFirst = await adapter.loadPublishedFormPage!('first');
    expect(liveFirst?.title).toBe('First Form');

    // Renaming a published form and republishing removes the stale old slug
    const renamed = await adapter.saveFormPage({
      id: first.id,
      slug: 'first-renamed',
      content: toFormPageContent(firstDoc, { title: 'First Renamed' }),
    });
    await adapter.publishFormPage({
      pageId: renamed.id,
      slug: renamed.slug,
      commitId: renamed.commitId!,
    });
    expect(await adapter.loadPublishedFormPage!('first')).toBeNull();
    expect((await adapter.loadPublishedFormPage!('first-renamed'))?.title).toBe(
      'First Renamed'
    );
  });
});
