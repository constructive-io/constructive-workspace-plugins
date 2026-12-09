import { useEffect, useState, type FormEvent } from 'react';
import type { PaneProps } from '@constructive-workspace/core';

import { isAuthApi, type NamedApi } from './apis.ts';
import { authLinkUrls } from './auth-links.ts';
import type { Constructive, Session } from './client.ts';
import { button, danger, field, muted, stack } from './ui.ts';
import { useConstructive } from './use-constructive.ts';

export type AccountContext = { api?: string };

const screens = {
  'sign-in': ['Sign in', 'Sign in to your Constructive account.'],
  'sign-up': ['Create an account', 'Enter your email and choose a password.'],
  forgot: [
    'Forgot your password?',
    'Enter your email to request a password reset link.',
  ],
  magic: [
    'Email me a sign-in link',
    'Use a link instead of a password. Open it in this browser or app.',
  ],
  'check-email': [
    'Check your email',
    'If verification is needed, a link is on its way. Open it before you sign in.',
  ],
  'reset-sent': [
    'Check your email',
    'If that address can sign in here, a reset link is on its way.',
  ],
  'magic-sent': [
    'Check your email',
    'If that address can sign in here, a sign-in link is on its way.',
  ],
  browser: [
    'Continue in your browser',
    'Finish signing in there, then return to the workspace.',
  ],
};
type Screen = keyof typeof screens;

export default function Account({ pane, store }: PaneProps<AccountContext>) {
  const { apis, sessions, client } = useConstructive(store);
  const [chosen, setChosen] = useState(pane.context.api);
  const auth = apis.filter(isAuthApi);
  const api = auth.find((entry) => entry.name === chosen) ?? auth[0];
  if (!api)
    return (
      <p style={muted}>
        There is no auth API to sign in to. Add one in the APIs pane and tick
        "Signs users in", or run <code>connect localhost:3000</code>.
      </p>
    );
  return (
    <AccountForm
      key={api.url + ':' + api.name}
      client={client}
      api={api}
      session={sessions.find((entry) => entry.api === api.name)}
      picker={
        auth.length > 1 && (
          <select
            aria-label="Auth API"
            value={api.name}
            onChange={(event) => setChosen(event.target.value)}
            style={field}
          >
            {auth.map((entry) => (
              <option key={entry.name}>{entry.name}</option>
            ))}
          </select>
        )
      }
    />
  );
}

function AccountForm({
  api,
  client,
  session,
  picker,
}: {
  api: NamedApi;
  client: Constructive;
  session: Session | undefined;
  picker: React.ReactNode;
}) {
  const [screen, setScreen] = useState<Screen>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [abort, setAbort] = useState<AbortController>();
  useEffect(() => () => abort?.abort(), [abort]);

  const move = (next: Screen) => {
    setPassword('');
    setError('');
    setScreen(next);
  };
  const perform = async (run: (signal: AbortSignal) => Promise<void>) => {
    const controller = new AbortController();
    setAbort(controller);
    setBusy(true);
    setError('');
    try {
      await run(controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Try again.');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void perform(async (signal) => {
      const address = email.trim();
      const credentials = { email: address, password, api: api.name };
      switch (screen) {
        case 'sign-in':
          await client.signIn(credentials, { signal });
          setPassword('');
          break;
        case 'sign-up':
          await client.register(credentials, { signal });
          move('check-email');
          break;
        case 'forgot':
          await client.forgotPassword(address, api.name, { signal });
          move('reset-sent');
          break;
        case 'magic':
          await client.requestMagicLink(address, api.name, { signal });
          move('magic-sent');
          break;
      }
    });
  };

  if (session)
    return (
      <div style={stack}>
        {picker}
        <p>
          Signed in to {api.name} as <strong>{session.email}</strong>.
        </p>
        <button
          type="button"
          style={button}
          disabled={busy}
          onClick={() =>
            void perform((signal) => client.signOut(api.name, { signal }))
          }
        >
          Sign out
        </button>
      </div>
    );

  const [title, description] = screens[screen];
  const needsPassword = screen === 'sign-in' || screen === 'sign-up';
  const hasForm = needsPassword || screen === 'forgot' || screen === 'magic';
  const canHandoff = !!client.authLinks && !!authLinkUrls(client.authLinks);
  const action = (label: string, next: Screen) => (
    <button
      type="button"
      style={button}
      disabled={busy}
      onClick={() => move(next)}
    >
      {label}
    </button>
  );
  return (
    <section style={{ ...stack, margin: '24px auto', padding: '0 16px' }}>
      {picker}
      <h2 style={{ margin: 0 }}>{title}</h2>
      <p style={{ ...muted, margin: 0 }}>{description}</p>
      {hasForm && (
        <form onSubmit={submit} style={stack} aria-label={title}>
          <label style={stack}>
            Email
            <input
              required
              type="email"
              autoComplete={needsPassword ? 'username' : 'email'}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              style={field}
            />
          </label>
          {needsPassword && (
            <label style={stack}>
              Password
              <input
                required
                type="password"
                autoComplete={
                  screen === 'sign-up' ? 'new-password' : 'current-password'
                }
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                style={field}
              />
            </label>
          )}
          <button type="submit" style={button} disabled={busy}>
            {busy
              ? 'Please wait…'
              : screen === 'magic'
                ? 'Send sign-in link'
                : screen === 'forgot'
                  ? 'Send reset link'
                  : title}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" style={danger}>
          {error}
        </p>
      )}
      {screen === 'sign-in' ? (
        <>
          {action('Create an account', 'sign-up')}
          {action('Forgot your password?', 'forgot')}
          {canHandoff && action('Email me a sign-in link', 'magic')}
          {canHandoff && typeof api.metadata?.authSite === 'string' && (
            <button
              type="button"
              style={button}
              disabled={busy}
              onClick={() =>
                void perform(async (signal) => {
                  const url = await client.googleSignInUrl(api.name);
                  if (!signal.aborted) {
                    client.openAuthPage(url);
                    move('browser');
                  }
                })
              }
            >
              Continue with Google
            </button>
          )}
        </>
      ) : (
        <button
          type="button"
          style={button}
          disabled={busy}
          onClick={() => {
            if (screen === 'magic-sent' || screen === 'browser')
              client.cancelHandoff();
            move('sign-in');
          }}
        >
          Back to sign in
        </button>
      )}
    </section>
  );
}
