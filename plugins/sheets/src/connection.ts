import { api as apiSdk } from '@constructive-io/sdk';
import {
  checkApi,
  isSafeForSession,
  type Constructive,
  type NamedApi,
} from '@constructive-workspace/plugin-constructive';

export const PRESETS = [
  { label: 'DevNet', url: 'https://api.constructive.rocks/graphql' },
  { label: 'Staging', url: 'https://api.constructive.sh/graphql' },
] as const;

export type ConnectInput = {
  url: string;
  token?: string;
  email?: string;
  password?: string;
  databaseId?: string;
};

export type Discovered = { name: string; url: string; databaseId?: string };

type Send = {
  fetch?: typeof fetch;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

const META_APIS = '{ _meta { apis { name url kind tags } } }';

async function metaApis(
  url: string,
  { fetch: send = fetch, headers, signal }: Send
): Promise<Discovered[]> {
  const response = await send(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ query: META_APIS }),
    signal,
  });
  const body = (await response.json()) as {
    data?: { _meta?: { apis?: Discovered[] } | null } | null;
  };
  return body.data?._meta?.apis ?? [];
}

async function registeredApis(
  url: string,
  databaseId: string | undefined,
  { fetch: send, headers, signal }: Send
): Promise<Discovered[]> {
  const client = apiSdk.createClient({
    endpoint: url,
    headers,
    ...(send || signal
      ? {
          fetch: (input: RequestInfo | URL, init?: RequestInit) =>
            (send ?? fetch)(input, { ...init, signal }),
        }
      : {}),
  });
  const data = await client.api
    .findMany({
      select: { name: true, serviceUrl: true, databaseId: true },
      where: {
        isPublished: { equalTo: true },
        ...(databaseId ? { databaseId: { equalTo: databaseId } } : {}),
      },
    })
    .unwrap();
  const rows = data.apis.nodes.flatMap((row) =>
    row.name && row.serviceUrl
      ? [
          {
            name: row.name,
            url: row.serviceUrl,
            databaseId: row.databaseId ?? undefined,
          },
        ]
      : []
  );
  const databases = [...new Set(rows.map((row) => row.databaseId))];
  if (databases.length > 1)
    throw new Error(
      `This endpoint lists ${databases.length} databases. Give a database ID: ${databases.join(', ')}`
    );
  return rows;
}

// The APIs the platform says are served for the database behind `url`:
// `_meta.apis` where the server has it, else the published `Api.serviceUrl`s.
export async function discoverApis(
  url: string,
  databaseId?: string,
  send: Send = {}
): Promise<Discovered[]> {
  const found = await metaApis(url, send);
  if (found.length) return found;
  return registeredApis(url, databaseId, send).catch((error: unknown) => {
    if (error instanceof Error && error.message.startsWith('This endpoint'))
      throw error;
    send.signal?.throwIfAborted();
    return [];
  });
}

export async function connectDatabase(
  client: Constructive,
  { url, token, email, password, databaseId }: ConnectInput,
  send: Send = {}
): Promise<{ storage: boolean; signedIn: boolean }> {
  const entry = checkApi({ name: 'api', url: url.trim() });
  const credentials = Boolean(token || password);
  if (credentials && !isSafeForSession(entry))
    throw new Error('Credentials are only sent over HTTPS or to this machine.');
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  let found = await discoverApis(entry.url, databaseId, { ...send, headers });
  const named = (name: string) => found.find((api) => api.name === name);

  const drop = (name: string) => {
    if (client.getSnapshot().apis.some((api) => api.name === name))
      client.removeApi(name);
  };
  const signingIn = Boolean(token || (email && password));
  // An endpoint that reports no auth API may sign users in itself.
  const authUrl = named('auth')?.url ?? (signingIn ? entry.url : undefined);
  const register = () => {
    const data = named('api');
    const id =
      databaseId || data?.databaseId || named('storage')?.databaseId || '';
    const link: NamedApi['metadata'] = {
      ...(authUrl ? { auth: 'auth' } : {}),
      ...(id ? { databaseId: id } : {}),
    };
    if (authUrl) client.setApi({ name: 'auth', kind: 'auth', url: authUrl });
    else drop('auth');
    client.setApi({ name: 'api', url: data?.url ?? entry.url, metadata: link });
    const storage = named('storage');
    if (storage)
      client.setApi({ name: 'storage', url: storage.url, metadata: link });
    else drop('storage');
  };

  const signedIn = await client.attempt(async () => {
    register();
    if (!signingIn) return Boolean(client.sessionFor('api'));
    const session = token
      ? await client.signInWithToken(token, 'auth', { signal: send.signal })
      : await client.signIn(
          { email: email!, password: password!, api: 'auth' },
          { signal: send.signal }
        );
    if (!named('storage')) {
      // Some endpoints only list their APIs to a signed-in user.
      found = await discoverApis(entry.url, databaseId, {
        ...send,
        headers: {
          Authorization: client.endpoint('auth').headers.Authorization!,
        },
      });
      if (named('storage')) register();
    }
    return Boolean(session);
  });
  return { storage: Boolean(named('storage')), signedIn };
}
