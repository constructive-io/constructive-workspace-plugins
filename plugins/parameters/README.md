# @constructive-workspace/plugin-parameters

Process-following parameter inspector for Flow Studio in Constructive Workspace (V2).

## What it registers

- **Pane:** `parameters.inspector` (`Parameters`, `targetable: false`) — Inspects and edits the selected node in whichever flow process (`graph.canvas` or `flows.editor`) it follows.

## How it works

The inspector uses `useFollowed` from `@constructive-workspace/core/react` together with `FollowBar` from `@constructive-workspace/plugin-flow-graph`:

- **Follow active (`follow: 'active'`):** clicking any flow graph switches the inspector to that flow's selected node.
- **Pin to a flow (`follow: { pane: '<id>' }`):** locks the inspector to one flow process while you navigate or compare another.

Controls are rendered as a minimal-border form using Constructive Blocks (`@constructive-io/ui`): metadata-driven sliders with exact numeric inputs, choice selectors, boolean switches, text/JSON fields, wire disconnect actions, and subnet input promotion. Every edit dispatches undoable `graph.*` commands against the followed flow process.

## Install

Requires `@constructive-workspace/plugin-flow-graph` as a peer plugin from the same revision:

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-flow-graph": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/flow-graph",
    "@constructive-workspace/plugin-parameters": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/parameters"
  }
}
```
