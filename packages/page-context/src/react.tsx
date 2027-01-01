import type { AgentTool, AgentToolResult } from '@agentic-kit/agent';
import {
  pageContext,
  type PageContextScopeInfo,
  type ScanPageContextOptions,
} from '@constructive-io/data/page-context';
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';

import {
  createPageContextRegistry,
  type InvokeActionOptions,
  type PageContextRegistry,
  type PluginContextAction,
  type PluginContextEntrySnapshot,
  type PluginContextRegistration,
  type RegisteredPluginAction,
  type WorkspacePageContextSnapshot,
} from './registry.ts';

interface PageContextInternalValue {
  registry: PageContextRegistry;
  getRoot: () => ParentNode | undefined;
}

const fallbackRegistry = createPageContextRegistry();

const PageContext = createContext<PageContextInternalValue>({
  registry: fallbackRegistry,
  getRoot: () => (typeof document === 'undefined' ? undefined : document),
});

export interface PageContextProviderProps {
  children: ReactNode;
  registry?: PageContextRegistry;
  scope?: Omit<PageContextScopeInfo, 'extra'> & {
    extra?: Readonly<Record<string, string | number | boolean>>;
  };
  rootRef?: RefObject<HTMLElement | null>;
  className?: string;
}

export function PageContextProvider({
  children,
  registry: providedRegistry,
  scope,
  rootRef,
  className = 'contents',
}: PageContextProviderProps) {
  const internalRegistryRef = useRef<PageContextRegistry | null>(null);
  if (!providedRegistry && !internalRegistryRef.current) {
    internalRegistryRef.current = createPageContextRegistry();
  }
  const registry = providedRegistry ?? internalRegistryRef.current!;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const value = useMemo<PageContextInternalValue>(
    () => ({
      registry,
      getRoot: () =>
        rootRef?.current ??
        containerRef.current ??
        (typeof document === 'undefined' ? undefined : document),
    }),
    [registry, rootRef]
  );

  return (
    <PageContext.Provider value={value}>
      <div
        ref={containerRef}
        {...pageContext.scope({
          api: scope?.api,
          databaseId: scope?.databaseId,
          orgId: scope?.orgId,
          extra: scope?.extra,
        })}
        className={className}
      >
        {children}
      </div>
    </PageContext.Provider>
  );
}

export interface UsePageContextResult {
  registry: PageContextRegistry;
  plugins: PluginContextEntrySnapshot[];
  actions: RegisteredPluginAction[];
  registerPluginContext: PageContextRegistry['registerPluginContext'];
  notify: PageContextRegistry['notify'];
  scan: (opts?: ScanPageContextOptions) => WorkspacePageContextSnapshot;
  toAgentTools: () => AgentTool[];
  invokeAction: <TDetails = unknown>(
    name: string,
    params?: Record<string, unknown>,
    options?: InvokeActionOptions<TDetails>
  ) => Promise<AgentToolResult<TDetails>>;
}

export function usePageContext(): UsePageContextResult {
  const { registry, getRoot } = useContext(PageContext);
  const version = useSyncExternalStore(
    registry.subscribe,
    registry.getVersion,
    registry.getVersion
  );

  const plugins = useMemo(() => {
    void version;
    return registry.getPlugins();
  }, [registry, version]);

  const actions = useMemo(() => {
    void version;
    return registry.getActions();
  }, [registry, version]);

  const scan = useCallback(
    (opts?: ScanPageContextOptions) => registry.getSnapshot(getRoot(), opts),
    [registry, getRoot]
  );

  const toAgentTools = useCallback(() => registry.toAgentTools(), [registry]);

  const invokeAction = useCallback(
    <TDetails = unknown,>(
      name: string,
      params?: Record<string, unknown>,
      options?: InvokeActionOptions<TDetails>
    ) => registry.invokeAction<TDetails>(name, params, options),
    [registry]
  );

  return useMemo(
    () => ({
      registry,
      plugins,
      actions,
      registerPluginContext: registry.registerPluginContext,
      notify: registry.notify,
      scan,
      toAgentTools,
      invokeAction,
    }),
    [registry, plugins, actions, scan, toAgentTools, invokeAction]
  );
}

export interface UseRegisterPluginContextInput<
  TState extends Record<string, unknown> = Record<string, unknown>,
> {
  id: string;
  pluginId: string;
  label: string;
  state: TState;
  actions?: readonly PluginContextAction[];
}

export function useRegisterPluginContext<
  TState extends Record<string, unknown> = Record<string, unknown>,
>({
  id,
  pluginId,
  label,
  state,
  actions,
}: UseRegisterPluginContextInput<TState>): void {
  const { registry } = useContext(PageContext);
  const stateRef = useRef<TState>(state);
  stateRef.current = state;

  useEffect(() => {
    const registration: PluginContextRegistration<TState> = {
      id,
      pluginId,
      label,
      getState: () => stateRef.current,
      actions,
    };
    return registry.registerPluginContext(registration);
  }, [registry, id, pluginId, label, actions]);

  useEffect(() => {
    registry.notify(id);
  }, [registry, id, state]);
}

export function registerPluginContext<
  TState extends Record<string, unknown> = Record<string, unknown>,
>(
  registry: PageContextRegistry,
  registration: PluginContextRegistration<TState>
): () => void {
  return registry.registerPluginContext(registration);
}
