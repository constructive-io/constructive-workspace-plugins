import { useId, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Button } from '@constructive-io/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleIcon,
  CollapsibleTrigger,
} from '@constructive-io/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@constructive-io/ui/dialog';
import { Input } from '@constructive-io/ui/input';
import { Separator } from '@constructive-io/ui/separator';
import { Spinner } from '@constructive-io/ui/spinner';
import { OnboardingOption } from '@constructive-workspace/chrome/onboarding';
import {
  RiArrowRightUpLine,
  RiCheckLine,
  RiClaudeFill,
  RiKey2Line,
  RiOpenaiFill,
  RiRouteLine,
  RiSearchLine,
} from '@remixicon/react';
import {
  type ConnectionMethod,
  type InferenceAction,
  type InferenceProvider,
  type InferenceService,
} from './model.ts';

export function useInference(service: InferenceService) {
  return useSyncExternalStore(
    service.subscribe,
    service.getSnapshot,
    service.getSnapshot
  );
}

function providerIcon(provider: InferenceProvider, method: ConnectionMethod) {
  return method === 'api_key'
    ? RiKey2Line
    : provider.id === 'openai-codex'
      ? RiOpenaiFill
      : provider.id === 'anthropic'
        ? RiClaudeFill
        : RiRouteLine;
}

function ProviderIcon({
  provider,
  method,
  size = 'row',
}: {
  provider: InferenceProvider;
  method: ConnectionMethod;
  size?: 'row' | 'dialog';
}) {
  const Icon = providerIcon(provider, method);
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-xl bg-muted text-foreground ${size === 'row' ? 'size-9' : 'size-12'}`}
    >
      <Icon size={size === 'row' ? 18 : 24} aria-hidden />
    </span>
  );
}

function ProviderRow({
  provider,
  method,
  selected,
  disabled,
  onboarding,
  onSelect,
}: {
  provider: InferenceProvider;
  method: ConnectionMethod;
  selected: boolean;
  disabled: boolean;
  onboarding: boolean;
  onSelect(): void;
}) {
  const connected =
    provider.connection === method ||
    (method === 'api_key' && provider.connection === 'environment');
  const description = connected
    ? provider.connection === 'environment'
      ? 'Connected through the host environment'
      : 'Connected'
    : method === 'api_key'
      ? 'Connect with an API key'
      : provider.id === 'openrouter'
        ? 'Sign in to your OpenRouter account'
        : provider.id === 'anthropic'
          ? 'Use your Claude subscription'
          : 'Use your ChatGPT subscription';
  if (onboarding)
    return (
      <li>
        <fieldset
          disabled={disabled}
          className="min-w-0 [&_button>div]:min-h-0 [&_button>div]:py-2.5"
        >
          <OnboardingOption
            title={providerLabel(provider, method)}
            description={description}
            icon={providerIcon(provider, method)}
            selected={selected || connected}
            onClick={onSelect}
          />
        </fieldset>
      </li>
    );
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onSelect}
        aria-pressed={selected || connected}
        className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset enabled:hover:bg-accent/60 ${selected ? 'bg-primary/8' : ''}`}
      >
        <ProviderIcon provider={provider} method={method} />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            {providerLabel(provider, method)}
          </span>
          <span className="block text-sm text-muted-foreground">
            {description}
          </span>
        </span>
        <span
          className={`grid size-5 shrink-0 place-items-center rounded-full ${selected || connected ? 'bg-primary text-primary-foreground' : 'border border-border'}`}
        >
          {(selected || connected) && <RiCheckLine size={14} aria-hidden />}
        </span>
      </button>
    </li>
  );
}

function providerLabel(provider: InferenceProvider, method: ConnectionMethod) {
  return method === 'oauth'
    ? (provider.oauthName ?? provider.name)
    : provider.name;
}

