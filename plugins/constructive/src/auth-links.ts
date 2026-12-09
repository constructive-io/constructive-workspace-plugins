import { openPane, type WorkspaceStore } from '@constructive-workspace/core';

export type AuthLink =
  | { kind: 'reset-password'; roleId: string; token: string }
  | { kind: 'verify-email'; emailId: string; token: string }
  | { kind: 'callback'; code: string }
  | { kind: 'callback'; error: true }
  | { kind: 'invalid' };

export type AuthLinkOptions = {
  /** For example, https://app.example.com/ or my-app://auth/. */
  baseUrl?: string;
  /** Exact realm-allowed callback, when it differs from the base convention. */
  callbackUrl?: string;
  /** A trusted API name, required for email links if more than one is configured. */
  api?: string;
};

function linkUrl(address: string) {
  const url = new URL(address);
  if (!url.host || url.username || url.password || url.search || url.hash)
    throw new Error(
      'Give a full auth link URL without credentials, query or fragment.'
    );
  return url;
}

export function authLinkUrls({ baseUrl, callbackUrl }: AuthLinkOptions = {}) {
  const origin = globalThis.location?.origin;
  if (!baseUrl && (!origin || origin === 'null')) return undefined;
  const base = linkUrl(baseUrl ?? origin!);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return {
    'reset-password': new URL('reset-password', base).href,
    'verify-email': new URL('verify-email', base).href,
    callback: callbackUrl
      ? linkUrl(callbackUrl).href
      : new URL(baseUrl ? 'callback' : 'auth/callback', base).href,
  };
}

export function parseAuthLink(
  link: string,
  options?: AuthLinkOptions
): AuthLink | undefined {
  const urls = authLinkUrls(options);
  if (!urls) return;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return;
  }
  const sameRoute = (route: string) => {
    const expected = new URL(route);
    return (
      url.protocol === expected.protocol &&
      url.host === expected.host &&
      url.pathname === expected.pathname
    );
  };
  const value = (key: string) => {
    const values = url.searchParams.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  };
  if (url.username || url.password || url.hash)
    return Object.values(urls).some(sameRoute)
      ? { kind: 'invalid' }
      : undefined;
  if (sameRoute(urls.callback)) {
    const code = value('code');
    if (code && !url.searchParams.has('error'))
      return { kind: 'callback', code };
    return { kind: 'callback', error: true };
  }
  if (sameRoute(urls['reset-password'])) {
    const roleId = value('role_id');
    const token = value('reset_token');
    return roleId && token
      ? { kind: 'reset-password', roleId, token }
      : { kind: 'invalid' };
  }
  if (sameRoute(urls['verify-email'])) {
    const emailId = value('email_id');
    const token = value('verification_token');
    return emailId && token
      ? { kind: 'verify-email', emailId, token }
      : { kind: 'invalid' };
  }
}

type Inbox = {
  link?: { data: AuthLink; sequence: number };
  sequence: number;
  listeners: Set<() => void>;
};
const inboxes = new WeakMap<WorkspaceStore, Inbox>();

export function authLinkInbox(store: WorkspaceStore) {
  let inbox = inboxes.get(store);
  if (!inbox) {
    inbox = { sequence: 0, listeners: new Set() };
    inboxes.set(store, inbox);
  }
  return inbox;
}

export function clearAuthLink(store: WorkspaceStore, link: AuthLink) {
  const inbox = authLinkInbox(store);
  if (inbox.link?.data !== link) return;
  delete inbox.link;
  inbox.listeners.forEach((listener) => listener());
}

/** Routes a cold/warm host URL; link secrets never enter the workspace state. */
export function routeAuthLink(store: WorkspaceStore, url: string): boolean {
  if (!store.registry.panes.has('constructive.auth-link')) return false;
  const link = parseAuthLink(url, store.services.constructive?.authLinks);
  if (!link) return false;
  const inbox = authLinkInbox(store);
  inbox.link = { data: link, sequence: ++inbox.sequence };
  openPane(store, 'constructive.auth-link');
  inbox.listeners.forEach((listener) => listener());
  return true;
}

/** Call after creating the store, and dispose when the browser workspace unmounts. */
export function listenForBrowserAuthLinks(store: WorkspaceStore) {
  const receive = () => {
    if (routeAuthLink(store, window.location.href))
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname
      );
  };
  receive();
  window.addEventListener('popstate', receive);
  return () => window.removeEventListener('popstate', receive);
}
