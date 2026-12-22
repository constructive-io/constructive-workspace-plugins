import { useEffect, useState, type FormEvent } from 'react';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import { Checkbox } from '@constructive-io/ui/checkbox';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import { Label } from '@constructive-io/ui/label';
import { Cable, Plus, Trash2, Workflow } from 'lucide-react';
import type { PaneProps } from '@constructive-workspace/core';
import { useCommandRun } from '@constructive-workspace/core/react';

import { api as apiCommand, forget } from './commands.ts';
import {
  ErrorMessage,
  InputField,
  PaneIcon,
  PaneSurface,
  Pending,
  primaryAction,
} from './ui.tsx';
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
    <PaneSurface>
      <section className="mx-auto grid max-w-4xl gap-6">
        <header className="flex items-center gap-4">
          <PaneIcon icon={Workflow} />
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">APIs</h2>
            <p className="text-sm text-muted-foreground">
              Manage the GraphQL endpoints used by this workspace.
            </p>
          </div>
        </header>
        <Card className="min-w-0 gap-4 rounded-xl">
          <CardHeader>
            <CardTitle>
              <h3>Connected APIs</h3>
            </CardTitle>
            <CardDescription>
              Use these names in workspace commands and plugins.
            </CardDescription>
          </CardHeader>
          {apis.length === 0 ? (
            <CardContent>
              <Empty className="border border-dashed bg-muted/30">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Cable aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No APIs yet</EmptyTitle>
                  <EmptyDescription>
                    Add an API below, or run <code>connect localhost:3000</code>
                    .
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </CardContent>
          ) : (
            <CardContent className="@container min-w-0">
              <ul
                aria-label="Connected APIs"
                className="divide-y divide-border"
              >
                {apis.map((entry) => {
                  const account = client.sessionFor(entry.name)?.email;
                  const removeLabel = `Remove ${entry.name}`;
                  return (
                    <li
                      key={entry.name}
                      data-api={entry.name}
                      className="flex min-w-0 items-center gap-2 py-2.5"
                    >
                      <div className="grid min-w-0 flex-1 gap-1 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] @xl:items-center @xl:gap-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span
                            className="max-w-full shrink-0 truncate font-medium"
                            title={entry.name}
                          >
                            {entry.name}
                          </span>
                          {entry.kind && (
                            <Badge
                              className="min-w-0 max-w-full shrink-0"
                              variant={
                                entry.kind === 'auth' ? 'info' : 'outline'
                              }
                            >
                              <span className="truncate">
                                {entry.kind === 'auth' ? 'Auth' : entry.kind}
                              </span>
                            </Badge>
                          )}
                        </div>
                        <code
                          className="truncate text-xs text-muted-foreground"
                          title={entry.url}
                        >
                          {entry.url}
                        </code>
                        <span
                          className="truncate text-xs text-muted-foreground"
                          title={account}
                        >
                          {account ?? 'Signed out'}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={remove.pending}
                        aria-label={removeLabel}
                        title={removeLabel}
                        onClick={() => remove.run({ name: entry.name })}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          )}
        </Card>
        <Card className="gap-5 rounded-xl">
          <CardHeader>
            <CardTitle>
              <h3>Add an API</h3>
            </CardTitle>
            <CardDescription>
              Give the endpoint a short name and enter its full GraphQL address.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={submit}
              className="@container grid gap-4"
              aria-label="Add an API"
              aria-busy={add.pending}
            >
              <div className="grid gap-4 @md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <InputField
                  label="Name"
                  placeholder="e.g. shop"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
                <InputField
                  label="Address"
                  placeholder="https://api.example.com/graphql"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                />
              </div>
              <Label className="flex items-center gap-2.5 py-1">
                <Checkbox checked={auth} onCheckedChange={setAuth} />
                Signs users in
              </Label>
              {error && <ErrorMessage>{error.message}</ErrorMessage>}
              <Button
                type="submit"
                className={`justify-self-start ${primaryAction}`}
                disabled={!name || !url || add.pending}
              >
                {add.pending ? (
                  <Pending>Adding API…</Pending>
                ) : (
                  <>
                    <Plus aria-hidden="true" /> Add API
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>
    </PaneSurface>
  );
}
