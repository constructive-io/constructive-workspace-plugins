import { Agent, type AgentEvent } from '@agentic-kit/agent';
import {
  type AssistantMessage,
  injectDeferralResults,
  type Message,
  type ToolCallContent,
  type ToolResultMessage,
} from '@agentic-kit/protocol';
import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  type CardSpec,
  useOptionalCardStack,
  useStackCards,
} from '@constructive-io/ui/stack';
import type { PaneProps, WorkspaceStore } from '@constructive-workspace/core';
import {
  pageContext,
  type RegisteredPluginAction,
  usePageContext,
  useRegisterPluginContext,
} from '@constructive-workspace/page-context';
import type { ConstructiveSnapshot } from '@constructive-workspace/plugin-constructive';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Table2,
  Wrench,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import {
  CONFIRMATION_DECISION_SCHEMA,
  type ConfirmationDecision,
  hasBulkParams,
  isBulkActionDescriptor,
  type PendingConfirmationRequest,
  wrapPluginToolsForAssistant,
} from './confirmation.ts';
import {
  type AssistantContextSummary,
  type AssistantSessionInfo,
  buildAssistantContextSummary,
  buildAssistantSystemPrompt,
  resolveConstructiveSession,
} from './context.ts';
import type { AssistantPaneContext } from './index.ts';
import { type AssistantService, createAssistantService } from './runtime.ts';

function CardStackObserver({
  onCardsChange,
}: {
  onCardsChange: (cards: CardSpec[]) => void;
}) {
  const cards = useStackCards();
  useEffect(() => {
    onCardsChange(cards);
  }, [cards, onCardsChange]);
  return null;
}

function useOptionalConstructiveSession(
  store: WorkspaceStore | undefined,
  service: AssistantService
): AssistantSessionInfo {
  const client = store?.services.constructive;
  const subscribe = useCallback(
    (listener: () => void) =>
      client ? client.subscribe(listener) : () => undefined,
    [client]
  );
  const getSnapshot = useCallback(
    (): ConstructiveSnapshot | null => (client ? client.getSnapshot() : null),
    [client]
  );
  const constructiveSnapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot
  );

  if (service.resolveSession) {
    return service.resolveSession();
  }
  return resolveConstructiveSession(constructiveSnapshot);
}

function extractMessageText(message: Message): string {
  if (message.role === 'user') {
    if (typeof message.content === 'string') return message.content;
    return message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n');
  }
  if (message.role === 'assistant') {
    return message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('');
  }
  return message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
}

function extractToolCalls(message: AssistantMessage): ToolCallContent[] {
  return message.content.filter(
    (block): block is ToolCallContent => block.type === 'toolCall'
  );
}

function attachDecisionToMessages(
  messages: Message[],
  toolCallId: string,
  decision: ConfirmationDecision
): Message[] {
  return messages.map((msg) => {
    if (msg.role !== 'assistant') return msg;
    let changed = false;
    const nextContent = msg.content.map((block) => {
      if (block.type === 'toolCall' && block.id === toolCallId) {
        changed = true;
        return { ...block, decision };
      }
      return block;
    });
    return changed ? { ...msg, content: nextContent } : msg;
  });
}

function buildSuggestedPrompts(
  actions: readonly RegisteredPluginAction[]
): string[] {
  const prompts: string[] = [];
  if (actions.some((a) => a.name === 'forms_select_table')) {
    prompts.push('Filter forms by contacts');
  }
  if (actions.some((a) => a.name === 'forms_open_builder')) {
    prompts.push('Create a new form for contacts');
  }
  if (actions.some((a) => a.name === 'forms_publish')) {
    prompts.push('Publish project-brief');
  }
  prompts.push('What is on this page?');
  return prompts.slice(0, 4);
}

export interface AssistantPanelProps {
  store?: WorkspaceStore;
  service?: AssistantService;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  queuedPrompt?: string;
  onQueuedPromptConsumed?: () => void;
  registrationId?: string;
}

