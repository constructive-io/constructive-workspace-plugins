import {
  authApiFor,
  defaultAuthApi,
  findApi,
  isAuthApi,
  withApi,
  withoutApi,
  type JsonValue,
  type NamedApi,
} from './apis.ts';

// Who is signed in on one auth API. The token is not part of this: it stays
// inside the client and leaves only as a request header.
export type Session = {
  // The name of the auth API that issued it.
  api: string;
  userId: string;
  email: string;
  expiresAt?: string;
};

export type ConstructiveSnapshot = {
  readonly apis: readonly NamedApi[];
  readonly sessions: readonly Session[];
};

// Where the APIs and the sessions are kept between loads. `localStorage`
// fits; a host with a safer place for tokens passes its own.
export type ConstructiveStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type ConstructiveOptions = {
  // The APIs to start with when none are stored yet.
  apis?: readonly NamedApi[];
  storage?: ConstructiveStorage;
  fetch?: typeof fetch;
};

export type RequestOptions = { signal?: AbortSignal };

export type Credentials = { email: string; password: string; api?: string };

export class ApiError extends Error {
  // The error code the API gave, when it gave one.
  readonly code: string | undefined;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

// The one place an app reaches its Constructive APIs through: a list of
// named APIs, the sessions on the auth APIs among them, and requests that
// carry the right session.
export type Constructive = {
  getSnapshot(): ConstructiveSnapshot;
  subscribe(listener: () => void): () => void;
  // Changing the address of an auth API signs out of it.
  setApi(api: NamedApi): void;
  // Also signs out of it when it is an auth API, without telling the API.
  removeApi(name: string): void;
  // The address and headers of one API, for a GraphQL client or a generated
  // SDK that sends its own requests. Read it for each request: the headers
  // change when a user signs in or out.
  endpoint(name: string): { url: string; headers: Record<string, string> };
  // Sends one GraphQL document to a named API and gives its `data`.
  request<Data = unknown>(
    name: string,
    query: string,
    variables?: { readonly [key: string]: JsonValue },
    options?: RequestOptions
  ): Promise<Data>;
  signIn(credentials: Credentials, options?: RequestOptions): Promise<Session>;
  // Creates the account, then signs in to it.
  signUp(credentials: Credentials, options?: RequestOptions): Promise<Session>;
  signOut(api?: string, options?: RequestOptions): Promise<void>;
  // The session an API is called with, if any.
  sessionFor(name: string): Session | undefined;
};

const APIS_KEY = 'constructive.apis';
const SESSIONS_KEY = 'constructive.sessions';

type Held = Session & { token: string };

type AuthResult = {
  userId?: string | null;
  accessToken?: string | null;
  accessTokenExpiresAt?: string | null;
  mfaRequired?: boolean | null;
  mfaSetupRequired?: boolean | null;
  deviceApprovalRequired?: boolean | null;
};

const SIGN_IN = `mutation SignIn($input: SignInInput!) {
  signIn(input: $input) {
    result { userId accessToken accessTokenExpiresAt mfaRequired mfaSetupRequired deviceApprovalRequired }
  }
}`;
const SIGN_UP = `mutation SignUp($input: SignUpInput!) { signUp(input: $input) { clientMutationId } }`;
const SIGN_OUT = `mutation SignOut { signOut(input: {}) { clientMutationId } }`;
const ENSURE_CSRF = `mutation EnsureAuthCsrf { ensureAuthCsrf(input: {}) { result } }`;

function read<Value>(
  storage: ConstructiveStorage | undefined,
  key: string
): Value | undefined {
  try {
    const text = storage?.getItem(key);
    return text ? (JSON.parse(text) as Value) : undefined;
  } catch {
    return undefined;
  }
}

export function createConstructive(
  options: ConstructiveOptions = {}
): Constructive {
  const { storage } = options;
  const send: typeof fetch = (...args) =>
    (options.fetch ?? globalThis.fetch)(...args);
  const listeners = new Set<() => void>();

  const live = (session: Held): boolean =>
    !session.expiresAt || Date.parse(session.expiresAt) > Date.now();

  let apis: readonly NamedApi[] = (
    read<NamedApi[]>(storage, APIS_KEY) ??
    options.apis ??
    []
  ).reduce<NamedApi[]>(withApi, []);
  let held: readonly Held[] = (
    read<Held[]>(storage, SESSIONS_KEY) ?? []
  ).filter((session) => {
    const api = findApi(apis, session.api);
    return api !== undefined && isAuthApi(api) && live(session);
  });
  let snapshot: ConstructiveSnapshot;

  const publish = () => {
    snapshot = {
      apis,
      sessions: held.map(({ token: _token, ...session }) => session),
    };
  };
  publish();

  const changed = () => {
    try {
      storage?.setItem(APIS_KEY, JSON.stringify(apis));
      if (held.length) storage?.setItem(SESSIONS_KEY, JSON.stringify(held));
      else storage?.removeItem(SESSIONS_KEY);
    } catch {
      // A full or blocked storage loses the next load, not this one.
    }
    publish();
    listeners.forEach((listener) => listener());
    watch();
  };

  // Forgets a session when it runs out, so nothing shows it as signed in.
  let timer: ReturnType<typeof setTimeout> | undefined;
  function watch() {
    clearTimeout(timer);
    const ends = held.flatMap((s) =>
      s.expiresAt ? [Date.parse(s.expiresAt)] : []
    );
    if (!ends.length) return;
    timer = setTimeout(
      () => {
        held = held.filter(live);
        changed();
      },
      Math.min(Math.max(Math.min(...ends) - Date.now(), 0), 2 ** 31 - 1)
    );
    (timer as { unref?: () => void }).unref?.();
  }
  watch();

  const need = (name: string): NamedApi => {
    const api = findApi(apis, name);
    if (!api)
      throw new Error(
        `There is no API "${name}". Add it: api ${name} <url>` +
          (apis.length
            ? ` (there is ${apis.map((a) => a.name).join(', ')})`
            : '')
      );
    return api;
  };

  const heldFor = (api: NamedApi): Held | undefined => {
    const auth = authApiFor(apis, api);
    return auth && held.find((entry) => entry.api === auth.name && live(entry));
  };

  const headersFor = (api: NamedApi, token = heldFor(api)?.token) => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });

  async function post<Data>(
    api: NamedApi,
    query: string,
    variables: { readonly [key: string]: JsonValue } | undefined,
    { signal }: RequestOptions = {},
    token?: string
  ): Promise<Data> {
    let response: Response;
    try {
      response = await send(api.url, {
        method: 'POST',
        headers: headersFor(api, token),
        body: JSON.stringify({ query, variables: variables ?? {} }),
        ...(signal ? { signal } : {}),
      });
    } catch (cause) {
      if (signal?.aborted) throw cause;
      throw new ApiError(
        `The API "${api.name}" at ${api.url} cannot be reached.`
      );
    }
    let body: {
      data?: Data | null;
      errors?: { message?: string; extensions?: { code?: string } }[];
    };
    try {
      body = (await response.json()) as typeof body;
    } catch {
      throw new ApiError(
        `The API "${api.name}" at ${api.url} did not answer with GraphQL (HTTP ${response.status}).`
      );
    }
    const error = body.errors?.[0];
    if (error) {
      const message = error.message ?? 'The request failed.';
      throw new ApiError(
        message,
        error.extensions?.code ?? message.match(/\b[A-Z][A-Z_]{3,}\b/)?.[0]
      );
    }
    if (body.data === undefined || body.data === null)
      throw new ApiError(
        `The API "${api.name}" answered without data (HTTP ${response.status}).`
      );
    return body.data;
  }

  // An auth API may ask for a proof before a password is sent; the request
  // is then sent once more with it.
  async function withProof<Data>(
    api: NamedApi,
    query: string,
    input: { readonly [key: string]: JsonValue },
    options: RequestOptions
  ): Promise<Data> {
    try {
      return await post<Data>(api, query, { input }, options);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'CSRF_TOKEN_REQUIRED')
        throw error;
    }
    const proof = await post<{ ensureAuthCsrf?: { result?: string | null } }>(
      api,
      ENSURE_CSRF,
      undefined,
      options
    );
    const csrfToken = proof.ensureAuthCsrf?.result;
    if (!csrfToken)
      throw new ApiError(
        `The API "${api.name}" did not issue a sign-in proof.`
      );
    return post<Data>(api, query, { input: { ...input, csrfToken } }, options);
  }

  const authApi = (name: string | undefined): NamedApi => {
    if (name === undefined) return defaultAuthApi(apis);
    const api = need(name);
    if (!isAuthApi(api))
      throw new Error(
        `"${name}" is not an auth API. Mark it: api ${name} ${api.url} --kind auth`
      );
    return api;
  };

  async function signIn(
    { email, password, api: name }: Credentials,
    options: RequestOptions = {}
  ): Promise<Session> {
    const api = authApi(name);
    const data = await withProof<{ signIn?: { result?: AuthResult | null } }>(
      api,
      SIGN_IN,
      { email, password },
      options
    );
    const result = data.signIn?.result;
    if (result?.mfaRequired || result?.deviceApprovalRequired)
      throw new Error(
        'This account asks for a second step to sign in, which is not supported here yet.'
      );
    if (!result?.userId || !result.accessToken)
      throw new Error('The email or the password is wrong.');
    const session: Held = {
      api: api.name,
      userId: result.userId,
      email,
      ...(result.accessTokenExpiresAt
        ? { expiresAt: result.accessTokenExpiresAt }
        : {}),
      token: result.accessToken,
    };
    held = [...held.filter((entry) => entry.api !== api.name), session];
    changed();
    return snapshot.sessions.find((entry) => entry.api === api.name)!;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setApi(api) {
      const before = findApi(apis, api.name);
      apis = withApi(apis, api);
      const kept = findApi(apis, api.name)!;
      // A session was issued by the address it was signed in at.
      if (!isAuthApi(kept) || kept.url !== before?.url)
        held = held.filter((s) => s.api !== kept.name);
      changed();
    },
    removeApi(name) {
      need(name);
      apis = withoutApi(apis, name);
      held = held.filter((session) => session.api !== name);
      changed();
    },
    endpoint(name) {
      const api = need(name);
      return { url: api.url, headers: headersFor(api) };
    },
    request: (name, query, variables, options) =>
      post(need(name), query, variables, options),
    signIn,
    async signUp(credentials, options = {}) {
      const api = authApi(credentials.api);
      await withProof(
        api,
        SIGN_UP,
        { email: credentials.email, password: credentials.password },
        options
      );
      return signIn({ ...credentials, api: api.name }, options);
    },
    async signOut(name, options = {}) {
      const api = authApi(name);
      const session = held.find((entry) => entry.api === api.name);
      if (!session) return;
      held = held.filter((entry) => entry.api !== api.name);
      changed();
      // The session is gone here whatever the API says.
      await post(api, SIGN_OUT, undefined, options, session.token).catch(
        () => undefined
      );
    },
    sessionFor(name) {
      const session = heldFor(need(name));
      return session && snapshot.sessions.find((s) => s.api === session.api);
    },
  };
}
