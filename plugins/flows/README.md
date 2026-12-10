# @constructive-workspace/plugin-flows

Flow Catalog, Compute-backed flow editor, version history, and execution monitor for Flow Studio in Constructive Workspace (V2).

## What it registers

- **Panes:**
  - `flows.catalog` (`Flow Catalog`) — Lists available flows and opens them into editor panes.
  - `flows.editor` (`Compute Flow`, internal) — Wraps `GraphCanvas` with Compute flow metadata (`source`, `version`, `versions`, `runs`).
  - `flows.versions` (`Flow Versions`, internal) — Displays saved versions for the followed flow and restores prior snapshots.
  - `flows.executions` (`Compute Executions`, internal) — Lists Compute executions for the followed flow with status refresh and cancellation.
- **Commands (`flows.*`):**
  - `flows.catalog` — Refresh the flow catalog from the active `FlowAdapter`.
  - `flows.open` — Open a flow (or specific version) into a `flows.editor` process pane.
  - `flows.save` — Save the current flow graph as a new version.
  - `flows.restore` — Restore an earlier version into the editor.
  - `flows.run` / `flows.refresh` / `flows.cancel` — Start a Compute execution, poll its status, or request cancellation.

## Pluggable `FlowAdapter`

`plugin-flows` reads `store.services.flows` if the host supplies a custom `FlowAdapter` (for example, an in-memory adapter for offline demos or tests). When no custom service is provided, it defaults to `createComputeAdapter(constructiveOf(store))`, which talks to the authenticated Constructive `compute` GraphQL API through [`@constructive-workspace/plugin-constructive`](../constructive/README.md).

```ts
import type { FlowAdapter } from '@constructive-workspace/plugin-flows';

const store = createWorkspaceStore({
  extensions,
  services: { flows: myCustomAdapter satisfies FlowAdapter },
});
```

## Install

Requires `@constructive-workspace/plugin-flow-graph` and `@constructive-workspace/plugin-constructive` as peer plugins from the same revision:

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-constructive": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/constructive",
    "@constructive-workspace/plugin-flow-graph": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/flow-graph",
    "@constructive-workspace/plugin-flows": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/flows"
  }
}
```
