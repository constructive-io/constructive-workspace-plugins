import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { Plugin } from 'vite';

import { createDraftsNode } from '../../../plugins/drafts/src/node.ts';

export function draftsDevServer(): Plugin {
  return {
    name: 'drafts-local-companion',
    apply: 'serve',
    configureServer(server) {
      const service = createDraftsNode({
        authPath:
          process.env.DRAFTS_AUTH_PATH ??
          join(homedir(), '.config/constructive-workspace/drafts/auth.json'),
        authorize(request) {
          const host = request.headers.host ?? '';
          const origin = request.headers.origin;
          return (
            ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(
              request.socket.remoteAddress ?? ''
            ) &&
            /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host) &&
            (!origin || origin === `http://${host}`) &&
            (request.method !== 'POST' || origin === `http://${host}`)
          );
        },
      });
      const handle =
        (
          run: (
            request: IncomingMessage,
            response: ServerResponse
          ) => Promise<unknown>
        ) =>
        (request: IncomingMessage, response: ServerResponse) => {
          void run(request, response).catch(() => {
            if (!response.headersSent) response.writeHead(503);
            response.end();
          });
        };
      server.middlewares.use('/__drafts-inference', handle(service.inference));
      server.middlewares.use('/__drafts', handle(service.proposal));
      server.httpServer?.once('close', () => {
        void service.close();
      });
    },
  };
}
