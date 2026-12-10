# constructive-workspace-plugins

Panes and plugins for the Constructive workspace. The workspace itself (the
core, the default chrome and the app shell) is
[constructive-workspace-starter](https://github.com/constructive-io/constructive-workspace-starter).

| Plugin                                               | What it adds                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`plugins/notes`](plugins/notes)                     | `notes.notes`, a free-text pane, and the `notes.page` layout                                  |
| [`plugins/inspector`](plugins/inspector)             | `inspector.tree`, a live outline of the workspace layout tree and focus                       |
| [`plugins/constructive`](plugins/constructive)       | Named Constructive APIs and sign-in: see [its README](plugins/constructive/README.md)         |
| [`plugins/building-studio`](plugins/building-studio) | Procedural floor plans, process-following parameters, 3D massing, and a BIM schedule          |
| [`plugins/vim3d`](plugins/vim3d)                     | `vim3d.scene`, a Vim3D viewport with orbit controls, and the `vim3d.source` command           |
| [`plugins/city-builder`](plugins/city-builder)       | Procedural city plans, a low-border parameter form, and a 3D city view (needs `plugin-vim3d`) |

## Use a plugin in a workspace app

Add it to the dependencies of the app (`apps/shell` in a clone of the
starter). The app's Vite plugin finds it at build time through the
`constructive.workspace.extension` field of its `package.json`; nothing
else is edited.

```json
{
  "dependencies": {
    "@constructive-workspace/plugin-notes": "github:constructive-io/constructive-workspace-plugins#main&path:/plugins/notes"
  }
}
```

The packages are not on npm yet, so they are installed from git.

When installing Flows, Parameters, or Run Log from git, also add
`@constructive-workspace/plugin-flow-graph` from `/plugins/flow-graph` to the
app. Flows also needs `@constructive-workspace/plugin-constructive` from
`/plugins/constructive`. Install these peers from the same revision so the
host registers the same command definitions used by the follower panes.

The Notes, Inspector, and Building Studio panes use Blocks UI. In a Tailwind v4 host, add
`@source` paths for the installed plugins' `src` directories, relative to
the host stylesheet. Also load the Blocks theme and scan the UI package's
`dist`, as shown in [the demo stylesheet](apps/demo/src/index.css).

## Write a plugin

1. Copy `plugins/notes` to `plugins/<name>` and rename the package.
2. Change the extension `id` in `src/index.ts`. Everything the plugin
   registers is named `<id>.<name>`.
3. Define panes with `definePane`. Keep what a pane must remember in its
   context, which is plain JSON in the workspace state.
4. Test against a real store with `createWorkspaceStore({ extensions: [yours] })`.

The contract is documented by the skills that ship inside
`@constructive-workspace/core` (`node_modules/@constructive-workspace/core/.agents/skills`).

## Develop

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

Node 22.18 or later and pnpm 10. The core is a dev dependency pinned to a
commit of the starter; plugins declare it as a peer dependency so the app
supplies the one copy.

`pnpm dev` opens Flow Studio in the demo host. Click either graph to change
the active Parameters inspector; Run Log is pinned to Revenue Flow until you
change its follower setting. The Flow Catalog uses an in-memory adapter in
the demo; hosts without that adapter use the authenticated Constructive
`compute` service.

Run `layout building.studio` to open Building Studio, `layout city.builder`
to open City Builder, or `layout demo.overview`
to see Notes, Inspector, and Constructive. The host
uses the starter's chrome, follows your system color scheme, and includes
the starter's command palette (Ctrl/Cmd+K) and terminal drawer (Ctrl/Cmd+J).
