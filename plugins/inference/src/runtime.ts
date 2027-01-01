import { randomUUID } from 'node:crypto';
import { chmod } from 'node:fs/promises';

import type {
  AuthEvent,
  AuthPrompt,
  CredentialStore,
  Provider,
  ProviderAuthInteraction,
} from '@earendil-works/pi-ai';
import { getApiProvider } from '@earendil-works/pi-ai/compat';
import { ModelRuntime } from '@earendil-works/pi-coding-agent';

import {
  type ConnectionMethod,
  type InferenceAction,
  type InferenceLogin,
  type InferenceService,
  type InferenceSnapshot,
  initialInference,
} from './model.ts';

export type { CredentialStore } from '@earendil-works/pi-ai';

const oauthNames = new Map([
  ['openai-codex', 'ChatGPT'],
  ['anthropic', 'Claude Pro / Max'],
  ['openrouter', 'OpenRouter'],
]);
const hostCredentialProviders = new Set(['amazon-bedrock', 'google-vertex']);
const excludedKeys = new Set([
  'azure',
  'github-copilot',
  ...hostCredentialProviders,
]);

type HostCredentialOptions = { allowHostCloudCredentials?: boolean };

function isProviderEnabled(provider: string, options: HostCredentialOptions) {
  return (
    !hostCredentialProviders.has(provider) ||
    options.allowHostCloudCredentials === true
  );
}

function methods(provider: Provider): ConnectionMethod[] {
  const result: ConnectionMethod[] = [];
  if (provider.auth.oauth && oauthNames.has(provider.id)) result.push('oauth');
  if (provider.auth.apiKey?.login && !excludedKeys.has(provider.id))
    result.push('api_key');
  return result;
}

export function getChatModels(runtime: ModelRuntime, provider?: string) {
  const registered = new Set(runtime.getRegisteredProviderIds());
  return runtime
    .getModels(provider)
    .filter(
      (model) => registered.has(model.provider) || getApiProvider(model.api)
    );
}

export async function getConnectedModels(
  runtime: ModelRuntime,
  options: HostCredentialOptions = {}
) {
  const stored = new Set(
    (await runtime.listCredentials()).map((entry) => entry.providerId)
  );
  return getChatModels(runtime).filter(
    ({ provider }) =>
      isProviderEnabled(provider, options) &&
      (stored.has(provider) || hasEnvironmentAuth(runtime, provider))
  );
}

function hasEnvironmentAuth(runtime: ModelRuntime, provider: string) {
  const { configured, source } = runtime.getProviderAuthStatus(provider);
  return configured && source !== 'stored' && source !== 'runtime';
}

type RuntimeOptions = HostCredentialOptions &
  (
    | { authPath: string; credentials?: never }
    | { credentials: CredentialStore; authPath?: never }
  );

export async function createInference({
  allowHostCloudCredentials,
  ...options
}: RuntimeOptions) {
  if (options.authPath) {
    await chmod(options.authPath, 0o600).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      }
    );
  }
  const runtime = await ModelRuntime.create({ modelsPath: null, ...options });
  const service = await createInferenceService(runtime, {
    allowHostCloudCredentials,
  });
  return { runtime, service };
}

function secureUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password)
      return url.href;
  } catch {
    return undefined;
  }
}

const retryOptions = [
  { id: 'retry', label: 'Try again' },
  { id: 'save', label: 'Save anyway' },
];

async function connectKey(
  runtime: ModelRuntime,
  provider: Provider,
  interaction: ProviderAuthInteraction
) {
  const collect = provider.auth.apiKey?.login;
  if (!collect) throw new Error('API keys are not supported.');
  const [model] = getChatModels(runtime, provider.id).toSorted(
    (a, b) => a.cost.input - b.cost.input
  );
  if (!model) throw new Error('No chat model is available.');
  for (;;) {
    const answers: string[] = [];
    try {
      const credential = await collect({
        ...interaction,
        async prompt(question) {
          const answer = (await interaction.prompt(question)).trim();
          answers.push(answer);
          return answer;
        },
      });
      if (credential.key?.startsWith('!') || credential.key?.includes('$'))
        throw new Error('Only literal API keys are supported.');
      interaction.notify({
        type: 'progress',
        message: 'Sending a test message…',
      });
      const signal = AbortSignal.any([
        interaction.signal,
        AbortSignal.timeout(12_000),
      ]);
      const passed = await runtime
        .completeSimple(
          model,
          {
            messages: [{ role: 'user', content: 'Hi', timestamp: Date.now() }],
          },
          {
            apiKey: credential.key ?? '',
            env: credential.env,
            maxTokens: 1,
            sessionId: randomUUID(),
            signal,
          }
        )
        .then(
          (reply) =>
            !signal.aborted &&
            reply.stopReason !== 'error' &&
            reply.stopReason !== 'aborted',
          () => false
        );
      interaction.signal.throwIfAborted();
      if (!passed) {
        const choice = await interaction.prompt({
          type: 'select',
          message:
            'The test message failed. Check your credentials or save without verifying.',
          options: retryOptions,
        });
        if (choice !== 'save') continue;
      }
      await runtime.login(provider.id, 'api_key', {
        signal: AbortSignal.any([
          interaction.signal,
          AbortSignal.timeout(8_000),
        ]),
        async prompt() {
          const answer = answers.shift();
          if (answer === undefined)
            throw new Error('Unexpected provider prompt.');
          return answer;
        },
        notify() {},
      });
      return;
    } finally {
      answers.length = 0;
    }
  }
}

