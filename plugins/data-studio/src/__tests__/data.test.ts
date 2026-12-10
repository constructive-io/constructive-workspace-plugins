import {
  createWorkspaceStore,
  findPane,
  panesIn,
  runLine,
} from '@constructive-workspace/core';
import { describe, expect, it } from 'vitest';

import data from '../index.ts';
import { consoleErrorOutput } from '../panes.tsx';

describe('Data Studio', () => {
  it('filters the most recently focused table from the console, unless given a target', async () => {
    const store = studio();
    await runLine(store, 'layout data.compare');
    await runLine(store, 'open data.console');
    const consoleId = panesIn(store.getState().content).find(
      ({ kind }) => kind === 'data.console'
    )!.id;
    for (const id of ['paid', 'pending', consoleId])
      store.run('workspace.focus', { id });
    await runLine(store, 'where status refunded');
    expect(findPane(store.getState(), 'pending')?.context.filters).toEqual({
      status: 'refunded',
    });
    await runLine(store, 'unfilter');
    expect(findPane(store.getState(), 'pending')?.context.filters).toEqual({});
    expect(findPane(store.getState(), 'paid')?.context.filters).toEqual({
      status: 'paid',
    });
    await expect(runLine(store, 'unfilter --target missing')).rejects.toThrow(
      'Select a pane showing a table first.'
    );
  });

  const studio = () =>
    createWorkspaceStore({ extensions: [data], layout: 'data.studio' });

  it('shows results from earlier commands before a script error', async () => {
    const output = await runLine(studio(), 'tables; nope').catch(
      consoleErrorOutput
    );
    expect(output).toBe(
      'customers\nproducts\norders\nThere is no command "nope".'
    );
  });

  it('skips a more recently focused blank table when filtering from the console', async () => {
    const store = studio();
    await runLine(store, 'open data.table');
    expect(findPane(store.getState(), store.getState().active!)?.kind).toBe(
      'data.table'
    );
    expect(
      findPane(store.getState(), store.getState().active!)?.context.table
    ).toBeUndefined();
    store.run('workspace.focus', { id: 'data-console' });
    await runLine(store, 'where status refunded');
    expect(findPane(store.getState(), 'orders')?.context.filters).toEqual({
      status: 'refunded',
    });
  });

  it('opens both layouts and displays sample SQL and console alongside the reference panes', async () => {
    const store = studio();
    expect(panesIn(store.getState().content).map(({ kind }) => kind)).toEqual([
      'data.tables',
      'data.table',
      'data.record',
      'data.console',
      'data.schema',
      'data.sql',
    ]);
    await runLine(store, 'layout data.compare');
    expect(findPane(store.getState(), 'paid')?.context).toEqual({
      table: 'orders',
      filters: { status: 'paid' },
    });
    expect(findPane(store.getState(), 'pending')?.context).toEqual({
      table: 'orders',
      filters: { status: 'pending' },
    });
  });

  it('keeps filters in undoable, serializable pane context', async () => {
    const store = studio();
    await runLine(store, 'where status paid --target orders');
    const state = JSON.parse(JSON.stringify(store.getState()));
    const restored = createWorkspaceStore({ extensions: [data], state });
    expect(findPane(restored.getState(), 'orders')?.context.filters).toEqual({
      status: 'paid',
    });
    await runLine(store, 'unfilter --target orders');
    expect(findPane(store.getState(), 'orders')?.context.filters).toEqual({});
    store.undo();
    expect(findPane(store.getState(), 'orders')?.context.filters).toEqual({
      status: 'paid',
    });
    await expect(
      runLine(store, 'where unknown value --target orders')
    ).rejects.toThrow('has no column');
  });

  it('reuses unnamed tables and responds to named splits and relationship navigation', async () => {
    const store = studio();
    await runLine(store, 'table orders');
    expect(
      panesIn(store.getState().content).filter(
        ({ kind }) => kind === 'data.table'
      )
    ).toHaveLength(1);
    await runLine(
      store,
      'table orders --where status=paid --name paid --side left'
    );
    expect(findPane(store.getState(), 'paid')?.context.filters).toEqual({
      status: 'paid',
    });
    await runLine(store, 'row customers 1');
    await runLine(store, 'describe products');
    expect(findPane(store.getState(), 'record')?.context).toEqual({
      table: 'customers',
      record: '1',
    });
    expect(findPane(store.getState(), 'schema')?.context).toEqual({
      table: 'products',
    });
    expect(
      panesIn(store.getState().content).filter(
        ({ kind }) => kind === 'data.record'
      )
    ).toHaveLength(1);
  });

  it('prints table names and filtered rows as text', async () => {
    const store = studio();
    expect(await runLine(store, 'tables')).toBe('customers\nproducts\norders');
    const output = await runLine(store, 'show orders --where status=pending');
    expect(output).toContain('1003');
    expect(output).not.toContain('1002');
    expect(output.split('\n').slice(0, 2)).toEqual([
      'id    customer_id  product_id  status   total',
      '1003  2            11          pending  38',
    ]);
  });

  it('leaves workspace select available by its short name', async () => {
    const store = studio();
    await runLine(store, 'select orders 1002');
    expect(store.getState().selection.orders).toEqual(['1002']);
  });
});
