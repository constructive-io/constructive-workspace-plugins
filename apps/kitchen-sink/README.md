# Constructive Workspace Kitchen Sink

Showcase app loading every `@constructive-workspace/*` plugin together from their compiled `dist/` ESM builds — no Vite `optimizeDeps` workarounds required.

## Included

- **Forms** (`@constructive-workspace/forms`): per-table Forms view, CardStack Form Builder (`@constructive-forms/builder`), and live `/forms/<slug>` public form preview route.
- **Page Context** (`@constructive-workspace/page-context`): `PageContextProvider` + live inspector pane showing canonical Blocks DOM context (`scanPageContext`) alongside registered plugin state and `agentic-kit` `AgentTool` actions.
- **All workspace plugins**: Sheets, Storage, Flows, Flow Graph, Parameters, Run Log, Data Studio, Building Studio, City Builder, Asset Studio, Constructive 3D, Notes, Drafts, Inspector, Inference, Pi Chat, and Constructive account/API panes.

## Run locally

```bash
pnpm build:packages
pnpm dev:kitchen-sink
```
