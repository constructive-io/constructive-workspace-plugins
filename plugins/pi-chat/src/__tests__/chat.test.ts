import { describe, expect, it, vi } from 'vitest';

import { createDemoSession } from '../demo.ts';
import {
  type ChatEvent,
  emptyChat,
  type Message,
  reduceChat,
} from '../model.ts';

describe('Pi chat', () => {
  it('preserves the message position and partial answer when a run ends', () => {
    const answer: Message = {
      id: 'a',
      role: 'assistant',
      streaming: true,
      parts: [{ type: 'text', text: 'first' }],
    };
    const running: ChatEvent[] = [
      { type: 'run', status: 'running' },
      { type: 'message', message: answer },
      {
        type: 'tool',
        tool: {
          id: 't',
          name: 'read',
          status: 'running',
          approval: { title: 'Allow?' },
        },
      },
      {
        type: 'message',
        message: {
          ...answer,
          parts: [{ type: 'text', text: 'partial answer' }],
        },
      },
    ];
    const state = running.reduce(reduceChat, emptyChat);
    const settled = reduceChat(state, { type: 'run', status: 'idle' });
    expect(settled.messages).toEqual([
      {
        ...answer,
        streaming: false,
        parts: [{ type: 'text', text: 'partial answer' }],
      },
    ]);
    expect(settled.tools[0]).toMatchObject({
      status: 'error',
      approval: undefined,
    });
    expect(state.tools[0]?.approval).toEqual({ title: 'Allow?' });
  });

  it('lets the user steer a queued follow-up into an approved turn and stop the next turn', async () => {
    vi.useFakeTimers();
    try {
      const session = createDemoSession(20);
      await session.setThinking('off');
      await session.send('Read README');
      await vi.advanceTimersByTimeAsync(60);
      const approval = session.getSnapshot().tools[0];
      expect(approval?.approval).toBeDefined();
      expect(
        session
          .getSnapshot()
          .messages.find((message) => message.role === 'assistant')
      ).toMatchObject({
        parts: [{ type: 'text' }, { type: 'tool' }],
      });
      await session.send('Focus on the setup commands');
      const queued = session.getSnapshot().queue[0];
      await session.steer(queued!.id);
      expect(session.getSnapshot().queue).toEqual([]);
      await session.approve(approval!.id, true);
      await vi.advanceTimersByTimeAsync(40);
      expect(session.getSnapshot().messages).toContainEqual({
        ...queued,
        role: 'user',
        steered: true,
      });
      expect(session.getSnapshot().status).toBe('idle');
      await session.send('Read again');
      await vi.advanceTimersByTimeAsync(60);
      await session.stop();
      await vi.advanceTimersByTimeAsync(0);
      expect(session.getSnapshot().status).toBe('idle');
      expect(session.getSnapshot().tools.every((tool) => !tool.approval)).toBe(
        true
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
