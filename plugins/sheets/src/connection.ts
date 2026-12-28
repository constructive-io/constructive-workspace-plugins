import {
  admin as adminSdk,
  api as apiSdk,
  auth as authSdk,
} from '@constructive-io/sdk';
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

type Endpoint = ReturnType<Constructive['endpoint']>;

export type SwitcherOption = { id: string; label: string };

const PLATFORM = 'sheets-platform';

function sdkConfig(endpoint: string, { fetch: send, headers, signal }: Send) {
  return {
    endpoint,
    headers,
    ...(send || signal
      ? {
          fetch: (input: RequestInfo | URL, init?: RequestInit) =>
            (send ?? fetch)(input, { ...init, signal }),
        }
      : {}),
  };
}

function namedApi(client: Constructive, name: string) {
  return client.getSnapshot().apis.find((api) => api.name === name);
}

function sessionHeaders(url: string, headers?: Record<string, string>) {
  return isSafeForSession(checkApi({ name: 'api', url })) ? headers : undefined;
}

export function catalogEndpoint(client: Constructive): Endpoint | undefined {
  if (namedApi(client, PLATFORM)) return client.endpoint(PLATFORM);
  const data = namedApi(client, 'api');
  if (!data) return;
  const endpoint = client.endpoint('api');
  const entry = data.metadata?.entryUrl;
  return typeof entry === 'string'
    ? {
        url: entry,
        headers: isSafeForSession({ name: 'api', url: entry })
          ? endpoint.headers
          : {},
      }
    : endpoint;
}

export function connectionEntry(client: Constructive) {
  const entry = namedApi(client, PLATFORM)?.metadata?.entryUrl;
  return typeof entry === 'string' ? entry : catalogEndpoint(client)?.url;
}

export function catalogSession(client: Constructive) {
  const api = namedApi(client, PLATFORM) ?? namedApi(client, 'api');
  return api && client.sessionFor(api.name);
}

export async function listOrganizations(
  client: Constructive,
  send: Send = {}
): Promise<SwitcherOption[]> {
  const endpoint = catalogEndpoint(client);
  const session = catalogSession(client);
  if (!endpoint || !session) return [];

  const request = (url: string) =>
    sdkConfig(url, {
      ...send,
      headers: sessionHeaders(url, endpoint.headers),
    });
  const platform = namedApi(client, PLATFORM);
  const adminUrl = platform?.metadata?.adminUrl;
  const authUrl =
    platform?.metadata?.authUrl ?? namedApi(client, session.api)?.url;
  try {
    const { orgMemberships } = await adminSdk
      .createClient(
        request(typeof adminUrl === 'string' ? adminUrl : endpoint.url)
      )
      .orgMembership.findMany({
        select: { entityId: true },
        where: {
          actorId: { equalTo: session.userId },
          isActive: { equalTo: true },
        },
      })
      .unwrap();
    const ids = [
      ...new Set(
        orgMemberships.nodes.flatMap((row) =>
          row?.entityId ? [row.entityId] : []
        )
      ),
    ];
    if (!ids.length) return [];

    const { users } = await authSdk
      .createClient(
        request(typeof authUrl === 'string' ? authUrl : endpoint.url)
      )
      .user.findMany({
        select: { id: true, displayName: true, username: true, type: true },
        where: { id: { in: ids } },
      })
      .unwrap();
    return users.nodes.flatMap((row) =>
      row?.id &&
      (row.type === 2 || (row.type === 1 && row.id === session.userId))
        ? [{ id: row.id, label: row.displayName || row.username || row.id }]
        : []
    );
  } catch (error) {
    send.signal?.throwIfAborted();
    if (platform) throw error;
    return [];
  }
}

export async function listDatabases(
  client: Constructive,
  organizationId: string,
  send: Send = {}
): Promise<SwitcherOption[]> {
  const endpoint = catalogEndpoint(client);
  if (!endpoint) return [];
  const { databases } = await apiSdk
    .createClient(
      sdkConfig(endpoint.url, { ...send, headers: endpoint.headers })
    )
    .database.findMany({
      select: { id: true, label: true, name: true },
      where: { ownerId: { equalTo: organizationId } },
    })
    .unwrap();
  return databases.nodes.flatMap((row) =>
    row?.id ? [{ id: row.id, label: row.label || row.name || row.id }] : []
  );
}

async function platformApis(url: string, send: Send) {
  try {
    const { platformApis } = await apiSdk
      .createClient(sdkConfig(url, send))
      .platformApi.findMany({
        select: { name: true, serviceUrl: true },
        where: { isPublished: { equalTo: true } },
      })
      .unwrap();
    return platformApis.nodes.flatMap((row) =>
      row?.name && row.serviceUrl
        ? [{ name: row.name, url: row.serviceUrl }]
        : []
    );
  } catch {
    send.signal?.throwIfAborted();
    return [];
  }
}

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
  const client = apiSdk.createClient(
    sdkConfig(url, { fetch: send, headers, signal })
  );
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
    row?.name && row.serviceUrl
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

export function connectedDatabase(
  client: Constructive,
  organizationId?: string,
  databaseId?: string
) {
  const data = namedApi(client, 'api');
  return data &&
    (!organizationId ||
      (databaseId && data.metadata?.databaseId === databaseId))
    ? data
    : undefined;
}

