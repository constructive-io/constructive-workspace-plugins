# @constructive-workspace/plugin-constructive

Adds Constructive to a workspace: a list of named GraphQL APIs, sign-in
against the ones that are auth APIs, and one client that panes, commands
and other plugins call them through.

The names are the app's own. `api` and `auth` are what `connect` adds by
default, but an app built on Constructive can call its APIs `shop`,
`orders` or anything else.

## What it registers

| Name                                             | What                                         |
| ------------------------------------------------ | -------------------------------------------- |
| `constructive.apis` (pane)                       | The APIs, with a form to add one             |
| `constructive.account` (pane)                    | Sign in, create an account, sign out         |
| `constructive.setup` (layout)                    | Both panes side by side                      |
| `connect <host> [names...]`                      | Adds `<name>.<host>/graphql` for each name   |
| `api <name> <url> [--kind auth] [--auth <name>]` | Adds or changes one API                      |
| `forget <name>`, `apis`                          | Removes one; lists them                      |
| `sign-in <email> <password> [--api <name>]`      | Also `sign-up`, `sign-out`, `whoami`         |
| `query <api> "<document>" [variables]`           | Sends a GraphQL document and prints the data |

```
connect localhost:3000
sign-up ada@example.com "a long password"
query api "query { __typename }"
```

## An API entry

```ts
type NamedApi = {
  name: string; // lowercase letters, digits, dashes
  kind?: string; // 'auth' signs users in; any other word is yours
  url: string;
  tags?: string[];
  metadata?: { auth?: string }; // the auth API whose session it is called with
};
```

This is the endpoint entry of the shared `projects.json` store that other
Constructive tools write, so a list from there can be passed in unchanged.
Nothing is read from environment variables.

## Which requests carry a session

A session belongs to the auth API that issued it. A request to another API
carries that session when the API names the auth API in `metadata.auth`, or
when exactly one auth API is served beside it, on its origin or on a
sibling host (`shop.example.com` beside
`auth.example.com`). Otherwise the request is sent signed out, so a token
never goes to an address that is not tied to its auth API. It is also
never sent over plain http to another machine, and an auth API away from
this machine must be https. Changing the address of an auth API signs out
of it.

`sign-in` and `sign-up` on the command line show the password as it is
typed; the Account pane does not.

## Calling an API from your own plugin

```ts
import { constructiveOf } from '@constructive-workspace/plugin-constructive';

const client = constructiveOf(store);
const data = await client.request(
  'shop',
  'query { products { nodes { id } } }'
);

// For a GraphQL client or a generated SDK that sends its own requests:
const { url, headers } = client.endpoint('shop');
```

In a pane, `useConstructive(store)` gives `apis`, `sessions` and `client`
and re-renders when they change. The plugin has no generated SDK and no
schema of its own; one is layered on `endpoint(name)`.

## Choosing the APIs, the storage or `fetch`

Without configuration the client is made on first use and keeps its APIs
and sessions, with their tokens, in `localStorage`. To start an app with
its APIs, or to keep tokens somewhere else, pass a client as a service:

```ts
import { createConstructive } from '@constructive-workspace/plugin-constructive';

createWorkspaceStore({
  extensions,
  services: {
    constructive: createConstructive({
      apis: [
        { name: 'auth', kind: 'auth', url: 'https://auth.example.com/graphql' },
        { name: 'shop', url: 'https://shop.example.com/graphql' },
      ],
      storage: sessionStorage,
    }),
  },
});
```

## Not handled yet

Sign-in with a second factor, device approval or a bot check, and renewing
a session that has expired: the user signs in again.
