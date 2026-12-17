import {
  initialInference,
  type InferenceService,
  type InferenceSnapshot,
} from './model.ts';

export function createBrowserInference(url: string): InferenceService {
  const listeners = new Set<() => void>();
  let snapshot = initialInference;
  let events: EventSource | undefined;
  const emit = () => listeners.forEach((listener) => listener());
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      if (!events) {
        events = new EventSource(url);
        events.onmessage = (event) => {
          snapshot = JSON.parse(event.data) as InferenceSnapshot;
          emit();
        };
        events.onerror = () => {
          snapshot = {
            ...snapshot,
            ready: false,
            error: 'Reconnecting to the inference service…',
          };
          emit();
        };
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          events?.close();
          events = undefined;
        }
      };
    },
    async dispatch(action) {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      if (!response.ok) throw new Error('Could not update the connection.');
    },
  };
}
