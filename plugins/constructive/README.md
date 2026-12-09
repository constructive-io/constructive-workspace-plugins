# @constructive-workspace/plugin-constructive

Adds Constructive to a workspace: a list of named GraphQL APIs, sign-in
against the ones that are auth APIs, and one client that panes, commands
and other plugins call them through.

## Quick start

1. Install the Constructive plugin in your workspace app. Auth comes with
   it; there is no separate auth plugin.

   ```sh
   pnpm add 'github:constructive-io/constructive-workspace-plugins#main&path:/plugins/constructive'
   ```

2. Use one call in place of `createWorkspaceStore`:

   ```ts
   import { createConstructiveWorkspace } from '@constructive-workspace/plugin-constructive';

   const { store, urls, dispose } = createConstructiveWorkspace({
     extensions, // Optional: include your existing workspace extensions.
     apis: [
       { name: 'auth', kind: 'auth', url: 'https://auth.example.com/graphql' },
     ],
   });
   ```

   Render `<Workspace store={store} />` as usual and call `dispose()` if
   the app tears down the store. The default layout shows the Account pane
   alongside APIs. If no auth API is provided, add one in the APIs pane.
   In a Vite-discovered workspace, installing the package alone registers
   the panes and commands; the setup call also enables incoming links.

   Load the [Blocks UI styles](#styles) once in the host application.

3. Serve the workspace app at `/reset-password`, `/verify-email`, and
   `/auth/callback` on its origin. Allowlist the exact `urls.callback`
   value in the realm's `native_redirect_uris` (for example,
   `https://workspace.example.com/auth/callback`). The Google provider's
   own redirect still points to the realm's hosted auth site.

4. **Desktop only:** add one `desktop` option to that same call:

   ```ts
   desktop: {
     baseUrl: 'my-workspace://auth/',
     listen: (receive) => host.onAuthLink(receive),
     openExternal: (url) => host.openExternal(url),
   }
   ```

   The native host registers the scheme and implements `onAuthLink` to
   deliver cold-start and warm URLs and return an unsubscribe function.
   Allowlist the resulting callback (here, `my-workspace://auth/callback`).

The names are the app's own. `api` and `auth` are what `connect` adds by
default, but an app built on Constructive can call its APIs `shop`,
`orders` or anything else.

## Styles

The pane visuals use Blocks UI and its Constructive Tailwind v4 theme.
Import the plugin stylesheet once from the host's main CSS file, and
load that file from the host entry point. It includes the Blocks theme
and source paths for both Blocks and the plugin, so the host does not
have to scan installed packages itself. Importing the extension's
JavaScript does not load global styles or mutate the document.

```css
@layer theme, base, workspace-chrome, components, utilities;
@import '@constructive-workspace/plugin-constructive/styles.css';
/* If you use the starter's chrome, move its entry-point import here: */
@import '@constructive-workspace/chrome/styles.css' layer(workspace-chrome);
```

The chrome layer keeps the chrome's generic control styles from
overriding Blocks utilities inside these panes. Process this file with
Tailwind v4 (for Vite, install `@tailwindcss/vite` as a dev dependency and
add `tailwindcss()` to the Vite plugins). Blocks applies its base theme
to the host page; if the host already imports
`@constructive-io/ui/globals.css`, replace that import with the plugin
stylesheet to avoid importing the theme twice. The panes follow the
Blocks convention of a `.dark` class on a host ancestor for dark mode.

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

By default the plugin keeps its APIs and sessions, with their tokens,
in `localStorage`. Pass `apis`, `storage`, or `fetch` to
`createConstructiveWorkspace` to customize the Constructive client.

## Account screens and links

The Account pane has password sign-in, account creation and its check-email
screen, and a password reset request. Password fields work with the browser's
password manager; the plugin does not store the password. The existing
`sign-up` command still attempts to sign in immediately.

The setup call handles the initial URL and browser history navigation.
Use `authLinks.api` to select the trusted endpoint for password reset and
verification links when the app has more than one auth API. When
`authLinks.api` is set, select that same API in the Account pane to
request a password reset; otherwise the request uses the selected API.
Links do not select their own endpoint.

The setup enables browser handoffs for magic-link sign-in and for sign-up
when the realm advertises it. Set the auth API's `metadata.authSite`
(for example, `https://login.example.com`) to offer Google sign-in.
The workspace exchanges the returned one-time code with PKCE.
Return to the same browser tab (or reopen the link in it). The verifier
survives a reload in that tab using `sessionStorage` by default; a host
can override it with `handoffStorage`.

Set `authLinks.baseUrl` to change the default web paths, or
`authLinks.callbackUrl` to override just the callback (for example, to
reuse an exact legacy URI such as `my-workspace://auth`).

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
