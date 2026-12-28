import { isSystemTable } from '@constructive-io/data';
import { pickDefaultTable, useSheetsMeta } from '@constructive-io/sheets';

export function useTables(
  preferred: string | undefined,
  selectDefault: boolean
) {
  const meta = useSheetsMeta();
  const tables = (meta.data?._meta?.tables ?? []).flatMap((table) =>
    table?.name ? [{ name: table.name, system: isSystemTable(table) }] : []
  );
  const selected = selectDefault
    ? pickDefaultTable(tables, preferred)
    : (tables.find((table) => table.name === preferred)?.name ?? '');
  return {
    meta,
    selected,
    hasTables: Boolean(tables.length),
    tables,
  };
}
