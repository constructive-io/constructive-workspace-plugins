# @constructive-workspace/plugin-inspector

Live workspace layout tree and focus inspector for Constructive Workspace (V2).

## What it registers

- **Pane:** `inspector.tree` (`Inspector`, `single: true`) — Displays the live `WorkspaceState` layout tree (`row`, `column`, `tabs`, `pane`), highlighting the currently focused and active panes as you split, tab, focus, or switch layouts.

## Public exports

- Default export: `defineExtension(...)` registering `inspector.tree`.
- `outline(state)` / `OutlineLine` — Pure helper that flattens a workspace layout tree into indented outline entries for display or testing.

## Install

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-inspector": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/inspector"
  }
}
```
