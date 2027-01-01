import type { PiChatSession } from '@constructive-workspace/plugin-pi-chat';
import { expect, it, vi } from 'vitest';

import { createDraftsAgent } from './agent.ts';

const request = {
  document: 'A draft.',
  from: 0,
  to: 8,
  instruction: 'Improve',
  context: [],
};
function session(send: PiChatSession['send']) {
  const unsubscribe = vi.fn();
  const stop = vi.fn().mockResolvedValue(undefined);
  return {
    adapter: {
      send,
      stop,
      subscribe: () => unsubscribe,
      getSnapshot: () => ({ messages: [] }),
    } as unknown as PiChatSession,
    stop,
    unsubscribe,
  };
}
it('turns a transport failure into a writer-facing recovery message', async () => {
  const fake = session(async () => {
    throw new Error('Pi session request failed (HTTP 503).');
  });
  await expect(
    createDraftsAgent(() => fake.adapter).propose(
      request,
      new AbortController().signal,
      () => {}
    )
  ).rejects.toThrow(
    'Could not reach your writing partner. Your draft is unchanged. Check your connection and try again.'
  );
  expect(fake.unsubscribe).toHaveBeenCalledOnce();
});
it('stops and releases a timed-out request', async () => {
  vi.useFakeTimers();
  try {
    const fake = session(async () => {});
    const result = createDraftsAgent(() => fake.adapter).propose(
      request,
      new AbortController().signal,
      () => {}
    );
    const assertion = expect(result).rejects.toThrow(
      'The agent took too long. Your draft is unchanged; try again.'
    );
    await vi.advanceTimersByTimeAsync(180_000);
    await assertion;
    expect(fake.stop).toHaveBeenCalledOnce();
    expect(fake.unsubscribe).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
it('stops and releases a cancelled request without a late timeout', async () => {
  vi.useFakeTimers();
  try {
    const fake = session(async () => {});
    const abort = new AbortController();
    const result = createDraftsAgent(() => fake.adapter).propose(
      request,
      abort.signal,
      () => {}
    );
    const assertion = expect(result).rejects.toMatchObject({
      name: 'AbortError',
    });
    abort.abort();
    await assertion;
    await vi.advanceTimersByTimeAsync(180_000);
    expect(fake.stop).toHaveBeenCalledOnce();
    expect(fake.unsubscribe).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
