import { useState, type FormEvent } from 'react';

import type { PaneProps } from '@constructive-workspace/core';
import { useCommandRun } from '@constructive-workspace/core/react';

import { isAuthApi } from './apis.ts';
import { signIn, signOut, signUp } from './commands.ts';
import { button, danger, field, muted, stack } from './ui.ts';
import { useConstructive } from './use-constructive.ts';

export type AccountContext = {
  // The auth API this pane signs in to; the first one when left out.
  api?: string;
};

export default function Account({ pane, store }: PaneProps<AccountContext>) {
  const { apis, sessions } = useConstructive(store);
  const enter = useCommandRun(signIn);
  const create = useCommandRun(signUp);
  const leave = useCommandRun(signOut);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const picker = auth.length > 1 && (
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
  );

  const session = sessions.find((entry) => entry.api === api.name);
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
          disabled={leave.pending}
          onClick={() => {
            setPassword('');
            leave.run({ api: api.name });
          }}
        >
          Sign out
        </button>
      </div>
    );

  const credentials = { email, password, api: api.name };
  const pending = enter.pending || create.pending;
  const error = enter.error ?? create.error;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    enter.run(credentials);
  };
  return (
    <form onSubmit={submit} style={stack} aria-label={`Sign in to ${api.name}`}>
      {picker}
      <input
        aria-label="Email"
        type="email"
        autoComplete="username"
        placeholder="Email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        style={field}
      />
      <input
        aria-label="Password"
        type="password"
        autoComplete="current-password"
        placeholder="Password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        style={field}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="submit"
          style={button}
          disabled={pending || !email || !password}
        >
          Sign in
        </button>
        <button
          type="button"
          style={button}
          disabled={pending || !email || !password}
          onClick={() => create.run(credentials)}
        >
          Create account
        </button>
      </div>
      {error && (
        <p role="alert" style={danger}>
          {error.message}
        </p>
      )}
    </form>
  );
}
