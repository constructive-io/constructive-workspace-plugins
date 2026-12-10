export const names = ['customers', 'products', 'orders'] as const;
export type TableName = (typeof names)[number];
type Value = string | number;
type Column = { key: string; references?: TableName };
type Row = Record<string, Value> & { id: number };
type Table = { columns: Column[]; rows: Row[] };

function makeTable(columns: Column[], data: [number, ...Value[]][]): Table {
  return {
    columns,
    rows: data.map(([id, ...values]) => ({
      ...Object.fromEntries(
        columns.slice(1).map(({ key }, index) => [key, values[index]!])
      ),
      id,
    })),
  };
}

const fields = (...keys: string[]) => keys.map((key) => ({ key }));

export const tables: Record<TableName, Table> = {
  customers: makeTable(fields('id', 'name', 'plan', 'city'), [
    [1, 'Ada Mills', 'team', 'Austin'],
    [2, 'Ben Ortiz', 'free', 'Denver'],
    [3, 'Cleo Park', 'team', 'Austin'],
    [4, 'Dev Rao', 'scale', 'Boston'],
  ]),
  products: makeTable(fields('id', 'name', 'price'), [
    [10, 'Starter kit', 49],
    [11, 'Sensor', 19],
    [12, 'Hub', 129],
  ]),
  orders: makeTable(
    [
      { key: 'id' },
      { key: 'customer_id', references: 'customers' },
      { key: 'product_id', references: 'products' },
      ...fields('status', 'total'),
    ],
    [
      [1001, 1, 10, 'paid', 49],
      [1002, 1, 12, 'paid', 129],
      [1003, 2, 11, 'pending', 38],
      [1004, 3, 12, 'refunded', 129],
      [1005, 4, 10, 'pending', 98],
      [1006, 4, 11, 'paid', 57],
    ]
  ),
};

export type TableContext = {
  table?: TableName;
  filters?: Record<string, string>;
};
export type RecordContext = { table?: TableName; record?: string };
export type SqlContext = { text?: string };

export function tableOf(name: unknown) {
  return names.includes(name as TableName)
    ? tables[name as TableName]
    : undefined;
}

export function rowsOf(table: Table, filters: Record<string, string> = {}) {
  return table.rows.filter((row) =>
    Object.entries(filters).every(([key, value]) => String(row[key]) === value)
  );
}

export function recordOf(table: TableName, id: string) {
  return tableOf(table)?.rows.find((row) => String(row.id) === id);
}

export function asText(table: Table, filters?: Record<string, string>) {
  const keys = table.columns.map(({ key }) => key);
  const lines = [
    keys,
    ...rowsOf(table, filters).map((row) => keys.map((key) => String(row[key]))),
  ];
  const widths = keys.map((_, index) =>
    Math.max(...lines.map((cells) => cells[index]!.length))
  );
  return lines
    .map((cells) =>
      cells
        .map((cell, index) => cell.padEnd(widths[index]!))
        .join('  ')
        .trimEnd()
    )
    .join('\n');
}

export const sampleSql = `CREATE TABLE app.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  total numeric(12, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app.orders ENABLE ROW LEVEL SECURITY;`;
