import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createInference,
  getConnectedModels,
  serveInference,
} from '@constructive-workspace/plugin-inference/node';
import type { Plugin } from 'vite';

import {
  createPiHarnessSession,
  loadPiRuntime,
  servePiChat,
} from '../../../plugins/pi-chat/src/node.ts';

const endpoint = '/__pi-chat';
const sandboxCommands = new Set([
  'ls',
  'pwd',
  'wc -l README.md',
  'cat README.md',
  'head README.md',
]);
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function isLocalRequest(request: IncomingMessage) {
  const host = request.headers.host ?? '';
  const origin = request.headers.origin;
  return (
    loopback.has(request.socket.remoteAddress ?? '') &&
    /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host) &&
    (!origin || origin === `http://${host}`) &&
    (request.method !== 'POST' || origin === `http://${host}`)
  );
}

export function piChatDevServer(): Plugin {
  let closeSessions: (() => Promise<void>) | undefined;
  return {
    name: 'workspace-pi-chat',
    apply: 'serve',
    configureServer(server) {
      let inference: ReturnType<typeof createInference> | undefined;
      const getInference = () =>
        (inference ??= createInference({
          authPath:
            process.env.WORKSPACE_INFERENCE_AUTH_PATH ??
            join(
              homedir(),
              '.config',
              'constructive-workspace',
              'plugins-demo',
              'auth.json'
            ),
        }));
      const inferenceRequests = new Set<ServerResponse>();
      server.middlewares.use('/__inference', (request, response) => {
        inferenceRequests.add(response);
        response.once('close', () => inferenceRequests.delete(response));
        void serveInference(request, response, async () =>
          !closing && isLocalRequest(request)
            ? (await getInference()).service
            : undefined
        );
      });
      type LiveSession = Awaited<ReturnType<typeof start>>;
      const sessions = new Map<
        string,
        { ready: Promise<LiveSession>; live?: LiveSession }
      >();
      const activeRequests = new Map<
        import('node:http').ServerResponse,
        string
      >();
      const root = mkdtempSync(join(tmpdir(), 'workspace-pi-chat-'));
      const removeRoot = () => {
        try {
          rmSync(root, { recursive: true, force: true });
        } catch {
          server.config.logger.error(
            'Pi chat: could not remove the demo workspace.'
          );
        }
      };
      process.once('exit', removeRoot);
      const onTerminate = () => {
        process.exitCode ??= 143;
        void server.close().catch(removeRoot);
      };
      process.on('SIGTERM', onTerminate);
      let closing: Promise<void> | undefined;
      async function start(id: string) {
        const pi = await loadPiRuntime();
        const { runtime } = await getInference();
        const models = await getConnectedModels(runtime);
        const model =
          models.find(
            ({ provider, id }) =>
              provider === 'deepseek' && id === 'deepseek-flash'
          ) ?? models[0];
        if (!model)
          throw new Error('Connect a provider in AI Providers first.');
        const directory = await mkdtemp(join(root, `${id}-`));
        const cwd = join(directory, 'sandbox');
        const agentDir = join(directory, 'agent');
        await Promise.all([
          mkdir(cwd, { recursive: true }),
          mkdir(agentDir, { recursive: true }),
        ]);
        await writeFile(
          join(cwd, 'README.md'),
          '# Workspace starter\n\nA small workspace demo for composing Constructive panes.\n'
        );
        const settingsManager = pi.SettingsManager.inMemory();
        const live = await createPiHarnessSession(
          {
            runId: id,
            pi,
            cwd,
            agentDir,
            session: {
              modelRuntime: runtime,
              model,
              scopedModels: models.map((model) => ({ model })),
              tools: ['read', 'edit', 'bash'],
              sessionManager: pi.SessionManager.inMemory(cwd),
              settingsManager,
            },
            async createResourceLoader({ extensionFactories }) {
              const loader = new pi.DefaultResourceLoader({
                cwd,
                agentDir,
                extensionFactories,
                settingsManager,
                noExtensions: true,
                noSkills: true,
                noPromptTemplates: true,
                noThemes: true,
                appendSystemPrompt: [
                  'This demo workspace has exactly one editable file, README.md. Use only that path. ' +
                    'The bash commands allowed in this demo are ls, pwd, wc -l README.md, cat README.md, and head README.md.',
                ],
              });
              await loader.reload();
              return loader;
            },
          },
          (name, input) =>
            name === 'bash'
              ? typeof input.command === 'string' &&
                sandboxCommands.has(input.command.trim())
              : (name === 'read' || name === 'edit') &&
                input.path === 'README.md',
          async () =>
            (await getConnectedModels(runtime)).map((model) => ({ model }))
        );
        return {
          session: live.session,
          async close() {
            try {
              await live.close();
            } finally {
              await rm(directory, { recursive: true, force: true });
            }
          },
        };
      }
      server.middlewares.use(endpoint, (request, response) => {
        if (closing) {
          response.writeHead(503).end();
          return;
        }
        const id = request.url?.slice(1);
        if (!id || !/^(welcome|[a-z0-9][a-z0-9-]{0,47})$/.test(id)) {
          response.writeHead(404).end();
          return;
        }
        const authorize = () => isLocalRequest(request);
        const resolve = async () => {
          const existing = sessions.get(id);
          if (existing) {
            sessions.delete(id);
            sessions.set(id, existing);
            return (await existing.ready).session;
          }
          let retire: Promise<void> | undefined;
          if (sessions.size >= 16) {
            const connected = new Set(activeRequests.values());
            const candidate = [...sessions].find(([key, entry]) => {
              if (connected.has(key)) return false;
              const state = entry.live?.session.getSnapshot();
              return (
                state?.status === 'idle' &&
                !state.queue.length &&
                !state.tools.some((tool) => tool.approval)
              );
            });
            if (!candidate) return;
            sessions.delete(candidate[0]);
            retire = candidate[1].live!.close().catch((error) => {
              server.config.logger.error(
                `Pi chat: could not close an idle session: ${error instanceof Error ? error.message : 'close failed'}`
              );
            });
          }
          const entry: { ready: Promise<LiveSession>; live?: LiveSession } = {
            ready: Promise.resolve(retire)
              .then(() => start(id))
              .then((live) => (entry.live = live))
              .catch((error) => {
                sessions.delete(id);
                throw error;
              }),
          };
          sessions.set(id, entry);
          return (await entry.ready).session;
        };
        activeRequests.set(response, id);
        response.on('close', () => activeRequests.delete(response));
        void servePiChat(request, response, resolve, authorize).catch(
          (error) => {
            server.config.logger.error(
              `Pi chat: ${error instanceof Error ? error.message : 'request failed'}`
            );
            if (!response.headersSent) response.writeHead(500).end();
            else response.destroy();
          }
        );
      });
      closeSessions = () =>
        (closing ??= (async () => {
          for (const response of inferenceRequests) response.destroy();
          for (const response of activeRequests.keys()) response.destroy();
          await Promise.allSettled([
            ...[...sessions.values()].map(async ({ ready }) =>
              (await ready).close()
            ),
            inference?.then(({ service }) => service.close()),
          ]);
          process.off('SIGTERM', onTerminate);
          process.off('exit', removeRoot);
          removeRoot();
        })());
    },
    async closeBundle() {
      await closeSessions?.();
    },
  };
}
