/** Optional local companion. Browser code never imports the Node agent SDK. */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createInference,
  getConnectedModels,
  serveInference,
} from '@constructive-workspace/plugin-inference/node';
import {
  createPiHarnessSession,
  loadPiRuntime,
  servePiChat,
} from '@constructive-workspace/plugin-pi-chat/node';

/** A local application host supplies an explicit credential path and request
 * authorization. All proposal sessions share its existing inference connection,
 * use the Workspace Pi harness, have no tools, and are never persisted. */
export function createDraftsNode(options: {
  authPath: string;
  authorize(request: IncomingMessage): boolean | Promise<boolean>;
  /** Hosts with short-lived configuration loaders can preload the SDK while
   * their loader is still alive, then reuse it for request-time sessions. */
  runtime?: Awaited<ReturnType<typeof loadPiRuntime>>;
}) {
  let inference: ReturnType<typeof createInference> | undefined;
  let root: Promise<string> | undefined;
  let closing = false;
  const requests = new Set<ServerResponse>();
  const getInference = () =>
    (inference ??= createInference({ authPath: options.authPath }));
  async function start(id: string) {
    const pi = options.runtime ?? (await loadPiRuntime());
    const { runtime } = await getInference();
    const models = await getConnectedModels(runtime);
    if (!models.length)
      throw new Error('Connect a writing partner in Settings first.');
    const cwd = join(await (root ??= mkdtemp(join(tmpdir(), 'drafts-'))), id);
    const agentDir = join(cwd, '.agent');
    await mkdir(agentDir, { recursive: true });
    const settingsManager = pi.SettingsManager.inMemory();
    const live = await createPiHarnessSession(
      {
        runId: id,
        pi,
        cwd,
        agentDir,
        session: {
          modelRuntime: runtime,
          model: models[0]!,
          scopedModels: models.map((model) => ({ model })),
          tools: [],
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
              'You are a writing editor. Propose replacement text only. You have no filesystem or shell tools. Never claim you have changed the document; the user must accept a proposal.',
            ],
          });
          await loader.reload();
          return loader;
        },
      },
      () => false,
      async () =>
        (await getConnectedModels(runtime)).map((model) => ({ model }))
    );
    return {
      ...live,
      async close() {
        try {
          await live.close();
        } finally {
          await rm(cwd, { recursive: true, force: true });
        }
      },
    };
  }
  type Session = Awaited<ReturnType<typeof start>>;
  const sessions = new Map<
    string,
    { ready: Promise<Session>; touched: number }
  >();
  const timer = setInterval(() => {
    for (const [id, entry] of sessions)
      if (Date.now() - entry.touched > 15 * 60_000) {
        sessions.delete(id);
        void entry.ready.then((s) => s.close()).catch(() => {});
      }
  }, 60_000);
  timer.unref();
  function track(response: ServerResponse) {
    requests.add(response);
    response.once('close', () => requests.delete(response));
  }
  return {
    async inference(request: IncomingMessage, response: ServerResponse) {
      track(response);
      return serveInference(request, response, async () =>
        !closing && (await options.authorize(request))
          ? (await getInference()).service
          : undefined
      );
    },
    async proposal(request: IncomingMessage, response: ServerResponse) {
      track(response);
      // Vite/Connect removes the mount prefix before passing request.url.
      const id = (request.url ?? '').split('?')[0]!.replace(/^\//, '');
      return servePiChat(
        request,
        response,
        async () => {
          if (!/^[\da-f-]{36}$/i.test(id) || closing) return;
          let entry = sessions.get(id);
          if (!entry) {
            if (sessions.size >= 24)
              throw new Error(
                'Too many active suggestions. Try again in a few minutes.'
              );
            entry = { ready: start(id), touched: Date.now() };
            sessions.set(id, entry);
            void entry.ready.catch(() => sessions.delete(id));
          }
          entry.touched = Date.now();
          if (request.method === 'GET') {
            // A proposal has one subscriber. Its browser adapter closes SSE
            // on completion/cancel; release the isolated harness immediately.
            const subscribed = entry;
            response.once('close', () => {
              if (sessions.get(id) !== subscribed) return;
              sessions.delete(id);
              void subscribed.ready.then((s) => s.close()).catch(() => {});
            });
          }
          return (await entry.ready).session;
        },
        () => !closing && options.authorize(request)
      );
    },
    async close() {
      closing = true;
      clearInterval(timer);
      requests.forEach((response) => response.end());
      await Promise.allSettled(
        [...sessions.values()].map(async (entry) => (await entry.ready).close())
      );
      sessions.clear();
      if (root) await rm(await root, { recursive: true, force: true });
    },
  };
}
