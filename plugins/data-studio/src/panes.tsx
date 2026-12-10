import { durations, easings } from '@constructive-io/ui';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import {
  Table as Grid,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@constructive-io/ui/table';
import { Textarea } from '@constructive-io/ui/textarea';
import {
  CommandLineError,
  complete,
  runLine,
  type PaneProps,
} from '@constructive-workspace/core';
import { motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';

import * as commands from './commands.ts';
import {
  names,
  recordOf,
  rowsOf,
  sampleSql,
  tableOf,
  tables,
  type RecordContext,
  type SqlContext,
  type TableContext,
} from './model.ts';

function Heading({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <h3 className="mt-1 truncate text-lg font-semibold tracking-tight">
        {children}
      </h3>
    </div>
  );
}

function Detail({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: durations.fast, ease: easings.easeOut }}
      className="space-y-3 p-4"
    >
      {children}
    </motion.div>
  );
}

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="p-4 text-sm text-muted-foreground">{children}</p>
);

export function Tables({ store, pane }: PaneProps) {
  return (
    <div className="space-y-3 p-3">
      <Heading label="Sample database">Browse tables</Heading>
      <ul className="space-y-1" aria-label="Tables">
        {names.map((name) => (
          <li
            key={name}
            className="flex items-center gap-1 rounded-md hover:bg-muted/60"
          >
            <Button
              variant="ghost"
              className="min-w-0 flex-1 justify-start font-medium"
              onClick={() => store.run(commands.table, { table: name })}
            >
              {name}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Describe ${name}`}
              onClick={() =>
                store.run(commands.describe, { table: name, from: pane.id })
              }
            >
              Schema
            </Button>
          </li>
        ))}
      </ul>
      <p className="px-2 text-xs text-muted-foreground">
        Sample data · No connection required
      </p>
    </div>
  );
}

export function Table({ pane, store }: PaneProps<TableContext>) {
  const { table, filters } = pane.context;
  if (!table || !tableOf(table))
    return (
      <Hint>
        Choose a table from Tables or run <code>table orders</code>.
      </Hint>
    );
  const { columns } = tables[table];
  const rows = rowsOf(tables[table], filters);
  const applied = Object.entries(filters ?? {});
  return (
    <div className="min-w-0 space-y-2 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Heading label="Table data">{table}</Heading>
        <Badge variant="secondary">
          {rows.length} {rows.length === 1 ? 'row' : 'rows'}
        </Badge>
      </div>
      {applied.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {applied.map(([key, value]) => (
            <Badge key={key} variant="outline">
              {key}: {value}
            </Badge>
          ))}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => store.run(commands.unfilter, { target: pane.id })}
          >
            Clear filters
          </Button>
        </div>
      )}
      <Grid aria-label={table} className="text-xs">
        <TableHeader>
          <TableRow>
            {columns.map(({ key }) => (
              <TableHead key={key} className="font-mono">
                {key}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.id}
              className="cursor-pointer"
              onClick={() =>
                store.run(commands.row, { table, id: row.id, from: pane.id })
              }
            >
              {columns.map(({ key }) => (
                <TableCell key={key} className="p-0">
                  {key === 'id' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Open ${table} record ${row.id}`}
                      className="font-mono text-foreground underline decoration-muted-foreground underline-offset-4"
                      onClick={(event) => {
                        event.stopPropagation();
                        store.run(commands.row, {
                          table,
                          id: row.id,
                          from: pane.id,
                        });
                      }}
                    >
                      {row.id}
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs font-normal"
                      title={`Filter by ${key}: ${row[key]}`}
                      aria-label={`Filter by ${key}: ${row[key]}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        store.run(commands.where, {
                          target: pane.id,
                          column: key,
                          value: String(row[key]),
                        });
                      }}
                    >
                      {row[key]}
                    </Button>
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Grid>
      {rows.length === 0 && <Hint>No rows match these filters.</Hint>}
    </div>
  );
}

export function RecordPane({ pane, store }: PaneProps<RecordContext>) {
  const { table, record } = pane.context;
  const row = table && record ? recordOf(table, record) : undefined;
  if (!table || !row) return <Hint>Choose a row to inspect its fields.</Hint>;
  return (
    <Detail key={`${table}/${record}`}>
      <Heading label="Record">
        {table} / {record}
      </Heading>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-x-3 gap-y-1.5 rounded-md bg-muted/50 px-3 py-2 text-xs">
        {tables[table].columns.map(({ key, references }) => (
          <div key={key} className="contents">
            <dt className="font-mono text-muted-foreground">{key}</dt>
            <dd>
              {references ? (
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto p-0 text-xs"
                  onClick={() =>
                    store.run(commands.row, {
                      table: references,
                      id: Number(row[key]),
                      from: pane.id,
                    })
                  }
                >
                  {references} / {row[key]} ↗
                </Button>
              ) : (
                row[key]
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Detail>
  );
}

export function Schema({ pane, store }: PaneProps<TableContext>) {
  const table = tableOf(pane.context.table);
  if (!table) return <Hint>Choose Schema beside any table.</Hint>;
  return (
    <Detail key={pane.context.table}>
      <Heading label="Columns">{pane.context.table}</Heading>
      <ul className="divide-y divide-border/60 text-xs">
        {table.columns.map(({ key, references }) => (
          <li
            key={key}
            className="flex min-h-7 items-center justify-between gap-2"
          >
            <code>{key}</code>
            {references && (
              <Button
                size="sm"
                variant="link"
                className="h-auto p-0 text-xs"
                onClick={() =>
                  store.run(commands.describe, {
                    table: references,
                    from: pane.id,
                  })
                }
              >
                {references} ↗
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Detail>
  );
}

export function Sql({ pane, store }: PaneProps<SqlContext>) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <Heading label="Editable sample · Not executed">schema.sql</Heading>
      <Textarea
        aria-label="Schema SQL"
        spellCheck={false}
        value={pane.context.text ?? sampleSql}
        className="min-h-0 flex-1 resize-none bg-muted/45 p-3 font-mono text-xs"
        onChange={(event) =>
          store.run(commands.editSql, { id: pane.id, text: event.target.value })
        }
      />
    </div>
  );
}

export function consoleErrorOutput(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return error instanceof CommandLineError && error.output
    ? `${error.output}\n${message}`
    : message;
}

export function Console({ store }: PaneProps) {
  const [line, setLine] = useState('');
  const [output, setOutput] = useState('');
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <pre
        aria-live="polite"
        className="min-h-0 flex-1 overflow-auto whitespace-pre rounded-md bg-muted/50 p-2 font-mono text-xs"
      >
        {output || 'Try data.show orders or help data.table.'}
      </pre>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!line.trim()) return;
          setLine('');
          setOutput(`> ${line}`);
          void runLine(store, line).then(
            (result) => setOutput(`> ${line}\n${result}`),
            (error: unknown) =>
              setOutput(`> ${line}\n${consoleErrorOutput(error)}`)
          );
        }}
      >
        <Input
          aria-label="Data Console command"
          value={line}
          placeholder="Run a workspace command…"
          className="font-mono text-xs"
          onChange={(event) => setLine(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Tab' || event.shiftKey || !line) return;
            const { from, items } = complete(store, line);
            if (!items.length) return;
            event.preventDefault();
            if (items.length === 1)
              setLine(line.slice(0, from) + items[0]!.value + ' ');
            else setOutput(items.map(({ value }) => value).join('  '));
          }}
        />
      </form>
    </div>
  );
}
