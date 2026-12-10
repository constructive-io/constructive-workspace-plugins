export function pollExecution(
  refresh: (signal: AbortSignal) => Promise<boolean>,
  report: (error: Error | null) => void
) {
  const controller = new AbortController();
  let timer = setTimeout(tick, 1500);
  async function tick() {
    try {
      const live = await refresh(controller.signal);
      if (controller.signal.aborted) return;
      report(null);
      if (live) timer = setTimeout(tick, 1500);
    } catch (cause) {
      if (controller.signal.aborted) return;
      report(cause instanceof Error ? cause : new Error(String(cause)));
      timer = setTimeout(tick, 5000);
    }
  }
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
