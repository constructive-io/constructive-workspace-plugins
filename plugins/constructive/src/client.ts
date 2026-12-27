import {
  authApiFor,
  defaultAuthApi,
  findApi,
  isAuthApi,
  isSafeForSession,
  withApi,
  withoutApi,
  type JsonValue,
  type NamedApi,
} from './apis.ts';
import { authLinkUrls, type AuthLinkOptions } from './auth-links.ts';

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
  authLinks?: AuthLinkOptions;
  handoffStorage?: ConstructiveStorage;
  solveCaptcha?: (
    api: NamedApi,
    signal?: AbortSignal
  ) => Promise<string | null>;
  openAuthPage?: (url: string) => void;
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
  // Runs `change`, saving what it did only if it succeeds. If it fails, the
  // APIs and sessions are put back.
  attempt<Result>(change: () => Promise<Result>): Promise<Result>;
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
  // Signs in with an access token or API key issued elsewhere, once the auth
  // API names who it belongs to.
  signInWithToken(
    token: string,
    api?: string,
    options?: RequestOptions
  ): Promise<Session>;
  // Creates the account, then signs in to it.
  signUp(credentials: Credentials, options?: RequestOptions): Promise<Session>;
  register(credentials: Credentials, options?: RequestOptions): Promise<void>;
  forgotPassword(
    email: string,
    api?: string,
    options?: RequestOptions
  ): Promise<void>;
  resetPassword(
    input: { roleId: string; token: string; password: string },
    options?: RequestOptions
  ): Promise<void>;
  verifyEmail(
    input: { emailId: string; token: string; password?: string },
    options?: RequestOptions
  ): Promise<void>;
  requestMagicLink(
    email: string,
    api?: string,
    options?: RequestOptions
  ): Promise<void>;
  googleSignInUrl(api?: string): Promise<string>;
  openAuthPage(url: string): void;
  completeSignIn(code: string, options?: RequestOptions): Promise<Session>;
  cancelHandoff(): void;
  readonly authLinks?: AuthLinkOptions;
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
const FORGOT_PASSWORD = `mutation ForgotPassword($input: ForgotPasswordInput!) { forgotPassword(input: $input) { clientMutationId } }`;
const RESET_PASSWORD = `mutation ResetPassword($input: ResetPasswordInput!) { resetPassword(input: $input) { result } }`;
const VERIFY_EMAIL = `mutation VerifyEmail($input: VerifyEmailInput!) { verifyEmail(input: $input) { result } }`;
const NATIVE_SIGN_UP = `query NativeSignUp { signInOptions { nativeSignUpHandoff } }`;
const MAGIC_LINK = `mutation RequestMagicLink($input: RequestMagicLinkInput!) { requestMagicLink(input: $input) { clientMutationId } }`;
const EXCHANGE = `mutation ExchangeNativeHandoff($input: ExchangeNativeHandoffInput!) {
  exchangeNativeHandoff(input: $input) { result { userId accessToken accessTokenExpiresAt } }
}`;
const CURRENT_USER = `query SignedInUser { currentUser { id } }`;
const EMAILS = `query AccountEmails { emails(first: 20) { nodes { email isPrimary } } }`;

const HANDOFF_KEY = 'constructive.auth-handoff';
type Handoff = {
  api: string;
  endpoint: string;
  verifier: string;
  expires: number;
};

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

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

function browserHandoffStorage(): ConstructiveStorage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

