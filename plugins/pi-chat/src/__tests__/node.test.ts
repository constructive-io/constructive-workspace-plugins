import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';

import { piHarness } from '@agentic-kit/pi';
import { expect, it, vi } from 'vitest';

import {
  createPiHarnessSession,
  loadPiRuntime,
  type PiChatHost,
  servePiChat,
} from '../node.ts';
import { createSession } from '../session.ts';

it('delivers UTF-8 prompts even when a character spans body chunks', async () => {
  const text = 'Read café notes';
  const body = Buffer.from(JSON.stringify({ action: 'send', text }));
  const split = body.indexOf(Buffer.from('é')) + 1;
  const request = Object.assign(
    Readable.from([body.subarray(0, split), body.subarray(split)]),
    { method: 'POST', headers: { 'content-type': 'application/json' } }
  ) as IncomingMessage;
  const response = { writeHead: vi.fn(), end: vi.fn() };
  const prompt = vi.fn(async () => {});
  const { session } = createSession({
    prompt,
    steer: async () => false,
    stop: async () => {},
    approve: async () => {},
  });
  await servePiChat(
    request,
    response as unknown as ServerResponse,
    async () => session,
    () => true
  );
  expect(response.writeHead).toHaveBeenCalledWith(204, expect.any(Object));
  expect(prompt).toHaveBeenCalledWith(
    expect.objectContaining({ text }),
    expect.any(AbortSignal)
  );
});

it('refreshes the model scope before each turn and replaces a disconnected model', async () => {
  type LoadModels = NonNullable<Parameters<typeof createPiHarnessSession>[2]>;
  type Model = Awaited<ReturnType<LoadModels>>[number]['model'];
  const before: Model = {
    provider: 'first',
    id: 'old',
    name: 'Old',
    api: 'openai-completions',
    baseUrl: 'https://example.test',
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    reasoning: false,
    contextWindow: 1024,
    maxTokens: 128,
  };
  const after: Model = {
    ...before,
    provider: 'second',
    id: 'new',
    name: 'New',
  };
  const native = {
    model: before,
    setModel: vi.fn(async (model: typeof before) => {
      native.model = model;
    }),
    setScopedModels: vi.fn(),
    subscribe: () => () => {},
    getAvailableThinkingLevels: () => [],
    getContextUsage: () => undefined,
    prompt: vi.fn(async () => {}),
    sessionManager: { getBranch: () => [] },
  };
  const start = vi.spyOn(piHarness, 'startRun').mockResolvedValue({
    session: native,
    close: async () => {},
  } as unknown as Awaited<ReturnType<typeof piHarness.startRun>>);
  const load = vi.fn(async () => [{ model: after }]);
  const options = { session: { scopedModels: [{ model: before }] } };
  const chat = await createPiHarnessSession(
    options as Parameters<typeof createPiHarnessSession>[0],
    () => true,
    load
  );
  try {
    await chat.session.send('Test');
    await vi.waitFor(() => expect(native.prompt).toHaveBeenCalledOnce());
    expect(native.setModel).toHaveBeenCalledWith(after);
    expect(chat.session.getSnapshot().settings).toMatchObject({
      model: 'second/new',
      models: [{ value: 'second/new', label: 'New' }],
    });
    await vi.waitFor(() =>
      expect(chat.session.getSnapshot().status).toBe('idle')
    );
    load.mockResolvedValueOnce([]);
    await chat.session.send('No connected provider');
    await vi.waitFor(() =>
      expect(chat.session.getSnapshot().error).toBe(
        'Connect an inference provider before sending.'
      )
    );
    expect(native.prompt).toHaveBeenCalledOnce();
    expect(chat.session.getSnapshot().settings?.models).toEqual([]);
  } finally {
    await chat.close();
    start.mockRestore();
  }
});

