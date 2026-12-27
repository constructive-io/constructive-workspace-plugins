import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import { Label } from '@constructive-io/ui/label';
import type { WorkspaceStore } from '@constructive-workspace/core';
import { useConstructive } from '@constructive-workspace/plugin-constructive';
import { useId, useState } from 'react';

import { connectDatabase, PRESETS, type ConnectInput } from './connection.ts';

export function ConnectForm({ store }: { store: WorkspaceStore }) {
  const { client, apis, sessions } = useConstructive(store);
  const current = apis.find((api) => api.name === 'api');
  const [input, setInput] = useState<ConnectInput>({ url: current?.url ?? '' });
  const [status, setStatus] = useState<{ error?: string; done?: string }>({});
  const [busy, setBusy] = useState(false);
  const id = useId();

  const field = (
    name: keyof ConnectInput,
    label: string,
    type = 'text',
    placeholder = ''
  ) => (
    <div className="grid gap-1">
      <Label htmlFor={`${id}-${name}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`${id}-${name}`}
        type={type}
        placeholder={placeholder}
        autoComplete="off"
        value={input[name] ?? ''}
        onChange={(event) => setInput({ ...input, [name]: event.target.value })}
      />
    </div>
  );

  return (
    <form
      className="mx-auto grid w-full max-w-md gap-3 p-6"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setStatus({});
        try {
          const result = await connectDatabase(client, input);
          setInput({ url: input.url, databaseId: input.databaseId });
          setStatus({
            done: `Connected${result.signedIn ? ' and signed in' : ''}${result.storage ? '.' : '. No storage API was reported.'}`,
          });
        } catch (error) {
          setStatus({
            error: error instanceof Error ? error.message : String(error),
          });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="text-lg font-semibold">Connect a database</h2>
      <div className="flex gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.label}
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setInput({ ...input, url: preset.url })}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      {field('url', 'GraphQL endpoint', 'url', 'Platform or database URL')}
      {field('databaseId', 'Database ID (optional)')}
      {field('email', 'Email', 'email')}
      {field('password', 'Password', 'password')}
      {field('token', 'Or an access token', 'password')}
      {status.error && (
        <Alert variant="destructive">
          <AlertDescription>{status.error}</AlertDescription>
        </Alert>
      )}
      <p role="status" className="text-xs text-muted-foreground">
        {status.done ??
          (sessions[0] ? `Signed in as ${sessions[0].email}` : 'Signed out')}
      </p>
      <Button type="submit" disabled={busy || !input.url.trim()}>
        {busy ? 'Connecting…' : 'Connect'}
      </Button>
    </form>
  );
}
