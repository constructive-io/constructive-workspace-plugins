# Constructive Workspace Plugins

Open-source panes, studios, and integrations for the **Constructive Workspace (V2)** platform.

The workspace shell itself — the state store, layout tree, extension contract, default chrome, Progressive Card Stack, and Vite discovery plugin — lives in [`constructive-workspace-starter`](https://github.com/constructive-io/constructive-workspace-starter). This repository provides composable plugins built on that contract: visual flow-based programming, live parameter inspectors, execution logs, Constructive3D viewports, procedural design studios, digital asset drawers, and Constructive GraphQL/auth integration.

## Quick start

```sh
pnpm install
pnpm dev
```

Requires **Node.js 22.18+** and **pnpm 10**.

**Try Drafts:** open `http://localhost:5173/drafts.html` after `pnpm dev` for
the selection-first Markdown editor. Local drafts, versions, comparisons and
clips work without a key; Settings connects the existing inference service for
reviewable agent proposals. See the [Drafts guide](plugins/drafts/README.md).
Workspace hosts use `drafts.remove` to delete a draft and retarget its panes.

[`@constructive-workspace/text-review`](packages/text-review) is a separate
component package built on Blocks primitives. It owns the domain-specific
`diff` dependency; the shared Blocks UI library does not depend on it.

`pnpm dev` launches the demo workspace host (`apps/demo`) with all available plugins loaded, opening **Flow Studio** by default. Open the command palette (`Ctrl/Cmd+K`) or terminal drawer (`Ctrl/Cmd+J`) and run any layout command to explore the other workspaces:

- `layout demo.pi-chat` — **Pi Harness Chat** (session list and streaming chat; runs live on loopback with `DEEPSEEK_API_KEY`, otherwise uses a deterministic demo)
- `layout demo.flows` — **Flow Studio** (two independent flow graphs, active Parameters inspector, Flow Catalog, and a pinned Run Log)
- `layout building.studio` — **Building Studio** (two building floor plans with process-following parameters, isometric massing, and IFC schedule)
- `layout city.builder` — **City Builder** (two procedural city plans with live parameters and a Constructive3D viewport)
- `layout assets.studio` — **Digital Asset Studio** (Asset Library drawers alongside Building Studio plans and an Asset Properties follower)
- `layout data.studio` or `layout data.compare` — **Data Studio** (browse sample tables, inspect rows and schema, and compare filtered views)
- `layout storage.browser` — **Storage** (browse and provision buckets, upload files, and copy file references; an offline fixture runs when no Storage API is configured)
- `layout sheets.workspace` — **Sheets** (connect a Constructive database and edit its tables in a spreadsheet)
- `layout demo.overview` — **Overview** (Notes, live layout-tree Inspector, Constructive APIs, and Account sign-in)

## Plugin catalog

Every directory under `plugins/` is a standalone package that default-exports one `defineExtension(...)` definition.

### Flow-based programming (Flow Studio)

| Plugin                                     | Package                                     | What it provides                                                                                                                                                                                                    |
| ------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`plugins/flow-graph`](plugins/flow-graph) | `@constructive-workspace/plugin-flow-graph` | Visual node-and-wire graph canvas (`graph.canvas`), nested subnets (`graph:subnet`), scoped local evaluation, and undoable `graph.*` commands ([README](plugins/flow-graph/README.md))                              |
| [`plugins/flows`](plugins/flows)           | `@constructive-workspace/plugin-flows`      | Flow Catalog (`flows.catalog`), Compute-backed editor (`flows.editor`), version history (`flows.versions`), execution monitor (`flows.executions`), and pluggable `FlowAdapter` ([README](plugins/flows/README.md)) |
| [`plugins/parameters`](plugins/parameters) | `@constructive-workspace/plugin-parameters` | Low-border, process-following parameter inspector (`parameters.inspector`) for editing selected flow nodes, sliders, choices, and promoted subnet inputs ([README](plugins/parameters/README.md))                   |
| [`plugins/run-log`](plugins/run-log)       | `@constructive-workspace/plugin-run-log`    | Process-following execution log (`run-log.log`) showing local preview outputs and live Constructive Compute runs with refresh and cancel controls ([README](plugins/run-log/README.md))                             |

### 3D, procedural design & digital assets

