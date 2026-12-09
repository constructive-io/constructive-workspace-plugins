import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react';
import { Button } from '@constructive-io/ui/button';
import {
  CircleCheck,
  KeyRound,
  Link2,
  Link2Off,
  MailCheck,
} from 'lucide-react';
import type { PaneProps, WorkspaceStore } from '@constructive-workspace/core';

import { authLinkInbox, clearAuthLink, type AuthLink } from './auth-links.ts';
import { constructiveOf } from './commands.ts';
import { ApiError } from './client.ts';
import {
  AuthCard,
  ErrorMessage,
  InputField,
  Pending,
  primaryAction,
} from './ui.tsx';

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
  if (link)
    return (
      <LinkForm
        key={link.sequence}
        link={link.data}
        store={store}
        finish={(next) => {
          setNotice(next);
          clearAuthLink(store, link.data);
        }}
      />
    );
  return (
    <AuthCard
      icon={notice ? CircleCheck : Link2}
      title={notice || 'No account link is open'}
      description={
        notice
          ? 'Continue from the Account pane.'
          : 'Open the link from your email here, or return to Account to start again.'
      }
    >
      <Button
        type="button"
        variant={notice ? 'default' : 'outline'}
        className={notice ? primaryAction : undefined}
        onClick={() =>
          store.run('workspace.open', { kind: 'constructive.account' })
        }
      >
        Open Account
      </Button>
    </AuthCard>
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
  const [askPassword, setAskPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [abort, setAbort] = useState<AbortController>();
  useEffect(() => () => abort?.abort(), [abort]);

  if (
    link.kind === 'invalid' ||
    (link.kind === 'callback' && 'error' in link)
  ) {
    return (
      <AuthCard
        icon={Link2Off}
        title={
          link.kind === 'invalid'
            ? 'This account link is invalid'
            : 'That sign-in didn’t go through'
        }
        description="Open the original link or start again from Account."
      >
        <Button type="button" variant="outline" onClick={() => finish('')}>
          Close link
        </Button>
      </AuthCard>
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
      if (controller.signal.aborted) return;
      if (
        verify &&
        cause instanceof ApiError &&
        cause.code === 'PASSWORD_REQUIRED'
      ) {
        setAskPassword(true);
        setError('Enter the password you chose when you created the account.');
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : 'This account link could not be opened.'
        );
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return (
    <AuthCard
      icon={reset ? KeyRound : verify ? MailCheck : Link2}
      title={title}
      description={
        reset
          ? 'Choose a new password for your account.'
          : verify
            ? 'Confirm this email address for your account.'
            : 'Use this link to continue the sign-in you started.'
      }
    >
      <form
        onSubmit={(event) => void submit(event)}
        className="grid gap-4"
        aria-label={title}
        aria-busy={busy}
      >
        {needsPassword && (
          <InputField
            label={reset ? 'New password' : 'Password'}
            required
            type="password"
            autoComplete={reset ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button type="submit" disabled={busy} className={primaryAction}>
          {busy ? (
            <Pending>Please wait…</Pending>
          ) : reset ? (
            'Reset password'
          ) : verify ? (
            'Verify email'
          ) : (
            'Finish signing in'
          )}
        </Button>
      </form>
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => finish('')}
      >
        Close link
      </Button>
    </AuthCard>
  );
}
