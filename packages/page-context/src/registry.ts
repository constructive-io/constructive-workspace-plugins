import type {
  AgentTool,
  AgentToolResult,
  AgentToolUpdateCallback,
} from '@agentic-kit/agent';
import type { JsonSchema, ToolDefinition } from '@agentic-kit/protocol';
import {
  type PageContextSnapshot,
  scanPageContext,
  type ScanPageContextOptions,
} from '@constructive-io/data/page-context';

export type PluginActionEffect = 'read' | 'write' | 'destructive';

export interface PluginActionExecutionContext<TDetails = unknown> {
  toolCallId: string;
  decision?: unknown;
  signal?: AbortSignal;
  onUpdate?: AgentToolUpdateCallback<TDetails>;
}

export type PluginActionReturn<TDetails = unknown> =
  string | AgentToolResult<TDetails> | { text: string; details?: TDetails };

export interface PluginContextAction<
  TDetails = unknown,
> extends ToolDefinition<JsonSchema> {
  label: string;
  effect?: PluginActionEffect;
  decision?: JsonSchema;
  execute: (
    params: Record<string, unknown>,
    context: PluginActionExecutionContext<TDetails>
  ) => Promise<PluginActionReturn<TDetails>> | PluginActionReturn<TDetails>;
}

export interface PluginContextRegistration<
  TState extends Record<string, unknown> = Record<string, unknown>,
> {
  id: string;
  pluginId: string;
  label: string;
  getState: () => TState;
  actions?: readonly PluginContextAction[];
}

export interface PluginContextEntrySnapshot {
  id: string;
  pluginId: string;
  label: string;
  state: Record<string, unknown>;
  actionNames: string[];
}

export interface RegisteredPluginActionDescriptor {
  name: string;
  label: string;
  description: string;
  parameters: JsonSchema;
  effect: PluginActionEffect;
  pluginId: string;
  registrationId: string;
}

export interface RegisteredPluginAction<
  TDetails = unknown,
> extends RegisteredPluginActionDescriptor {
  action: PluginContextAction<TDetails>;
}

export interface WorkspacePageContextSnapshot {
  dom: PageContextSnapshot;
  plugins: PluginContextEntrySnapshot[];
  actions: RegisteredPluginActionDescriptor[];
}

export interface InvokeActionOptions<TDetails = unknown> {
  toolCallId?: string;
  decision?: unknown;
  signal?: AbortSignal;
  onUpdate?: AgentToolUpdateCallback<TDetails>;
}

export interface PageContextRegistry {
  registerPluginContext<
    TState extends Record<string, unknown> = Record<string, unknown>,
  >(
    registration: PluginContextRegistration<TState>
  ): () => void;
  notify(id?: string): void;
  getVersion(): number;
  getPlugins(): PluginContextEntrySnapshot[];
  getActions(): RegisteredPluginAction[];
  toAgentTools(): AgentTool[];
  invokeAction<TDetails = unknown>(
    name: string,
    params?: Record<string, unknown>,
    options?: InvokeActionOptions<TDetails>
  ): Promise<AgentToolResult<TDetails>>;
  getSnapshot(
    root?: ParentNode,
    opts?: ScanPageContextOptions
  ): WorkspacePageContextSnapshot;
  subscribe(listener: () => void): () => void;
}

function normalizeActionResult<TDetails>(
  value: PluginActionReturn<TDetails>
): AgentToolResult<TDetails> {
  if (typeof value === 'string') {
    return { content: [{ type: 'text', text: value }] };
  }
  if ('content' in value) {
    return value;
  }
  return {
    content: [{ type: 'text', text: value.text }],
    ...(value.details !== undefined ? { details: value.details } : {}),
  };
}

let callCounter = 0;
function nextToolCallId(name: string): string {
  callCounter += 1;
  return `pcp_${name}_${callCounter}`;
}

export function createPageContextRegistry(): PageContextRegistry {
  const entries = new Map<string, PluginContextRegistration>();
  const listeners = new Set<() => void>();
  let version = 0;

  function emit() {
    version += 1;
    for (const listener of listeners) listener();
  }

  function registerPluginContext<
    TState extends Record<string, unknown> = Record<string, unknown>,
  >(registration: PluginContextRegistration<TState>): () => void {
    entries.set(registration.id, registration as PluginContextRegistration);
    emit();
    return () => {
      if (entries.get(registration.id) === registration) {
        entries.delete(registration.id);
        emit();
      }
    };
  }

  function notify(id?: string) {
    if (id !== undefined && !entries.has(id)) return;
    emit();
  }

  function getPlugins(): PluginContextEntrySnapshot[] {
    const snapshots: PluginContextEntrySnapshot[] = [];
    for (const entry of entries.values()) {
      snapshots.push({
        id: entry.id,
        pluginId: entry.pluginId,
        label: entry.label,
        state: entry.getState(),
        actionNames: (entry.actions ?? []).map((a) => a.name),
      });
    }
    return snapshots;
  }

  function getActions(): RegisteredPluginAction[] {
    const collected: RegisteredPluginAction[] = [];
    for (const entry of entries.values()) {
      for (const action of entry.actions ?? []) {
        collected.push({
          name: action.name,
          label: action.label,
          description: action.description,
          parameters: action.parameters,
          effect: action.effect ?? 'read',
          pluginId: entry.pluginId,
          registrationId: entry.id,
          action,
        });
      }
    }
    return collected;
  }

  function toAgentTools(): AgentTool[] {
    return getActions().map((item): AgentTool => ({
      name: item.name,
      label: item.label,
      description: item.description,
      parameters: item.parameters,
      ...(item.action.decision ? { decision: item.action.decision } : {}),
      async execute(toolCallId, params, decision, signal, onUpdate) {
        const result = await item.action.execute(params, {
          toolCallId,
          decision,
          signal,
          onUpdate,
        });
        return normalizeActionResult(result);
      },
    }));
  }

  async function invokeAction<TDetails = unknown>(
    name: string,
    params: Record<string, unknown> = {},
    options?: InvokeActionOptions<TDetails>
  ): Promise<AgentToolResult<TDetails>> {
    const found = getActions().find((item) => item.name === name);
    if (!found) {
      throw new Error(`No page context action registered with name "${name}".`);
    }
    const result = await found.action.execute(params, {
      toolCallId: options?.toolCallId ?? nextToolCallId(name),
      decision: options?.decision,
      signal: options?.signal,
      onUpdate: options?.onUpdate as
        AgentToolUpdateCallback<unknown> | undefined,
    });
    return normalizeActionResult(result) as AgentToolResult<TDetails>;
  }

  function getSnapshot(
    root?: ParentNode,
    opts?: ScanPageContextOptions
  ): WorkspacePageContextSnapshot {
    const actions = getActions().map(
      ({
        name,
        label,
        description,
        parameters,
        effect,
        pluginId,
        registrationId,
      }) => ({
        name,
        label,
        description,
        parameters,
        effect,
        pluginId,
        registrationId,
      })
    );
    return {
      dom: scanPageContext(root, opts),
      plugins: getPlugins(),
      actions,
    };
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    registerPluginContext,
    notify,
    getVersion: () => version,
    getPlugins,
    getActions,
    toAgentTools,
    invokeAction,
    getSnapshot,
    subscribe,
  };
}
