# Contributing to Constructive Workspace Plugins

Thank you for contributing to `constructive-workspace-plugins`! This repository hosts open-source panes, studios, and integrations for the Constructive Workspace (V2) platform.

## Prerequisites

- **Node.js 22.18+**
- **pnpm 10**

## Getting started

```sh
pnpm install
pnpm dev
```

Before opening a pull request, make sure all checks pass from the repository root:

```sh
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

Format modified files with Prettier (`pnpm format`). After editing `pnpm-policy.yaml`, run `pnpm policy`.

## Plugin conventions

Every directory under `plugins/` is an independent workspace package that follows the extension contract defined in [`constructive-workspace-starter`](https://github.com/constructive-io/constructive-workspace-starter):

1. **Single pure-data default export** — Default-export one `defineExtension(...)` object. Importing a plugin must not mutate globals or produce side effects (`"sideEffects": false`, or `["*.css"]` if shipping CSS).
2. **Peer dependencies for core and React** — Declare `@constructive-workspace/core` and `react` in `peerDependencies`, never `dependencies`, so the host app supplies a single store and React context.
3. **JSON-serializable pane context** — Keep durable pane state as plain JSON in `pane.context` and derive visuals, geometry, or summaries from it.
4. **Undoable commands & process followers** — Express state mutations as typed `defineCommand` actions and use `useFollowed` / `leaderOf` for auxiliary inspector or log panes.
5. **Constructive Blocks UI** — Style panes with `@constructive-io/ui` and Tailwind v4 semantic tokens so they follow light and dark themes cleanly.
6. **Permissive licenses only** — All dependencies must use permissive licenses (MIT, BSD, Apache-2.0, ISC). No GPL, LGPL, AGPL, or other copyleft dependencies.
7. **Test against a real store** — Write Vitest tests using `createWorkspaceStore({ extensions: [...] })`.
8. **Include a README** — Document registered panes, commands, layouts, peer plugins, and installation in `plugins/<name>/README.md`.

## Pull requests

- Keep PRs focused and small where possible.
- Update the plugin's `README.md` and the root `README.md` catalog when adding a new plugin or changing registered panes/commands.
- Wait for CI checks (`build`, `lint`, `typecheck`, `test`) to pass.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By participating, you agree to uphold it.
