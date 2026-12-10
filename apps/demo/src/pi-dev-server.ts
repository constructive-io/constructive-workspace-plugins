import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

export function piChatDevServer(): Plugin {
  return {
    name: 'workspace-pi-chat',
    apply: 'serve',
    config: () => ({
      define: {
        'import.meta.env.PI_CHAT_LIVE': JSON.stringify(
          Boolean(process.env.DEEPSEEK_API_KEY)
        ),
      },
    }),
    configureServer(server) {
      if (!process.env.DEEPSEEK_API_KEY) return;
      const sessions = new Map<string, ReturnType<typeof start>>();
      const activeStreams = new Set<import('node:http').ServerResponse>();
      const root = mkdtemp(join(tmpdir(), 'workspace-pi-chat-'));
      async function start(id: string) {
        const pi = await loadPiRuntime();
        const directory = join(await root, id);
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
        const runtime = await pi.ModelRuntime.create({
          authPath: join(agentDir, 'auth.json'),
          modelsPath: null,
          modelsStorePath: join(agentDir, 'models.sqlite'),
        });
        const models = runtime
          .getModels('deepseek')
          .filter(
            ({ id }) => id === 'deepseek-flash' || id === 'deepseek-v4-pro'
          );
        const model = models.find(({ id }) => id === 'deepseek-flash');
        if (!model) throw new Error('Pi could not find DeepSeek Flash.');
        const settingsManager = pi.SettingsManager.inMemory();
        return createPiHarnessSession(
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
                input.path === 'README.md'
        );
      }
      server.middlewares.use(endpoint, (request, response) => {
        const id = request.url?.slice(1);
        if (!id || !/^(welcome|[a-z0-9][a-z0-9-]{0,47})$/.test(id)) {
          response.writeHead(404).end();
          return;
        }
        const host = request.headers.host ?? '';
        const origin = request.headers.origin;
        const authorize = () =>
          loopback.has(request.socket.remoteAddress ?? '') &&
          /^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host) &&
          (!origin || origin === `http://${host}`) &&
          (request.method !== 'POST' || origin === `http://${host}`);
        const resolve = async () => {
          let session = sessions.get(id);
          if (!session) {
            if (sessions.size >= 16) return;
            session = start(id).catch((error) => {
              sessions.delete(id);
              throw error;
            });
            sessions.set(id, session);
          }
          return (await session).session;
        };
        if (request.method === 'GET') {
          activeStreams.add(response);
          response.on('close', () => activeStreams.delete(response));
        }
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
      server.httpServer?.on('close', () => {
        for (const response of activeStreams) response.destroy();
        void Promise.allSettled(
          [...sessions.values()].map(async (session) => (await session).close())
        ).then(async () => {
          await rm(await root, { recursive: true, force: true });
        });
      });
    },
  };
}
