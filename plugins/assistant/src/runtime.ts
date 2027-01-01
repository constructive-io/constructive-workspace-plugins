import type { AgentOptions } from '@agentic-kit/agent';
import {
  createAssistantMessage,
  createAssistantMessageEventStream,
  type AssistantMessage,
  type Context,
  type JsonValue,
  type Message,
  type ModelDescriptor,
  type ToolCallContent,
  type ToolDefinition,
} from '@agentic-kit/protocol';

import type { AssistantSessionInfo } from './context.ts';

export const DEFAULT_ASSISTANT_MODEL: ModelDescriptor = {
  id: 'workspace-local',
  name: 'Workspace Assistant',
  api: 'workspace-local',
  provider: 'constructive-workspace',
  baseUrl: 'local://workspace-assistant',
  input: ['text'],
  reasoning: false,
  tools: true,
};

export interface AssistantService {
  model: ModelDescriptor;
  streamFn: NonNullable<AgentOptions['streamFn']>;
  systemPrompt?: string;
  maxSteps: number;
  confirmAllWrites: boolean;
  requireSignedInForWrites: boolean;
  resolveSession?: () => AssistantSessionInfo;
}

export interface CreateAssistantServiceOptions {
  model?: ModelDescriptor;
  streamFn?: AgentOptions['streamFn'];
  systemPrompt?: string;
  maxSteps?: number;
  confirmAllWrites?: boolean;
  requireSignedInForWrites?: boolean;
  resolveSession?: () => AssistantSessionInfo;
}

function getUserMessageText(message: Message): string {
  if (message.role !== 'user') return '';
  if (typeof message.content === 'string') return message.content;
  return message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}

function getToolResultText(message: Extract<Message, { role: 'toolResult' }>): string {
  return message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');
}

