import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Button } from '@constructive-io/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@constructive-io/ui/dialog';
import { Input } from '@constructive-io/ui/input';
import {
  RiArrowRightUpLine,
  RiCheckLine,
  RiClaudeFill,
  RiKey2Line,
  RiOpenaiFill,
  RiRouteLine,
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

function ProviderRow({
  provider,
  method,
  selected,
  disabled,
  onSelect,
}: {
  provider: InferenceProvider;
  method: ConnectionMethod;
  selected: boolean;
  disabled: boolean;
  onSelect(): void;
}) {
  const Icon =
    method === 'api_key'
      ? RiKey2Line
      : provider.id === 'openai-codex'
        ? RiOpenaiFill
        : provider.id === 'anthropic'
          ? RiClaudeFill
          : RiRouteLine;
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
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${selected ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
        <Icon size={19} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          {providerLabel(provider, method)}
        </span>
        <span className="block text-sm text-muted-foreground">
          {description}
        </span>
      </span>
      <span
        className={`grid size-5 shrink-0 place-items-center rounded-full border ${selected || connected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/30'}`}
      >
        {(selected || connected) && <RiCheckLine size={14} aria-hidden />}
      </span>
    </button>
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
}: {
  service: InferenceService;
  className?: string;
}) {
  const snapshot = useInference(service);
  const [more, setMore] = useState(false);
  const [selection, select] = useState<{
    provider: string;
    method: ConnectionMethod;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const login =
    snapshot.login?.provider === selection?.provider &&
    snapshot.login?.method === selection?.method
      ? snapshot.login
      : undefined;
  const provider = snapshot.providers.find(
    ({ id }) => id === selection?.provider
  );
  const connected = provider?.connection === selection?.method;
  const prompt = login?.prompt;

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

  const rows = (method: ConnectionMethod) =>
    snapshot.providers
      .filter(
        (entry) =>
          entry.methods.includes(method) ||
          entry.connection === method ||
          (method === 'api_key' && entry.connection === 'environment')
      )
      .map((entry) => (
        <ProviderRow
          key={entry.id}
          provider={entry}
          method={method}
          disabled={!snapshot.ready || Boolean(snapshot.login)}
          selected={
            entry.id === selection?.provider && method === selection.method
          }
          onSelect={() => {
            select({ provider: entry.id, method });
            setError(undefined);
          }}
        />
      ));

  return (
    <section className={className}>
      <h2 className="text-xl font-semibold tracking-tight">
        Connect your AI subscription
      </h2>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">
        Sign in to a provider you already use, or connect with an API key.
      </p>
      {!snapshot.ready && (
        <p role="status" className="text-sm text-muted-foreground">
          {snapshot.error ?? 'Loading providers…'}
        </p>
      )}
      {snapshot.ready && (
        <>
          <div className="space-y-2">{rows('oauth')}</div>
          <Button
            className="my-2 px-0"
            variant="link"
            onClick={() => setMore(!more)}
            aria-expanded={more}
          >
            {more ? 'Show fewer options' : 'Show more options'}
          </Button>
          {more && <div className="space-y-2">{rows('api_key')}</div>}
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
          <DialogHeader>
            <DialogTitle>
              Connect{' '}
              {provider &&
                selection &&
                providerLabel(provider, selection.method)}
            </DialogTitle>
            <DialogDescription aria-live="polite">
              {login?.message ??
                (connected
                  ? 'This provider is connected.'
                  : provider?.connection === 'environment' &&
                      selection?.method === 'api_key'
                    ? 'An API key is already available through the host environment.'
                    : selection?.method === 'oauth'
                      ? 'Continue to your provider to sign in.'
                      : 'Add an API key to use this provider.')}
            </DialogDescription>
            {login?.url && (
              <a
                href={login.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm underline"
              >
                Continue in browser <RiArrowRightUpLine size={15} aria-hidden />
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
                <p className="text-sm">{prompt.message}</p>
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
            {(error || snapshot.error) && (
              <p role="alert" className="text-sm text-destructive">
                {error ?? snapshot.error}
              </p>
            )}
          </DialogHeader>
          {prompt && prompt.type !== 'select' && (
            <form key={prompt.id} onSubmit={submit} className="flex flex-col">
              <label className="mx-6 mb-4 flex flex-col gap-2 text-sm">
                {prompt.message}
                <Input
                  name="response"
                  type={prompt.type === 'text' ? 'text' : 'password'}
                  autoComplete="off"
                  required
                />
              </label>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void dismiss()}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  Connect
                </Button>
              </DialogFooter>
            </form>
          )}
          {(!prompt || prompt.type === 'select') && (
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
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
