// A named API is one GraphQL endpoint the app talks to. The shape is the
// endpoint entry of the shared projects.json store (`name`, `kind`, `url`,
// `tags`, `metadata`), so a list written by another Constructive tool can be
// passed in as it is. The names are the app's own: nothing here knows a
// fixed set of them.

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export type NamedApi = {
  name: string;
  // What the API is for. `auth` marks one that signs users in; any other
  // word is the app's own.
  kind?: string;
  url: string;
  tags?: readonly string[];
  // `auth`: the name of the auth API whose session this API is called with,
  // for when the address does not say it.
  metadata?: { readonly [key: string]: JsonValue };
};

export const AUTH_KIND = 'auth';

const NAME = /^[a-z][a-z0-9-]*$/;

// The entry as it is kept, or an Error saying what is wrong with it.
export function checkApi(api: NamedApi): NamedApi {
  if (!NAME.test(api.name))
    throw new Error(
      `An API name is lowercase letters, digits and dashes, not "${api.name}".`
    );
  let url: URL;
  try {
    url = new URL(api.url);
  } catch {
    throw new Error(`"${api.url}" is not an address. Give a full URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error(`An API address starts with http or https: ${api.url}`);
  if (api.kind === AUTH_KIND && url.protocol === 'http:' && !isLocal(url))
    throw new Error(
      `An auth API away from this machine is https, so passwords are not sent in the clear: ${api.url}`
    );
  if (url.username || url.password)
    throw new Error('An API address does not carry a user name or password.');
  return {
    name: api.name,
    ...(api.kind ? { kind: api.kind } : {}),
    url: url.toString(),
    ...(api.tags?.length ? { tags: [...api.tags] } : {}),
    ...(api.metadata && Object.keys(api.metadata).length
      ? { metadata: api.metadata }
      : {}),
  };
}

export const findApi = (
  apis: readonly NamedApi[],
  name: string
): NamedApi | undefined => apis.find((api) => api.name === name);

// The list with the entry added, or put where the one of that name was.
export function withApi(apis: readonly NamedApi[], api: NamedApi): NamedApi[] {
  const checked = checkApi(api);
  return apis.some((entry) => entry.name === checked.name)
    ? apis.map((entry) => (entry.name === checked.name ? checked : entry))
    : [...apis, checked];
}

export const withoutApi = (
  apis: readonly NamedApi[],
  name: string
): NamedApi[] => apis.filter((api) => api.name !== name);

const isIp = (hostname: string): boolean =>
  hostname.startsWith('[') || /^\d+(\.\d+){3}$/.test(hostname);

const isLocal = (url: URL): boolean =>
  url.hostname === 'localhost' ||
  url.hostname.endsWith('.localhost') ||
  url.hostname === '[::1]' ||
  /^127(\.\d+){3}$/.test(url.hostname);

// Whether a session may be sent there: not in the clear to another machine.
export const isSafeForSession = (api: NamedApi): boolean => {
  const url = new URL(api.url);
  return url.protocol === 'https:' || isLocal(url);
};

export const isAuthApi = (api: NamedApi): boolean => api.kind === AUTH_KIND;

// Where an API is served, without its first host label: `api.example.com`
// and `auth.example.com` are on one grid. Undefined when what is left is
// not a domain of its own (`example.com` leaves `com`), or the host is an
// IP address.
function grid(api: NamedApi): string | undefined {
  const url = new URL(api.url);
  if (isIp(url.hostname)) return undefined;
  const rest = url.hostname.split('.').slice(1).join('.');
  if (rest !== 'localhost' && !rest.includes('.')) return undefined;
  return `${url.protocol}//${rest}:${url.port}`;
}

// The auth API whose session an API is called with: itself when it is one,
// the one its `metadata.auth` names, or the only auth API served beside it
// (on its origin, or on a sibling host).
// Undefined means the API is called signed out. A session never goes to an
// address this does not tie to its auth API.
export function authApiFor(
  apis: readonly NamedApi[],
  api: NamedApi
): NamedApi | undefined {
  if (isAuthApi(api)) return api;
  if (!isSafeForSession(api)) return undefined;
  const named = api.metadata?.auth;
  if (typeof named === 'string') {
    const found = findApi(apis, named);
    return found && isAuthApi(found) ? found : undefined;
  }
  const own = grid(api);
  const origin = new URL(api.url).origin;
  const beside = apis.filter(
    (other) =>
      isAuthApi(other) &&
      (new URL(other.url).origin === origin ||
        (own !== undefined && grid(other) === own))
  );
  return beside.length === 1 ? beside[0] : undefined;
}

// The auth API a sign-in goes to when none is named: the only one there is.
export function defaultAuthApi(apis: readonly NamedApi[]): NamedApi {
  const auth = apis.filter(isAuthApi);
  if (auth.length === 1) return auth[0]!;
  throw new Error(
    auth.length === 0
      ? 'There is no auth API. Add one: api auth <url> --kind auth'
      : `There are ${auth.length} auth APIs (${auth.map((api) => api.name).join(', ')}). Say which with --api.`
  );
}

// The APIs of a Constructive host, which serves each at `<name>.<host>`.
// `host` is a host with an optional port (`localhost:3000`, `example.com`)
// or a URL on it. A host on this machine is plain http unless the URL says
// otherwise.
export function apisOnHost(
  host: string,
  names: readonly string[] = ['api', AUTH_KIND]
): NamedApi[] {
  const typed = host.trim();
  const local = /^(([\w-]+\.)*localhost)(:\d+)?(\/|$)/.test(typed);
  let base: URL;
  try {
    base = new URL(
      typed.includes('://') ? typed : `${local ? 'http' : 'https'}://${typed}`
    );
  } catch {
    throw new Error(`"${host}" is not a host.`);
  }
  if (isIp(base.hostname))
    throw new Error(
      `"${host}" is an IP address, which has no <name>.<host> addresses. Use a host name such as localhost:${base.port || '3000'}, or add each API: api <name> <url>`
    );
  return names.map((name) =>
    checkApi({
      name,
      ...(name === AUTH_KIND ? { kind: AUTH_KIND } : {}),
      url: `${base.protocol}//${name}.${base.host}/graphql`,
    })
  );
}
