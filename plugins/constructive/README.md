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

## Account screens and links

The Account pane has password sign-in, account creation and its check-email
screen, and a password reset request. Password fields work with the browser's
password manager; the plugin does not store the password. The existing
`sign-up` command still attempts to sign in immediately.

To handle links in the web app, call `listenForBrowserAuthLinks(store)`
after the store is created. It handles the initial URL and browser history
navigation and returns an unsubscribe function. Serve the app at
`/reset-password`, `/verify-email`, and `/auth/callback` on its origin.
Use `authLinks.api` to select the trusted endpoint for password reset and
verification links when the app has more than one auth API. When
`authLinks.api` is set, select that same API in the Account pane to
request a password reset; otherwise the request uses the selected API.
Links do not select their own endpoint.

```ts
import {
  authLinkUrls,
  createConstructive,
  listenForBrowserAuthLinks,
} from '@constructive-workspace/plugin-constructive';

const authLinks = { api: 'auth' };
const constructive = createConstructive({
  apis: [
    {
      name: 'auth',
      kind: 'auth',
      url: 'https://auth.example.com/graphql',
      metadata: { authSite: 'https://login.example.com' },
    },
  ],
  authLinks,
  storage: localStorage,
  handoffStorage: sessionStorage,
});
const store = createWorkspaceStore({ extensions, services: { constructive } });
const unsubscribe = listenForBrowserAuthLinks(store);
const urls = authLinkUrls(authLinks);
```

Setting `authLinks` enables browser handoffs for magic-link sign-in and
Google (when `metadata.authSite` is configured), and for sign-up when the
realm advertises it. Allowlist the exact URL returned by
`authLinkUrls(authLinks).callback` in the realm's `native_redirect_uris`;
this is not the Google provider's redirect URL (that stays on the hosted
auth site). The workspace exchanges the returned one-time code with PKCE.
Return to the same browser tab (or reopen the link in it). The verifier
survives a reload in that tab using `sessionStorage` by default; a host
can override it with `handoffStorage`.

For a desktop app, configure e.g.
`{ api: 'auth', baseUrl: 'my-workspace://auth/' }` and provide
`openAuthPage` to open the system browser. The native host must register
the configured scheme and forward cold-start and running-instance URLs to
`routeAuthLink(store, url)` in its renderer. If the realm already allows
an exact legacy URI such as `my-workspace://auth`, set `callbackUrl` to it.
The plugin does not register an OS protocol or need a Constructive-specific
change in the workspace starter.

Reset and verification email URLs are generated by the realm, not by these
GraphQL mutations. Keep the realm's hosted pages, or have the email
delivery/landing page use the corresponding app route and preserve
`role_id`/`reset_token` or `email_id`/`verification_token`. If using
the realm's hosted verify page for a native sign-up handoff, keep that page
as the email destination so it can confirm the email and issue the code.

The client can retry a bot-protected request after a host supplies
`solveCaptcha(api, signal)`. That hook must show the realm's challenge
and return its one-time proof (or `null` on cancellation); the plugin
does not embed the Desktop V1 CAPTCHA window.

## Not handled in the plugin

Native phone sign-in, second-factor enrollment/challenge, and device
approval are not ported. A configured browser handoff can use the hosted
realm's own sign-in steps. Expired sessions still require signing in again.