it('starts and closes a host-owned run and restores its transcript before the first send', async () => {
  const pi = await loadPiRuntime();
  const close = vi.fn(async () => {});
  const prompt = vi.fn(async () => {});
  const sessionManager = pi.SessionManager.inMemory();
  const messages = [
    { role: 'user', content: [{ type: 'text', text: 'Saved question' }] },
    {
      role: 'assistant',
      content: [
        { type: 'text', text: 'Saved answer' },
        { type: 'toolCall', id: 'saved-tool', name: 'read', arguments: {} },
      ],
    },
    {
      role: 'toolResult',
      toolCallId: 'saved-tool',
      content: [{ type: 'text', text: 'Saved result' }],
      isError: false,
    },
  ] as const;
  for (const message of messages) {
    sessionManager.appendMessage(
      message as unknown as Parameters<typeof sessionManager.appendMessage>[0]
    );
  }
  const native = {
    sessionManager,
    subscribe: () => () => {},
    prompt,
  } as unknown as Awaited<ReturnType<PiChatHost>>['session'];
  const start = vi.fn<PiChatHost>(async () => ({ session: native, close }));
  const extension = vi.fn();
  const chat = await createPiHarnessSession(
    { runId: 'restored', pi, extensions: [extension] },
    () => false,
    undefined,
    start
  );
  try {
    expect(start).toHaveBeenCalledWith({
      runId: 'restored',
      pi: expect.any(Object),
      extensions: [extension, expect.any(Function)],
    });
    expect(chat.session.getSnapshot()).toMatchObject({
      status: 'idle',
      messages: [
        { role: 'user', text: 'Saved question' },
        {
          role: 'assistant',
          parts: [
            { type: 'text', text: 'Saved answer' },
            { type: 'tool', id: 'saved-tool' },
          ],
          streaming: false,
        },
      ],
      tools: [{ id: 'saved-tool', status: 'done', output: 'Saved result' }],
    });
    await chat.session.send('Follow up');
    expect(prompt).toHaveBeenCalledOnce();
    expect(chat.session.getSnapshot().messages).toHaveLength(3);
    await vi.waitFor(() =>
      expect(chat.session.getSnapshot().status).toBe('idle')
    );
  } finally {
    await chat.close();
  }
  expect(close).toHaveBeenCalledOnce();
});

it('restores messages before the latest compaction on the active branch', async () => {
  const pi = await loadPiRuntime();
  const sessionManager = pi.SessionManager.inMemory();
  const append = (content: string) =>
    sessionManager.appendMessage({ role: 'user', content, timestamp: 0 });
  const earlier = append('Earlier question');
  append('Abandoned branch');
  sessionManager.branch(earlier);
  const kept = append('Kept question');
  sessionManager.appendCompaction('Summary', kept, 100);
  append('Latest question');
  const messages = sessionManager.buildSessionContext().messages;
  expect(messages).not.toContainEqual(
    expect.objectContaining({ content: 'Earlier question' })
  );
  const start: PiChatHost = async () => ({
    session: {
      sessionManager,
      messages,
      subscribe: () => () => {},
    } as unknown as Awaited<ReturnType<PiChatHost>>['session'],
    close: async () => {},
  });
  const chat = await createPiHarnessSession(
    { runId: 'compacted', pi },
    () => false,
    undefined,
    start
  );
  try {
    expect(
      chat.session
        .getSnapshot()
        .messages.map((message) => message.role === 'user' && message.text)
    ).toEqual(['Earlier question', 'Kept question', 'Latest question']);
  } finally {
    await chat.close();
  }
});

it('restores the rendered diff from an edit tool result', async () => {
  const pi = await loadPiRuntime();
  const sessionManager = pi.SessionManager.inMemory();
  sessionManager.appendMessage({
    role: 'assistant',
    content: [{ type: 'toolCall', id: 'edit-1', name: 'edit', arguments: {} }],
  } as Parameters<typeof sessionManager.appendMessage>[0]);
  const diff = '-old content\n+new content';
  sessionManager.appendMessage({
    role: 'toolResult',
    toolCallId: 'edit-1',
    toolName: 'edit',
    content: [{ type: 'text', text: 'Edited a file.' }],
    details: { diff },
    isError: false,
    timestamp: 0,
  });
  const start: PiChatHost = async () => ({
    session: {
      sessionManager,
      subscribe: () => () => {},
    } as unknown as Awaited<ReturnType<PiChatHost>>['session'],
    close: async () => {},
  });
  const chat = await createPiHarnessSession(
    { runId: 'edited', pi },
    () => false,
    undefined,
    start
  );
  try {
    expect(chat.session.getSnapshot().tools).toMatchObject([
      { id: 'edit-1', name: 'edit', status: 'done', output: diff },
    ]);
  } finally {
    await chat.close();
  }
});

it('restores saved messages when older entries are missing content', async () => {
  const pi = await loadPiRuntime();
  const sessionManager = pi.SessionManager.inMemory();
  type SavedMessage = Parameters<typeof sessionManager.appendMessage>[0];
  sessionManager.appendMessage({
    role: 'user',
    content: null,
  } as unknown as SavedMessage);
  sessionManager.appendMessage({ role: 'assistant' } as SavedMessage);
  sessionManager.appendMessage({
    role: 'user',
    content: 'Next question',
    timestamp: 0,
  });
  const start: PiChatHost = async () => ({
    session: {
      sessionManager,
      subscribe: () => () => {},
    } as unknown as Awaited<ReturnType<PiChatHost>>['session'],
    close: async () => {},
  });
  const chat = await createPiHarnessSession(
    { runId: 'legacy', pi },
    () => false,
    undefined,
    start
  );
  try {
    expect(chat.session.getSnapshot().messages).toMatchObject([
      { role: 'user', text: '' },
      { role: 'assistant', parts: [], streaming: false },
      { role: 'user', text: 'Next question' },
    ]);
  } finally {
    await chat.close();
  }
});