| Plugin                                               | Package                                          | What it provides                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`plugins/constructive-3d`](plugins/constructive-3d) | `@constructive-workspace/plugin-constructive-3d` | Standalone 3D viewport (`constructive-3d.scene`) powered by `@constructive-3d/core` and Three.js with orbit controls, `constructive-3d.source` command, and reusable `<Viewport>` ([README](plugins/constructive-3d/README.md))       |
| [`plugins/building-studio`](plugins/building-studio) | `@constructive-workspace/plugin-building-studio` | Procedural floor plans (`building.plan`), process-following parameters (`building.parameters`), isometric massing (`building.massing`), and IFC quantity schedule (`building.schedule`) ([README](plugins/building-studio/README.md)) |
| [`plugins/city-builder`](plugins/city-builder)       | `@constructive-workspace/plugin-city-builder`    | Procedural street plan (`city.plan`), parameter form (`city.parameters`), and live 3D city view (`city.view`, powered by `plugin-constructive-3d`) ([README](plugins/city-builder/README.md))                                         |
| [`plugins/asset-studio`](plugins/asset-studio)       | `@constructive-workspace/plugin-asset-studio`    | Digital Asset Library (`assets.library`), reusable `DrawerCard`, and process-following Asset Properties (`assets.inspector`) for attaching storage file references to processes ([README](plugins/asset-studio/README.md))            |

### Constructive platform & workspace utilities

| Plugin                                         | Package                                       | What it provides                                                                                                                                                                                             |
| ---------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`plugins/constructive`](plugins/constructive) | `@constructive-workspace/plugin-constructive` | Named GraphQL APIs (`constructive.apis`), auth sign-in and deep links (`constructive.account`), `createConstructiveWorkspace`, and `constructiveOf(store)` client ([README](plugins/constructive/README.md)) |
| [`plugins/data-studio`](plugins/data-studio)   | `@constructive-workspace/plugin-data-studio`  | Sample table browser, records, schemas, filtered comparison, and workspace console ([README](plugins/data-studio/README.md))                                                                                 |
| [`plugins/storage`](plugins/storage)           | `@constructive-workspace/plugin-storage`      | File browser for database buckets: provisioning, uploads, downloads, deletes and previews ([README](plugins/storage/README.md))                                                                              |
| [`plugins/sheets`](plugins/sheets)             | `@constructive-workspace/plugin-sheets`       | Connect any Constructive database (`sheets.connect`), switch tables (`sheets.tables`), edit them (`sheets.grid`), with record drawers and the `sheets.workspace` layout ([README](plugins/sheets/README.md)) |
| [`plugins/inspector`](plugins/inspector)       | `@constructive-workspace/plugin-inspector`    | Live workspace layout tree and focus outline (`inspector.tree`) ([README](plugins/inspector/README.md))                                                                                                      |
| [`plugins/notes`](plugins/notes)               | `@constructive-workspace/plugin-notes`        | Minimal reference plugin: free-text notes pane (`notes.notes`) stored in pane context and `notes.page` layout ([README](plugins/notes/README.md))                                                            |
| [`plugins/pi-chat`](plugins/pi-chat)           | `@constructive-workspace/plugin-pi-chat`      | Pi session list (`pi-chat.sessions`) and streaming chat (`pi-chat.chat`) with approvals, queuing, steering, and stop ([README](plugins/pi-chat/README.md))                                                   |

## How it all works

### Architecture

Constructive Workspace splits the platform into two cleanly separated layers:

1. **Backend-agnostic core & chrome (`constructive-workspace-starter`)** — `@constructive-workspace/core` provides the immutable state store, layout tree primitives (`row`, `column`, `tabs`, `pane`), typed command runner, and extension registry. `@constructive-workspace/chrome` provides the default toolbar, pane headers, command palette, drawers, and Progressive Card Stack as an extension of its own. Nothing backend-specific is hard-coded in the core.
2. **Composable plugins (`constructive-workspace-plugins`)** — Each plugin registers panes, commands, layouts, or node types under its extension ID (`<id>.<name>`). Plugins communicate through workspace state, process-following, typed commands, and optional host services (`store.services`) rather than tight component coupling.

At build time, `@constructive-workspace/vite-plugin-workspace` scans the host app's `package.json` dependencies for packages declaring:

```json
{
  "constructive": {
    "workspace": {
      "extension": "./src/index.ts"
    }
  }
}
```

Any matching package is automatically discovered and registered in the workspace without manual wiring in application code.

### Workspace state

All durable workspace state lives in a single JSON-serializable `WorkspaceState` object managed by `WorkspaceStore`:

