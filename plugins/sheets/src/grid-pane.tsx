import {
  renderCardStackRecordDrawer,
  Sheets,
  SheetsStateMessage,
} from '@constructive-io/sheets';
import type { PaneProps } from '@constructive-workspace/core';
import { useConstructive } from '@constructive-workspace/plugin-constructive';

import { ConnectForm } from './connect-form.tsx';
import type { SheetsContext } from './index.ts';
import { SheetsRoot } from './sheets-root.tsx';
import { useTables } from './use-tables.ts';

type Props = PaneProps<SheetsContext>;

const recordDrawer = renderCardStackRecordDrawer();

function Grid({ table }: { table: string }) {
  return (
    <Sheets
      tableName={table}
      infiniteScroll
      renderRecordDrawer={recordDrawer}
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
  return <Grid key={selected} table={selected} />;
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
