import { describe, expect, it, vi } from 'vitest';

import { createWorkspaceStore, runLine } from '@constructive-workspace/core';

import constructive, {
  apisOnHost,
  authApiFor,
  createConstructive,
  createConstructiveWorkspace,
  type ConstructiveStorage,
  type NamedApi,
} from '../index.ts';
import {
  authLinkInbox,
  authLinkUrls,
  listenForBrowserAuthLinks,
  routeAuthLink,
} from '../auth-links.ts';

type Sent = {
  url: string;
  operation: string;
  bearer: string | null;
  input: any;
};

// A backend that signs in ada@example.com and asks for a proof first when
// `csrf` is set.
function backend({ csrf = false } = {}) {
  const sent: Sent[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const { query, variables } = JSON.parse(String(init.body));
    const operation = /(?:mutation|query)\s+(\w+)/.exec(query)?.[1] ?? '';
    const headers = init.headers as Record<string, string>;
    const bearer = headers.Authorization?.replace('Bearer ', '') ?? null;
    const input = variables.input;
    sent.push({ url, operation, bearer, input });
    if (operation === 'EnsureAuthCsrf')
      return Response.json({ data: { ensureAuthCsrf: { result: 'proof' } } });
    if (operation === 'SignIn') {
      if (csrf && !input.csrfToken)
        return Response.json({
          errors: [
            { message: 'no', extensions: { code: 'CSRF_TOKEN_REQUIRED' } },
          ],
        });
      const ok = input.email === 'ada@example.com' && input.password === 'pw';
      return Response.json({
        data: {
          signIn: {
            result: ok ? { userId: 'u1', accessToken: 'token-1' } : null,
          },
        },
      });
    }
    if (operation === 'SignUp')
      return Response.json({ data: { signUp: { clientMutationId: null } } });
    if (operation === 'SignOut')
      return Response.json({ data: { signOut: { clientMutationId: null } } });
    return Response.json({ data: { viewer: bearer ? 'ada' : null } });
  }) as typeof globalThis.fetch;
  return { sent, fetch };
}

function memory(): ConstructiveStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

