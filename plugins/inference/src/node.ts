import type { IncomingMessage, ServerResponse } from 'node:http';

import type { InferenceAction, InferenceService } from './model.ts';

export type { CredentialStore } from './runtime.ts';
export {
  createInference,
  createInferenceService,
  getConnectedModels,
} from './runtime.ts';

function parse(value: unknown): InferenceAction | undefined {
  if (!value || typeof value !== 'object' || !('action' in value)) return;
  switch (value.action) {
    case 'connect':
      if (
        'provider' in value &&
        typeof value.provider === 'string' &&
        'method' in value &&
        (value.method === 'oauth' || value.method === 'api_key')
      )
        return {
          action: value.action,
          provider: value.provider,
          method: value.method,
        };
      break;
    case 'answer':
      if (
        'id' in value &&
        typeof value.id === 'string' &&
        'prompt' in value &&
        typeof value.prompt === 'string' &&
        'answer' in value &&
        typeof value.answer === 'string'
      )
        return {
          action: value.action,
          id: value.id,
          prompt: value.prompt,
          answer: value.answer,
        };
      break;
    case 'cancel':
      if ('id' in value && typeof value.id === 'string')
        return { action: value.action, id: value.id };
      break;
    case 'disconnect':
      if ('provider' in value && typeof value.provider === 'string')
        return { action: value.action, provider: value.provider };
  }
}

export async function serveInference(
  request: IncomingMessage,
  response: ServerResponse,
  resolveAuthorized: () =>
    InferenceService | undefined | Promise<InferenceService | undefined>
) {
  const end = (status: number) => {
    if (response.destroyed) return;
    response.writeHead(status, { 'Cache-Control': 'no-store' }).end();
  };
  if (request.method !== 'GET' && request.method !== 'POST') return end(405);
  const service = await Promise.resolve()
    .then(resolveAuthorized)
    .catch(() => undefined);
  if (!service) return end(403);
  if (response.destroyed) return;

  if (request.method === 'GET') {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    let blocked = false;
    function write() {
      if (!blocked && !response.destroyed)
        blocked = !response.write(
          `data: ${JSON.stringify(service!.getSnapshot())}\n\n`
        );
    }
    const unsubscribe = service.subscribe(write);
    const heartbeat = setInterval(() => {
      if (!blocked && !response.destroyed)
        blocked = !response.write(': keep-alive\n\n');
    }, 15_000);
    heartbeat.unref();
    response.on('drain', () => {
      blocked = false;
      write();
    });
    response.once('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
    write();
    return;
  }

  if (request.headers['content-type'] !== 'application/json') return end(415);
  const chunks: Buffer[] = [];
  let size = 0;
  let action: InferenceAction | undefined;
  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > 32_000) {
        request.resume();
        return end(413);
      }
      chunks.push(bytes);
    }
    action = parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    return end(400);
  }
  if (!action) return end(400);
  try {
    await service.dispatch(action);
  } catch {
    return end(409);
  }
  end(204);
}
