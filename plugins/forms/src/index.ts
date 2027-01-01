import {
  allPanes,
  API_VERSION,
  arg,
  defineCommand,
  defineExtension,
  definePane,
  openPane,
  pane,
  updatePane,
} from '@constructive-workspace/core';
import { lazy } from 'react';

import {
  getFormShareUrl,
  type FormsService,
} from './service.ts';

export {
  buildFormShareUrl,
  createFormsService,
  createInMemoryFormPageAdapter,
  createSitePageFormAdapter,
  DEFAULT_FORM_ROUTE_PREFIX,
  getFormShareUrl,
  getFormTableName,
  normalizeFormSlug,
  stripFormPageSlug,
  toFormPageContent,
  toFormPageSlug,
  type CreateFormsServiceOptions,
  type CreateInMemoryFormPageAdapterOptions,
  type FormsService,
} from './service.ts';

export {
  FORM_BUILDER_CARD_ID,
  FORM_BUILDER_CARD_WIDTH,
  FormBuilderCard,
  openFormBuilderCard,
  type FormBuilderCardProps,
} from './builder-card.tsx';

export type FormsPaneContext = {
  table?: string;
  pageId?: string;
  slug?: string;
};

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    forms?: FormsService;
  }
}

const openTable = defineCommand({
  title: 'Filter Forms by table',
  args: {
    table: arg
      .string()
      .optional()
      .describe('Table name to filter forms by (omit for all tables)'),
  },
  run(store, { table }) {
    const nextTable = table?.trim() ? table.trim() : undefined;
    store.update((state) =>
      allPanes(state)
        .filter((node) => node.kind === 'forms.list')
        .reduce(
          (updated, node) =>
            updatePane<FormsPaneContext>(updated, node.id, (current) => ({
              ...current,
              context: { ...current.context, table: nextTable },
            })),
          state
        )
    );
  },
});

const newForm = defineCommand({
  title: 'Create a new form',
  args: {
    table: arg
      .string()
      .optional()
      .describe('Optional table name to bind the new form to'),
  },
  run(store, { table }) {
    openPane(store, 'forms.builder', {
      context: table ? { table } : {},
    });
  },
});

const editForm = defineCommand({
  title: 'Edit a saved form',
  args: {
    slug: arg.string().describe('Form slug (e.g. support-requests)'),
  },
  run(store, { slug }) {
    openPane(store, 'forms.builder', {
      context: { slug },
    });
  },
});

const publishForm = defineCommand({
  title: 'Publish a form',
  args: {
    slug: arg.string().describe('Form slug to publish'),
  },
  async run(store, { slug }) {
    const service = store.services.forms;
    if (!service) throw new Error('No Forms service is configured.');
    const record = await service.adapter.loadFormPage({ slug });
    if (!record) throw new Error(`There is no form "${slug}".`);
    if (!record.commitId) {
      throw new Error(`Form "${slug}" has not been saved yet.`);
    }
    const result = await service.adapter.publishFormPage({
      pageId: record.id,
      slug: record.formSlug,
      commitId: record.commitId,
    });
    service.notify();
    return `Published at ${result.shareUrl ?? getFormShareUrl(service, record.formSlug)}.`;
  },
});

const copyLink = defineCommand({
  title: 'Get form share link',
  args: {
    slug: arg.string().describe('Form slug'),
  },
  async run(store, { slug }) {
    const service = store.services.forms;
    const url = service
      ? getFormShareUrl(service, slug)
      : `/forms/${slug.replace(/^\/+|\/+$/g, '')}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // Ignore clipboard errors in non-browser/headless environments
      }
    }
    return url;
  },
});

export default defineExtension({
  id: 'forms',
  apiVersion: API_VERSION,
  panes: {
    list: definePane<FormsPaneContext>({
      title: 'Forms',
      description: 'Per-table forms view with publish and share links',
      initialContext: {},
      frame: 'none',
      Visual: lazy(() => import('./forms-pane.tsx')),
    }),
    builder: definePane<FormsPaneContext>({
      title: 'Form Builder',
      description: 'Visual Form Builder studio backed by site pages',
      initialContext: {},
      frame: 'none',
      Visual: lazy(() => import('./builder-pane.tsx')),
    }),
  },
  commands: {
    'open-table': openTable,
    new: newForm,
    edit: editForm,
    publish: publishForm,
    'copy-link': copyLink,
  },
  layouts: {
    workspace: {
      title: 'Forms',
      build: () => pane('forms.list', { id: 'forms-list' }),
    },
  },
});