export function ProviderConnection({
  service,
  className,
  surface = 'pane',
}: {
  service: InferenceService;
  className?: string;
  surface?: 'pane' | 'onboarding' | 'settings';
}) {
  const snapshot = useInference(service);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedProvider, select] = useState<{
    provider: string;
    method: ConnectionMethod;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const formId = useId();
  const apiOptionsId = useId();
  const selection = selectedProvider;
  const pending = snapshot.login;
  const login =
    pending?.provider === selection?.provider &&
    pending?.method === selection?.method
      ? pending
      : undefined;
  const provider = snapshot.providers.find(
    ({ id }) => id === selection?.provider
  );
  const connected = provider?.connection === selection?.method;
  const prompt = login?.prompt;
  const oauth = selection?.method === 'oauth';
  const waiting = Boolean(login && oauth && prompt?.type !== 'select');
  const manualCode = prompt?.type === 'manual_code';
  const acceptsInput = prompt && prompt.type !== 'select';
  const dialogName =
    provider &&
    selection &&
    (oauth && provider.id === 'anthropic'
      ? 'Claude'
      : providerLabel(provider, selection.method));

  async function dispatch(action: InferenceAction) {
    setBusy(true);
    setError(undefined);
    try {
      await service.dispatch(action);
      return true;
    } catch {
      setError('Could not update the connection. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function dismiss() {
    if (busy) return;
    if (login && !(await dispatch({ action: 'cancel', id: login.id }))) return;
    select(undefined);
    setError(undefined);
  }

  function start() {
    if (selection) void dispatch({ action: 'connect', ...selection });
  }

  function answer(value: string) {
    if (login && prompt)
      void dispatch({
        action: 'answer',
        id: login.id,
        prompt: prompt.id,
        answer: value,
      });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('response');
    if (input instanceof HTMLInputElement && input.value.trim()) {
      answer(input.value);
      input.value = '';
    }
  }

  const rows = (method: ConnectionMethod, filter = '') =>
    snapshot.providers
      .filter(
        (entry) =>
          (entry.methods.includes(method) ||
            entry.connection === method ||
            (method === 'api_key' && entry.connection === 'environment')) &&
          `${entry.name} ${entry.id}`.toLowerCase().includes(filter)
      )
      .map((entry) => (
        <ProviderRow
          key={entry.id}
          provider={entry}
          method={method}
          disabled={!snapshot.ready || Boolean(snapshot.login)}
          onboarding={surface === 'onboarding'}
          selected={
            entry.id === selection?.provider && method === selection.method
          }
          onSelect={() => {
            select({ provider: entry.id, method });
            setError(undefined);
          }}
        />
      ));
  const subscriptions = rows('oauth');
  const apiKeys = more ? rows('api_key', query.trim().toLowerCase()) : [];
  const responseForm = acceptsInput && (
    <form key={prompt.id} id={formId} onSubmit={submit} className="space-y-2">
      <label className="flex flex-col gap-2 text-sm">
        <span>{prompt.message}</span>
        <Input
          name="response"
          type={prompt.type === 'text' ? 'text' : 'password'}
          autoComplete="off"
          required
        />
      </label>
      {manualCode && (
        <Button size="sm" type="submit" variant="outline" disabled={busy}>
          Submit code
        </Button>
      )}
    </form>
  );

  return (
    <section className={className}>
      {surface === 'pane' && (
        <header className="mb-6 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">
            Connect your AI subscription
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Sign in to a provider you already use, or connect with an API key.
          </p>
        </header>
      )}
      {!snapshot.ready && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          {snapshot.error ?? 'Loading providers…'}
        </p>
      )}
      {snapshot.ready && (
        <>
          {!provider && snapshot.error && (
            <p
              role="alert"
              className="mb-4 text-center text-sm text-destructive"
            >
              {snapshot.error}
            </p>
          )}
          {pending && !login && (
            <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
              <p role="status" className="text-sm text-muted-foreground">
                A provider connection is in progress.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  select({ provider: pending.provider, method: pending.method })
                }
              >
                Resume connection
              </Button>
            </div>
          )}
          {subscriptions.length > 0 && (
            <ul
              aria-label="Subscriptions"
              className="divide-y divide-border overflow-hidden rounded-xl border bg-background"
            >
              {subscriptions}
            </ul>
          )}
          <div className="mt-2 text-center">
            <Button
              className="text-primary"
              variant="link"
              onClick={() => setMore(!more)}
              aria-expanded={more}
              aria-controls={apiOptionsId}
            >
              {more ? 'Show fewer options' : 'Show more options'}
            </Button>
          </div>
          {more && (
            <div id={apiOptionsId} className="mt-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">API keys</h3>
                <div className="relative">
                  <RiSearchLine
                    size={15}
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-2.5 z-10 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    aria-label="Filter API key providers"
                    placeholder="Filter providers"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.currentTarget.value)}
                    className="h-8 w-44 pl-8"
                  />
                </div>
              </div>
              {apiKeys.length ? (
                <ul
                  aria-label="API key providers"
                  className="divide-y divide-border overflow-hidden rounded-xl border bg-background"
                >
                  {apiKeys}
                </ul>
              ) : (
                <p
                  role="status"
                  className="py-3 text-center text-sm text-muted-foreground"
                >
                  No providers match your search.
                </p>
              )}
            </div>
          )}
        </>
      )}
      <Dialog
        open={Boolean(selection && provider)}
        onOpenChange={(open) => {
          if (!open) void dismiss();
        }}
      >
        <DialogContent
          className="max-w-sm"
          showCloseButton={false}
          bottomStickOnMobile={false}
        >
          <DialogHeader className="items-center text-center">
            {provider && selection && (
              <ProviderIcon
                provider={provider}
                method={selection.method}
                size="dialog"
              />
            )}
            <DialogTitle className="pe-0">
              Connect with {dialogName}
            </DialogTitle>
            <DialogDescription>
              {connected
                ? 'This provider is connected.'
                : provider?.connection === 'environment' && !oauth
                  ? 'An API key is already available through the host environment.'
                  : oauth
                    ? `Sign in to ${dialogName} to use your account with Workspace.`
                    : 'Add an API key to use this provider in Workspace.'}
            </DialogDescription>
          </DialogHeader>
          {(login || error || snapshot.error) && (
            <div className="space-y-3 px-6 pb-5">
              <Separator />
              {login && (
                <div role="status" className="space-y-1 pt-1 text-sm">
                  <p className="font-medium">
                    {waiting
                      ? 'Waiting for sign-in to complete'
                      : prompt?.type === 'select' && oauth
                        ? prompt.message
                        : login.message}
                  </p>
                  {waiting && (
                    <p className="text-muted-foreground">
                      Finish the sign-in in the popup.
                    </p>
                  )}
                </div>
              )}
              {login?.url && (
                <a
                  href={login.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  Continue in browser{' '}
                  <RiArrowRightUpLine size={15} aria-hidden />
                </a>
              )}
              {login?.deviceCode && (
                <p className="text-sm">
                  Visit{' '}
                  <a
                    href={login.deviceCode.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    the sign-in page
                  </a>{' '}
                  and enter <code>{login.deviceCode.code}</code>.
                </p>
              )}
              {prompt?.type === 'select' && (
                <div className="space-y-2">
                  {!oauth && <p className="text-sm">{prompt.message}</p>}
                  <div className="flex flex-wrap gap-2">
                    {prompt.options?.map((option) => (
                      <Button
                        key={option.id}
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => answer(option.id)}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {manualCode ? (
                <Collapsible key={prompt.id} className="rounded-md border">
                  <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-sm font-medium hover:bg-accent/60">
                    {dialogName} didn’t return to Workspace?
                    <CollapsibleIcon className="size-4 text-muted-foreground" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="px-3 pb-3">
                    {responseForm}
                  </CollapsibleContent>
                </Collapsible>
              ) : (
                responseForm
              )}
              {(error || snapshot.error) && (
                <p role="alert" className="text-sm text-destructive">
                  {error ?? snapshot.error}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void dismiss()}
            >
              {connected && !login ? 'Done' : 'Cancel'}
            </Button>
            {connected && !login && provider && (
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() =>
                  void dispatch({
                    action: 'disconnect',
                    provider: provider.id,
                  })
                }
              >
                Disconnect
              </Button>
            )}
            {waiting ? (
              <Button type="button" disabled aria-busy="true">
                <Spinner decorative />
                Connect
              </Button>
            ) : (
              acceptsInput && (
                <Button type="submit" form={formId} disabled={busy}>
                  Connect
                </Button>
              )
            )}
            {!connected &&
              !login &&
              selection &&
              provider?.methods.includes(selection.method) && (
                <Button
                  type="button"
                  disabled={busy || Boolean(snapshot.login)}
                  onClick={start}
                >
                  Connect
                </Button>
              )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
