import { renderCardStackRecordDrawer } from '@constructive-io/sheets';
import { Sheets } from '@constructive-io/sheets/containers';
import { SheetsStateMessage } from '@constructive-io/sheets/presentational';
import type { PaneProps } from '@constructive-workspace/core';
import { useConstructive } from '@constructive-workspace/plugin-constructive';

import { ConnectForm } from './connect-form.tsx';
import { catalogEndpoint, connectedDatabase } from './connection.ts';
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
  const { organizationId, table } = props.pane.context;
  const { meta, selected, hasTables } = useTables(table, !organizationId);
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
        {meta.isLoading
          ? 'Loading tables…'
          : hasTables
            ? 'Select a table.'
            : 'This database has no tables.'}
      </p>
    );
  return <Grid key={selected} table={selected} />;
}

export default function GridPane(props: Props) {
  const { client } = useConstructive(props.store);
  const { organizationId, databaseId } = props.pane.context;
  if (!connectedDatabase(client, organizationId, databaseId)) {
    if (!catalogEndpoint(client)) return <ConnectForm store={props.store} />;
    return (
      <p className="p-6 text-sm text-muted-foreground">
        {organizationId ? 'Select a database.' : 'Select an organization.'}
      </p>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetsRoot store={props.store}>
        <Connected {...props} />
      </SheetsRoot>
    </div>
  );
}
