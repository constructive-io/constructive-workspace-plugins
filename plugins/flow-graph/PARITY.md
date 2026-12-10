# Flow Studio parity

Compared against V1 `plugin-flow-graph` / `plugin-flows` and the Constructive DB Fun Desktop graph editor. V2 keeps its registered panes and process-scoped commands.

| Feature | V2 status after slice 1 |
| --- | --- |
| Node appearance, headers, rows, handles, and edges | **Present.** Compact name/type headers, labeled input rows, typed edge-mounted handles, curved wires, and a separate preview strip. Imported types without a known signature use property or wire information where available. |
| Wiring and node dragging | **Present.** Click output then input, or drag output to input. Moving a node by its header saves its position. Disconnect through Parameters. |
| Parameters and inline values | **Partial.** The inspector uses sections, metadata-driven sliders and choices, and generic fields. The canvas shows input names and preview results, but not editable fields. |
| Nested subnets and Make type | **Partial.** V2 has nested groups, scoped evaluation, and input promotion. Wrapping nodes into subnets, demotion, reusable types, and inlining are not implemented. |
| Full catalog and palette | **Partial.** Built-ins and Group appear in Add step. The definition-backed catalog, search/quick insert, and palette drag-in are not implemented. |
| Undo and versioning | **Partial.** Workspace undo and manual Compute drafts/versions exist. V1 autosave is not implemented. |
| Evaluation and execution | **Partial.** Scoped local preview on nodes, run log, and Compute execution details with refresh and cancel. No per-node Compute execution overlay. |
| Navigation and editor shortcuts | **Partial.** Scroll and reveal newly added nodes. Fun Desktop pan/zoom, multi-select, box selection, copy/paste, duplicate, layout, and their shortcuts are not implemented. |
| Minimap and context menus | **Not verified in the references.** Neither is implemented in V2. |

Slice 2 covers reusable subnets and the definition-backed catalog. Slice 3 covers Compute autosave and remaining Fun Desktop canvas interactions. 3D and workspace drawers are separate work.
