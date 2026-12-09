import { useEffect, useState, type FormEvent } from 'react';

import type { PaneProps } from '@constructive-workspace/core';
import { useCommandRun } from '@constructive-workspace/core/react';

import { api as apiCommand, forget } from './commands.ts';
import { button, danger, field, muted, stack } from './ui.ts';
import { useConstructive } from './use-constructive.ts';

export default function Apis({ store }: PaneProps) {
  const { apis, client } = useConstructive(store);
  const add = useCommandRun(apiCommand);
  const remove = useCommandRun(forget);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [auth, setAuth] = useState(false);

  // An added API is in the table; the form is ready for the next one.
  useEffect(() => {
    if (add.pending || add.error || add.output === undefined) return;
    setName('');
    setUrl('');
    setAuth(false);
  }, [add.pending, add.error, add.output]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.run({ name, url, ...(auth ? { kind: 'auth' } : {}) });
  };
  const error = add.error ?? remove.error;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {apis.length === 0 ? (
        <p style={muted}>
          No APIs yet. Add one below, or run <code>connect localhost:3000</code>
          .
        </p>
      ) : (
        <table style={{ borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={muted}>
              <th>Name</th>
              <th>Kind</th>
              <th>Address</th>
              <th>Called as</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {apis.map((entry) => (
              <tr key={entry.name} data-api={entry.name}>
                <td style={{ paddingRight: 16 }}>{entry.name}</td>
                <td style={{ paddingRight: 16 }}>{entry.kind ?? ''}</td>
                <td style={{ paddingRight: 16, wordBreak: 'break-all' }}>
                  <code>{entry.url}</code>
                </td>
                <td style={{ paddingRight: 16 }}>
                  {client.sessionFor(entry.name)?.email ?? (
                    <span style={muted}>signed out</span>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    style={button}
                    aria-label={`Remove ${entry.name}`}
                    onClick={() => remove.run({ name: entry.name })}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form onSubmit={submit} style={stack} aria-label="Add an API">
        <input
          aria-label="Name"
          placeholder="Name, such as api or shop"
          value={name}
          onChange={(event) => setName(event.target.value)}
          style={field}
        />
        <input
          aria-label="Address"
          placeholder="https://api.example.com/graphql"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          style={field}
        />
        <label>
          <input
            type="checkbox"
            checked={auth}
            onChange={(event) => setAuth(event.target.checked)}
          />{' '}
          Signs users in
        </label>
        <button type="submit" style={button} disabled={!name || !url}>
          Add API
        </button>
        {error && (
          <p role="alert" style={danger}>
            {error.message}
          </p>
        )}
      </form>
    </div>
  );
}
