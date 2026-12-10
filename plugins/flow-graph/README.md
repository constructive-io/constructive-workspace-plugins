# @constructive-workspace/plugin-flow-graph

Visual flow-based programming canvas, graph data model, scoped local evaluator, and undoable graph commands for Constructive Workspace (V2).

## What it registers

- **Pane:** `graph.canvas` (`Flow Graph`) — Interactive node-and-wire canvas with typed edge-mounted handles, curved wires, node dragging, nested subnets (`graph:subnet`), and live local preview results.
- **Commands (`graph.*`):**
  - `graph.add` / `graph.remove` / `graph.move` — Add, delete, and reposition steps in the current scope.
  - `graph.connect` / `graph.disconnect` — Wire and unwire typed step outputs and inputs.
  - `graph.set` — Update step properties as undoable workspace edits.
  - `graph.scope` — Enter or exit nested subnet scopes (`graph:subnet`).
  - `graph.promote` — Promote subnet inputs to the enclosing group interface.
  - `graph.run` / `graph.clear` — Evaluate the whole graph locally (node previews on the canvas evaluate in the current scope) and clear non-live run entries.

## How it works

Each `graph.canvas` pane acts as an independent workspace process whose state lives in JSON pane context (`FlowContext`):

- `graph` — `{ name, nodes, edges }`, where each `Step` holds typed `props`, layout `meta`, and optional nested `nodes`/`edges` for subnets.
- `scope` — Path of nested group names currently being edited.
- `runs` — Recorded local preview runs and Constructive Compute execution summaries.

Because all edits run through workspace commands and store plain JSON in pane context, undo/redo works automatically and follower panes ([`plugin-parameters`](../parameters/README.md) and [`plugin-run-log`](../run-log/README.md)) can track either the active flow or a pinned flow process via `FollowBar`.

## Public exports

In addition to the default `defineExtension(...)` export, the package exports `GraphCanvas`, `FollowBar`, `graphCommands`, `flowPane`, `flowPanes`, `isFlow`, and the graph model helpers (`Graph`, `Step`, `Wire`, `Property`, `FlowContext`, `Scope`, `Run`, `evaluate`, `stepLayout`).

## Install

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-flow-graph": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/flow-graph"
  }
}
```

Pair with [`plugin-parameters`](../parameters/README.md), [`plugin-run-log`](../run-log/README.md), and [`plugin-flows`](../flows/README.md) for the full Flow Studio workspace. See [`PARITY.md`](PARITY.md) for ongoing Flow Studio parity status.
