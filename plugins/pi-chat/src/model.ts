export type Prompt = { id: string; text: string };
export type Tool = {
  id: string;
  name: string;
  status: 'running' | 'done' | 'error' | 'denied';
  input?: string;
  output?: string;
  approval?: { title: string; detail?: string };
};
export type Part =
  { type: 'text' | 'thinking'; text: string } | { type: 'tool'; id: string };
export type Message =
  | (Prompt & { role: 'user'; steered?: boolean })
  | { id: string; role: 'assistant'; parts: Part[]; streaming: boolean };
export type ChatSettings = {
  model: string;
  models: { value: string; label: string }[];
  thinking: string;
  thinkingLevels: string[];
  context?: { tokens: number | null; contextWindow: number };
};
export type ChatState = {
  status: 'idle' | 'running' | 'stopping';
  messages: Message[];
  tools: Tool[];
  queue: Prompt[];
  error: string | null;
  settings?: ChatSettings;
};
export const emptyChat: ChatState = {
  status: 'idle',
  messages: [],
  tools: [],
  queue: [],
  error: null,
};

export type ChatEvent =
  | { type: 'run'; status: ChatState['status']; error?: string }
  | { type: 'message'; message: Message }
  | { type: 'tool'; tool: Tool }
  | { type: 'queued'; prompt: Prompt }
  | { type: 'dequeued'; id: string }
  | { type: 'settings'; settings: ChatSettings };

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  if (!items.some(({ id }) => id === item.id)) return [...items, item];
  return items.map((current) => (current.id === item.id ? item : current));
}

export function reduceChat(state: ChatState, event: ChatEvent): ChatState {
  switch (event.type) {
    case 'run':
      if (event.status !== 'idle')
        return { ...state, status: event.status, error: null };
      return {
        ...state,
        status: 'idle',
        error: event.error ?? null,
        messages: state.messages.map((message) =>
          message.role === 'assistant' && message.streaming
            ? { ...message, streaming: false }
            : message
        ),
        tools: state.tools.map((tool) =>
          tool.status === 'running'
            ? {
                ...tool,
                status: 'error',
                approval: undefined,
                output: tool.output ?? 'Tool did not finish.',
              }
            : tool
        ),
      };
    case 'message':
      return { ...state, messages: upsert(state.messages, event.message) };
    case 'tool':
      return { ...state, tools: upsert(state.tools, event.tool) };
    case 'queued':
      return { ...state, queue: [...state.queue, event.prompt] };
    case 'dequeued':
      return {
        ...state,
        queue: state.queue.filter(({ id }) => id !== event.id),
      };
    case 'settings':
      return { ...state, settings: event.settings };
  }
}

export interface PiChatSession {
  getSnapshot(): ChatState;
  subscribe(listener: () => void): () => void;
  send(text: string): Promise<void>;
  stop(): Promise<void>;
  steer(promptId: string): Promise<void>;
  remove(promptId: string): Promise<void>;
  approve(toolId: string, approved: boolean): Promise<void>;
  setModel?(model: string): Promise<void>;
  setThinking?(level: string): Promise<void>;
}

export type PiChatSummary = {
  id: string;
  title: string;
  source?: 'local' | 'synced' | 'remote';
};
export interface PiChatService {
  mode: 'live' | 'demo';
  getSession(id: string): PiChatSession;
  listSessions(): PiChatSummary[];
  subscribe(listener: () => void): () => void;
  createSession(): PiChatSummary;
}
