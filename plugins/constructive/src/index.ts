import { lazy } from 'react';
import { Globe, UserCircle2 } from 'lucide-react';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  definePane,
  pane,
  row,
  type WorkspaceOptions,
} from '@constructive-workspace/core';

import type { AccountContext } from './account-pane.tsx';
import {
  authLinkUrls,
  listenForBrowserAuthLinks,
  routeAuthLink,
} from './auth-links.ts';
import {
  createConstructive,
  type ConstructiveOptions,
  type ConstructiveStorage,
} from './client.ts';
import * as commands from './commands.ts';
import {
  ConstructiveAccountSettings,
  ConstructiveApisSettings,
} from './settings-sections.tsx';

export type { AccountContext } from './account-pane.tsx';
export * from './apis.ts';
export type { AuthLinkOptions } from './auth-links.ts';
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

const extension = defineExtension({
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
  settingsSections: {
    account: {
      title: 'Account',
      description: 'Sign in and manage Constructive auth sessions.',
      group: 'Constructive',
      icon: UserCircle2,
      order: 10,
      keywords: ['auth', 'login', 'sign in', 'session', 'user'],
      Visual: ConstructiveAccountSettings,
    },
    apis: {
      title: 'APIs',
      description: 'Manage named GraphQL endpoints for this workspace.',
      group: 'Constructive',
      icon: Globe,
      order: 20,
      keywords: ['graphql', 'endpoints', 'backend', 'url'],
      Visual: ConstructiveApisSettings,
    },
  },
});

export default extension;

export type ConstructiveWorkspaceOptions = Omit<
  WorkspaceOptions,
  'extensions'
> &
  Omit<ConstructiveOptions, 'openAuthPage'> & {
    extensions?: WorkspaceOptions['extensions'];
    desktop?: {
      baseUrl: string;
      listen(receive: (url: string) => void): () => void;
      openExternal?: (url: string) => void;
    };
  };

function localStorage(): ConstructiveStorage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function createConstructiveWorkspace({
  extensions = [],
  layout,
  frame,
  state,
  historyLimit,
  services,
  desktop,
  authLinks,
  storage = localStorage(),
  ...clientOptions
}: ConstructiveWorkspaceOptions = {}) {
  const links = {
    ...authLinks,
    ...(desktop ? { baseUrl: desktop.baseUrl } : {}),
  };
  const urls = authLinkUrls(links);
  const client = createConstructive({
    ...clientOptions,
    storage,
    authLinks: links,
    openAuthPage: desktop?.openExternal,
  });
  const store = createWorkspaceStore({
    extensions: extensions.some((item) => item.id === extension.id)
      ? extensions
      : [...extensions, extension],
    layout: layout ?? (state ? undefined : 'constructive.setup'),
    frame,
    state,
    historyLimit,
    services: { ...services, constructive: client },
  });
  const dispose = desktop
    ? desktop.listen((url) => routeAuthLink(store, url))
    : typeof window === 'undefined'
      ? () => undefined
      : listenForBrowserAuthLinks(store);
  return { store, urls, dispose };
}
