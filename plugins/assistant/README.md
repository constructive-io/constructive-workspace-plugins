# @constructive-workspace/assistant

Collapsible workspace chat panel that composes `agentic-kit` (`@agentic-kit/agent`, `@agentic-kit/protocol`) with `@constructive-workspace/page-context`.

## What it does

- **Reads live page context**: combines DOM markers (`scanPageContext`), registered plugin state (`usePageContext`), workspace selection, and the open CardStack card (active table, filters, selection, open card).
- **Executes typed `AgentTool` actions under the signed-in user's session/RLS**: wraps registered plugin actions into `AgentTool` instances executed directly through the active workspace plugins and the signed-in Constructive session.
- **Drives live UI updates**: filtering views, opening CardStack cards, and creating or editing forms update the workspace live.
- **Confirms bulk and destructive writes**: uses `agentic-kit`'s native `tool.decision` / `tool_decision_pending` pause-and-resume flow to require explicit user confirmation before executing destructive or bulk write actions.

## Usage

Register the extension in your workspace host and wrap the app in `PageContextProvider`:

```tsx
import assistant, { createAssistantService } from '@constructive-workspace/assistant';
import { PageContextProvider } from '@constructive-workspace/page-context';

const assistantService = createAssistantService({
  // Optional: supply your own LLM streamFn; defaults to a local tool-routing streamFn.
  // streamFn: myModelStreamFn,
});
```

## Commands

- `assistant.toggle` (`Mod+Shift+A`): collapse or expand the assistant panel (opens it if not present).
- `assistant.collapse` / `assistant.expand`: explicitly collapse or expand the panel.
- `assistant.open`: open or focus the assistant panel.
- `assistant.prompt --text "..."`: queue a prompt into the assistant panel.
