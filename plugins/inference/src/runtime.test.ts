import { EventEmitter } from 'node:events';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { afterEach, expect, it, vi } from 'vitest';

import type { InferenceAction, InferenceService } from './model.ts';
import {
  createInference,
  createInferenceService,
  getConnectedModels,
  serveInference,
} from './node.ts';

const cleanup: (() => Promise<void>)[] = [];
const fakeKey = 'test-not-a-real-api-key';

afterEach(async () => {
  for (const finish of cleanup.splice(0).reverse()) await finish();
  vi.unstubAllEnvs();
});

async function setup() {
  vi.stubEnv('PI_OFFLINE', '1');
  vi.stubEnv('DEEPSEEK_API_KEY', undefined);
  const dir = await mkdtemp(join(tmpdir(), 'workspace-inference-test-'));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const authPath = join(dir, 'auth.json');
  const inference = await createInference({ authPath });
  cleanup.push(() => inference.service.close());
  return { ...inference, authPath };
}

function response() {
  return Object.assign(new EventEmitter(), {
    writeHead: vi.fn().mockReturnThis(),
    write: vi.fn(() => true),
    end: vi.fn(),
  });
}

async function post(
  service: InferenceService | undefined,
  action: InferenceAction
) {
  const req = Object.assign(Readable.from([JSON.stringify(action)]), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
  }) as IncomingMessage;
  const res = response();
  await serveInference(req, res as unknown as ServerResponse, () => service);
  return res;
}

async function connectKey(service: InferenceService) {
  await service.dispatch({
    action: 'connect',
    provider: 'deepseek',
    method: 'api_key',
  });
  await vi.waitFor(() =>
    expect(service.getSnapshot().login?.prompt?.type).toBe('secret')
  );
}

function answer(service: InferenceService, value: string) {
  const login = service.getSnapshot().login;
  if (!login?.prompt) throw new Error('No provider prompt is pending.');
  return post(service, {
    action: 'answer',
    id: login.id,
    prompt: login.prompt.id,
    answer: value,
  });
}

it.each([
  '!not-a-literal-key',
  '$WORKSPACE_TEST_KEY',
  'key-${WORKSPACE_TEST_KEY}',
])('rejects nonliteral API keys before probing or saving (%s)', async (key) => {
  const { runtime, service } = await setup();
  const probe = vi
    .spyOn(runtime, 'completeSimple')
    .mockRejectedValue(new Error());
  const login = vi.spyOn(runtime, 'login');
  await connectKey(service);
  await answer(service, key);
  await vi.waitFor(() => expect(service.getSnapshot().login).toBeUndefined());
  expect(service.getSnapshot().error).toBeDefined();
  expect(probe).not.toHaveBeenCalled();
  expect(login).not.toHaveBeenCalled();
});

it('probes the candidate, does not store it on failure, and saves only after explicit confirmation', async () => {
  const { authPath, runtime, service } = await setup();
  const probe = vi
    .spyOn(runtime, 'completeSimple')
    .mockRejectedValue(new Error(fakeKey));
  await connectKey(service);
  const sse = response();
  await serveInference(
    { method: 'GET' } as IncomingMessage,
    sse as unknown as ServerResponse,
    () => service
  );
  cleanup.push(async () => {
    sse.emit('close');
  });

  expect((await answer(service, fakeKey)).writeHead).toHaveBeenCalledWith(
    204,
    expect.anything()
  );
  await vi.waitFor(() =>
    expect(service.getSnapshot().login?.prompt?.type).toBe('select')
  );
  expect(probe).toHaveBeenCalledWith(
    expect.objectContaining({ provider: 'deepseek' }),
    expect.anything(),
    expect.objectContaining({ apiKey: fakeKey, maxTokens: 1 })
  );
  expect(
    (await runtime.listCredentials()).some(
      ({ providerId }) => providerId === 'deepseek'
    )
  ).toBe(false);

  await answer(service, 'retry');
  await vi.waitFor(() =>
    expect(service.getSnapshot().login?.prompt?.type).toBe('secret')
  );
  await answer(service, fakeKey);
  await vi.waitFor(() =>
    expect(service.getSnapshot().login?.prompt?.type).toBe('select')
  );
  await answer(service, 'save');
  await vi.waitFor(() => expect(service.getSnapshot().login).toBeUndefined());

  expect(await getConnectedModels(runtime)).toEqual(
    expect.arrayContaining([expect.objectContaining({ provider: 'deepseek' })])
  );
  expect(
    service.getSnapshot().providers.find(({ id }) => id === 'deepseek')
      ?.connection
  ).toBe('api_key');
  expect((await stat(authPath)).mode & 0o777).toBe(0o600);
  expect(sse.write.mock.calls.flat().join('')).not.toContain(fakeKey);

  await post(service, { action: 'disconnect', provider: 'deepseek' });
  expect(
    (await runtime.listCredentials()).some(
      ({ providerId }) => providerId === 'deepseek'
    )
  ).toBe(false);
});

