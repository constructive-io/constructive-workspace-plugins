import { SheetsTablePicker } from '@constructive-io/sheets';
import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import { useConstructive } from '@constructive-workspace/plugin-constructive';

import type { SheetsContext } from './index.ts';
import { SheetsRoot } from './sheets-root.tsx';
import { useTables } from './use-tables.ts';

type Props = PaneProps<SheetsContext>;

function Picker({ pane, store }: Props) {
  const { tables, selected } = useTables(pane.context.table);
  return (
    <SheetsTablePicker
      tables={tables}
      selected={selected}
      onSelect={(table) => store.run('sheets.open-table', { table })}
    />
  );
}

export default function TablesPane(props: Props) {
  const { store } = props;
  const { apis } = useConstructive(store);
  const open = (kind: string) => () => store.run('workspace.open', { kind });
  return (
    <div className="flex h-full items-center gap-2 px-3">
      <SheetsRoot store={store}>
        <Picker {...props} />
      </SheetsRoot>
      <span className="ml-auto truncate text-xs text-muted-foreground">
        {apis.find((api) => api.name === 'api')?.url ?? 'Not connected'}
      </span>
      {store.registry.panes.has('storage.browser') && (
        <Button size="sm" variant="ghost" onClick={open('storage.browser')}>
          Files
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={open('sheets.connect')}>
        Connection
      </Button>
    </div>
  );
}