export function AssistantPanel({
  store,
  service: providedService,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  queuedPrompt,
  onQueuedPromptConsumed,
  registrationId = 'assistant:panel',
}: AssistantPanelProps) {
  const fallbackService = useMemo(() => createAssistantService(), []);
  const service =
    providedService ?? store?.services.assistant ?? fallbackService;

  const { plugins, actions, scan } = usePageContext();
  const optionalStack = useOptionalCardStack();
  const [openCards, setOpenCards] = useState<CardSpec[]>([]);

  const workspaceState = useSyncExternalStore(
    useCallback(
      (listener: () => void) =>
        store ? store.subscribe(listener) : () => undefined,
      [store]
    ),
    useCallback(() => store?.getState(), [store]),
    useCallback(() => store?.getState(), [store])
  );

  const session = useOptionalConstructiveSession(store, service);

  const [uncontrolledCollapsed, setUncontrolledCollapsed] = useState(false);
  const collapsed = controlledCollapsed ?? uncontrolledCollapsed;
  const setCollapsed = useCallback(
    (next: boolean) => {
      if (onCollapsedChange) {
        onCollapsedChange(next);
      } else {
        setUncontrolledCollapsed(next);
      }
    },
    [onCollapsedChange]
  );

  const [contextExpanded, setContextExpanded] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamMessage, setStreamMessage] = useState<AssistantMessage | null>(
    null
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeToolName, setActiveToolName] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationRequest | null>(null);
  const [contextVersion, setContextVersion] = useState(0);

  const dynamicResolverRef = useRef<{
    toolCallId: string;
    resolve: (decision: ConfirmationDecision) => void;
  } | null>(null);

  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const contextSummary = useMemo<AssistantContextSummary>(() => {
    void plugins;
    void actions;
    void contextVersion;
    const snapshot = scan();
    return buildAssistantContextSummary({
      snapshot,
      workspaceState,
      openCards,
      session,
    });
  }, [
    plugins,
    actions,
    contextVersion,
    scan,
    workspaceState,
    openCards,
    session,
  ]);

  const contextSummaryRef = useRef(contextSummary);
  contextSummaryRef.current = contextSummary;

  const requestDynamicConfirmation = useCallback(
    (request: PendingConfirmationRequest): Promise<ConfirmationDecision> => {
      return new Promise<ConfirmationDecision>((resolve) => {
        dynamicResolverRef.current = {
          toolCallId: request.toolCallId,
          resolve,
        };
        setPendingConfirmation(request);
      });
    },
    []
  );

  const buildWrappedTools = useCallback(() => {
    return wrapPluginToolsForAssistant(actionsRef.current, {
      confirmAllWrites: service.confirmAllWrites,
      requireSignedInForWrites: service.requireSignedInForWrites,
      getSession: () => sessionRef.current,
      requestConfirmation: requestDynamicConfirmation,
      onActionExecuted: () => {
        setContextVersion((v) => v + 1);
      },
    });
  }, [service, requestDynamicConfirmation]);

  const agentRef = useRef<Agent | null>(null);
  if (!agentRef.current) {
    agentRef.current = new Agent({
      initialState: {
        model: service.model,
        systemPrompt: buildAssistantSystemPrompt(
          contextSummaryRef.current,
          service.systemPrompt
        ),
        tools: [],
      },
      streamFn: service.streamFn,
      maxSteps: service.maxSteps,
    });
  }

  useEffect(() => {
    const agent = agentRef.current;
    if (!agent) return;
    agent.setModel(service.model);
  }, [service.model]);

  useEffect(() => {
    const agent = agentRef.current;
    if (!agent) return;

    setMessages([...agent.state.messages]);
    setIsStreaming(agent.state.isStreaming);

    const unsubscribe = agent.subscribe((event: AgentEvent) => {
      switch (event.type) {
        case 'agent_start':
          setIsStreaming(true);
          setError(null);
          break;
        case 'message_start':
        case 'message_update':
          if (event.message.role === 'assistant') {
            setStreamMessage(event.message);
          }
          setMessages([...agent.state.messages]);
          break;
        case 'message_end':
          setStreamMessage(null);
          setMessages([...agent.state.messages]);
          break;
        case 'tool_execution_start':
          setActiveToolName(event.toolName);
          break;
        case 'tool_execution_end':
          setActiveToolName(null);
          setMessages([...agent.state.messages]);
          setContextVersion((v) => v + 1);
          break;
        case 'tool_decision_pending': {
          const matched = actionsRef.current.find(
            (a) => a.name === event.toolName
          );
          setIsStreaming(false);
          setStreamMessage(null);
          setActiveToolName(null);
          setPendingConfirmation({
            toolCallId: event.toolCallId,
            toolName: event.toolName,
            label: matched?.label ?? event.toolName,
            description: matched?.description ?? '',
            effect: matched?.effect ?? 'destructive',
            bulk:
              (matched ? isBulkActionDescriptor(matched) : false) ||
              hasBulkParams(event.input),
            params: event.input,
            schema: event.schema ?? CONFIRMATION_DECISION_SCHEMA,
          });
          setMessages([...agent.state.messages]);
          break;
        }
        case 'agent_end':
          setIsStreaming(false);
          setStreamMessage(null);
          setActiveToolName(null);
          setMessages([...event.messages]);
          if (agent.state.error) {
            setError(agent.state.error);
          }
          setContextVersion((v) => v + 1);
          break;
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const syncAgentBeforeRun = useCallback(() => {
    const agent = agentRef.current;
    if (!agent) return;
    const latestSnapshot = scan();
    const summary = buildAssistantContextSummary({
      snapshot: latestSnapshot,
      workspaceState: store?.getState() ?? workspaceState,
      openCards,
      session: sessionRef.current,
    });
    agent.setSystemPrompt(
      buildAssistantSystemPrompt(summary, service.systemPrompt)
    );
    agent.setTools(buildWrappedTools());
  }, [
    scan,
    store,
    workspaceState,
    openCards,
    service.systemPrompt,
    buildWrappedTools,
  ]);

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      const agent = agentRef.current;
      if (!text || !agent || isStreaming) return;

      setError(null);
      setDraft('');

      if (pendingConfirmation) {
        if (dynamicResolverRef.current) {
          dynamicResolverRef.current.resolve({
            approved: false,
            reason: 'Superseded by a new user message',
          });
          dynamicResolverRef.current = null;
          setPendingConfirmation(null);
          await agent.waitForIdle();
        } else {
          const deferred = injectDeferralResults(agent.state.messages, {
            deferralText: 'User sent a new message instead of confirming.',
            details: { deferred: true },
          });
          agent.replaceMessages(deferred);
          setMessages([...deferred]);
          setPendingConfirmation(null);
        }
      }

      syncAgentBeforeRun();

      try {
        await agent.prompt(text).wait();
      } catch (cause) {
        setIsStreaming(false);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [isStreaming, pendingConfirmation, syncAgentBeforeRun]
  );

  const handleConfirmationDecision = useCallback(
    async (approved: boolean) => {
      const agent = agentRef.current;
      const pending = pendingConfirmation;
      if (!agent || !pending) return;

      const decision: ConfirmationDecision = approved
        ? { approved: true }
        : { approved: false, reason: 'Cancelled by user' };

      setPendingConfirmation(null);

      if (
        dynamicResolverRef.current &&
        dynamicResolverRef.current.toolCallId === pending.toolCallId
      ) {
        const resolver = dynamicResolverRef.current;
        dynamicResolverRef.current = null;
        resolver.resolve(decision);
        return;
      }

      const updatedMessages = attachDecisionToMessages(
        agent.state.messages,
        pending.toolCallId,
        decision
      );
      agent.replaceMessages(updatedMessages);
      setMessages([...updatedMessages]);
      syncAgentBeforeRun();

      try {
        await agent.continue().wait();
      } catch (cause) {
        setIsStreaming(false);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [pendingConfirmation, syncAgentBeforeRun]
  );

  const handleStop = useCallback(() => {
    agentRef.current?.abort();
    if (dynamicResolverRef.current) {
      dynamicResolverRef.current.resolve({
        approved: false,
        reason: 'Stopped by user',
      });
      dynamicResolverRef.current = null;
    }
    setPendingConfirmation(null);
    setIsStreaming(false);
    setActiveToolName(null);
  }, []);

  const handleReset = useCallback(() => {
    handleStop();
    agentRef.current?.reset();
    setMessages([]);
    setStreamMessage(null);
    setError(null);
  }, [handleStop]);

  const lastConsumedPromptRef = useRef<string | null>(null);
  useEffect(() => {
    if (!queuedPrompt) {
      lastConsumedPromptRef.current = null;
      return;
    }
    if (lastConsumedPromptRef.current === queuedPrompt) return;
    lastConsumedPromptRef.current = queuedPrompt;
    if (collapsed) setCollapsed(false);
    onQueuedPromptConsumed?.();
    void sendPrompt(queuedPrompt);
  }, [
    queuedPrompt,
    collapsed,
    setCollapsed,
    onQueuedPromptConsumed,
    sendPrompt,
  ]);

  const openCardId = contextSummary.openCard?.id ?? null;
  const assistantState = useMemo(
    () => ({
      collapsed,
      messageCount: messages.length,
      isStreaming,
      hasPendingConfirmation: Boolean(pendingConfirmation),
      activeTable: contextSummary.activeTable,
      openCardId,
    }),
    [
      collapsed,
      messages.length,
      isStreaming,
      pendingConfirmation,
      contextSummary.activeTable,
      openCardId,
    ]
  );

  useRegisterPluginContext({
    id: registrationId,
    pluginId: 'assistant',
    label: 'Assistant',
    state: assistantState,
  });

  const toolResultsById = useMemo(() => {
    const map = new Map<string, ToolResultMessage>();
    for (const msg of messages) {
      if (msg.role === 'toolResult') {
        map.set(msg.toolCallId, msg);
      }
    }
    return map;
  }, [messages]);

  const suggestedPrompts = useMemo(
    () => buildSuggestedPrompts(actions),
    [actions]
  );

  const filterEntries = Object.entries(contextSummary.filters);

  if (collapsed) {
    return (
      <div
        className="flex h-full w-11 shrink-0 flex-col items-center gap-2 border-l border-border bg-background py-3"
        data-assistant-collapsed="true"
        {...pageContext.view({ view: 'assistant.panel', label: 'Assistant' })}
      >
        {optionalStack && <CardStackObserver onCardsChange={setOpenCards} />}
        <Button
          size="icon"
          variant="outline"
          aria-label="Expand assistant"
          title="Expand assistant"
          onClick={() => setCollapsed(false)}
          className="size-8 rounded-xl border-border bg-muted text-foreground hover:bg-muted/80"
        >
          <PanelRightOpen className="size-4" />
        </Button>
        <div className="flex size-8 items-center justify-center rounded-xl border border-border bg-background text-foreground">
          <Bot className="size-4" />
        </div>
        {pendingConfirmation && (
          <Badge
            variant="destructive"
            className="px-1.5 py-0.5 text-[10px]"
            title="Confirmation required"
          >
            !
          </Badge>
        )}
        <span className="mt-auto text-[10px] font-medium text-muted-foreground [writing-mode:vertical-rl]">
          Assistant
        </span>
      </div>
    );
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
      data-assistant-collapsed="false"
      {...pageContext.view({ view: 'assistant.panel', label: 'Assistant' })}
    >
      {optionalStack && <CardStackObserver onCardsChange={setOpenCards} />}

      <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-foreground">
          <Bot className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-foreground">
            Assistant
          </h2>
          <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3 shrink-0" />
            {session.signedIn
              ? `RLS: ${session.email ?? session.userId}`
              : 'Session RLS (local)'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label="Reset conversation"
            title="Reset conversation"
            onClick={handleReset}
            className="size-7 border-border bg-background text-foreground hover:bg-muted"
          >
            <RotateCcw className="size-3.5" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Collapse assistant"
            title="Collapse assistant"
            onClick={() => setCollapsed(true)}
            className="size-7 border-border bg-background text-foreground hover:bg-muted"
          >
            <PanelRightClose className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="border-b border-border bg-muted/30 px-3 py-2">
        <button
          type="button"
          onClick={() => setContextExpanded((prev) => !prev)}
          className="flex w-full items-center gap-1.5 text-left text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          {contextExpanded ? (
            <ChevronDown className="size-3 shrink-0" />
          ) : (
            <ChevronRight className="size-3 shrink-0" />
          )}
          <span>Live context</span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            <Badge variant="outline" className="gap-1 font-mono text-[10px]">
              <Table2 className="size-2.5" />
              {contextSummary.activeTable ?? 'all'}
            </Badge>
            {contextSummary.openCard && (
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Layers className="size-2.5" />
                {contextSummary.openCard.title ?? contextSummary.openCard.id}
              </Badge>
            )}
            <Badge variant="secondary" className="gap-1 text-[10px]">
              <Wrench className="size-2.5" />
              {actions.length}
            </Badge>
          </div>
        </button>

        {contextExpanded && (
          <div className="mt-2 space-y-1 rounded-lg border border-border bg-background p-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Active table</span>
              <code className="font-mono text-foreground">
                {contextSummary.activeTable ?? 'none'}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Filters</span>
              <code className="truncate font-mono text-foreground">
                {filterEntries.length > 0
                  ? filterEntries
                      .map(([k, v]) => `${k}=${String(v)}`)
                      .join(', ')
                  : 'none'}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Selection</span>
              <code className="truncate font-mono text-foreground">
                {contextSummary.selection.length > 0
                  ? contextSummary.selection.join(', ')
                  : 'none'}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Open card</span>
              <code className="truncate font-mono text-foreground">
                {contextSummary.openCard
                  ? (contextSummary.openCard.title ??
                    contextSummary.openCard.id)
                  : 'none'}
              </code>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="px-3 pt-2.5">
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
        {messages.length === 0 && !streamMessage ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center">
            <div className="mb-2.5 flex size-9 items-center justify-center rounded-xl border border-border bg-background text-foreground">
              <Bot className="size-4" />
            </div>
            <p className="text-xs font-medium text-foreground">
              Ask about this workspace or run an action
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Reads live page context and runs plugin actions under your
              session.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendPrompt(prompt)}
                  className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground transition-colors hover:bg-muted"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message, index) => {
              if (message.role === 'toolResult') return null;
              if (message.role === 'user') {
                return (
                  <div
                    key={`msg-${index}`}
                    className="ml-6 rounded-xl bg-foreground px-3 py-2 text-background"
                  >
                    <p className="whitespace-pre-wrap">
                      {extractMessageText(message)}
                    </p>
                  </div>
                );
              }

              const text = extractMessageText(message);
              const calls = extractToolCalls(message);

              return (
                <div key={`msg-${index}`} className="space-y-1.5">
                  {calls.map((call) => {
                    const result = toolResultsById.get(call.id);
                    const resultText = result
                      ? extractMessageText(result)
                      : null;
                    return (
                      <div
                        key={call.id}
                        className="rounded-lg border border-border bg-muted/40 px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <code className="font-mono font-medium text-foreground">
                            {call.name}
                          </code>
                          <Badge
                            variant={
                              result?.isError ? 'destructive' : 'secondary'
                            }
                            className="text-[10px]"
                          >
                            {result
                              ? result.isError
                                ? 'error'
                                : 'done'
                              : pendingConfirmation?.toolCallId === call.id
                                ? 'awaiting confirmation'
                                : 'running'}
                          </Badge>
                        </div>
                        {Object.keys(call.arguments).length > 0 && (
                          <pre className="mt-1 overflow-x-auto rounded bg-background/80 px-1.5 py-1 font-mono text-[10px] text-muted-foreground">
                            {JSON.stringify(call.arguments)}
                          </pre>
                        )}
                        {resultText && (
                          <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
                            {resultText}
                          </p>
                        )}
                      </div>
                    );
                  })}
                  {text && (
                    <div className="mr-4 rounded-xl border border-border bg-card px-3 py-2 text-foreground">
                      <p className="whitespace-pre-wrap">{text}</p>
                    </div>
                  )}
                </div>
              );
            })}

            {streamMessage && extractMessageText(streamMessage) && (
              <div className="mr-4 rounded-xl border border-border bg-card px-3 py-2 text-foreground">
                <p className="whitespace-pre-wrap">
                  {extractMessageText(streamMessage)}
                </p>
              </div>
            )}

            {activeToolName && (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Wrench className="size-3 animate-pulse" />
                Running <code className="font-mono">{activeToolName}</code>…
              </div>
            )}
          </>
        )}

        {pendingConfirmation && (
          <div
            role="alertdialog"
            aria-label={`Confirm ${pendingConfirmation.label}`}
            className="rounded-xl border border-border bg-card p-3 shadow-xs"
          >
            <div className="flex items-start gap-2">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-foreground">
                <AlertTriangle className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-foreground">
                    Confirm {pendingConfirmation.label}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {pendingConfirmation.effect === 'destructive'
                      ? 'destructive'
                      : pendingConfirmation.bulk
                        ? 'bulk write'
                        : 'write'}
                  </Badge>
                </div>
                {pendingConfirmation.description && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {pendingConfirmation.description}
                  </p>
                )}
                <pre className="mt-2 max-h-28 overflow-auto rounded-md border border-border bg-muted/40 p-2 font-mono text-[10px] text-foreground">
                  {JSON.stringify(pendingConfirmation.params, null, 2)}
                </pre>
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  Executes under your signed-in session and RLS policies.
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleConfirmationDecision(true)}
                    className="gap-1 border-border bg-foreground text-background hover:bg-foreground/90"
                  >
                    <Check className="size-3.5" />
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleConfirmationDecision(false)}
                    className="gap-1 border-border bg-background text-foreground hover:bg-muted"
                  >
                    <X className="size-3.5" />
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void sendPrompt(draft);
        }}
        className="border-t border-border p-2.5"
      >
        <div className="flex items-end gap-1.5">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void sendPrompt(draft);
              }
            }}
            rows={2}
            placeholder="Ask about this view or run an action…"
            aria-label="Assistant prompt"
            className="min-h-[40px] flex-1 resize-none rounded-lg border border-input bg-background px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          {isStreaming ? (
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Stop"
              onClick={handleStop}
              className="size-9 shrink-0 border-border bg-background text-foreground hover:bg-muted"
            >
              <Square className="size-3.5" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              variant="outline"
              aria-label="Send"
              disabled={!draft.trim()}
              className="size-9 shrink-0 border-border bg-foreground text-background hover:bg-foreground/90 disabled:opacity-40"
            >
              <Send className="size-3.5" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

export default function AssistantPane({
  pane,
  store,
}: PaneProps<AssistantPaneContext>) {
  const handleCollapsedChange = useCallback(
    (next: boolean) => {
      store.run(next ? 'assistant.collapse' : 'assistant.expand', {
        id: pane.id,
      });
    },
    [store, pane.id]
  );

  const handleQueuedPromptConsumed = useCallback(() => {
    if (!pane.context.queuedPrompt) return;
    store.run('assistant.clear-prompt', { id: pane.id });
  }, [store, pane.id, pane.context.queuedPrompt]);

  return (
    <AssistantPanel
      store={store}
      collapsed={Boolean(pane.context.collapsed)}
      onCollapsedChange={handleCollapsedChange}
      queuedPrompt={pane.context.queuedPrompt}
      onQueuedPromptConsumed={handleQueuedPromptConsumed}
      registrationId={`assistant:${pane.id}`}
    />
  );
}
