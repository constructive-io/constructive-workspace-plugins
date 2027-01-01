import type { PaneProps } from '@constructive-workspace/core';
import { useMemo } from 'react';

import { FormBuilderCard } from './builder-card.tsx';
import type { FormsPaneContext } from './index.ts';
import {
  createFormsService,
  createInMemoryFormPageAdapter,
} from './service.ts';

export default function BuilderPane({
  pane,
  store,
}: PaneProps<FormsPaneContext>) {
  const fallbackService = useMemo(
    () => createFormsService({ adapter: createInMemoryFormPageAdapter() }),
    []
  );
  const service = store.services.forms ?? fallbackService;
  const initialTable = pane.context.table
    ? service.getTables().find((t) => t.name === pane.context.table)
    : undefined;

  return (
    <FormBuilderCard
      service={service}
      initialPageId={pane.context.pageId}
      initialPageSlug={pane.context.slug}
      initialTable={initialTable}
    />
  );
}
