# @constructive-workspace/plugin-run-log

Process-following run and execution log for Flow Studio in Constructive Workspace (V2).

## What it registers

- **Pane:** `run-log.log` (`Run Log`, `targetable: false`) — Displays local preview runs and Constructive Compute execution records for the followed flow process (`graph.canvas` or `flows.editor`).

## How it works

`run-log.log` reads `runs` from its followed flow pane's JSON context via `useFollowed`:

- **Follow active** or **pin** to a specific flow process (in the demo `demo.flows` layout, Run Log starts pinned to `revenue-flow` so you can watch its outputs while editing `order-flow`).
- Shows run status badges, final outputs, and intermediate step values (`run.values`); use `flows.executions` in [`plugin-flows`](../flows/README.md) to inspect per-step Compute execution states.
- Provides a **Clear** action (`graph.clear`) that removes finished runs while preserving in-flight Compute executions.

## Install

Requires `@constructive-workspace/plugin-flow-graph` as a peer plugin from the same revision:

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-flow-graph": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/flow-graph",
    "@constructive-workspace/plugin-run-log": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/run-log"
  }
}
```
