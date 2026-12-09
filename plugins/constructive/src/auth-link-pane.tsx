import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import type { PaneProps, WorkspaceStore } from '@constructive-workspace/core';

import { authLinkInbox, clearAuthLink, type AuthLink } from './auth-links.ts';
import { constructiveOf } from './commands.ts';
import { button, danger, field, muted, stack } from './ui.ts';

export default function AuthLinkPane({ store }: PaneProps) {
  const inbox = authLinkInbox(store);
  const link = useSyncExternalStore(
    (listener) => {
      inbox.listeners.add(listener);
      return () => inbox.listeners.delete(listener);
    },
    () => inbox.link,
    () => undefined
  );
  const [notice, setNotice] = useState('');
  return (
    <section style={{ ...stack, margin: '24px auto', padding: '0 16px' }}>
      {link ? (
        <LinkForm
          key={link.sequence}
          link={link.data}
          store={store}
          finish={(next) => {
            setNotice(next);
            clearAuthLink(store, link.data);
          }}
        />
      ) : (
        <>
          <h2 style={{ margin: 0 }}>{notice || 'No account link is open'}</h2>
          <button
            type="button"
            style={button}
            onClick={() =>
              store.run('workspace.open', { kind: 'constructive.account' })
            }
          >
            Open Account
          </button>
        </>
      )}
    </section>
  );
}

function LinkForm({
  store,
  link,
  finish,
}: {
  store: WorkspaceStore;
  link: AuthLink;
  finish: (message: string) => void;
}) {
  const client = constructiveOf(store);
  const [password, setPassword] = useState('');
  const [askPassword, setAskPassword] = useState<boolean>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [abort, setAbort] = useState<AbortController>();
  useEffect(() => () => abort?.abort(), [abort]);

  useEffect(() => {
    if (link.kind !== 'verify-email') return;
    const controller = new AbortController();
    void client
      .verificationNeedsPassword(link, { signal: controller.signal })
      .then(
        (required) => {
          if (!controller.signal.aborted) setAskPassword(required);
        },
        () => {
          if (!controller.signal.aborted)
            setError(
              'Could not check this verification link. Reopen the link to try again.'
            );
        }
      );
    return () => controller.abort();
  }, [client, link]);

  if (
    link.kind === 'invalid' ||
    (link.kind === 'callback' && 'error' in link)
  ) {
    return (
      <>
        <h2 style={{ margin: 0 }}>
          {link.kind === 'invalid'
            ? 'This account link is incomplete'
            : 'That sign-in didn’t go through'}
        </h2>
        <p style={muted}>Open the original link or start again from Account.</p>
        <button
          type="button"
          style={button}
          onClick={() => finish('No account link is open')}
        >
          Close link
        </button>
      </>
    );
  }

  const reset = link.kind === 'reset-password';
  const verify = link.kind === 'verify-email';
  const needsPassword = reset || (verify && askPassword);
  const title = reset
    ? 'Reset your password'
    : verify
      ? 'Verify your email'
      : 'Finish signing in';
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const controller = new AbortController();
    const request = { signal: controller.signal };
    setAbort(controller);
    setBusy(true);
    setError('');
    try {
      if (reset) {
        await client.resetPassword(
          { roleId: link.roleId, token: link.token, password },
          request
        );
        finish('Your password was reset');
      } else if (verify) {
        await client.verifyEmail(
          {
            emailId: link.emailId,
            token: link.token,
            ...(password ? { password } : {}),
          },
          request
        );
        finish('Your email is verified');
      } else {
        await client.completeSignIn(link.code, request);
        finish('You’re signed in');
      }
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : 'This account link could not be opened.'
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return (
    <>
      <h2 style={{ margin: 0 }}>{title}</h2>
      <p style={{ ...muted, margin: 0 }}>
        {reset
          ? 'Choose a new password for your account.'
          : verify
            ? 'Confirm this email address for your account.'
            : 'Use this link to continue the sign-in you started.'}
      </p>
      <form
        onSubmit={(event) => void submit(event)}
        style={stack}
        aria-label={title}
      >
        {needsPassword && (
          <label style={stack}>
            {reset ? 'New password' : 'Password'}
            <input
              required
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              style={field}
            />
          </label>
        )}
        <button
          type="submit"
          style={button}
          disabled={busy || (verify && askPassword === undefined)}
        >
          {busy
            ? 'Please wait…'
            : reset
              ? 'Reset password'
              : verify
                ? 'Verify email'
                : 'Finish signing in'}
        </button>
      </form>
      {error && (
        <p role="alert" style={danger}>
          {error}
        </p>
      )}
      <button
        type="button"
        style={button}
        disabled={busy}
        onClick={() => finish('No account link is open')}
      >
        Close link
      </button>
    </>
  );
}
