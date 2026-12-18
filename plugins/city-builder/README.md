# @constructive-workspace/plugin-city-builder

Procedural city generator for Constructive Workspace (V2) demonstrating multi-process workspaces, process-following parameter forms, and live 3D rendering via [`@constructive-workspace/plugin-constructive-3d`](../constructive-3d/README.md).

## Try it

Run `pnpm dev` from the repository root and enter `layout city.builder` in the workspace command line. The layout opens two independent city processes (`midtown` and `harbor`) beside a parameter form and a 3D viewport.

## What it registers

- **Panes:**
  - `city.plan` (`City Plan`) — Targetable process pane rendering a 2D procedural street and lot plan derived from `CitySpec` JSON context.
  - `city.parameters` (`City Parameters`, `targetable: false`) — Low-border parameter form for blocks, block size, street width, lots per side, max floors, sprawl, coverage, parks, and seed.
  - `city.view` (`City View`, `targetable: false`) — Live Constructive3D viewport compiling the followed city process into 3D massing.
- **Layout:** `city.builder` (`City Builder`) — Opens `midtown` and `harbor` plans alongside `city.parameters` and `city.view`.
- **Commands:**
  - `city.set [--id <pane>] [--blocks N] [--maxFloors N] ...` — Update city parameters (undoable).
  - `city.reset [--id <pane>]` — Reset a city process to default parameters (undoable).
  - `city.report [--id <pane>]` — Print building count, park lots, maximum floor count, floor area, and site dimensions.

Click either plan to make it active, or pin `city.parameters` / `city.view` to a specific city process to compare designs side by side.

## Install

Requires `@constructive-workspace/plugin-constructive-3d` as a peer plugin from the same revision:

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-constructive-3d": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/constructive-3d",
    "@constructive-workspace/plugin-city-builder": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/city-builder"
  }
}
```
