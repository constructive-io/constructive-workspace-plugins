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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@constructive-io/ui/table';
import { Cable, Plus, Workflow } from 'lucide-react';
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
            <Table aria-label="Connected APIs" className="min-w-112">
              <TableHeader className="bg-muted/45">
                <TableRow>
                  <TableHead scope="col" className="pl-4 sm:pl-6">
                    Name
                  </TableHead>
                  <TableHead scope="col">Address</TableHead>
                  <TableHead scope="col">Called as</TableHead>
                  <TableHead scope="col" className="sr-only">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {apis.map((entry) => (
                  <TableRow key={entry.name} data-api={entry.name}>
                    <TableCell className="py-3 pl-4 sm:pl-6">
                      <div className="flex items-start flex-col gap-1">
                        <span className="font-medium wrap-anywhere whitespace-normal">
                          {entry.name}
                        </span>
                        {entry.kind && (
                          <Badge
                            variant={entry.kind === 'auth' ? 'info' : 'outline'}
                          >
                            {entry.kind === 'auth' ? 'Auth' : entry.kind}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="wrap-anywhere whitespace-normal">
                      <code className="text-xs text-muted-foreground">
                        {entry.url}
                      </code>
                    </TableCell>
                    <TableCell className="wrap-anywhere whitespace-normal">
                      {client.sessionFor(entry.name)?.email ?? (
                        <span className="text-muted-foreground">
                          Signed out
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right sm:pr-6">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={remove.pending}
                        aria-label={`Remove ${entry.name}`}
                        onClick={() => remove.run({ name: entry.name })}
                      >
                        Remove
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
