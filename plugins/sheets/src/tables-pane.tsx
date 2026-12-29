import { SheetsTablePicker } from '@constructive-io/sheets';
import { Button } from '@constructive-io/ui/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@constructive-io/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  popoverSurfaceClass,
} from '@constructive-io/ui/popover';
import { useCardStack, useStackCards } from '@constructive-io/ui/stack';
import {
  panesIn,
  type JsonObject,
  type PaneNode,
  type PaneProps,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
import { useConstructive } from '@constructive-workspace/plugin-constructive';
import { useQuery } from '@tanstack/react-query';
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';

import {
  catalogEndpoint,
  catalogSession,
  connectedDatabase,
  listDatabases,
  listOrganizations,
  type SwitcherOption,
} from './connection.ts';
import type { SheetsContext } from './index.ts';
import { SheetsRoot, sheetsQueries } from './sheets-root.tsx';
import { useTables } from './use-tables.ts';

type Props = PaneProps<SheetsContext>;

export const STORAGE_CARD_ID = 'storage.browser';
const STORAGE_CARD_WIDTH = 'min(960px, 85vw)';

type StorageDrawerCardProps = {
  store: WorkspaceStore;
  Visual: ComponentType<PaneProps<JsonObject>>;
  initialContext: JsonObject;
  databaseId?: string;
};

function StorageDrawerCard({
  store,
  Visual,
  initialContext,
  databaseId,
}: StorageDrawerCardProps) {
  const node = useMemo<PaneNode>(
    () => ({
      type: 'pane',
      id: STORAGE_CARD_ID,
      kind: 'storage.browser',
      context: databaseId ? { ...initialContext, databaseId } : initialContext,
    }),
    [initialContext, databaseId]
  );
  return (
    <Suspense
      fallback={
        <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
          Loading storage…
        </div>
      }
    >
      <Visual pane={node} store={store} focused />
    </Suspense>
  );
}

function Switcher({
  label,
  placeholder,
  options,
  selected,
  onSelect,
}: {
  label: string;
  placeholder: string;
  options: SwitcherOption[];
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const value =
    options.find((option) => option.id === selected)?.label ?? placeholder;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`${label}: ${value}`}
        title={value}
        disabled={!options.length}
        className="flex min-w-0 max-w-44 items-center gap-1.5 rounded px-2 py-1 text-[13px] text-foreground hover:bg-accent/50 disabled:text-muted-foreground"
      >
        <span className="truncate">{value}</span>
        <span aria-hidden="true" className="shrink-0 opacity-60">
          ⌄
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className={`${popoverSurfaceClass} w-auto min-w-64 max-w-80 p-0`}
      >
        <Command>
          <CommandInput
            aria-label={`Search ${label.toLowerCase()}s`}
            placeholder={`Search ${label.toLowerCase()}s…`}
          />
          <CommandList density="compact">
            <CommandEmpty className="py-4 text-center text-xs text-muted-foreground">
              No matches
            </CommandEmpty>
            {options.map(({ id, label }) => (
              <CommandItem
                key={id}
                value={id}
                keywords={[label]}
                className={
                  id === selected ? 'bg-muted/60 font-medium' : undefined
                }
                onSelect={() => {
                  setOpen(false);
                  onSelect(id);
                }}
              >
                <span className="truncate">{label}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function Picker({ pane, store }: Props) {
  const { tables, selected } = useTables(
    pane.context.table,
    !pane.context.organizationId
  );
  return (
    <SheetsTablePicker
      tables={tables}
      selected={selected}
      className="max-w-44 shrink"
      onSelect={(table) => store.run('sheets.open-table', { table })}
    />
  );
}

export default function TablesPane(props: Props) {
  const { store, pane } = props;
  const { client } = useConstructive(store);
  const { organizationId, databaseId } = pane.context;
  const active = connectedDatabase(client, organizationId, databaseId);
  const entry = catalogEndpoint(client);
  const session = catalogSession(client);
  const identity = [entry?.url, session?.userId, session?.api];
  const organizations = useQuery(
    {
      queryKey: ['sheets-organizations', ...identity],
      queryFn: ({ signal }) => listOrganizations(client, { signal }),
      enabled: Boolean(entry && session),
      retry: false,
    },
    sheetsQueries(store)
  );
  const databases = useQuery(
    {
      queryKey: ['sheets-databases', ...identity, organizationId],
      queryFn: ({ signal }) =>
        listDatabases(client, organizationId!, { signal }),
      enabled: Boolean(entry && session && organizationId),
      retry: false,
    },
    sheetsQueries(store)
  );
  const [connecting, setConnecting] = useState<string>();
  const [error, setError] = useState<{
    organizationId: string;
    message: string;
  }>();
  const stack = useCardStack();
  const cards = useStackCards();
  const filesOpen = cards.some((card) => card.id === STORAGE_CARD_ID);
  const connectOpen = useWorkspace((state) =>
    panesIn(state.content).some((node) => node.kind === 'sheets.connect')
  );
  const connectionKey = `${active?.url ?? ''}:${databaseId ?? ''}`;
  const previousConnection = useRef(connectionKey);
  useEffect(() => {
    if (previousConnection.current === connectionKey) return;
    previousConnection.current = connectionKey;
    if (stack.has(STORAGE_CARD_ID)) stack.dismiss(STORAGE_CARD_ID);
  }, [connectionKey, stack]);
  useEffect(
    () => () => {
      if (stack.has(STORAGE_CARD_ID)) stack.dismiss(STORAGE_CARD_ID);
    },
    [stack]
  );
  const toggleFiles = () => {
    if (stack.has(STORAGE_CARD_ID)) {
      stack.dismiss(STORAGE_CARD_ID);
      return;
    }
    const definition = store.registry.panes.get('storage.browser');
    if (!definition) return;
    stack.push({
      id: STORAGE_CARD_ID,
      title: definition.title,
      width: STORAGE_CARD_WIDTH,
      Component: StorageDrawerCard,
      props: {
        store,
        Visual: definition.Visual,
        initialContext: definition.initialContext ?? {},
        databaseId,
      },
    });
  };
  const toggleSide = (kind: string) => () =>
    store.run('sheets.open-side', { kind, toggle: true });
  const changeDatabase = async (id: string) => {
    if (!organizationId || (databaseId === id && active)) return;
    setConnecting(organizationId);
    setError(undefined);
    try {
      await store.run('sheets.select-database', { databaseId: id });
    } catch (cause) {
      setError({
        organizationId,
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setConnecting(undefined);
    }
  };
  return (
    <div className="flex h-full items-center gap-2 border-b border-border px-3">
      <Switcher
        label="Organization"
        placeholder={
          organizations.isLoading
            ? 'Loading orgs…'
            : organizations.isError
              ? 'Orgs unavailable'
              : organizations.data?.length
                ? 'Select org'
                : active
                  ? 'Direct connection'
                  : session
                    ? 'No organizations'
                    : 'Organization'
        }
        options={organizations.data ?? []}
        selected={organizationId}
        onSelect={(id) => {
          setError(undefined);
          store.run('sheets.select-organization', { organizationId: id });
        }}
      />
      <Switcher
        key={organizationId}
        label="Database"
        placeholder={
          connecting && connecting === organizationId
            ? 'Connecting…'
            : databases.isLoading
              ? 'Loading DBs…'
              : databases.isError
                ? 'DBs unavailable'
                : organizationId
                  ? databases.data?.length
                    ? 'Select database'
                    : 'No databases'
                  : active
                    ? String(active.metadata?.databaseId ?? 'Connected DB')
                    : 'Database'
        }
        options={
          connecting === organizationId && connecting
            ? []
            : (databases.data ?? [])
        }
        selected={databaseId}
        onSelect={(id) => void changeDatabase(id)}
      />
      {active ? (
        <SheetsRoot store={store}>
          <Picker {...props} />
        </SheetsRoot>
      ) : (
        <Switcher
          label="Table"
          placeholder="Table"
          options={[]}
          onSelect={() => {}}
        />
      )}
      {error?.organizationId === organizationId && error && (
        <span
          role="alert"
          title={error.message}
          className="min-w-0 truncate text-xs text-destructive"
        >
          {error.message}
        </span>
      )}
      <span
        title={active?.url}
        className="ml-auto hidden truncate text-xs text-muted-foreground md:block"
      >
        {active?.url ?? (entry ? '' : 'Not connected')}
      </span>
      {(active || filesOpen) && store.registry.panes.has('storage.browser') && (
        <Button
          size="sm"
          variant={filesOpen ? 'secondary' : 'ghost'}
          aria-pressed={filesOpen}
          onClick={toggleFiles}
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
