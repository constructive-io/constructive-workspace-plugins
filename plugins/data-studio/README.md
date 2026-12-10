# Data Studio

A Workspace V2 sample database browser. It needs no account or backend.

- `layout data.studio`: Tables, orders, record detail, schema, an editable sample SQL buffer, and a workspace command console. The SQL buffer does not execute queries.
- `layout data.compare`: compare paid and pending orders alongside customers.
- `tables`, `table orders --where status=paid`, `where status paid`, `unfilter`, `row orders 1002`, `describe orders`, `data.select orders`: list, navigate, filter and print sample rows. Use `--name` to open another copy of a table and `--side left|right|up|down` to place a new pane. Use `--target` to filter a specific pane.
- Click a record ID to inspect it, click a cell to filter by that value, and follow foreign keys from the record and schema panes. Filters live in pane context and support undo/redo and workspace snapshots.

The package default export is the extension. Add `@constructive-workspace/plugin-data-studio` to the host's extensions and include its source in the host's Tailwind scan.
