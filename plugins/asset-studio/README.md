# Digital Asset Studio

Run `pnpm dev` and choose **Digital Asset Studio**, or enter
`layout assets.studio` in the workspace command line.

The Asset Library sits beside two independent Building Studio floor plans.
Its Media Drawer, Content Drawer, and Files & Buckets card all show files
from the selected bucket. Drag a file onto Asset Properties to attach it to
the process shown there. To attach without dragging, focus a floor plan and
use the **Attach** (+) button next to a file. That action uses the workspace
target; dropping onto Asset Properties uses the inspector's own follower.

- **Follow active:** selecting a plan switches the inspector to its process ID.
- **Pin to tower-a / tower-b:** the inspector stays on that building even if
  you focus the other plan. Dragging onto it still attaches to the pinned PID.
- References are saved in each building's workspace context and can be undone.
  Editing or resetting geometry does not clear attachments.

The layout starts with sample references; no account or files are needed.
For live files, register a GraphQL API named `storage` in **Constructive
setup**, sign in through its auth API if required, and use **Use storage**
with the database UUID. The library lists visible buckets and uploaded or
processed files through the named API. An attachment stores the database,
bucket, file ID and key, not the file bytes or a signed URL. The library
does not provision buckets, upload bytes, or modify backend files.

The registered panes are `assets.library` and `assets.inspector`. The
shared `DrawerCard` is exported from
`@constructive-workspace/plugin-asset-studio/drawer-card`.
