import type { IncomingMessage, ServerResponse } from 'node:http';
import { piHarness, type StartRunOptions } from '@agentic-kit/pi';
import type {
  AgentSessionEvent,
  ExtensionFactory,
} from '@earendil-works/pi-coding-agent';
import type { Message, Part, PiChatSession, Prompt, Tool } from './model.ts';
import { createSession } from './session.ts';

export const loadPiRuntime = () => import('@earendil-works/pi-coding-agent');

type ToolPolicy = (
  name: string,
  input: Record<string, unknown>
) => boolean | Promise<boolean>;

type ScopedModels = NonNullable<
  NonNullable<StartRunOptions['session']>['scopedModels']
>;

function format(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

export async function createPiHarnessSession(
  options: StartRunOptions,
  allowTool: ToolPolicy,
  loadScopedModels?: () => Promise<ScopedModels>
) {
  const approvals = new Map<string, (approved: boolean) => void>();
  const tools = new Map<string, Tool>();
  const steers: Prompt[] = [];
  let activeSignal: AbortSignal | undefined;
  let assistantId = '';
  let sequence = 0;
  let failure: string | undefined;

  function updateTool(tool: Tool) {
    tools.set(tool.id, tool);
    emit({ type: 'tool', tool });
  }

  const confirm: ExtensionFactory = (pi) => {
    pi.on(
      'tool_call',
      async ({ toolCallId: id, toolName: name, input: args }) => {
        const input: Record<string, unknown> = args;
        const tool: Tool = {
          id,
          name,
          input: format(input),
          status: 'running',
        };
        if (
          !activeSignal ||
          activeSignal.aborted ||
          !(await allowTool(name, input)) ||
          activeSignal.aborted
        ) {
          const output =
            'This tool or its arguments are outside the allowed workspace policy.';
          updateTool({ ...tool, status: 'denied', output });
          return { block: true, reason: output };
        }
        const approved = await new Promise<boolean>((resolve) => {
          approvals.set(id, resolve);
          updateTool({
            ...tool,
            approval: {
              title: `Allow Pi to run ${name}?`,
              detail:
                typeof input.path === 'string' && name === 'read'
                  ? input.path
                  : typeof input.command === 'string'
                    ? input.command
                    : tool.input,
            },
          });
        });
        approvals.delete(id);
        if (!approved || activeSignal?.aborted) {
          const output = activeSignal?.aborted
            ? 'The turn was stopped.'
            : 'You declined this tool request.';
          updateTool({ ...tool, status: 'denied', output });
          return { block: true, reason: output };
        }
        updateTool(tool);
      }
    );
  };

  const { session, emit, close } = createSession({
    async prompt(prompt, signal) {
      failure = undefined;
      activeSignal = signal;
      try {
        if (loadScopedModels) {
          await refreshModels();
          signal.throwIfAborted();
          if (!models.length)
            throw new Error('Connect an inference provider before sending.');
        }
        emit({ type: 'message', message: { ...prompt, role: 'user' } });
        await native.prompt(prompt.text, { expandPromptTemplates: false });
        if (failure) throw new Error(failure);
      } finally {
        activeSignal = undefined;
        steers.length = 0;
      }
    },
    async steer(prompt) {
      if (!native.isStreaming) return false;
      steers.push(prompt);
      try {
        await native.steer(prompt.text);
        return true;
      } catch (error) {
        steers.splice(steers.indexOf(prompt), 1);
        throw error;
      }
    },
    async stop() {
      native.clearQueue();
      approvals.forEach((resolve) => resolve(false));
      await native.abort();
    },
    async approve(id, approved) {
      approvals.get(id)?.(approved);
    },
  });
  const run = await piHarness.startRun({
    ...options,
    extensions: [...(options.extensions ?? []), confirm],
  });
  const native = run.session;
  const modelKey = (model: { provider: string; id: string }) =>
    `${model.provider}/${model.id}`;
  let models = (options.session?.scopedModels ?? []).map(
    ({ model }) => model
  );
  async function refreshModels(requested?: string) {
    if (loadScopedModels) {
      const scope = await loadScopedModels();
      models = scope.map(({ model }) => model);
      native.setScopedModels(scope);
    }
    const current = native.model && modelKey(native.model);
    const next =
      models.find((model) => modelKey(model) === requested) ??
      (loadScopedModels &&
        (models.find((model) => modelKey(model) === current) ?? models[0]));
    if (next && modelKey(next) !== current) await native.setModel(next);
    refreshSettings();
  }
  function refreshSettings() {
    if (!native.model) return;
    const available =
      loadScopedModels || models.length ? models : [native.model];
    emit({
      type: 'settings',
      settings: {
        model: modelKey(native.model),
        models: available.map((model) => ({
          value: modelKey(model),
          label: model.name,
        })),
        thinking: native.thinkingLevel,
        thinkingLevels: native.getAvailableThinkingLevels(),
        context: native.getContextUsage(),
      },
    });
  }
  refreshSettings();
  const unsubscribe = native.subscribe((event: AgentSessionEvent) => {
    switch (event.type) {
      case 'message_start':
        if (event.message.role === 'assistant')
          assistantId = `assistant-${++sequence}`;
        if (event.message.role === 'user' && steers.length) {
          const content =
            typeof event.message.content === 'string'
              ? event.message.content
              : event.message.content
                  .flatMap((part) => (part.type === 'text' ? [part.text] : []))
                  .join('');
          const index = steers.findIndex((prompt) => prompt.text === content);
          if (index !== -1) {
            const [prompt] = steers.splice(index, 1);
            if (prompt)
              emit({
                type: 'message',
                message: { ...prompt, role: 'user', steered: true },
              });
          }
        }
        break;
      case 'message_update':
      case 'message_end': {
        const { message } = event;
        if (message.role !== 'assistant') break;
        const parts: Part[] = [];
        for (const part of message.content) {
          if (part.type === 'text' && part.text)
            parts.push({ type: 'text', text: part.text });
          if (part.type === 'thinking' && part.thinking)
            parts.push({ type: 'thinking', text: part.thinking });
          if (part.type === 'toolCall') {
            parts.push({ type: 'tool', id: part.id });
            if (!tools.has(part.id))
              updateTool({
                id: part.id,
                name: part.name,
                status: 'running',
                input: format(part.arguments),
              });
          }
        }
        if (event.type === 'message_end') {
          failure =
            message.stopReason === 'error'
              ? 'The Pi provider could not complete this turn.'
              : undefined;
          refreshSettings();
        }
        const normalized: Message = {
          id: assistantId,
          role: 'assistant',
          parts,
          streaming: event.type === 'message_update',
        };
        emit({ type: 'message', message: normalized });
        break;
      }
      case 'tool_execution_update':
      case 'tool_execution_end': {
        const tool = tools.get(event.toolCallId);
        if (!tool || tool.status === 'denied' || tool.approval) break;
        const result =
          event.type === 'tool_execution_end'
            ? event.result
            : event.partialResult;
        const details = result?.details;
        const output =
          details && typeof details.diff === 'string'
            ? details.diff
            : result?.content
                ?.map((item: { type: string; text?: string }) =>
                  item.type === 'text' ? item.text : `[${item.type}]`
                )
                .join('\n');
        updateTool({
          ...tool,
          output,
          status:
            event.type === 'tool_execution_update'
              ? 'running'
              : event.isError
                ? 'error'
                : 'done',
        });
        break;
      }
    }
  });
  return {
    session: {
      ...session,
      async setModel(id) {
        if (session.getSnapshot().status !== 'idle') return;
        await refreshModels(id);
      },
      async setThinking(level) {
        if (session.getSnapshot().status !== 'idle') return;
        const supported = native
          .getAvailableThinkingLevels()
          .find((candidate) => candidate === level);
        if (!supported) return;
        native.setThinkingLevel(supported);
        refreshSettings();
      },
    } satisfies PiChatSession,
    async close() {
      try {
        await close();
      } finally {
        unsubscribe();
        await run.close();
      }
    },
  };
}

const json = (response: ServerResponse, status: number) => {
  response.writeHead(status, { 'Cache-Control': 'no-store' });
  response.end();
};

export async function servePiChat(
  request: IncomingMessage,
  response: ServerResponse,
  resolve: () => Promise<PiChatSession | undefined>,
  authorize: () => boolean | Promise<boolean>
) {
  if (!(await authorize())) return json(response, 403);
  if (request.method !== 'GET' && request.method !== 'POST')
    return json(response, 405);
  if (request.method === 'GET') {
    const session = await resolve();
    if (!session) return json(response, 404);
    if (response.destroyed) return;
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    let blocked = false;
    let dirty = false;
    function write() {
      if (response.destroyed) return;
      if (blocked) {
        dirty = true;
        return;
      }
      dirty = false;
      blocked = !response.write(
        `data: ${JSON.stringify(session!.getSnapshot())}\n\n`
      );
    }
    response.on('drain', () => {
      blocked = false;
      if (dirty) write();
    });
    const unsubscribe = session.subscribe(write);
    const heartbeat = setInterval(() => {
      if (!blocked && !response.destroyed)
        blocked = !response.write(': keep-alive\n\n');
    }, 15_000);
    heartbeat.unref();
    response.once('close', () => {
      unsubscribe();
      clearInterval(heartbeat);
    });
    write();
    return;
  }

  if (request.headers['content-type'] !== 'application/json')
    return json(response, 415);
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += bytes.length;
    if (length > 32_000) return json(response, 413);
    chunks.push(bytes);
  }
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
  } catch {
    return json(response, 400);
  }
  if (!data || typeof data !== 'object') return json(response, 400);
  const session = await resolve();
  if (!session) return json(response, 404);
  const { action, id, text, approved } = data;
  if (action === 'send' && typeof text === 'string' && text.trim())
    await session.send(text);
  else if (action === 'stop') await session.stop();
  else if (action === 'steer' && typeof id === 'string')
    await session.steer(id);
  else if (action === 'remove' && typeof id === 'string')
    await session.remove(id);
  else if (
    action === 'approve' &&
    typeof id === 'string' &&
    typeof approved === 'boolean'
  )
    await session.approve(id, approved);
  else if (action === 'model' && typeof id === 'string' && session.setModel)
    await session.setModel(id);
  else if (
    action === 'thinking' &&
    typeof id === 'string' &&
    session.setThinking
  )
    await session.setThinking(id);
  else return json(response, 400);
  return json(response, 204);
}
