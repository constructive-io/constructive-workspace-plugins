import {
  buildFormShareUrl,
  createSitePageFormAdapter,
  DEFAULT_FORM_ROUTE_PREFIX,
  normalizeFormSlug,
  stripFormPageSlug,
  toFormPageContent,
  toFormPageSlug,
  type CreateSitePageFormAdapterOptions,
  type FormPageContent,
  type FormPagePublishInput,
  type FormPagePublishResult,
  type FormPageRecord,
  type FormPageSaveInput,
  type FormPageStoreAdapter,
} from '@constructive-forms/builder';
import type { FormFieldColumnSpec } from 'blocks-schema';
import type { MetaTable } from 'meta-to-blocks';

export interface FormsService {
  readonly adapter: FormPageStoreAdapter;
  readonly siteOrigin?: string;
  readonly routePrefix: string;
  getTables(): readonly MetaTable[];
  addTable(table: MetaTable): void;
  onGenerateTable?: (
    table: MetaTable,
    columns: FormFieldColumnSpec[]
  ) => void | Promise<void>;
  getVersion(): number;
  notify(): void;
  subscribe(listener: () => void): () => void;
}

export interface CreateInMemoryFormPageAdapterOptions {
  siteId?: string;
  siteOrigin?: string;
  routePrefix?: string;
  initialPages?: ReadonlyArray<{
    id?: string;
    slug: string;
    content: FormPageContent;
    published?: boolean;
    updatedAt?: string;
  }>;
}

export function createInMemoryFormPageAdapter(
  options: CreateInMemoryFormPageAdapterOptions = {}
): FormPageStoreAdapter {
  const siteId = options.siteId ?? 'site-local';
  const siteOrigin = options.siteOrigin;
  const routePrefix = options.routePrefix ?? DEFAULT_FORM_ROUTE_PREFIX;

  let nextId = 1;
  let nextCommit = 1;
  const records = new Map<string, FormPageRecord>();
  let activeCommitId: string | null = null;

  for (const seed of options.initialPages ?? []) {
    const id = seed.id ?? `form-page-${nextId++}`;
    const commitId = `commit-${nextCommit++}`;
    const slug = toFormPageSlug(seed.slug, routePrefix);
    const record: FormPageRecord = {
      id,
      siteId,
      slug,
      formSlug: stripFormPageSlug(slug, routePrefix),
      commitId,
      content: seed.content,
      updatedAt: seed.updatedAt ?? new Date().toISOString(),
    };
    records.set(id, record);
    if (seed.published) {
      activeCommitId = commitId;
    }
  }

  return {
    siteOrigin,
    routePrefix,

    async loadFormPage(ref) {
      if (ref.id) {
        return records.get(ref.id) ?? null;
      }
      if (ref.slug) {
        const target = toFormPageSlug(ref.slug, routePrefix);
        for (const record of records.values()) {
          if (record.slug === target) return record;
        }
      }
      return null;
    },

    async loadPublishedFormPage(slug) {
      if (!activeCommitId) return null;
      const target = toFormPageSlug(slug, routePrefix);
      for (const record of records.values()) {
        if (record.slug === target && record.commitId === activeCommitId) {
          return record.content;
        }
      }
      return null;
    },

    async listFormPages() {
      return Array.from(records.values());
    },

    async saveFormPage(input: FormPageSaveInput) {
      const slug = toFormPageSlug(input.slug, routePrefix);
      const id = input.id ?? `form-page-${nextId++}`;
      const commitId = `commit-${nextCommit++}`;
      const record: FormPageRecord = {
        id,
        siteId,
        slug,
        formSlug: stripFormPageSlug(slug, routePrefix),
        commitId,
        content: input.content,
        updatedAt: new Date().toISOString(),
      };
      records.set(id, record);
      return record;
    },

    async publishFormPage(input: FormPagePublishInput): Promise<FormPagePublishResult> {
      if (!input.commitId) {
        throw new Error('Cannot publish form page without a saved commitId');
      }
      activeCommitId = input.commitId;
      return {
        siteId,
        activeCommitId,
        shareUrl: siteOrigin
          ? buildFormShareUrl(siteOrigin, input.slug, routePrefix)
          : toFormPageSlug(input.slug, routePrefix),
      };
    },

    async getActiveCommitId() {
      return activeCommitId;
    },
  };
}

export type CreateFormsServiceOptions = (
  | { adapter: FormPageStoreAdapter }
  | { sitePage: CreateSitePageFormAdapterOptions }
) & {
  tables?: readonly MetaTable[];
  siteOrigin?: string;
  routePrefix?: string;
  onGenerateTable?: (
    table: MetaTable,
    columns: FormFieldColumnSpec[]
  ) => void | Promise<void>;
};

export function createFormsService(
  options: CreateFormsServiceOptions
): FormsService {
  const adapter =
    'adapter' in options
      ? options.adapter
      : createSitePageFormAdapter(options.sitePage);
  const siteOrigin = options.siteOrigin ?? adapter.siteOrigin;
  const routePrefix =
    options.routePrefix ?? adapter.routePrefix ?? DEFAULT_FORM_ROUTE_PREFIX;

  let tables: MetaTable[] = [...(options.tables ?? [])];
  let version = 0;
  const listeners = new Set<() => void>();

  function emit() {
    version += 1;
    for (const listener of listeners) listener();
  }

  return {
    adapter,
    siteOrigin,
    routePrefix,
    getTables: () => tables,
    addTable(table) {
      const exists = tables.some((existing) => existing.name === table.name);
      if (exists) {
        tables = tables.map((existing) =>
          existing.name === table.name ? table : existing
        );
      } else {
        tables = [...tables, table];
      }
      emit();
    },
    onGenerateTable: options.onGenerateTable,
    getVersion: () => version,
    notify: emit,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function getFormTableName(record: FormPageRecord): string | undefined {
  const table = record.content.document.meta?.table;
  return typeof table === 'string' && table.trim() ? table.trim() : undefined;
}

export function getFormShareUrl(
  service: Pick<FormsService, 'siteOrigin' | 'routePrefix'>,
  slug: string
): string {
  return service.siteOrigin
    ? buildFormShareUrl(service.siteOrigin, slug, service.routePrefix)
    : toFormPageSlug(slug, service.routePrefix);
}

export {
  buildFormShareUrl,
  createSitePageFormAdapter,
  DEFAULT_FORM_ROUTE_PREFIX,
  normalizeFormSlug,
  stripFormPageSlug,
  toFormPageContent,
  toFormPageSlug,
};