- **Layout tree (`content` and `frame`)** — A tree of `row`, `column`, `tabs`, and leaf `pane` nodes with flex sizing and optional preview/pinned tab flags.
- **Pane context (`pane.context`)** — Every pane stores its own state as plain JSON inside the tree (for example, a flow's graph and run history, a building's footprint parameters, or a note's text). Derived views (drawings, 3D meshes, quantity schedules, local flow previews) are computed from that context.
- **Focus, active, and target panes (`focus`, `active`, `target`)** — `focus` tracks whichever pane currently has keyboard/pointer focus; `active` is the most recent non-following pane (a pane without `follow`, regardless of `targetable`); `target` is the most recent targetable pane (`targetable !== false`). Commands and followers use these selectors so auxiliary panes know which process to operate on even while you interact with them.
- **Commands & undo history** — State changes execute through typed `defineCommand` handlers (`arg.string()`, `arg.number()`, options providers, async abort signals). Every undoable command automatically integrates with workspace undo/redo, keyboard shortcuts, the command line (`runLine` / `complete`), and the command palette.

### Dynamic panes & process followers

The workspace treats panes as live, rearrangeable views over processes:

- **Dynamic layouts** — Split panes into rows or columns, group panes into tabs (`open <kind> --tab`), open replaceable preview tabs (`--preview`), move panes between groups (`move`), or switch whole multi-pane workspaces with `layout <id>.<name>`.
- **Drawers & Progressive Card Stack** — Plugins can push inline or slide-over detail surfaces using `@constructive-workspace/chrome/drawers` and `@constructive-workspace/chrome/progressive-card-stack` (bounded 4-role stack with full-width Position 1 & 2, 24 px / 6 px peeks, deterministic policy resolution, and state preservation).
- **Active vs. pinned followers** — Process panes (such as `graph.canvas`, `building.plan`, `city.plan`) have no `follow` setting and act as independent leaders. Auxiliary panes (typically marked `targetable: false`, such as `parameters.inspector`, `run-log.log`, `building.massing`, `assets.inspector`, `city.view`) become followers by setting `follow`:
  - **Follow active** (`follow: 'active'`): automatically tracks whichever compatible process pane is active.
  - **Pin to process** (`follow: { pane: '<id>' }`): stays locked to a specific process even while you click and edit another process side by side. If the pinned process closes, the workspace automatically returns the follower to active mode.

This lets you open two flow graphs or two building plans at once, pin a Run Log or 3D viewport to one process, and let Parameters follow whichever process you focus.

### Flow-based programming (Flow Studio)

Flow Studio is composed from four cooperating plugins rather than one monolith:

1. **`plugin-flow-graph`** owns the visual graph editor (`graph.canvas`), the JSON graph model (`Graph`, `Step`, `Wire`, `Property`, `Scope`, `Run`), nested subnets (`graph:subnet`) with input promotion, a local scoped preview evaluator, and all undoable `graph.*` commands.
2. **`plugin-parameters`** renders a sleek, low-border inspector (`parameters.inspector`) that follows the active or pinned flow process, displaying metadata-driven sliders, choices, typed inputs, wire disconnects, and subnet promotion controls.
3. **`plugin-run-log`** follows the active or pinned flow process and renders local preview values alongside live Constructive Compute executions (`run-log.log`).
4. **`plugin-flows`** connects Flow Studio to a backend through the `FlowAdapter` service (`store.services.flows`). Without a custom adapter, it defaults to `createComputeAdapter` using `@constructive-workspace/plugin-constructive` to list flows, load and save versions, and start/refresh/cancel Constructive Compute executions. The demo app injects an in-memory adapter so Flow Studio works offline out of the box.

See [`plugins/flow-graph/PARITY.md`](plugins/flow-graph/PARITY.md) for current Flow Studio parity status and milestones.

### Specifications & core skills

The formal contracts for the workspace platform ship directly inside `@constructive-workspace/core` (`packages/workspace/.agents/skills/` in [`constructive-workspace-starter`](https://github.com/constructive-io/constructive-workspace-starter/tree/main/packages/workspace/.agents/skills)):

| Spec / Skill           | Covers                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `workspace-state`      | Immutable `WorkspaceState`, layout tree nodes, JSON pane context, store updates, and undo history                          |
| `workspace-extensions` | `defineExtension`, `API_VERSION`, `package.json` discovery, and pure-data plugin packaging                                 |
| `workspace-panes`      | `definePane`, lazy visuals, `single`/`internal`/`targetable` flags, and React hooks (`@constructive-workspace/core/react`) |
| `workspace-commands`   | `defineCommand`, `arg.*` schemas, completion, async abort signals, keybindings, and host services                          |
| `workspace-processes`  | Targetable process panes, `follow: 'active'` / pinned followers, `leaderOf`, and `useFollowed`                             |
| `workspace-nodes`      | `defineNode` for custom layout-tree container types                                                                        |
| `workspace-chrome`     | Replacing or extending top bar, pane headers, command palette, drawers, and Progressive Card Stack                         |

## Use a plugin in a workspace app

Add any plugin to the dependencies of your workspace app (such as `apps/shell` in a clone of `constructive-workspace-starter`). The Vite plugin discovers it automatically through `constructive.workspace.extension`.

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-notes": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/notes"
  }
}
```

Packages are currently installed directly from GitHub while the V2 API stabilizes.

### Peer plugin combinations

Some plugins compose with peer plugins — install peers from the same commit/branch so the host shares one set of command definitions:

- **Flow Studio**: install `plugin-flow-graph` alongside `plugin-parameters`, `plugin-run-log`, and `plugin-flows` (`plugin-flows` also requires `plugin-constructive`).
- **City Builder**: install `plugin-constructive-3d` alongside `plugin-city-builder`.
- **Digital Asset Studio**: install `plugin-building-studio` and `plugin-constructive` alongside `plugin-asset-studio`.

### Styling with Constructive Blocks (Tailwind v4)

All plugins use [Constructive Blocks](https://constructive-io.github.io/blocks/) (`@constructive-io/ui`) and Tailwind CSS v4 semantic tokens. In your host stylesheet, import `@constructive-io/ui/globals.css` once and add `@source` directives pointing to `@constructive-io/ui/dist`, `@constructive-workspace/chrome/src`, and the installed plugin packages — see [`apps/demo/src/index.css`](apps/demo/src/index.css) for a complete example.

## Write a custom plugin

1. **Scaffold a package** — Copy [`plugins/notes`](plugins/notes) to `plugins/<your-plugin>` (or your own repository) and update `name`, `description`, and `constructive.workspace.extension` in `package.json`.
2. **Define your extension** — Default-export a single `defineExtension(...)` call with a unique `id`. Everything you register is namespaced as `<id>.<name>`.

   ```ts
   import { lazy } from 'react';
   import {
     API_VERSION,
     arg,
     defineCommand,
     defineExtension,
     definePane,
     findPane,
     updatePane,
   } from '@constructive-workspace/core';

   type CounterContext = { count: number };

   export default defineExtension({
     id: 'counter',
     apiVersion: API_VERSION,
     panes: {
       view: definePane<CounterContext>({
         title: 'Counter',
         initialContext: { count: 0 },
         Visual: lazy(() => import('./counter-pane.tsx')),
       }),
     },
     commands: {
       increment: defineCommand({
         title: 'Increment counter',
         args: { by: arg.number().optional() },
         run(store, { by = 1 }) {
           store.update((state) => {
             const pane = state.active
               ? findPane(state, state.active)
               : undefined;
             if (!pane || pane.kind !== 'counter.view') return state;
             return updatePane<CounterContext>(state, pane.id, (current) => ({
               ...current,
               context: { count: current.context.count + by },
             }));
           });
         },
       }),
     },
   });
   ```

3. **Keep core and React as peer dependencies** — Declare `@constructive-workspace/core` and `react` in `peerDependencies` (never `dependencies`) so the host supplies a single React context and store instance.
4. **Export data only** — Importing a plugin module must have no side effects (`"sideEffects": false`, or `["*.css"]` if shipping a stylesheet).
5. **Test against a real store** — Use `createWorkspaceStore({ extensions: [myPlugin] })` in Vitest to verify commands, context updates, process-following, and undo/redo without mocking the core.

## Development

```sh
pnpm install       # Install workspace dependencies
pnpm build         # Build every package (makage, into dist/) and both apps
pnpm typecheck     # Type-check all plugins and the apps
pnpm test          # Run Vitest suites across all plugins
pnpm dev           # Start the demo workspace host with HMR
pnpm lint          # ESLint with --fix
pnpm format        # Format files with Prettier
pnpm policy        # Regenerate pnpm-workspace.yaml from pnpm-policy.yaml
```

## Contributing & license

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md). All dependencies must use permissive licenses (MIT, BSD, Apache-2.0, ISC).

Licensed under the [MIT License](LICENSE).

Packages are versioned independently with Lerna and publish from `dist/`, which is the package root on npm: `main` is CommonJS, `module` is `dist/esm`. A package needs an `exports` map only when it has extra JavaScript entry points that Node loads, such as `plugin-inference/node`. Releases go through [`constructive-io/npm-publish`](https://github.com/constructive-io/npm-publish), which runs `pnpm build:packages && pnpm verify:exports` and publishes the versions on `main`.
