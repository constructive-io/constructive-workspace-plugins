import {
  FormBuilderStudio,
  type FormPagePublishResult,
  type FormPageRecord,
} from '@constructive-forms/builder';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import type { CardStackApi } from '@constructive-io/ui/stack';
import type { DrawerInjectedProps } from '@constructive-workspace/chrome/drawers';
import { pageContext } from '@constructive-workspace/page-context';
import type { FormFieldColumnSpec } from 'blocks-schema';
import { Check, Copy, FileSpreadsheet, Globe } from 'lucide-react';
import type { MetaTable } from 'meta-to-blocks';
import { useCallback, useState } from 'react';

import {
  type FormsService,
  getFormShareUrl,
  toFormPageSlug,
} from './service.ts';

export const FORM_BUILDER_CARD_ID = 'forms.builder-card';
export const FORM_BUILDER_CARD_WIDTH = 'min(1120px, 90vw)';

export interface FormBuilderCardProps {
  service: FormsService;
  initialPageId?: string;
  initialPageSlug?: string;
  initialTable?: MetaTable;
  initialTitle?: string;
  onSaved?: (record: FormPageRecord) => void;
  onPublished?: (result: FormPagePublishResult, record: FormPageRecord) => void;
}

export function FormBuilderCard({
  service,
  initialPageId,
  initialPageSlug,
  initialTable,
  initialTitle,
  onSaved,
  onPublished,
}: FormBuilderCardProps & Partial<DrawerInjectedProps>) {
  const [slug, setSlug] = useState(
    initialPageSlug ?? initialTable?.name ?? 'new-form'
  );
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl = publishedUrl ?? getFormShareUrl(service, slug || 'new-form');
  const routePath = toFormPageSlug(slug || 'new-form', service.routePrefix);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in non-secure contexts
    }
  }, [shareUrl]);

  const handlePageSaved = useCallback(
    (record: FormPageRecord) => {
      setSlug(record.formSlug);
      service.notify();
      onSaved?.(record);
    },
    [service, onSaved]
  );

  const handlePagePublished = useCallback(
    (result: FormPagePublishResult, record: FormPageRecord) => {
      setSlug(record.formSlug);
      setPublishedUrl(
        result.shareUrl ?? getFormShareUrl(service, record.formSlug)
      );
      service.notify();
      onPublished?.(result, record);
    },
    [service, onPublished]
  );

  const handleGenerateTable = useCallback(
    (table: MetaTable, columns: FormFieldColumnSpec[]) => {
      service.addTable(table);
      void service.onGenerateTable?.(table, columns);
    },
    [service]
  );

  const title =
    initialTitle ??
    (initialTable ? `${initialTable.name} Form` : 'Form Builder');

  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col bg-background"
      {...pageContext.view({ view: 'forms.builder', label: title })}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-foreground">
          <FileSpreadsheet className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">
            {title}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="truncate font-mono">{routePath}</span>
            {publishedUrl && (
              <Badge variant="secondary" className="gap-1 text-[10px]">
                <Globe className="size-3" />
                Published
              </Badge>
            )}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void handleCopy()}
          className="gap-1.5 border-border bg-background text-foreground hover:bg-muted"
          {...pageContext.action({ action: 'forms.copy-link' })}
        >
          {copied ? (
            <>
              <Check className="size-3.5" />
              Copied link
            </>
          ) : (
            <>
              <Copy className="size-3.5" />
              Copy link
            </>
          )}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <FormBuilderStudio
          pageAdapter={service.adapter}
          tables={service.getTables()}
          initialTable={
            initialPageId || initialPageSlug ? undefined : initialTable
          }
          initialPageId={initialPageId}
          initialPageSlug={initialPageSlug}
          formSlug={slug}
          onFormSlugChange={setSlug}
          siteOrigin={service.siteOrigin}
          routePrefix={service.routePrefix}
          onPageSaved={handlePageSaved}
          onPagePublished={handlePagePublished}
          onGenerateTable={handleGenerateTable}
          className="h-full"
        />
      </div>
    </div>
  );
}

export function openFormBuilderCard(
  stack: CardStackApi,
  props: FormBuilderCardProps
): void {
  const cardId = props.initialPageId
    ? `${FORM_BUILDER_CARD_ID}:${props.initialPageId}`
    : props.initialTable
      ? `${FORM_BUILDER_CARD_ID}:table:${props.initialTable.name}`
      : FORM_BUILDER_CARD_ID;

  if (stack.has(cardId)) {
    stack.dismiss(cardId);
  }

  const title =
    props.initialTitle ??
    (props.initialTable ? `${props.initialTable.name} Form` : 'Form Builder');

  stack.push({
    id: cardId,
    title,
    width: FORM_BUILDER_CARD_WIDTH,
    Component: FormBuilderCard,
    props,
  });
}
