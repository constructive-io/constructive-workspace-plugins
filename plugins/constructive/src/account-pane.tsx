import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { FieldSeparator } from '@constructive-io/ui/field';
import { RiGoogleFill } from '@remixicon/react';
import { KeyRound, Mail, ShieldCheck, UserRound } from 'lucide-react';
import type { PaneProps } from '@constructive-workspace/core';

import { isAuthApi, type NamedApi } from './apis.ts';
import { authLinkUrls } from './auth-links.ts';
import type { Constructive, Session } from './client.ts';
import {
  AuthCard,
  ErrorMessage,
  InputField,
  Pending,
  primaryAction,
} from './ui.tsx';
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
} satisfies Record<string, readonly [string, string]>;
type Screen = keyof typeof screens;

export default function Account({ pane, store }: PaneProps<AccountContext>) {
  const { apis, sessions, client } = useConstructive(store);
  const [chosen, setChosen] = useState(pane.context.api);
  const auth = apis.filter(isAuthApi);
  const api = auth.find((entry) => entry.name === chosen) ?? auth[0];
  if (!api)
    return (
      <AuthCard
        icon={KeyRound}
        title="No auth API configured"
        description="Add an API that supports signing in to use your account in this workspace."
      >
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            store.run('workspace.open', { kind: 'constructive.apis' })
          }
        >
          Open APIs
        </Button>
      </AuthCard>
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
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
      <AuthCard
        icon={UserRound}
        title="Your account"
        description="Manage your sign-in for this workspace."
      >
        {picker}
        <div className="grid gap-3 rounded-xl border bg-muted/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Signed in as
            </span>
            <Badge variant="success">
              <ShieldCheck aria-hidden="true" /> Signed in
            </Badge>
          </div>
          <p className="text-sm font-semibold wrap-anywhere">{session.email}</p>
          <p className="text-xs text-muted-foreground">
            Auth API <code className="ml-1 font-mono">{api.name}</code>
          </p>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void perform((signal) => client.signOut(api.name, { signal }))
          }
        >
          {busy ? <Pending>Signing out…</Pending> : 'Sign out'}
        </Button>
      </AuthCard>
    );

  const [title, description] = screens[screen];
  const needsPassword = screen === 'sign-in' || screen === 'sign-up';
  const hasForm = needsPassword || screen === 'forgot' || screen === 'magic';
  const canHandoff = !!client.authLinks && !!authLinkUrls(client.authLinks);
  const showGoogle = canHandoff && typeof api.metadata?.authSite === 'string';
  const action = (label: string, next: Screen) => (
    <Button
      type="button"
      variant="link"
      size="sm"
      className="h-auto min-h-8 px-0 text-link"
      disabled={busy}
      onClick={() => move(next)}
    >
      {label}
    </Button>
  );
  return (
    <AuthCard
      icon={hasForm ? KeyRound : Mail}
      title={title}
      description={description}
    >
      {picker}
      {hasForm && (
        <form
          onSubmit={submit}
          className="grid gap-4"
          aria-label={title}
          aria-busy={busy}
        >
          <InputField
            label="Email"
            placeholder="you@example.com"
            required
            type="email"
            autoComplete={needsPassword ? 'username' : 'email'}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {needsPassword && (
            <InputField
              label="Password"
              required
              type="password"
              autoComplete={
                screen === 'sign-up' ? 'new-password' : 'current-password'
              }
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
          {screen === 'sign-in' && (
            <div className="-mt-2 justify-self-end">
              {action('Forgot your password?', 'forgot')}
            </div>
          )}
          {error && <ErrorMessage>{error}</ErrorMessage>}
          <Button type="submit" disabled={busy} className={primaryAction}>
            {busy ? (
              <Pending>Please wait…</Pending>
            ) : screen === 'magic' ? (
              'Send sign-in link'
            ) : screen === 'forgot' ? (
              'Send reset link'
            ) : (
              title
            )}
          </Button>
        </form>
      )}
      {screen === 'sign-in' ? (
        <>
          {canHandoff && (
            <div className="grid gap-3">
              <FieldSeparator className="my-0">Or continue with</FieldSeparator>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => move('magic')}
              >
                <Mail aria-hidden="true" /> Email me a sign-in link
              </Button>
              {showGoogle && (
                <Button
                  type="button"
                  variant="outline"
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
                  <RiGoogleFill aria-hidden="true" /> Continue with Google
                </Button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted-foreground">
            <span>New to Constructive?</span>
            {action('Create an account', 'sign-up')}
          </div>
        </>
      ) : (
        <Button
          type="button"
          variant={hasForm ? 'ghost' : 'outline'}
          disabled={busy}
          onClick={() => {
            if (screen === 'magic-sent' || screen === 'browser')
              client.cancelHandoff();
            move('sign-in');
          }}
        >
          Back to sign in
        </Button>
      )}
    </AuthCard>
  );
}
