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
  storageKey?: string;
}

interface PersistedFormAdapterState {
  nextId: number;
  nextCommit: number;
  activeCommitId: string | null;
  records: FormPageRecord[];
  published: Array<{
    pageId: string;
    slug: string;
    commitId: string;
    content: FormPageContent;
  }>;
}

function readStorage(key: string): PersistedFormAdapterState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedFormAdapterState;
  } catch {
    return null;
  }
}

function writeStorage(key: string, state: PersistedFormAdapterState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Ignore quota / private mode / blocked storage errors
  }
}

export function createInMemoryFormPageAdapter(
  options: CreateInMemoryFormPageAdapterOptions = {}
): FormPageStoreAdapter {
  const siteId = options.siteId ?? 'site-local';
  const siteOrigin = options.siteOrigin;
  const routePrefix = options.routePrefix ?? DEFAULT_FORM_ROUTE_PREFIX;
  const storageKey = options.storageKey;

  let nextId = 1;
  let nextCommit = 1;
  const records = new Map<string, FormPageRecord>();
  const commitContents = new Map<string, FormPageContent>();
  const publishedBySlug = new Map<
    string,
    { pageId: string; commitId: string; content: FormPageContent }
  >();
  let activeCommitId: string | null = null;

  const hydrateFrom = (state: PersistedFormAdapterState) => {
    nextId = state.nextId;
    nextCommit = state.nextCommit;
    activeCommitId = state.activeCommitId;
    records.clear();
    commitContents.clear();
    publishedBySlug.clear();
    for (const record of state.records) {
      records.set(record.id, record);
      if (record.commitId) {
        commitContents.set(record.commitId, record.content);
      }
    }
    for (const entry of state.published) {
      publishedBySlug.set(entry.slug, {
        pageId: entry.pageId,
        commitId: entry.commitId,
        content: entry.content,
      });
      commitContents.set(entry.commitId, entry.content);
    }
  };

  const syncFromStorage = () => {
    if (!storageKey) return;
    const latest = readStorage(storageKey);
    if (latest) {
      hydrateFrom(latest);
    }
  };

  const persist = () => {
    if (!storageKey) return;
    writeStorage(storageKey, {
      nextId,
      nextCommit,
      activeCommitId,
      records: Array.from(records.values()),
      published: Array.from(publishedBySlug.entries()).map(([slug, entry]) => ({
        pageId: entry.pageId,
        slug,
        commitId: entry.commitId,
        content: entry.content,
      })),
    });
  };

  const hydrated = storageKey ? readStorage(storageKey) : null;
  if (hydrated) {
    hydrateFrom(hydrated);
  } else {
    const initialPublished: FormPageRecord[] = [];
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
      commitContents.set(commitId, seed.content);
      if (seed.published) {
        initialPublished.push(record);
      }
    }
    if (initialPublished.length > 0) {
      const publishedCommitId = `commit-${nextCommit++}`;
      activeCommitId = publishedCommitId;
      for (const pub of initialPublished) {
        const updated: FormPageRecord = {
          ...pub,
          commitId: publishedCommitId,
        };
        records.set(pub.id, updated);
        commitContents.set(publishedCommitId, pub.content);
        publishedBySlug.set(pub.slug, {
          pageId: pub.id,
          commitId: publishedCommitId,
          content: pub.content,
        });
      }
    }
    persist();
  }

  return {
    siteOrigin,
    routePrefix,

    async loadFormPage(ref) {
      syncFromStorage();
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
      syncFromStorage();
      const target = toFormPageSlug(slug, routePrefix);
      return publishedBySlug.get(target)?.content ?? null;
    },

    async listFormPages() {
      syncFromStorage();
      return Array.from(records.values());
    },

    async saveFormPage(input: FormPageSaveInput) {
      syncFromStorage();
      const slug = toFormPageSlug(input.slug, routePrefix);
      for (const existing of records.values()) {
        if (existing.slug === slug && existing.id !== input.id) {
          throw new Error(`A form with slug "${slug}" already exists.`);
        }
      }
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
      commitContents.set(commitId, input.content);
      persist();
      return record;
    },

    async publishFormPage(input: FormPagePublishInput): Promise<FormPagePublishResult> {
      syncFromStorage();
      if (!input.commitId) {
        throw new Error('Cannot publish form page without a saved commitId');
      }
      const targetSlug = toFormPageSlug(input.slug, routePrefix);
      const previousActiveCommitId = activeCommitId;
      let targetRecord: FormPageRecord | undefined = input.pageId
        ? records.get(input.pageId)
        : undefined;
      if (!targetRecord) {
        for (const record of records.values()) {
          if (
            record.commitId === input.commitId ||
            record.slug === targetSlug
          ) {
            targetRecord = record;
            break;
          }
        }
      }
      const publishedContent =
        commitContents.get(input.commitId) ?? targetRecord?.content;
      const targetPageId = input.pageId ?? targetRecord?.id ?? targetSlug;

      // Remove stale published URL if this form was renamed to a new slug
      for (const [existingSlug, entry] of Array.from(
        publishedBySlug.entries()
      )) {
        if (entry.pageId === targetPageId && existingSlug !== targetSlug) {
          publishedBySlug.delete(existingSlug);
        }
      }

      const nextActiveCommitId = input.commitId;
      activeCommitId = nextActiveCommitId;

      if (publishedContent) {
        publishedBySlug.set(targetSlug, {
          pageId: targetPageId,
          commitId: nextActiveCommitId,
          content: publishedContent,
        });
      }

      // Advance commitId on already-published forms so publishing one form
      // keeps other published forms marked Published under the active site commit.
      for (const [pubSlug, entry] of publishedBySlug.entries()) {
        entry.commitId = nextActiveCommitId;
        const rec = records.get(entry.pageId);
        if (
          rec &&
          rec.slug === pubSlug &&
          (rec.id === targetPageId ||
            (previousActiveCommitId && rec.commitId === previousActiveCommitId))
        ) {
          records.set(rec.id, { ...rec, commitId: nextActiveCommitId });
        }
      }

      persist();
      return {
        siteId,
        activeCommitId,
        shareUrl: siteOrigin
          ? buildFormShareUrl(siteOrigin, input.slug, routePrefix)
          : targetSlug,
      };
    },

    async getActiveCommitId() {
      syncFromStorage();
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
