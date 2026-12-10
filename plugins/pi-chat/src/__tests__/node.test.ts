import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { servePiChat } from '../node.ts';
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
