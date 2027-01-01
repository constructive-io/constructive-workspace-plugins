import type { FormPageRecord } from '@constructive-forms/builder';
import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { useCardStack } from '@constructive-io/ui/stack';
import type { PaneProps } from '@constructive-workspace/core';
import {
  pageContext,
  type PluginContextAction,
  useRegisterPluginContext,
} from '@constructive-workspace/page-context';
import {
  Check,
  Copy,
  FileSpreadsheet,
  Globe,
  Pencil,
  Plus,
  Table2,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

import { openFormBuilderCard } from './builder-card.tsx';
import type { FormsPaneContext } from './index.ts';
import {
  createFormsService,
  createInMemoryFormPageAdapter,
  getFormShareUrl,
  getFormTableName,
} from './service.ts';

const ALL_TABLES = '__all__';

export default function FormsPane({
  pane,
  store,
}: PaneProps<FormsPaneContext>) {
  const fallbackService = useMemo(
    () => createFormsService({ adapter: createInMemoryFormPageAdapter() }),
    []
  );
  const service = store.services.forms ?? fallbackService;
  const stack = useCardStack();

  const serviceVersion = useSyncExternalStore(
    service.subscribe,
    service.getVersion,
    service.getVersion
  );

  const [records, setRecords] = useState<FormPageRecord[]>([]);
  const [activeCommitId, setActiveCommitId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedTable = pane.context.table ?? ALL_TABLES;

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listed, activeCommit] = await Promise.all([
        service.adapter.listFormPages
          ? service.adapter.listFormPages()
          : Promise.resolve([]),
        service.adapter.getActiveCommitId
          ? service.adapter.getActiveCommitId()
          : Promise.resolve(null),
      ]);
      setRecords(listed);
      setActiveCommitId(activeCommit);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void serviceVersion;
    void refresh();
  }, [serviceVersion, refresh]);

  const tables = useMemo(() => {
    void serviceVersion;
    const names = new Set<string>(service.getTables().map((t) => t.name));
    for (const record of records) {
      const bound = getFormTableName(record);
      if (bound) names.add(bound);
    }
    return Array.from(names).sort();
  }, [service, serviceVersion, records]);

  const visibleRecords = useMemo(() => {
    if (selectedTable === ALL_TABLES) return records;
    return records.filter(
      (record) => getFormTableName(record) === selectedTable
    );
  }, [records, selectedTable]);

  const selectTable = useCallback(
    (table?: string) => {
      store.run('forms.open-table', { table: table ?? '' });
    },
    [store]
  );

  const openNewForm = useCallback(
    (tableName?: string) => {
      const targetName =
        tableName ?? (selectedTable !== ALL_TABLES ? selectedTable : undefined);
      const initialTable = targetName
        ? service.getTables().find((t) => t.name === targetName)
        : undefined;
      openFormBuilderCard(stack, {
        service,
        initialTable,
        initialTitle: initialTable
          ? `New ${initialTable.name} Form`
          : 'New Form',
      });
    },
    [selectedTable, service, stack]
  );

  const openEditForm = useCallback(
    (record: FormPageRecord) => {
      openFormBuilderCard(stack, {
        service,
        initialPageId: record.id,
        initialPageSlug: record.formSlug,
        initialTitle: record.content.title,
      });
    },
    [service, stack]
  );

  const handlePublish = useCallback(
    async (record: FormPageRecord) => {
      if (!record.commitId) return;
      setPublishingId(record.id);
      setError(null);
      try {
        await service.adapter.publishFormPage({
          pageId: record.id,
          slug: record.formSlug,
          commitId: record.commitId,
        });
        service.notify();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setPublishingId(null);
      }
    },
    [service]
  );

  const handleCopyLink = useCallback(
    async (record: FormPageRecord) => {
      const url = getFormShareUrl(service, record.formSlug);
      try {
        await navigator.clipboard.writeText(url);
        setCopiedId(record.id);
        window.setTimeout(
          () => setCopiedId((prev) => (prev === record.id ? null : prev)),
          1800
        );
      } catch {
        // Ignore clipboard errors in non-secure contexts
      }
    },
    [service]
  );

  const contextState = useMemo(
    () => ({
      selectedTable: selectedTable === ALL_TABLES ? null : selectedTable,
      tables,
      formCount: visibleRecords.length,
      activeCommitId,
      forms: visibleRecords.map((r) => ({
        id: r.id,
        title: r.content.title,
        slug: r.slug,
        table: getFormTableName(r) ?? null,
        published: Boolean(r.commitId && r.commitId === activeCommitId),
      })),
    }),
    [selectedTable, tables, visibleRecords, activeCommitId]
  );

  const contextActions = useMemo<PluginContextAction[]>(() => {
    const actions: PluginContextAction[] = [
      {
        name: 'forms_select_table',
        label: 'Filter forms by table',
        description:
          'Select a database table to filter the Forms view, or pass an empty string to show all tables.',
        effect: 'read',
        parameters: {
          type: 'object',
          properties: {
            table: {
              type: 'string',
              description: 'Table name, or empty string for all tables',
            },
          },
        },
        execute: (params) => {
          const table =
            typeof params.table === 'string' ? params.table.trim() : '';
          selectTable(table || undefined);
          return table
            ? `Filtered Forms view to table "${table}".`
            : 'Showing forms for all tables.';
        },
      },
      {
        name: 'forms_open_builder',
        label: 'Open Form Builder',
        description:
          'Open the CardStack Form Builder for a new form (optionally bound to a table) or an existing form slug.',
        effect: 'write',
        parameters: {
          type: 'object',
          properties: {
            table: { type: 'string', description: 'Table name for a new form' },
            slug: {
              type: 'string',
              description: 'Existing form slug to edit',
            },
          },
        },
        execute: (params) => {
          if (typeof params.slug === 'string' && params.slug.trim()) {
            const match = records.find(
              (r) => r.formSlug === params.slug || r.slug === params.slug
            );
            if (match) {
              openEditForm(match);
              return `Opened Form Builder for "${match.content.title}" (${match.slug}).`;
            }
          }
          const table =
            typeof params.table === 'string' && params.table.trim()
              ? params.table.trim()
              : undefined;
          openNewForm(table);
          return table
            ? `Opened Form Builder for a new "${table}" form.`
            : 'Opened Form Builder for a new form.';
        },
      },
      {
        name: 'forms_publish',
        label: 'Publish form',
        description:
          'Publish a saved form by slug so it is live at /forms/<slug>.',
        effect: 'write',
        parameters: {
          type: 'object',
          properties: {
            slug: { type: 'string', description: 'Form slug to publish' },
          },
          required: ['slug'],
        },
        execute: async (params) => {
          const slug = String(params.slug ?? '').trim();
          const match = records.find(
            (r) => r.formSlug === slug || r.slug === slug
          );
          if (!match) {
            return `No form found with slug "${slug}".`;
          }
          await handlePublish(match);
          const url = getFormShareUrl(service, match.formSlug);
          return {
            text: `Published "${match.content.title}" at ${url}.`,
            details: { id: match.id, slug: match.slug, shareUrl: url },
          };
        },
      },
    ];
    return actions;
  }, [records, selectTable, openEditForm, openNewForm, handlePublish, service]);

  useRegisterPluginContext({
    id: `forms:${pane.id}`,
    pluginId: 'forms',
    label: 'Forms',
    state: contextState,
    actions: contextActions,
  });

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-background"
      {...pageContext.view({ view: 'forms.list', label: 'Forms' })}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-foreground">
          <FileSpreadsheet className="size-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Forms</h2>
          <p className="text-xs text-muted-foreground">
            Per-table forms published to {service.routePrefix}/&lt;slug&gt;
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => openNewForm()}
            className="gap-1.5 border-border bg-foreground text-background hover:bg-foreground/90"
            {...pageContext.action({ action: 'forms.new' })}
          >
            <Plus className="size-3.5" />
            New form
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/30 px-4 py-2">
        <button
          type="button"
          onClick={() => selectTable(undefined)}
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            selectedTable === ALL_TABLES
              ? 'bg-foreground text-background'
              : 'bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          All tables
          <span className="opacity-70">{records.length}</span>
        </button>
        {tables.map((tableName) => {
          const count = records.filter(
            (r) => getFormTableName(r) === tableName
          ).length;
          const active = selectedTable === tableName;
          return (
            <button
              key={tableName}
              type="button"
              onClick={() => selectTable(tableName)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? 'bg-foreground text-background'
                  : 'bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Table2 className="size-3" />
              {tableName}
              <span className="opacity-70">{count}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="px-4 pt-3">
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      )}

      <div
        className="min-h-0 flex-1 overflow-y-auto p-4"
        {...pageContext.collection({
          entity: 'form_page',
          count: visibleRecords.length,
          query:
            selectedTable === ALL_TABLES ? undefined : { table: selectedTable },
        })}
      >
        {loading ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            Loading forms…
          </p>
        ) : visibleRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-6 py-10 text-center">
            <div className="mb-3 flex size-10 items-center justify-center rounded-xl border border-border bg-background text-foreground">
              <FileSpreadsheet className="size-5" />
            </div>
            <p className="text-sm font-medium text-foreground">
              {selectedTable === ALL_TABLES
                ? 'No forms yet'
                : `No forms for "${selectedTable}"`}
            </p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Build a form in the CardStack Form Builder and publish it to{' '}
              <span className="font-mono">
                {service.routePrefix}/&lt;slug&gt;
              </span>
              .
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => openNewForm()}
              className="mt-4 gap-1.5 border-border bg-foreground text-background hover:bg-foreground/90"
            >
              <Plus className="size-3.5" />
              Create form
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            {visibleRecords.map((record) => {
              const isPublished = Boolean(
                record.commitId && record.commitId === activeCommitId
              );
              const tableName = getFormTableName(record);
              const shareUrl = getFormShareUrl(service, record.formSlug);
              return (
                <div
                  key={record.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-foreground/25"
                  {...pageContext.record({
                    entity: 'form_page',
                    id: record.id,
                    label: record.content.title,
                    extra: {
                      slug: record.formSlug,
                      ...(tableName ? { table: tableName } : {}),
                    },
                  })}
                >
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-foreground">
                    <FileSpreadsheet className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {record.content.title}
                      </span>
                      {tableName && (
                        <Badge
                          variant="outline"
                          className="gap-1 font-mono text-[10px]"
                        >
                          <Table2 className="size-2.5" />
                          {tableName}
                        </Badge>
                      )}
                      <Badge
                        variant={isPublished ? 'default' : 'secondary'}
                        className={
                          isPublished
                            ? 'gap-1 bg-foreground text-background text-[10px]'
                            : 'text-[10px]'
                        }
                      >
                        {isPublished ? (
                          <>
                            <Globe className="size-2.5" />
                            Published
                          </>
                        ) : (
                          'Draft'
                        )}
                      </Badge>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                      {shareUrl}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => openEditForm(record)}
                      className="gap-1.5 border-border bg-background text-foreground hover:bg-muted"
                      {...pageContext.action({ action: 'forms.edit' })}
                    >
                      <Pencil className="size-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={
                        !record.commitId ||
                        isPublished ||
                        publishingId === record.id
                      }
                      onClick={() => void handlePublish(record)}
                      className="gap-1.5 border-border bg-background text-foreground hover:bg-muted"
                      {...pageContext.action({ action: 'forms.publish' })}
                    >
                      <Globe className="size-3.5" />
                      {publishingId === record.id
                        ? 'Publishing…'
                        : isPublished
                          ? 'Live'
                          : 'Publish'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleCopyLink(record)}
                      className="gap-1.5 border-border bg-background text-foreground hover:bg-muted"
                      {...pageContext.action({ action: 'forms.copy-link' })}
                    >
                      {copiedId === record.id ? (
                        <>
                          <Check className="size-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          Copy link
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