export async function createInferenceService(
  runtime: ModelRuntime,
  options: HostCredentialOptions = {}
) {
  const listeners = new Set<() => void>();
  let snapshot = initialInference;
  let active:
    | { id: string; controller: AbortController; done: Promise<void> }
    | undefined;
  let pending: { id: string; resolve: (answer: string) => void } | undefined;
  let disconnecting = false;
  let closed = false;

  function update(next: Partial<InferenceSnapshot>) {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  }

  async function refresh() {
    const stored = new Map(
      (await runtime.listCredentials()).map((entry) => [
        entry.providerId,
        entry.type,
      ])
    );
    const chatModels = getChatModels(runtime);
    const providers = runtime
      .getProviders()
      .flatMap((provider) => {
        if (!isProviderEnabled(provider.id, options)) return [];
        const available = methods(provider);
        const models = chatModels
          .filter((model) => model.provider === provider.id)
          .map((model) => model.name);
        const connection =
          stored.get(provider.id) ??
          (hasEnvironmentAuth(runtime, provider.id)
            ? 'environment'
            : undefined);
        if (!models.length || (!available.length && !connection)) return [];
        return [
          {
            id: provider.id,
            name: provider.name,
            oauthName: oauthNames.get(provider.id),
            methods: available,
            models,
            connection,
          },
        ] satisfies InferenceSnapshot['providers'];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    update({
      ready: true,
      providers,
      configured: providers.some(({ connection }) => Boolean(connection)),
    });
  }

  function connect(provider: Provider, method: ConnectionMethod) {
    const id = randomUUID();
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(5 * 60_000),
    ]);
    let login: InferenceLogin = {
      id,
      provider: provider.id,
      method,
      message:
        method === 'oauth'
          ? 'Waiting for sign-in to complete'
          : 'Enter your credentials',
    };
    const show = (patch: Partial<InferenceLogin>) => {
      login = { ...login, ...patch };
      update({ login });
    };
    const notify = (event: AuthEvent) => {
      if (signal.aborted) return;
      if (event.type === 'auth_url') {
        show({ url: secureUrl(event.url) });
      } else if (event.type === 'device_code') {
        const url = secureUrl(event.verificationUri);
        if (url) show({ deviceCode: { code: event.userCode, url } });
      } else if (event.type === 'progress') {
        show({
          message:
            method === 'oauth'
              ? 'Waiting for sign-in to complete'
              : 'Sending a test message…',
        });
      }
    };
    const prompt = (question: AuthPrompt): Promise<string> => {
      const waiting = question.signal
        ? AbortSignal.any([question.signal, signal])
        : signal;
      waiting.throwIfAborted();
      const promptId = randomUUID();
      return new Promise((resolve, reject) => {
        const clean = () => {
          waiting.removeEventListener('abort', abort);
          if (pending?.id !== promptId) return;
          pending = undefined;
          show({ prompt: undefined });
        };
        const abort = () => {
          clean();
          reject(waiting.reason);
        };
        pending = {
          id: promptId,
          resolve(answer) {
            clean();
            resolve(answer);
          },
        };
        waiting.addEventListener('abort', abort, { once: true });
        show({
          ...(method === 'api_key' && {
            message:
              question.type === 'select'
                ? 'Check your connection'
                : 'Enter your credentials',
          }),
          prompt: {
            id: promptId,
            type: question.type,
            message: question.message,
            options:
              question.type === 'select'
                ? question.options.map(({ id, label }) => ({ id, label }))
                : undefined,
          },
        });
      });
    };
    let error: string | undefined;
    const done = Promise.resolve().then(async () => {
      try {
        signal.throwIfAborted();
        const interaction = { signal, notify, prompt };
        if (method === 'oauth')
          await runtime.login(provider.id, 'oauth', interaction);
        else await connectKey(runtime, provider, interaction);
      } catch {
        if (!controller.signal.aborted)
          error = signal.aborted
            ? 'The connection timed out.'
            : 'Could not connect to the provider.';
      } finally {
        controller.abort();
        try {
          await refresh();
        } catch {
          error ??= 'Could not refresh provider status.';
        }
        active = undefined;
        update({ login: undefined, error });
      }
    });
    active = { id, controller, done };
    update({ login, error: undefined });
  }

  await refresh();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    async dispatch(action: InferenceAction) {
      if (closed) throw new Error('Inference is closed.');
      switch (action.action) {
        case 'connect': {
          const provider = runtime.getProvider(action.provider);
          if (
            active ||
            disconnecting ||
            !provider ||
            !snapshot.providers
              .find(({ id }) => id === provider.id)
              ?.methods.includes(action.method)
          )
            throw new Error('This connection is not available.');
          connect(provider, action.method);
          break;
        }
        case 'answer': {
          const options = snapshot.login?.prompt?.options;
          if (
            !active ||
            active.id !== action.id ||
            pending?.id !== action.prompt ||
            (options && !options.some(({ id }) => id === action.answer))
          )
            throw new Error('This prompt is no longer available.');
          pending.resolve(action.answer);
          break;
        }
        case 'cancel':
          if (active?.id === action.id) active.controller.abort();
          break;
        case 'disconnect':
          if (
            active ||
            disconnecting ||
            !snapshot.providers.some(
              ({ id, connection }) =>
                id === action.provider &&
                connection &&
                connection !== 'environment'
            )
          )
            throw new Error('This connection cannot be removed.');
          disconnecting = true;
          try {
            await runtime.logout(action.provider, {
              signal: AbortSignal.timeout(8_000),
            });
          } finally {
            try {
              await refresh();
            } finally {
              disconnecting = false;
            }
          }
      }
    },
    async close() {
      closed = true;
      active?.controller.abort();
      await active?.done;
      listeners.clear();
    },
  } satisfies InferenceService & { close(): Promise<void> };
}
