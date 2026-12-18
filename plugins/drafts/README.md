# Drafts

Selection-first Markdown writing, local version history, prose review and
agent suggestions as independent Constructive Workspace V2 panes.

## Try the first version

From this repository, run `pnpm install --frozen-lockfile` and `pnpm dev`.
Open `http://localhost:5173/drafts.html`. The example is a small app assembled
from the same core and chrome as the Workspace starter. It needs no key to
edit, paste another version, compare, restore, branch, clip or export text.

Select a passage to **Ask**, **Clip** or **Copy**. A checkpoint is made after a
typing pause, when switching documents, before pasting/restoring, and when
accepting a suggestion. **Checkpoint** (Cmd/Ctrl-S) marks a moment explicitly.
Versions are immutable snapshots; restoring appends rather than overwrites.
Branching creates a separate document with its source noted in the first version.
History and comparison pickers number versions in creation order. History shows
net word-count changes, not added/deleted word diffs. Select two versions in
either order to compare older → newer. In Write, Compare shares a vertically split
writing surface rather than squeezing in another column. Review stays comparison-first:
opening or branching a draft updates Compare without adding an editor; use Write to edit.
Opening a different draft resets the comparison to that draft. Branch remains available
above even a long history.

Workspace UIs delete through `drafts.remove` with `{ document: id }` so editor
and Compare bindings follow the surviving draft with old comparison choices
cleared. Deleting the final draft clears those bindings.

To use several passages as context, clip each one and check them under
**Include saved clips** in Writing partner. Checked clips stay included when
switching tabs, drafts or layouts; each draft keeps its own choices for the
current session. Pending Review decisions also survive tab/layout switches,
but reset if either compared text changes. These choices are not saved across
browser reloads. `drafts.includeClip` and `drafts.reviewState` are the internal
commands that update this transient session state.

## Compose in another app

```tsx
import chrome from '@constructive-workspace/chrome';
import { createWorkspaceStore } from '@constructive-workspace/core';
import drafts, { draftsAppChrome } from '@constructive-workspace/plugin-drafts';
import { createBrowserDrafts } from '@constructive-workspace/plugin-drafts/browser';
import inference from '@constructive-workspace/plugin-inference';
import { createBrowserInference } from '@constructive-workspace/plugin-inference/browser';

const draftsService = createBrowserDrafts('/__drafts');
const store = createWorkspaceStore({
  extensions: [chrome, inference, drafts, draftsAppChrome],
  frame: 'drafts.app',
  layout: 'drafts.write',
  services: {
    drafts: draftsService,
    inference: createBrowserInference('/__drafts-inference'),
  },
});
// Mount <Workspace store={store} /> inside the Blocks TooltipProvider and
// WorkspaceDrawerProvider, as in the demo. Dispose documents on app shutdown.
```

Install the plugin and its inference/Pi packages from this repository together.
Use one copy of React and `@constructive-workspace/core`; both are peer
dependencies. Tailwind must scan this plugin's `src` as well as the chrome and
Blocks distribution. The extension's default export is data only.

`draftsAppChrome` optionally supplies the app's quieter tab bar; omit it to
keep a host's existing chrome. Drafts panes opt into their own writing frame,
not a global replacement for another app's pane headers.

For live responsive writing, add `drafts-responsive` to the host `Workspace`
class and start with `drafts.write` at every width. Focus `drafts-editor` after
creating the store. The app chrome exposes a compact pane navigator below
960px, hiding sibling surfaces without rebuilding the layout or unmounting
editors. Growing the window restores the existing split layout. This preserves
unsent prompts, editor undo and review decisions while resizing.

Panes: `drafts.library`, `drafts.editor`, `drafts.agent`, `drafts.versions`,
`drafts.compare`, `drafts.clips`. Layouts: `drafts.write`, `drafts.review`,
`drafts.focus` (and `drafts.compact` / `drafts.compactReview` for narrow hosts).
Editor pane context may contain `documentId`; side panes follow
its process with `useFollowed`. Captured text ranges live in Workspace selection
state as UTF-16 offsets, selected text and a document fingerprint. Moving,
tabbing or following a pane does not introduce a second document store.

## Storage and backups

`createDraftsStore({ storage })` is an external-store contract (subscribe,
snapshot, document operations) independent of panes. The browser adapter uses
the versioned `constructive.drafts.v1` localStorage key. A host can provide a
structurally compatible service backed by another implementation later.

Working copies save on every edit; versions debounce after two seconds. Storage
quota/access failures are shown, not called saved. Invalid saved data is never
overwritten. If another tab changes the library, this tab stops writing and
asks you to export/reload instead of clobbering that tab. Library import copies
documents under fresh ids. Export/import backups include versions and clips.
Local browser storage is not cloud sync and can be cleared by the browser.

The browser adapter queues saves asynchronously under a Web Lock around the
whole read/compare/write operation, preventing overlapping tabs from both passing
the conflict check. `snapshot.saving` reports queued writes; `whenSaved()` waits
for them (check `snapshot.error` afterward). A pending save guards navigation.
Browsers without Web Locks can read existing data but cannot overwrite it and
show a temporary/unsaved state. Custom shared storage adapters must supply
`withWriteLock(write)` with equivalent exclusive-write semantics.

## Inference and proposals

Settings and login reuse `plugin-inference`'s existing API-key/subscription
surfaces. The optional `createDraftsNode({ authPath, authorize })` adapter
reuses `plugin-pi-chat`'s Pi harness and HTTP/SSE transport. It creates isolated,
ephemeral, tool-free proposal sessions and refreshes the existing inference
model scope for each run. No Desktop/V1 APIs or filesystem-editing tools are
used. The host must mount `inference()` and `proposal()` behind its own request
authorization, and call `close()` on shutdown. The demo binds this companion
to same-origin loopback requests only. Never expose that local credential
service as a shared unauthenticated backend.

Credentials stay in the inference service's credential store, never document
storage, pane JSON or command arguments. By default the local demo stores them
under `~/.config/constructive-workspace/drafts/auth.json` (override
`DRAFTS_AUTH_PATH`). Static production builds intentionally have no credential
backend; use the local app or supply an authenticated per-user host.

Nothing is sent until **Request suggestion**. The request includes the document
for context, the target range and explicitly included clips. Responses are
reviewable text, not mutations. Accept changes only that captured range and
creates a version. If any text changed in the meantime, acceptance is blocked;
reselect and retry. Stop/unmount aborts the turn. Errors leave the draft intact.
The current session transport limits an agent request to ~31KB; longer drafts
remain editable and comparable but require splitting for agent work.

## Review components

Drafts imports `@constructive-workspace/text-review` from the sibling
[`packages/text-review`](../../packages/text-review) package. It owns `diff` and
composes Blocks primitives without putting domain-specific dependencies in the
shared Blocks UI library. Other applications can consume it without Drafts.
Hosts must scan that package's `src` directory in their Tailwind stylesheet.

Checks: `pnpm typecheck && pnpm test && pnpm build` from the repository root.