it('offers Pi subscription providers, aborts OAuth, and rejects an old prompt answer', async () => {
  const { runtime, service } = await setup();
  const oauth = service
    .getSnapshot()
    .providers.filter((entry) => entry.methods.includes('oauth'))
    .map(({ id }) => id);
  expect(oauth.sort()).toEqual(['anthropic', 'openai-codex', 'openrouter']);
  let loginSignal: AbortSignal | undefined;
  vi.spyOn(runtime, 'login').mockImplementation(
    async (_provider, _method, interaction) => {
      loginSignal = interaction.signal;
      interaction.notify({
        type: 'auth_url',
        url: 'https://example.test/login',
      });
      interaction.notify({
        type: 'device_code',
        verificationUri: 'https://example.test/device',
        userCode: 'ABCD',
      });
      await interaction.prompt({
        type: 'manual_code',
        message: 'Paste your code',
      });
      throw new Error('The cancelled prompt should never return.');
    }
  );
  await service.dispatch({
    action: 'connect',
    provider: 'anthropic',
    method: 'oauth',
  });
  await vi.waitFor(() =>
    expect(service.getSnapshot().login?.prompt).toBeDefined()
  );
  const login = service.getSnapshot().login!;
  expect(login.url).toBe('https://example.test/login');
  expect(login.deviceCode).toEqual({
    code: 'ABCD',
    url: 'https://example.test/device',
  });
  const cancel = { action: 'cancel', id: login.id } as const;
  expect((await post(undefined, cancel)).writeHead).toHaveBeenCalledWith(
    403,
    expect.anything()
  );
  expect(loginSignal?.aborted).toBe(false);
  await post(service, cancel);
  await vi.waitFor(() => expect(service.getSnapshot().login).toBeUndefined());
  expect(loginSignal?.aborted).toBe(true);
  expect(service.getSnapshot().error).toBeUndefined();
  const late = await post(service, {
    action: 'answer',
    id: login.id,
    prompt: login.prompt!.id,
    answer: 'late',
  });
  expect(late.writeHead).toHaveBeenCalledWith(409, expect.anything());
});

it('requires server opt-in for host cloud identities and never offers browser setup', async () => {
  vi.stubEnv('AWS_PROFILE', 'test-host-profile');
  const { runtime, service } = await setup();
  const bedrock = 'amazon-bedrock';
  const vertex = 'google-vertex';
  const enabled = { allowHostCloudCredentials: true };
  expect(service.getSnapshot().providers.map(({ id }) => id)).not.toContain(
    bedrock
  );
  expect(service.getSnapshot().providers.map(({ id }) => id)).not.toContain(
    vertex
  );
  expect(
    (await getConnectedModels(runtime)).map(({ provider }) => provider)
  ).not.toContain(bedrock);
  const hostService = await createInferenceService(runtime, enabled);
  cleanup.push(() => hostService.close());
  expect(
    hostService.getSnapshot().providers.find(({ id }) => id === bedrock)
  ).toMatchObject({ connection: 'environment', methods: [] });
  expect(
    (await getConnectedModels(runtime, enabled)).map(({ provider }) => provider)
  ).toContain(bedrock);
  for (const provider of [bedrock, vertex]) {
    for (const target of [service, hostService]) {
      const result = await post(target, {
        action: 'connect',
        provider,
        method: 'api_key',
      });
      expect(result.writeHead).toHaveBeenCalledWith(409, expect.anything());
    }
  }
});

it('tightens permissions on an existing credential file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-inference-test-'));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const authPath = join(dir, 'auth.json');
  await writeFile(authPath, '{}', { mode: 0o644 });
  const { service } = await createInference({ authPath });
  cleanup.push(() => service.close());
  expect((await stat(authPath)).mode & 0o777).toBe(0o600);
});