describe('account links', () => {
  const api = {
    name: 'realm',
    kind: 'auth',
    url: 'https://auth.example.test/graphql',
  };
  const authLinks = { baseUrl: 'constructive-example://auth/', api: api.name };

  it('registers Constructive and opens an origin-based auth link in one call', () => {
    const location = new URL(
      'https://app.example.test/reset-password?role_id=r&reset_token=secret'
    );
    const replaceState = vi.fn();
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    vi.stubGlobal('location', location);
    vi.stubGlobal('window', {
      location,
      history: { state: null, replaceState },
      addEventListener,
      removeEventListener,
    });
    try {
      const { store, urls, dispose } = createConstructiveWorkspace({
        extensions: [constructive],
        apis: [api],
      });
      expect(store.registry.refused).toEqual([]);
      expect(store.registry.panes.has('constructive.account')).toBe(true);
      expect(urls?.callback).toBe('https://app.example.test/auth/callback');
      expect(authLinkInbox(store).link?.data).toMatchObject({
        kind: 'reset-password',
        roleId: 'r',
      });
      expect(replaceState).toHaveBeenCalledWith(null, '', '/reset-password');
      expect(
        routeAuthLink(createWorkspaceStore({ extensions: [] }), location.href)
      ).toBe(false);
      dispose();
      expect(removeEventListener).toHaveBeenCalledWith(
        'popstate',
        addEventListener.mock.calls[0]?.[1]
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('routes desktop cold-start and subsequent links through the configured host subscription', () => {
    const disposeHost = vi.fn();
    let forward: ((url: string) => void) | undefined;
    const { store, urls, dispose } = createConstructiveWorkspace({
      apis: [api],
      desktop: {
        baseUrl: 'constructive-example://auth/',
        listen(receive) {
          forward = receive;
          receive('constructive-example://auth/callback?code=cold-start');
          return disposeHost;
        },
      },
    });
    expect(urls?.callback).toBe('constructive-example://auth/callback');
    expect(authLinkInbox(store).link?.data).toMatchObject({
      kind: 'callback',
      code: 'cold-start',
    });
    forward?.(
      'constructive-example://auth/verify-email?email_id=e&verification_token=warm-link'
    );
    expect(authLinkInbox(store).link?.data).toMatchObject({
      kind: 'verify-email',
      token: 'warm-link',
    });
    dispose();
    expect(disposeHost).toHaveBeenCalledOnce();
  });

  it('opens account links at the configured address without storing their secrets in the layout', () => {
    const client = createConstructive({ apis: [api], authLinks });
    const store = createWorkspaceStore({
      extensions: [constructive],
      services: { constructive: client },
    });
    const urls = authLinkUrls(authLinks)!;
    expect(urls.callback).toBe('constructive-example://auth/callback');
    expect(
      routeAuthLink(
        store,
        'https://auth.example.test/reset-password?role_id=r&reset_token=secret'
      )
    ).toBe(false);
    expect(
      routeAuthLink(
        store,
        `${urls['reset-password']}?role_id=r&reset_token=secret`
      )
    ).toBe(true);
    expect(JSON.stringify(store.getState())).toContain(
      'constructive.auth-link'
    );
    expect(JSON.stringify(store.getState())).not.toContain('secret');
    expect(
      routeAuthLink(
        store,
        `${urls['verify-email']}?email_id=e&verification_token=secret`
      )
    ).toBe(true);
    expect(
      JSON.stringify(store.getState()).match(/constructive\.auth-link/g)
    ).toHaveLength(1);
  });

  it('shows invalid configured browser links and removes their query and fragment', () => {
    const baseUrl = 'https://app.example.test/';
    const client = createConstructive({ apis: [api], authLinks: { baseUrl } });
    const store = createWorkspaceStore({
      extensions: [constructive],
      services: { constructive: client },
    });
    const replaceState = vi.fn();
    const location = new URL(
      '/reset-password?role_id=r&reset_token=secret#unexpected',
      baseUrl
    );
    vi.stubGlobal('window', {
      location,
      history: { state: null, replaceState },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    try {
      listenForBrowserAuthLinks(store)();
      expect(authLinkInbox(store).link?.data).toEqual({ kind: 'invalid' });
      expect(replaceState).toHaveBeenCalledOnce();
      expect(replaceState).toHaveBeenCalledWith(null, '', '/reset-password');

      location.pathname = '/unrelated';
      listenForBrowserAuthLinks(store)();
      expect(replaceState).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('requests reset mail from the selected realm when no link realm is configured', async () => {
    const other = {
      ...api,
      name: 'other',
      url: 'https://other.example.test/graphql',
    };
    const sent: string[] = [];
    const client = createConstructive({
      apis: [api, other],
      authLinks: { baseUrl: authLinks.baseUrl },
      fetch: async (url) => {
        sent.push(String(url));
        return Response.json({ data: { forgotPassword: {} } });
      },
    });
    await client.forgotPassword('ada@example.test', other.name);
    expect(sent).toEqual([other.url]);
  });

  it('uses the link API selected by the host and never accepts a false reset or verification result', async () => {
    const calls: { url: string; variables: unknown }[] = [];
    const client = createConstructive({
      apis: [
        { ...api, name: 'other', url: 'https://other.example.test/graphql' },
        api,
      ],
      authLinks,
      fetch: async (url, init) => {
        const { query, variables } = JSON.parse(String(init?.body));
        calls.push({ url: String(url), variables });
        return Response.json({
          data: query.includes('ResetPassword')
            ? { resetPassword: { result: false } }
            : query.includes('VerifyEmail')
              ? { verifyEmail: { result: true } }
              : { forgotPassword: {} },
        });
      },
    });
    await expect(
      client.forgotPassword('ada@example.test', 'other')
    ).rejects.toThrow('Select "realm"');
    await client.forgotPassword('ada@example.test', api.name);
    await expect(
      client.resetPassword({ roleId: 'r', token: 'reset', password: 'new' })
    ).rejects.toThrow('invalid or has expired');
    await client.verifyEmail({
      emailId: 'e',
      token: 'verify',
      password: 'proof',
    });
    expect(calls).toEqual([
      {
        url: api.url,
        variables: { input: { email: 'ada@example.test' } },
      },
      {
        url: api.url,
        variables: {
          input: { roleId: 'r', resetToken: 'reset', newPassword: 'new' },
        },
      },
      {
        url: api.url,
        variables: {
          input: { emailId: 'e', token: 'verify', password: 'proof' },
        },
      },
    ]);
  });

  it('exchanges a browser return once with its PKCE verifier after reloading the client', async () => {
    const handoffStorage = memory();
    const options = {
      apis: [{ ...api, metadata: { authSite: 'https://login.example.test/' } }],
      authLinks,
      handoffStorage,
      fetch: async (_url: RequestInfo | URL, init?: RequestInit) => {
        const { query, variables } = JSON.parse(String(init?.body));
        if (query.includes('ExchangeNativeHandoff')) {
          expect(variables.input.code).toBe('one-time-code');
          const hash = new Uint8Array(
            await crypto.subtle.digest(
              'SHA-256',
              new TextEncoder().encode(variables.input.codeVerifier)
            )
          );
          expect(Buffer.from(hash).toString('base64url')).toBe(challenge);
          return Response.json({
            data: {
              exchangeNativeHandoff: {
                result: { userId: 'u', accessToken: 'session' },
              },
            },
          });
        }
        expect(new Headers(init?.headers).get('authorization')).toBe(
          'Bearer session'
        );
        return Response.json({
          data: {
            emails: { nodes: [{ email: 'ada@example.test', isPrimary: true }] },
          },
        });
      },
    };
    const url = new URL(
      await createConstructive(options).googleSignInUrl(api.name)
    );
    const challenge = url.searchParams.get('code_challenge');
    expect(url.origin + url.pathname).toBe(
      'https://login.example.test/auth/start'
    );
    expect(url.searchParams.get('native_redirect_uri')).toBe(
      'constructive-example://auth/callback'
    );
    const reopened = createConstructive(options);
    await expect(
      reopened.completeSignIn('one-time-code')
    ).resolves.toMatchObject({ api: api.name, email: 'ada@example.test' });
    await expect(reopened.completeSignIn('one-time-code')).rejects.toThrow(
      'Start again'
    );
  });

  it('persists a web handoff in sessionStorage by default before leaving the app', async () => {
    const storage = memory();
    const assign = vi.fn();
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('location', { assign });
    try {
      const options = {
        apis: [
          { ...api, metadata: { authSite: 'https://login.example.test/' } },
        ],
        authLinks,
      };
      const client = createConstructive(options);
      const url = await client.googleSignInUrl(api.name);
      client.openAuthPage(url);
      expect(assign).toHaveBeenCalledWith(url);
      expect(storage.items.size).toBe(1);
      createConstructive(options).cancelHandoff();
      expect(storage.items.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('can submit verification without a schema probe and retry when the realm asks for the sign-up password', async () => {
    const client = createConstructive({
      apis: [api],
      fetch: async (_url, init) => {
        const { query, variables } = JSON.parse(String(init?.body));
        expect(query).toMatch(/^mutation VerifyEmail/);
        return variables.input.password
          ? Response.json({ data: { verifyEmail: { result: true } } })
          : Response.json({
              errors: [{ extensions: { code: 'PASSWORD_REQUIRED' } }],
            });
      },
    });
    const link = { emailId: 'e', token: 'verify' };
    await expect(client.verifyEmail(link)).rejects.toMatchObject({
      code: 'PASSWORD_REQUIRED',
    });
    await expect(
      client.verifyEmail({ ...link, password: 'signup-password' })
    ).resolves.toBeUndefined();
  });

  it('asks the host for a bot check only after the realm requires it when requesting a password reset', async () => {
    const proofs: (string | null)[] = [];
    const client = createConstructive({
      apis: [api],
      solveCaptcha: async () => 'reset-proof',
      fetch: async (_url, init) => {
        const { query } = JSON.parse(String(init?.body));
        expect(query).toMatch(/^mutation ForgotPassword/);
        const proof = new Headers(init?.headers).get('x-captcha-token');
        proofs.push(proof);
        return proof
          ? Response.json({ data: { forgotPassword: {} } })
          : Response.json({ errors: [{ message: 'CAPTCHA_REQUIRED' }] });
      },
    });
    await client.forgotPassword('ada@example.test');
    expect(proofs).toEqual([null, 'reset-proof']);
  });

  it.each([
    {
      realm: 'CAPTCHA only',
      needsCsrf: false,
      expected: ['no proof', 'captcha-1'],
    },
    {
      realm: 'CAPTCHA and CSRF',
      needsCsrf: true,
      expected: ['no proof', 'captcha-1', 'get CSRF', 'captcha-2 with CSRF'],
    },
  ])(
    'requests only the proofs required by a $realm realm',
    async ({ needsCsrf, expected }) => {
      const calls: string[] = [];
      const spent = new Set<string>();
      let issued = 0;
      const client = createConstructive({
        apis: [api],
        solveCaptcha: async (target) => {
          expect(target.url).toBe(api.url);
          return `captcha-${++issued}`;
        },
        fetch: async (_url, init) => {
          const captcha = new Headers(init?.headers).get('x-captcha-token');
          const { query, variables } = JSON.parse(String(init?.body));
          if (query.includes('EnsureAuthCsrf')) {
            expect(captcha).toBeNull();
            calls.push('get CSRF');
            if (!needsCsrf)
              return Response.json({
                errors: [{ message: 'Cannot query field "ensureAuthCsrf"' }],
              });
            return Response.json({
              data: { ensureAuthCsrf: { result: 'csrf-proof' } },
            });
          }
          const csrf = variables.input.csrfToken;
          calls.push((captcha ?? 'no proof') + (csrf ? ' with CSRF' : ''));
          if (!captcha)
            return Response.json({ errors: [{ message: 'CAPTCHA_REQUIRED' }] });
          if (spent.has(captcha))
            return Response.json({ errors: [{ message: 'CAPTCHA_FAILED' }] });
          spent.add(captcha);
          if (needsCsrf && csrf !== 'csrf-proof')
            return Response.json({
              errors: [{ message: 'CSRF_TOKEN_REQUIRED' }],
            });
          return Response.json({ data: { signUp: {} } });
        },
      });
      await client.register({ email: 'ada@example.test', password: 'new' });
      expect(calls).toEqual(expected);
      expect(client.getSnapshot().sessions).toEqual([]);
    }
  );
});

const APIS: NamedApi[] = [
  { name: 'auth', kind: 'auth', url: 'https://auth.example.com/graphql' },
  { name: 'shop', url: 'https://shop.example.com/graphql' },
  { name: 'weather', url: 'https://weather.elsewhere.dev/graphql' },
];

describe('named APIs', () => {
  it('derives the APIs of a host, with any names', () => {
    expect(apisOnHost('localhost:3000')).toEqual([
      { name: 'api', url: 'http://api.localhost:3000/graphql' },
      { name: 'auth', kind: 'auth', url: 'http://auth.localhost:3000/graphql' },
    ]);
    expect(apisOnHost('example.com', ['orders'])).toEqual([
      { name: 'orders', url: 'https://orders.example.com/graphql' },
    ]);
    expect(() => apisOnHost('127.0.0.1:3000')).toThrow('is an IP address');
  });

  it('ties an API to the auth API beside it, or the one it names', () => {
    const [auth, shop, weather] = APIS as [NamedApi, NamedApi, NamedApi];
    expect(authApiFor(APIS, shop)).toBe(auth);
    expect(authApiFor(APIS, weather)).toBeUndefined();
    const named = { ...weather, metadata: { auth: 'auth' } };
    expect(authApiFor([auth, named], named)).toBe(auth);
    const bare = [
      { name: 'auth', kind: 'auth', url: 'https://mine.com/graphql' },
      { name: 'other', url: 'https://theirs.com/graphql' },
    ];
    expect(authApiFor(bare, bare[1]!)).toBeUndefined();
    const clear = { name: 'shop', url: 'http://shop.example.com/graphql' };
    expect(authApiFor([auth, clear], clear)).toBeUndefined();
    const paths = [
      { name: 'auth', kind: 'auth', url: 'http://localhost:3000/auth/graphql' },
      { name: 'api', url: 'http://localhost:3000/graphql' },
    ];
    expect(authApiFor(paths, paths[1]!)).toBe(paths[0]);
    const second = {
      ...auth,
      name: 'auth-two',
      url: 'https://auth-two.example.com/graphql',
    };
    expect(authApiFor([...APIS, second], shop)).toBeUndefined();
  });
});

describe('the client', () => {
  it('sends the session only to the APIs of its auth API', async () => {
    const { sent, fetch } = backend();
    const client = createConstructive({ apis: APIS, fetch });
    await client.signIn({ email: 'ada@example.com', password: 'pw' });
    expect(client.getSnapshot().sessions).toEqual([
      { api: 'auth', userId: 'u1', email: 'ada@example.com' },
    ]);
    expect(JSON.stringify(client.getSnapshot())).not.toContain('token-1');

    expect(await client.request('shop', 'query Viewer { viewer }')).toEqual({
      viewer: 'ada',
    });
    await client.request('weather', 'query Viewer { viewer }');
    expect(sent.slice(1).map((s) => [s.url, s.bearer])).toEqual([
      ['https://shop.example.com/graphql', 'token-1'],
      ['https://weather.elsewhere.dev/graphql', null],
    ]);
    expect(client.endpoint('shop').headers.Authorization).toBe(
      'Bearer token-1'
    );
    expect(client.endpoint('weather').headers.Authorization).toBeUndefined();

    client.setApi({ ...APIS[0]!, url: 'https://auth.moved.dev/graphql' });
    expect(client.getSnapshot().sessions).toEqual([]);
    client.setApi(APIS[0]!);
    await client.signIn({ email: 'ada@example.com', password: 'pw' });

    await client.signOut();
    expect(sent.at(-1)).toMatchObject({
      operation: 'SignOut',
      bearer: 'token-1',
    });
    expect(client.endpoint('shop').headers.Authorization).toBeUndefined();
  });

  it('refuses a wrong password and fetches a proof when asked for one', async () => {
    const { sent, fetch } = backend({ csrf: true });
    const client = createConstructive({ apis: APIS, fetch });
    await expect(
      client.signIn({ email: 'ada@example.com', password: 'no' })
    ).rejects.toThrow('The email or the password is wrong.');
    await client.signIn({ email: 'ada@example.com', password: 'pw' });
    expect(sent.slice(-3).map((s) => s.operation)).toEqual([
      'SignIn',
      'EnsureAuthCsrf',
      'SignIn',
    ]);
    expect(sent.at(-1)?.input.csrfToken).toBe('proof');
  });

  it('keeps APIs and sessions in storage across loads', async () => {
    const storage = memory();
    const { fetch } = backend();
    const first = createConstructive({ apis: APIS, storage, fetch });
    await first.signIn({ email: 'ada@example.com', password: 'pw' });
    first.setApi({ name: 'orders', url: 'https://orders.example.com/graphql' });

    const second = createConstructive({ storage, fetch });
    expect(second.getSnapshot().apis.map((api) => api.name)).toContain(
      'orders'
    );
    expect(second.sessionFor('orders')?.email).toBe('ada@example.com');

    second.removeApi('auth');
    expect(second.getSnapshot().sessions).toEqual([]);
    expect(storage.items.has('constructive.sessions')).toBe(false);
  });

  it('forgets a session that has expired', () => {
    const storage = memory();
    const session = { api: 'auth', userId: 'u1', email: 'a@b.c', token: 't' };
    storage.setItem('constructive.apis', JSON.stringify(APIS));
    storage.setItem(
      'constructive.sessions',
      JSON.stringify([{ ...session, expiresAt: '2020-01-01T00:00:00Z' }])
    );
    const client = createConstructive({ storage });
    expect(client.getSnapshot().sessions).toEqual([]);
    expect(client.endpoint('shop').headers.Authorization).toBeUndefined();
  });

  it('says what is wrong with an API', () => {
    const client = createConstructive();
    expect(() =>
      client.setApi({ name: 'My API', url: 'https://x.dev' })
    ).toThrow('lowercase letters, digits and dashes');
    expect(() => client.setApi({ name: 'x', url: 'x.dev/graphql' })).toThrow(
      'is not an address'
    );
    expect(() =>
      client.setApi({ name: 'auth', kind: 'auth', url: 'http://auth.x.dev' })
    ).toThrow('is https');
    expect(() => client.endpoint('x')).toThrow('There is no API "x".');
    return expect(
      client.signIn({ email: 'a@b.c', password: 'pw' })
    ).rejects.toThrow('There is no auth API.');
  });
});

describe('the constructive plugin', () => {
  it('registers, and its commands drive the client from a command line', async () => {
    const { fetch } = backend();
    const client = createConstructive({ fetch });
    const store = createWorkspaceStore({
      extensions: [constructive],
      layout: 'constructive.setup',
      services: { constructive: client },
    });
    expect(store.registry.refused).toEqual([]);

    await runLine(store, 'connect example.com api auth shop');
    await runLine(store, 'api weather https://weather.elsewhere.dev/graphql');
    expect(await runLine(store, 'sign-in ada@example.com pw')).toBe(
      'Signed in to auth as ada@example.com.'
    );
    expect(await runLine(store, 'apis')).toBe(
      [
        'api  -  https://api.example.com/graphql  as ada@example.com',
        'auth  auth  https://auth.example.com/graphql  as ada@example.com',
        'shop  -  https://shop.example.com/graphql  as ada@example.com',
        'weather  -  https://weather.elsewhere.dev/graphql  signed out',
      ].join('\n')
    );
    expect(await runLine(store, 'query shop "query Viewer { viewer }"')).toBe(
      JSON.stringify({ viewer: 'ada' }, null, 2)
    );
    await runLine(store, 'sign-out; forget weather');
    expect(await runLine(store, 'whoami')).toBe('Nobody is signed in.');
    expect(client.getSnapshot().apis.map((api) => api.name)).toEqual([
      'api',
      'auth',
      'shop',
    ]);
    expect(store.canUndo()).toBe(false);
    expect([...store.registry.settingsSections.keys()]).toEqual([
      'constructive.account',
      'constructive.apis',
    ]);
  });
});