export function clearConnectedDatabase(client: Constructive) {
  const data = namedApi(client, 'api');
  if (data && !namedApi(client, PLATFORM)) {
    const entry = catalogEndpoint(client)!;
    const auth = catalogSession(client)?.api;
    client.setApi({
      name: PLATFORM,
      url: entry.url,
      metadata: auth ? { auth } : undefined,
    });
  }
  if (data) client.removeApi('api');
  if (namedApi(client, 'storage')) client.removeApi('storage');
}

function registerDatabase(
  client: Constructive,
  dataUrl: string,
  storageUrl: string | undefined,
  metadata: NamedApi['metadata']
) {
  const data = checkApi({ name: 'api', url: dataUrl, metadata });
  const { entryUrl: _entryUrl, ...storageMetadata } = metadata ?? {};
  const storage =
    storageUrl &&
    checkApi({ name: 'storage', url: storageUrl, metadata: storageMetadata });
  client.setApi(data);
  if (storage) client.setApi(storage);
  else if (namedApi(client, 'storage')) client.removeApi('storage');
}

export async function resolveDatabase(
  client: Constructive,
  databaseId: string,
  send: Send = {}
) {
  const endpoint = catalogEndpoint(client);
  if (!endpoint) throw new Error('Connect to Constructive first.');
  const found = await registeredApis(endpoint.url, databaseId, {
    ...send,
    headers: endpoint.headers,
  });
  const data = found.find((api) => api.name === 'api');
  if (!data) throw new Error('This database has no published data API.');
  return {
    url: data.url,
    storageUrl: found.find((api) => api.name === 'storage')?.url,
    entryUrl: endpoint.url,
    auth: catalogSession(client)?.api,
  };
}

export function setConnectedDatabase(
  client: Constructive,
  databaseId: string,
  endpoint: Awaited<ReturnType<typeof resolveDatabase>>
) {
  registerDatabase(client, endpoint.url, endpoint.storageUrl, {
    databaseId,
    entryUrl: endpoint.entryUrl,
    ...(endpoint.auth ? { auth: endpoint.auth } : {}),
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
  const initial = { ...send, headers };
  let platform = await platformApis(entry.url, initial);
  const platformUrl = (name: string) =>
    platform.find((api) => api.name === name)?.url;
  const published = (id: string, request: Send) => {
    const url = platformUrl('api') ?? entry.url;
    return registeredApis(url, id, {
      ...request,
      headers: sessionHeaders(url, request.headers),
    });
  };
  let found = platform.length
    ? databaseId
      ? await published(databaseId, initial).catch((error) => {
          if (!credentials || send.signal?.aborted) throw error;
          return [];
        })
      : []
    : await discoverApis(entry.url, databaseId, initial);
  const named = (name: string) => found.find((api) => api.name === name);

  const drop = (name: string) => {
    if (client.getSnapshot().apis.some((api) => api.name === name))
      client.removeApi(name);
  };
  const signingIn = Boolean(token || (email && password));
  // An endpoint that reports no auth API may sign users in itself.
  const authUrl =
    platformUrl('auth') ??
    named('auth')?.url ??
    (signingIn ? entry.url : undefined);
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
    if (platform.length) {
      const adminUrl = platformUrl('admin');
      const platformAuthUrl = platformUrl('auth');
      client.setApi({
        name: PLATFORM,
        url: platformUrl('api') ?? entry.url,
        metadata: {
          entryUrl: entry.url,
          ...(authUrl ? { auth: 'auth' } : {}),
          ...(adminUrl ? { adminUrl } : {}),
          ...(platformAuthUrl ? { authUrl: platformAuthUrl } : {}),
        },
      });
    } else drop(PLATFORM);
    if (data || !platform.length) {
      registerDatabase(client, data?.url ?? entry.url, named('storage')?.url, {
        ...link,
        ...(data && data.url !== entry.url ? { entryUrl: entry.url } : {}),
      });
    } else {
      drop('api');
      drop('storage');
    }
  };

  const requireDataApi = () => {
    if (platform.length && databaseId && !named('api')) {
      throw new Error(
        `No published data API was found for database "${databaseId}".`
      );
    }
  };
  const signedIn = await client.attempt(async () => {
    if (!signingIn) requireDataApi();
    register();
    if (!signingIn) return Boolean(catalogSession(client));
    const session = token
      ? await client.signInWithToken(token, 'auth', { signal: send.signal })
      : await client.signIn(
          { email: email!, password: password!, api: 'auth' },
          { signal: send.signal }
        );
    if (!platform.length || (databaseId && !named('api'))) {
      // Some endpoints only list their APIs to a signed-in user.
      const authenticated = {
        ...send,
        headers: {
          Authorization: client.endpoint('auth').headers.Authorization!,
        },
      };
      if (!platform.length)
        platform = await platformApis(entry.url, authenticated);
      if (platform.length) {
        found = databaseId ? await published(databaseId, authenticated) : [];
        register();
      } else if (!named('storage') || (databaseId && !named('api'))) {
        found = await discoverApis(entry.url, databaseId, authenticated);
        if (named('storage') || (databaseId && named('api'))) register();
      }
    }
    requireDataApi();
    return Boolean(session);
  });
  return { storage: Boolean(named('storage')), signedIn };
}
