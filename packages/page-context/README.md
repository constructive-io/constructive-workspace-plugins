# @constructive-workspace/page-context

Lightweight workspace Page Context contract that composes two existing Constructive primitives:

- **DOM Page Context Protocol** (`@constructive-io/data/page-context`) for compact `data-page-context-*` DOM markers (`pageContext`, `PageContextScope`, `scanPageContext`).
- **Agentic Kit tool contracts** (`@agentic-kit/protocol` and `@agentic-kit/agent`) for typed plugin actions (`ToolDefinition`, `AgentTool`, `AgentToolResult`).

## Usage

```tsx
import {
  PageContextProvider,
  usePageContext,
  useRegisterPluginContext,
  pageContext,
} from '@constructive-workspace/page-context';

function Host({ children }: { children: React.ReactNode }) {
  return (
    <PageContextProvider scope={{ databaseId: 'db_123' }}>
      {children}
    </PageContextProvider>
  );
}
```

Plugins register live state and typed actions with `useRegisterPluginContext` (or imperatively via `registry.registerPluginContext(...)`), and assistant hosts read the combined snapshot via `usePageContext().scan()` and expose actions directly to an `agentic-kit` agent via `usePageContext().toAgentTools()`.
