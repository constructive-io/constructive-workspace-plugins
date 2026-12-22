import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import { useState, type ReactNode } from 'react';

export const noSubscription = () => () => {};
export const noSnapshot = () => undefined;

export function usePaneAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>, failure: string) {
    setPending(true);
    setError('');
    try {
      await action();
    } catch {
      setError(failure);
    } finally {
      setPending(false);
    }
  }
  return { pending, error, run };
}

export function PaneBody({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-auto p-3 sm:p-4">
      <div className="mx-auto max-w-xl space-y-3">{children}</div>
    </div>
  );
}

export function PaneError({ children }: { children: string }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
