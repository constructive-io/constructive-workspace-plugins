import { isSystemTable } from '@constructive-io/data';
import {
  pickDefaultTable,
  useSheetsMeta,
  useShowSystemTables,
  visibleTables,
} from '@constructive-io/sheets';

export function useTables(preferred: string | undefined) {
  const meta = useSheetsMeta();
  const [showSystem] = useShowSystemTables();
  const all = (meta.data?._meta?.tables ?? []).flatMap((table) =>
    table?.name ? [{ name: table.name, system: isSystemTable(table) }] : []
  );
  const selected = pickDefaultTable(all, preferred);
  return {
    meta,
    selected,
    tables: visibleTables(all, showSystem, (table) => table.name === selected),
  };
}