export function createConstructive(
  options: ConstructiveOptions = {}
): Constructive {
  const { storage } = options;
  const links = options.authLinks;
  const handoffStorage =
    options.handoffStorage ?? (links && browserHandoffStorage());
  let pending = read<Handoff>(handoffStorage, HANDOFF_KEY);
  let handoffSaved = !!pending;
  const keepHandoff = (next: Handoff | undefined) => {
    pending = next;
    handoffSaved = false;
    try {
      if (next && handoffStorage) {
        handoffStorage.setItem(HANDOFF_KEY, JSON.stringify(next));
        handoffSaved = true;
      } else handoffStorage?.removeItem(HANDOFF_KEY);
    } catch {
      // Hand-off can still complete without reloading this client.
    }
  };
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

  // While above zero, nothing is saved: the change may still be taken back.
  let attempting = 0;
  const changed = () => {
    try {
      if (!attempting) {
        storage?.setItem(APIS_KEY, JSON.stringify(apis));
        if (held.length) storage?.setItem(SESSIONS_KEY, JSON.stringify(held));
        else storage?.removeItem(SESSIONS_KEY);
      }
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
    token?: string | null,
    captcha?: string
  ): Promise<Data> {
    let response: Response;
    try {
      response = await send(api.url, {
        method: 'POST',
        headers: {
          ...headersFor(api, token === null ? '' : token),
          ...(captcha ? { 'x-captcha-token': captcha } : {}),
        },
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

  async function withProof<Data>(
    api: NamedApi,
    query: string,
    input: { readonly [key: string]: JsonValue },
    request: RequestOptions
  ): Promise<Data> {
    let csrfToken: string | undefined;
    let solver: ConstructiveOptions['solveCaptcha'];
    for (;;) {
      // The realm can spend CAPTCHA before checking CSRF. Solve anew on retry.
      const captcha = solver
        ? await solveCaptcha(solver, api, request)
        : undefined;
      try {
        return await post<Data>(
          api,
          query,
          { input: csrfToken ? { ...input, csrfToken } : input },
          request,
          null,
          captcha
        );
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (
          error.code === 'CAPTCHA_REQUIRED' &&
          !solver &&
          options.solveCaptcha
        ) {
          solver = options.solveCaptcha;
          continue;
        }
        if (error.code !== 'CSRF_TOKEN_REQUIRED' || csrfToken) throw error;
        const proof = await post<{
          ensureAuthCsrf?: { result?: string | null };
        }>(api, ENSURE_CSRF, undefined, request, null);
        csrfToken = proof.ensureAuthCsrf?.result ?? undefined;
        if (!csrfToken)
          throw new ApiError(
            `The API "${api.name}" did not issue a sign-in proof.`
          );
      }
    }
  }

  async function solveCaptcha(
    solver: NonNullable<ConstructiveOptions['solveCaptcha']>,
    api: NamedApi,
    { signal }: RequestOptions
  ): Promise<string> {
    signal?.throwIfAborted();
    const token = await solver(api, signal);
    if (!token || signal?.aborted)
      throw new Error('The security check was cancelled.');
    return token;
  }

  async function withCaptcha<Data>(
    api: NamedApi,
    request: RequestOptions,
    run: (captcha?: string) => Promise<Data>
  ): Promise<Data> {
    try {
      return await run();
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.code !== 'CAPTCHA_REQUIRED' ||
        !options.solveCaptcha
      )
        throw error;
      return run(await solveCaptcha(options.solveCaptcha, api, request));
    }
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

  async function signInWithToken(
    token: string,
    name?: string,
    options: RequestOptions = {}
  ): Promise<Session> {
    const api = authApi(name);
    const { currentUser } = await post<{ currentUser: { id: string } | null }>(
      api,
      CURRENT_USER,
      undefined,
      options,
      token
    );
    if (!currentUser)
      throw new Error(`The auth API "${api.name}" does not accept this token.`);
    const emails = await post<{
      emails?: { nodes: { email: string; isPrimary: boolean }[] };
    }>(api, EMAILS, undefined, options, token).catch(() => undefined);
    const nodes = emails?.emails?.nodes;
    return saveSession(
      api,
      { userId: currentUser.id, accessToken: token },
      (nodes?.find((entry) => entry.isPrimary) ?? nodes?.[0])?.email ??
        'an access token',
      'The token was not accepted.'
    );
  }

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
    if (
      result?.mfaRequired ||
      result?.mfaSetupRequired ||
      result?.deviceApprovalRequired
    )
      throw new Error(
        'This account asks for a second step to sign in, which is not supported here yet.'
      );
    return saveSession(
      api,
      result,
      email,
      'The email or the password is wrong.'
    );
  }

  function saveSession(
    api: NamedApi,
    result: AuthResult | null | undefined,
    email: string,
    error: string
  ): Session {
    if (!result?.userId || !result.accessToken) throw new Error(error);
    if (findApi(apis, api.name)?.url !== api.url || !isAuthApi(need(api.name)))
      throw new Error('The auth API changed during sign-in. Sign in again.');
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

  async function beginHandoff(api: NamedApi) {
    const redirect = authLinkUrls(links)?.callback;
    if (!redirect) throw new Error('Configure an auth callback URL first.');
    const verifier = base64Url(
      globalThis.crypto.getRandomValues(new Uint8Array(32))
    );
    const challenge = base64Url(
      new Uint8Array(
        await globalThis.crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(verifier)
        )
      )
    );
    const handoff = {
      api: api.name,
      endpoint: api.url,
      verifier,
      expires: Date.now() + 30 * 60_000,
    };
    return { redirect, challenge, handoff };
  }

  const linkApi = () => authApi(links?.api);

  return {
    ...(links ? { authLinks: links } : {}),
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
    async attempt(change) {
      const before = { apis, held };
      attempting++;
      try {
        return await change();
      } catch (error) {
        ({ apis, held } = before);
        throw error;
      } finally {
        attempting--;
        changed();
      }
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
    signInWithToken,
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
    async register({ email, password, api: name }, request = {}) {
      const api = authApi(name);
      const support =
        links &&
        (await post<{ signInOptions?: { nativeSignUpHandoff?: boolean } }>(
          api,
          NATIVE_SIGN_UP,
          undefined,
          request,
          null
        ).catch((error: unknown) => {
          if (
            error instanceof ApiError &&
            /Cannot query field/.test(error.message)
          )
            return undefined;
          throw error;
        }));
      const native = support?.signInOptions?.nativeSignUpHandoff
        ? await beginHandoff(api)
        : undefined;
      await withProof(
        api,
        SIGN_UP,
        {
          email,
          password,
          ...(native
            ? {
                nativeRedirectUri: native.redirect,
                codeChallenge: native.challenge,
              }
            : {}),
        },
        request
      );
      if (native) keepHandoff(native.handoff);
    },
    async forgotPassword(email, name, request = {}) {
      const realm = links?.api;
      if (realm !== undefined && name !== undefined && name !== realm)
        throw new Error(
          `Select "${realm}" to request a password reset in this workspace.`
        );
      const api = authApi(realm ?? name);
      await withCaptcha(api, request, (captcha) =>
        post(api, FORGOT_PASSWORD, { input: { email } }, request, null, captcha)
      );
    },
    async resetPassword({ roleId, token, password }, request = {}) {
      const data = await post<{ resetPassword?: { result?: boolean } }>(
        linkApi(),
        RESET_PASSWORD,
        { input: { roleId, resetToken: token, newPassword: password } },
        request,
        null
      );
      if (data.resetPassword?.result !== true)
        throw new Error('The password reset link is invalid or has expired.');
    },
    async verifyEmail({ emailId, token, password }, request = {}) {
      const data = await post<{ verifyEmail?: { result?: boolean } }>(
        linkApi(),
        VERIFY_EMAIL,
        { input: { emailId, token, ...(password ? { password } : {}) } },
        request,
        null
      );
      if (data.verifyEmail?.result !== true)
        throw new Error('The verification link is invalid or has expired.');
    },
    async requestMagicLink(email, name, request = {}) {
      const api = authApi(name);
      const { redirect, challenge, handoff } = await beginHandoff(api);
      await withCaptcha(api, request, (captcha) =>
        post(
          api,
          MAGIC_LINK,
          {
            input: {
              email,
              nativeRedirectUri: redirect,
              codeChallenge: challenge,
            },
          },
          request,
          null,
          captcha
        )
      );
      keepHandoff(handoff);
    },
    async googleSignInUrl(name) {
      const api = authApi(name);
      const origin = api.metadata?.authSite;
      if (typeof origin !== 'string')
        throw new Error('Configure the auth site for this API first.');
      const site = new URL(origin);
      if (
        !isSafeForSession({ ...api, url: site.href }) ||
        !['http:', 'https:'].includes(site.protocol) ||
        site.username ||
        site.password
      )
        throw new Error('The auth site must use HTTPS, or HTTP on localhost.');
      const { redirect, challenge, handoff } = await beginHandoff(api);
      const url = new URL('/auth/start', site);
      url.search = new URLSearchParams({
        provider: 'google',
        native_redirect_uri: redirect,
        code_challenge: challenge,
      }).toString();
      keepHandoff(handoff);
      return url.href;
    },
    async completeSignIn(code, request = {}) {
      const handoff = pending;
      if (!handoff || handoff.expires <= Date.now())
        throw new Error(
          'This sign-in has expired or was started in another window. Start again.'
        );
      const api = authApi(handoff.api);
      if (api.url !== handoff.endpoint)
        throw new Error('The auth API changed during sign-in. Start again.');
      keepHandoff(undefined);
      const data = await post<{
        exchangeNativeHandoff?: { result?: AuthResult };
      }>(
        api,
        EXCHANGE,
        { input: { code, codeVerifier: handoff.verifier } },
        request,
        null
      );
      const result = data.exchangeNativeHandoff?.result;
      const refusal =
        'This sign-in link is invalid or has expired. Start again.';
      if (!result?.userId || !result.accessToken) throw new Error(refusal);
      const profile = await post<{
        emails?: { nodes?: { email?: string; isPrimary?: boolean }[] };
      }>(api, EMAILS, undefined, request, result.accessToken);
      const emails = profile.emails?.nodes?.filter((entry) => entry.email);
      const email = (emails?.find((entry) => entry.isPrimary) ?? emails?.[0])
        ?.email;
      return saveSession(
        api,
        result,
        email ?? 'an account without an email address',
        refusal
      );
    },
    openAuthPage(url) {
      if (options.openAuthPage) options.openAuthPage(url);
      else {
        if (!handoffSaved)
          throw new Error(
            'Allow session storage in this browser to finish signing in.'
          );
        globalThis.location.assign(url);
      }
    },
    cancelHandoff() {
      keepHandoff(undefined);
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