function parseExplicitToolCommand(
  input: string,
  tools: readonly ToolDefinition[]
): { tool: ToolDefinition; args: Record<string, JsonValue | undefined> } | null {
  const trimmed = input.trim();
  const match = trimmed.match(/^(?:\/run\s+)?([a-zA-Z0-9_.-]+)(?:\s+([\s\S]+))?$/);
  if (!match) return null;
  const [, rawName, rawArgs] = match;
  const tool = tools.find((t) => t.name === rawName);
  if (!tool) return null;
  if (!rawArgs) {
    return { tool, args: {} };
  }
  const argText = rawArgs.trim();
  if (argText.startsWith('{')) {
    try {
      const parsed = JSON.parse(argText) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          tool,
          args: parsed as Record<string, JsonValue | undefined>,
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

function extractContextLines(systemPrompt: string | undefined): string[] {
  if (!systemPrompt) return [];
  const lines = systemPrompt.split('\n');
  const start = lines.findIndex((line) =>
    line.startsWith('Live workspace context:')
  );
  if (start === -1) return [];
  const result: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (line.trim() === '') break;
    result.push(line);
  }
  return result;
}

const TABLE_NAME_STOPWORDS = new Set([
  'all',
  'me',
  'us',
  'it',
  'this',
  'that',
  'the',
  'a',
  'an',
  'my',
  'current',
  'live',
  'page',
  'context',
  'status',
  'session',
  'state',
  'selection',
  'filter',
  'filters',
  'card',
  'cards',
  'tools',
  'actions',
  'help',
  'what',
  'forms',
  'form',
  'table',
  'tables',
]);

function isInformationalQuestion(prompt: string): boolean {
  const lower = prompt.toLowerCase().trim();
  if (
    /^(?:how|what|what's|whats|why|where|when|who|which|can you explain|could you explain|explain|describe|tell me|show me what|is there)\b/i.test(
      lower
    )
  ) {
    return true;
  }
  if (
    /^(?:show|view|display|print|check|inspect)\s+(?:me\s+)?(?:the\s+)?(?:current\s+|live\s+)?(?:page\s+|workspace\s+)?(?:context|status|session|state|selection|filters?|cards?|tools?|actions?|help)\b/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

function inferToolCallFromPrompt(
  prompt: string,
  tools: readonly ToolDefinition[]
): { tool: ToolDefinition; args: Record<string, JsonValue | undefined> } | null {
  const explicit = parseExplicitToolCommand(prompt, tools);
  if (explicit) return explicit;

  if (isInformationalQuestion(prompt)) return null;

  const lower = prompt.toLowerCase().trim();

  // Filter table intent (e.g. "filter by contacts", "show contacts", "show all tables", "clear filter")
  const selectTableTool = tools.find(
    (t) =>
      t.name === 'forms_select_table' ||
      t.name.endsWith('_select_table') ||
      t.name.endsWith('_filter_table')
  );
  if (selectTableTool) {
    if (
      /\b(all tables|clear filter|reset filter|show all)\b/i.test(lower)
    ) {
      return { tool: selectTableTool, args: { table: '' } };
    }
    const tableMatch = prompt.match(
      /\b(?:filter(?:\s+forms)?(?:\s+by|\s+to)?|select\s+table|show(?:\s+(?:forms|table)\s+(?:for|by))?)\s+["']?([a-zA-Z0-9_-]+)["']?/i
    );
    if (
      tableMatch?.[1] &&
      !TABLE_NAME_STOPWORDS.has(tableMatch[1].toLowerCase())
    ) {
      return { tool: selectTableTool, args: { table: tableMatch[1] } };
    }
  }

  // Open Form Builder / create or edit form intent
  const openBuilderTool = tools.find(
    (t) => t.name === 'forms_open_builder' || t.name.includes('open_builder')
  );
  if (openBuilderTool) {
    const editMatch = prompt.match(
      /\bedit(?:\s+form)?\s+["']?([a-zA-Z0-9_-]+)["']?/i
    );
    if (editMatch?.[1]) {
      return { tool: openBuilderTool, args: { slug: editMatch[1] } };
    }
    const createMatch = prompt.match(
      /\b(?:create|new|open)(?:\s+a)?(?:\s+new)?\s+(?:form|builder)(?:\s+(?:for|on|bound to)\s+["']?([a-zA-Z0-9_-]+)["']?)?/i
    );
    if (createMatch) {
      const table = createMatch[1];
      return {
        tool: openBuilderTool,
        args: table ? { table } : {},
      };
    }
  }

  // Publish form intent
  const publishTool = tools.find(
    (t) => t.name === 'forms_publish' || t.name.endsWith('_publish')
  );
  if (publishTool) {
    const pubMatch = prompt.match(
      /\bpublish(?:\s+form)?\s+["']?([a-zA-Z0-9_-]+)["']?/i
    );
    if (pubMatch?.[1]) {
      return { tool: publishTool, args: { slug: pubMatch[1] } };
    }
  }

  // Bulk / destructive delete or clear intent
  const destructiveTool = tools.find((t) =>
    /\b(delete|remove|clear|purge|bulk)\b/i.test(t.name)
  );
  if (
    destructiveTool &&
    /\b(delete|remove|clear|purge|bulk)\b/i.test(lower)
  ) {
    const slugMatches = Array.from(
      prompt.matchAll(/\b([a-z0-9]+-[a-z0-9-]+)\b/gi)
    ).map((m) => m[1]!);
    const props = destructiveTool.parameters.properties ?? {};
    const args: Record<string, JsonValue | undefined> = {};
    if ('slugs' in props) {
      args.slugs = slugMatches;
    } else if ('ids' in props) {
      args.ids = slugMatches;
    } else if ('all' in props && /\ball\b/i.test(lower)) {
      args.all = true;
    }
    return { tool: destructiveTool, args };
  }

  return null;
}

let localCallCounter = 0;

function emitTextResponse(
  model: ModelDescriptor,
  text: string
) {
  const eventStream = createAssistantMessageEventStream();
  queueMicrotask(() => {
    const partial: AssistantMessage = {
      ...createAssistantMessage(model),
      content: [{ type: 'text', text: '' }],
      stopReason: 'stop',
    };
    eventStream.push({ type: 'start', partial });
    eventStream.push({ type: 'text_start', contentIndex: 0, partial });
    const updated: AssistantMessage = {
      ...partial,
      content: [{ type: 'text', text }],
    };
    eventStream.push({
      type: 'text_delta',
      contentIndex: 0,
      delta: text,
      partial: updated,
    });
    eventStream.push({
      type: 'text_end',
      contentIndex: 0,
      content: text,
      partial: updated,
    });
    eventStream.push({ type: 'done', reason: 'stop', message: updated });
  });
  return eventStream;
}

function emitToolCallResponse(
  model: ModelDescriptor,
  toolCall: ToolCallContent
) {
  const eventStream = createAssistantMessageEventStream();
  queueMicrotask(() => {
    const partial: AssistantMessage = {
      ...createAssistantMessage(model),
      content: [toolCall],
      stopReason: 'toolUse',
    };
    eventStream.push({ type: 'start', partial });
    eventStream.push({ type: 'toolcall_start', contentIndex: 0, partial });
    eventStream.push({
      type: 'toolcall_end',
      contentIndex: 0,
      toolCall,
      partial,
    });
    eventStream.push({ type: 'done', reason: 'toolUse', message: partial });
  });
  return eventStream;
}

export function createLocalAssistantStreamFn(): NonNullable<
  AgentOptions['streamFn']
> {
  return (model: ModelDescriptor, context: Context) => {
    const messages = context.messages;
    const tools = context.tools ?? [];
    const last = messages[messages.length - 1];

    if (last && last.role === 'toolResult') {
      const trailingResults: Array<Extract<Message, { role: 'toolResult' }>> = [];
      for (let i = messages.length - 1; i >= 0; i -= 1) {
        const msg = messages[i]!;
        if (msg.role === 'toolResult') {
          trailingResults.unshift(msg);
        } else {
          break;
        }
      }
      const summary = trailingResults
        .map((res) => {
          const body = getToolResultText(res);
          return res.isError
            ? `Action ${res.toolName} failed: ${body}`
            : body || `Completed ${res.toolName}.`;
        })
        .join('\n');
      return emitTextResponse(model, summary);
    }

    const userText = last ? getUserMessageText(last) : '';
    const inferred = inferToolCallFromPrompt(userText, tools);
    if (inferred) {
      localCallCounter += 1;
      const toolCall: ToolCallContent = {
        type: 'toolCall',
        id: `local_call_${localCallCounter}`,
        name: inferred.tool.name,
        arguments: inferred.args,
        rawArguments: JSON.stringify(inferred.args),
      };
      return emitToolCallResponse(model, toolCall);
    }

    if (
      /\b(context|what(?:'s| is)\s+(?:on|open|selected)|status|page|tools)\b/i.test(
        userText
      )
    ) {
      const contextLines = extractContextLines(context.systemPrompt);
      const toolNames = tools.map((t) => t.name);
      const reply = [
        'Current workspace context:',
        ...(contextLines.length > 0 ? contextLines : ['- No context reported.']),
        toolNames.length > 0
          ? `\nAvailable tools (${toolNames.length}): ${toolNames.join(', ')}`
          : '\nNo plugin actions are currently registered.',
      ].join('\n');
      return emitTextResponse(model, reply);
    }

    const toolList =
      tools.length > 0
        ? `Available actions: ${tools.map((t) => t.name).join(', ')}. Try asking to filter a table, open the Form Builder, publish a form, or run /run <tool_name> {json}.`
        : 'No plugin actions are registered in the current view yet.';
    return emitTextResponse(model, toolList);
  };
}

export function createAssistantService(
  options: CreateAssistantServiceOptions = {}
): AssistantService {
  return {
    model: options.model ?? DEFAULT_ASSISTANT_MODEL,
    streamFn: options.streamFn ?? createLocalAssistantStreamFn(),
    systemPrompt: options.systemPrompt,
    maxSteps: options.maxSteps ?? 8,
    confirmAllWrites: options.confirmAllWrites ?? false,
    requireSignedInForWrites: options.requireSignedInForWrites ?? false,
    resolveSession: options.resolveSession,
  };
}
