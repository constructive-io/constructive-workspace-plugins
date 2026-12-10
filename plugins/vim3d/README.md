# @constructive-workspace/plugin-vim3d

Standalone 3D scene viewport for Constructive Workspace (V2), built on `@vim3d/core`, `@vim3d/threejs`, and Three.js.

## What it registers

- **Pane:** `vim3d.scene` (`3D Scene`) — Compiles Vim3D scene source stored in `pane.context.text` and renders it in an interactive Three.js viewport with orbit controls.
- **Command:** `vim3d.source [--id <pane>] <text>` — Replaces a `vim3d.scene` pane's source text as an undoable workspace command.

## Reusable viewport export

Other 3D plugins (such as [`@constructive-workspace/plugin-city-builder`](../city-builder/README.md)) can pass Vim3D scene source text directly to `Viewport`, which compiles and renders it internally without duplicating Three.js setup (use `compile` from the package root when you only need compiled geometry or diagnostics):

```tsx
import { Viewport } from '@constructive-workspace/plugin-vim3d/viewport';
```

3D rendering is intentionally kept in its own plugin, separate from the flow-based programming plugins.

## Install

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-vim3d": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/vim3d"
  }
}
```
