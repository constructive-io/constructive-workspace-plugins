# @constructive-workspace/plugin-constructive-3d

Standalone 3D scene viewport for Constructive Workspace (V2), built on `@constructive-3d/core`, `@constructive-3d/threejs`, and Three.js.

## What it registers

- **Pane:** `constructive-3d.scene` (`3D Scene`) — Compiles Constructive3D scene source stored in `pane.context.text` and renders it in an interactive Three.js viewport with orbit controls.
- **Command:** `constructive-3d.source [--id <pane>] --text <text>` — Replaces a `constructive-3d.scene` pane's source text as an undoable workspace command.

## Reusable viewport export

Other 3D plugins (such as [`@constructive-workspace/plugin-city-builder`](../city-builder/README.md)) can pass Constructive3D scene source text directly to `Viewport`, which compiles and renders it internally without duplicating Three.js setup (use `compile` from the package root when you only need compiled geometry or diagnostics):

```tsx
import { Viewport } from '@constructive-workspace/plugin-constructive-3d/viewport';
```

3D rendering is intentionally kept in its own plugin, separate from the flow-based programming plugins.

## Install

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-constructive-3d": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/constructive-3d"
  }
}
```
