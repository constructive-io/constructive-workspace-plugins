# @constructive-workspace/plugin-notes

Minimal reference plugin for Constructive Workspace (V2): a free-text notes pane backed by JSON pane context.

## What it registers

- **Pane:** `notes.notes` (`Notes`) — Editable text area whose contents persist in `pane.context.text`.
- **Layout:** `notes.page` (`Notes`) — Opens a single `notes.notes` pane.

## Use as a template

`plugins/notes` is the smallest end-to-end example of a V2 workspace plugin:

- Pure-data `defineExtension(...)` default export (`"sideEffects": false`).
- `@constructive-workspace/core` and `react` declared in `peerDependencies`.
- Build-time discovery via `constructive.workspace.extension` in `package.json`.
- Styled with Constructive Blocks (`@constructive-io/ui`) and tested against a real `createWorkspaceStore` instance in Vitest.

Copy this directory when starting a new custom plugin.

## Install

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-notes": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/notes"
  }
}
```
