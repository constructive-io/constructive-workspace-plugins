import type { EditorContext } from './commands.ts';

export function scheduleAutosave(
  graph: EditorContext['graph'],
  savedGraph: EditorContext['savedGraph'],
  save: () => void
) {
  if (!savedGraph || graph === savedGraph) return;
  const timer = setTimeout(save, 1000);
  return () => clearTimeout(timer);
}
