# Agent guide

Plugins for the Constructive workspace (V2). Each directory under
`plugins/` is one package that default-exports one `defineExtension(...)`.

- Before finishing, run `pnpm typecheck && pnpm test` from the root.
- Read the skills in `node_modules/@constructive-workspace/core/.agents/skills`
  before adding a pane, command, layout or node type.
- `@constructive-workspace/core` and `react` are peer dependencies of every
  plugin, never dependencies: a second copy of the core breaks its React
  context.
- A plugin exports data only. Importing it must not change anything.
- Do not copy code or APIs from constructive-desktop or
  constructive-desktop-plugins; those are V1.
- Only permissively licensed dependencies (MIT, BSD, Apache-2.0, ISC).
