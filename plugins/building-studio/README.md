# Building Studio

Run `pnpm dev` from the repository root or choose `layout building.studio`
in the demo command line. The layout opens two independent building processes,
`tower-a` and `tower-b`.

| Pane                  | What it shows                                                       |
| --------------------- | ------------------------------------------------------------------- |
| `building.plan`       | A process's own floor plan, with dimensions and glazing.            |
| `building.parameters` | Edits the followed process's footprint, storeys, glazing, and roof. |
| `building.massing`    | Isometric massing of the followed process, with four view angles.   |
| `building.schedule`   | Height, gross floor area, and a quantity take-off by IFC class.     |

Click either plan to make it active. The other three panes can **Follow active**
or independently pin to a named Floor Plan process. For example, pin Parameters
to `tower-a` and focus `tower-b` to edit one building while inspecting the other.
If a pinned process closes, the workspace returns the follower to active mode.

```text
building.set --id tower-a --plan rectangle --floors 8 --roof hip
building.report --id tower-a
building.reset --id tower-a
```

Without an ID these commands use the active process, or the leader of a focused
follower. Each edit is an undoable workspace command. A Floor Plan stores only
its building parameters as JSON context; the drawing, massing, and schedule
derive their geometry and quantities from that context.
