import {
  arg,
  defineCommand,
  type WorkspaceStore,
} from '@constructive-workspace/core';

import { apisOnHost, type JsonValue } from './apis.ts';
import {
  createConstructive,
  type Constructive,
  type ConstructiveStorage,
} from './client.ts';

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    // Pass one to `createWorkspaceStore({ services })` to choose the APIs
    // an app starts with, where sessions are kept, or the `fetch` in use.
    constructive?: Constructive;
  }
}

const made = new WeakMap<WorkspaceStore, Constructive>();

function browserStorage(): ConstructiveStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

// The store's Constructive client: the one the host passed as a service, or
// one made on first use that keeps its APIs and sessions in `localStorage`.
export function constructiveOf(store: WorkspaceStore): Constructive {
  const given = store.services.constructive;
  if (given) return given;
  let client = made.get(store);
  if (!client) {
    const storage = browserStorage();
    client = createConstructive(storage ? { storage } : {});
    made.set(store, client);
  }
  return client;
}

const apiNames = (store: WorkspaceStore) =>
  constructiveOf(store)
    .getSnapshot()
    .apis.map((api) => api.name);
const authNames = (store: WorkspaceStore) =>
  constructiveOf(store)
    .getSnapshot()
    .apis.filter((api) => api.kind === 'auth')
    .map((api) => api.name);

const authArg = () =>
  arg
    .string()
    .optional()
    .alias('a')
    .describe('The auth API; the only one when left out')
    .options(authNames);

export const api = defineCommand({
  title: 'Add or change an API',
  description: 'Names a GraphQL endpoint so panes and commands can call it',
  history: false,
  args: {
    name: arg.string().describe('The name the app calls it by'),
    url: arg.string().describe('Its GraphQL address'),
    kind: arg
      .string()
      .optional()
      .alias('k')
      .describe('What it is for; "auth" for one that signs users in'),
    auth: arg
      .string()
      .optional()
      .describe('The auth API whose session it is called with')
      .options(authNames),
    tags: arg.array(arg.string()).optional().describe('Labels of your own'),
  },
  run(store, { name, url, kind, auth, tags }) {
    constructiveOf(store).setApi({
      name,
      url,
      ...(kind ? { kind } : {}),
      ...(tags?.length ? { tags } : {}),
      ...(auth ? { metadata: { auth } } : {}),
    });
    return `${name} is ${url}`;
  },
});

export const forget = defineCommand({
  title: 'Remove an API',
  history: false,
  args: { name: arg.string().options(apiNames) },
  run(store, { name }) {
    constructiveOf(store).removeApi(name);
  },
});

export const apis = defineCommand({
  title: 'List the APIs',
  history: false,
  run(store) {
    const client = constructiveOf(store);
    const list = client.getSnapshot().apis;
    if (!list.length) return 'There are no APIs. Add one: api <name> <url>';
    return list
      .map((entry) => {
        const session = client.sessionFor(entry.name);
        return [
          entry.name,
          entry.kind ?? '-',
          entry.url,
          session ? `as ${session.email}` : 'signed out',
        ].join('  ');
      })
      .join('\n');
  },
});

export const connect = defineCommand({
  title: 'Add the APIs of a Constructive host',
  description: 'Adds <name>.<host>/graphql for each name; "auth" signs in',
  history: false,
  args: {
    host: arg.string().describe('localhost:3000, example.com, or a URL on it'),
    names: arg
      .array(arg.string())
      .optional()
      .describe('The APIs to add; api and auth when left out'),
  },
  run(store, { host, names }) {
    const client = constructiveOf(store);
    const added = apisOnHost(host, names?.length ? names : undefined);
    added.forEach((entry) => client.setApi(entry));
    return added.map((entry) => `${entry.name} is ${entry.url}`).join('\n');
  },
});

export const signIn = defineCommand({
  title: 'Sign in',
  history: false,
  args: { email: arg.string(), password: arg.string(), api: authArg() },
  async run(store, { email, password, api }, { signal }) {
    const session = await constructiveOf(store).signIn(
      { email, password, ...(api ? { api } : {}) },
      { signal }
    );
    return `Signed in to ${session.api} as ${session.email}.`;
  },
});

export const signUp = defineCommand({
  title: 'Create an account',
  history: false,
  args: { email: arg.string(), password: arg.string(), api: authArg() },
  async run(store, { email, password, api }, { signal }) {
    const session = await constructiveOf(store).signUp(
      { email, password, ...(api ? { api } : {}) },
      { signal }
    );
    return `Signed in to ${session.api} as ${session.email}.`;
  },
});

export const signOut = defineCommand({
  title: 'Sign out',
  history: false,
  args: { api: authArg() },
  async run(store, { api }, { signal }) {
    await constructiveOf(store).signOut(api, { signal });
  },
});

export const whoami = defineCommand({
  title: 'Show who is signed in',
  history: false,
  run(store) {
    const { sessions } = constructiveOf(store).getSnapshot();
    return sessions.length
      ? sessions.map((s) => `${s.email} on ${s.api}`).join('\n')
      : 'Nobody is signed in.';
  },
});

export const query = defineCommand({
  title: 'Send a GraphQL query',
  history: false,
  args: {
    api: arg.string().describe('The API to send it to').options(apiNames),
    query: arg.string().describe('The GraphQL document, in quotes'),
    variables: arg
      .json<{ readonly [key: string]: JsonValue }>()
      .optional()
      .describe('Its variables, as JSON'),
  },
  async run(store, { api, query, variables }, { signal }) {
    const data = await constructiveOf(store).request(api, query, variables, {
      signal,
    });
    return JSON.stringify(data, null, 2);
  },
});
