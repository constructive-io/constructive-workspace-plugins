import { SheetsTablePicker } from '@constructive-io/sheets';
import { Button } from '@constructive-io/ui/button';
import { panesIn, type PaneProps } from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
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
  const filesOpen = useWorkspace((state) =>
    panesIn(state.content).some((node) => node.kind === 'storage.browser')
  );
  const connectOpen = useWorkspace((state) =>
    panesIn(state.content).some((node) => node.kind === 'sheets.connect')
  );
  const toggleSide = (kind: string) => () =>
    store.run('sheets.open-side', { kind, toggle: true });
  return (
    <div className="flex h-full items-center gap-2 border-b border-border px-3">
      <SheetsRoot store={store}>
        <Picker {...props} />
      </SheetsRoot>
      <span className="ml-auto truncate text-xs text-muted-foreground">
        {apis.find((api) => api.name === 'api')?.url ?? 'Not connected'}
      </span>
      {store.registry.panes.has('storage.browser') && (
        <Button
          size="sm"
          variant={filesOpen ? 'secondary' : 'ghost'}
          aria-pressed={filesOpen}
          onClick={toggleSide('storage.browser')}
        >
          Files
        </Button>
      )}
      <Button
        size="sm"
        variant={connectOpen ? 'secondary' : 'ghost'}
        aria-pressed={connectOpen}
        onClick={toggleSide('sheets.connect')}
      >
        Connection
      </Button>
    </div>
  );
}
