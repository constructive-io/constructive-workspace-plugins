import {
  Sheets,
  SheetsStateMessage,
  type SheetsRowIdentifier,
} from '@constructive-io/sheets';
import type { PaneProps } from '@constructive-workspace/core';
import { useWorkspaceDrawers } from '@constructive-workspace/chrome/drawers';
import { useConstructive } from '@constructive-workspace/plugin-constructive';
import { useState } from 'react';

import { ConnectForm } from './connect-form.tsx';
import type { SheetsContext } from './index.ts';
import { recordDrawer } from './record-drawer.tsx';
import { SheetsRoot } from './sheets-root.tsx';
import { useTables } from './use-tables.ts';

type Props = PaneProps<SheetsContext>;

function Grid({ pane, store, table }: Props & { table: string }) {
  const drawers = useWorkspaceDrawers();
  // Only set while editing: otherwise a record opens in a drawer instead of
  // the grid's own panel.
  const [editing, setEditing] = useState<SheetsRowIdentifier | null>(null);
  return (
    <Sheets
      tableName={table}
      infiniteScroll
      recordId={editing}
      onRecordOpenChange={(id) => {
        if (id === null || editing !== null) setEditing(id);
        else
          drawers.push(
            recordDrawer({
              store,
              table,
              recordId: id,
              onEdit: () => {
                drawers.clear();
                setEditing(id);
              },
            })
          );
      }}
    />
  );
}

function Connected(props: Props) {
  const { meta, selected } = useTables(props.pane.context.table);
  if (meta.error)
    return (
      <SheetsStateMessage
        title="The tables could not be loaded"
        body="Check the connection and that you are signed in."
        detail={meta.error.message}
        onRetry={() => void meta.refetch()}
      />
    );
  if (meta.isLoading || !selected)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        {meta.isLoading ? 'Loading tables…' : 'This database has no tables.'}
      </p>
    );
  return <Grid key={selected} {...props} table={selected} />;
}

export default function GridPane(props: Props) {
  const { apis } = useConstructive(props.store);
  if (!apis.some((api) => api.name === 'api'))
    return <ConnectForm store={props.store} />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetsRoot store={props.store}>
        <Connected {...props} />
      </SheetsRoot>
    </div>
  );
}
