# Sheets

Connect any Constructive database and edit its tables in a spreadsheet.

| Name                | What                                                              |
| ------------------- | ----------------------------------------------------------------- |
| `sheets.connect`    | Pane and command: give an endpoint, then sign in or paste a token |
| `sheets.tables`     | Pane: compact table switcher                                      |
| `sheets.grid`       | Pane: `<Sheets />` for the open table                             |
| `sheets.open-table` | Command: open a table in the Sheets panes                         |
| `sheets.workspace`  | Layout: the table bar over the grid                               |

The other addresses (`api`, `auth`, `storage`) are the ones the endpoint reports
in `_meta.apis`, or its published `Api.serviceUrl`s. No host name is ever built
from another.

Opening a record shows it, its linked records and its files in a workspace
drawer; **Edit record** opens the grid's own record form.

## Use

Add the package and `@constructive-workspace/chrome`, start the store with
`layout: 'sheets.workspace'`, wrap the workspace in `WorkspaceDrawerProvider`,
mount `PortalRoot` from `@constructive-io/ui/portal`, and import the styles:

```css
@import '@constructive-io/ui/globals.css';
@import '@constructive-io/sheets/styles.css';
```

Add `@constructive-workspace/plugin-storage` to get a **Files** button.
