import { lazy } from 'react';

import {
  API_VERSION,
  defineExtension,
  definePane,
  pane,
  row,
} from '@constructive-workspace/core';

import type { AccountContext } from './account-pane.tsx';
import * as commands from './commands.ts';

export type { AccountContext } from './account-pane.tsx';
export * from './apis.ts';
export {
  authLinkUrls,
  listenForBrowserAuthLinks,
  routeAuthLink,
  type AuthLinkOptions,
} from './auth-links.ts';
export * from './client.ts';
export { constructiveOf } from './commands.ts';
export { useConstructive } from './use-constructive.ts';

const {
  constructiveOf: _constructiveOf,
  signIn,
  signUp,
  signOut,
  ...rest
} = commands;

export default defineExtension({
  id: 'constructive',
  apiVersion: API_VERSION,
  panes: {
    // Registered as `constructive.apis`.
    apis: definePane({
      title: 'APIs',
      description: 'Name the GraphQL APIs this app calls',
      single: true,
      Visual: lazy(() => import('./apis-pane.tsx')),
    }),
    // Registered as `constructive.account`.
    account: definePane<AccountContext>({
      title: 'Account',
      description: 'Sign in to an auth API',
      initialContext: {},
      Visual: lazy(() => import('./account-pane.tsx')),
    }),
    'auth-link': definePane({
      title: 'Account link',
      single: true,
      internal: true,
      Visual: lazy(() => import('./auth-link-pane.tsx')),
    }),
  },
  commands: {
    ...rest,
    'sign-in': signIn,
    'sign-up': signUp,
    'sign-out': signOut,
  },
  layouts: {
    // Registered as `constructive.setup`.
    setup: {
      title: 'Constructive setup',
      build: () => row(pane('constructive.apis'), pane('constructive.account')),
    },
  },
});
