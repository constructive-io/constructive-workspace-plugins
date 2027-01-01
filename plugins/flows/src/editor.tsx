import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import {
  Popover,
  PopoverContent,
  popoverSurfaceClass,
  PopoverTrigger,
} from '@constructive-io/ui/popover';
import {
  openPane,
  type PaneProps,
  panesIn,
} from '@constructive-workspace/core';
import {
  useCommandRun,
  useWorkspace,
} from '@constructive-workspace/core/react';
import {
  flowPane,
  GraphCanvas,
  isLiveExecution,
} from '@constructive-workspace/plugin-flow-graph';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { scheduleAutosave } from './autosave.ts';
import {
  type EditorContext,
  executionBanner,
  flowCommands,
  persistedDraft,
} from './commands.ts';
import { pollExecution } from './poll.ts';

export default function Editor(props: PaneProps<EditorContext>) {
  const { pane, store } = props;
  const save = useCommandRun(flowCommands.save);
  const run = useCommandRun(flowCommands.run);
  const [pollError, setPollError] = useState<Error | null>(null);
  const [inputs, setInputs] = useState('{}');
  const [output, setOutput] = useState('');
  const [port, setPort] = useState('');
  const [error, setError] = useState('');
  const autosave = useWorkspace(
    (state) => state.transient.flows?.[pane.id] === true
  );
  const attempted = useRef<EditorContext['graph'] | null>(null);
  const autosaveDraft = useEffectEvent(() => {
    attempted.current = pane.context.graph;
    save.run({ id: pane.id });
  });
  const { source, graph } = pane.context;
  const savedGraph =
    useWorkspace((state) => persistedDraft(state, pane.id)?.graph) ??
    pane.context.savedGraph;
  useEffect(() => {
    if (!autosave || graph === savedGraph) attempted.current = null;
    if (!source || !autosave || save.pending || attempted.current === graph)
      return;
    return scheduleAutosave(graph, savedGraph, autosaveDraft);
  }, [source, autosave, graph, savedGraph, save.pending]);
  const execution = pane.context.runs.find(({ kind }) => kind === 'compute');
  const liveId =
    execution && isLiveExecution(execution) ? execution.id : undefined;
  useEffect(() => {
    if (!liveId) return;
    return pollExecution(async (signal) => {
      await store.run(
        flowCommands.refresh,
        { id: pane.id, run: liveId },
        { signal }
      );
      if (signal.aborted) return false;
      const result = flowPane(store.getState(), pane.id).context.runs.find(
        ({ id }) => id === liveId
      );
      return !!result && isLiveExecution(result);
    }, setPollError);
  }, [liveId, pane.id, store]);
  const open = (kind: string) => {
    const existing = panesIn(store.getState().content).find(
      (item) =>
        item.kind === kind &&
        typeof item.follow === 'object' &&
        item.follow.pane === pane.id
    );
    if (existing) {
      store.run('workspace.focus', { id: existing.id });
      return;
    }
    store.run('workspace.focus', { id: pane.id });
    openPane(store, kind, {
      from: pane.id,
      tab: true,
      follow: { pane: pane.id },
    });
  };
  const start = () => {
    try {
      const values = JSON.parse(inputs);
      if (!values || typeof values !== 'object' || Array.isArray(values))
        throw new Error('Run inputs must be a JSON object.');
      setError('');
      run.run({
        id: pane.id,
        inputs: values,
        output: output.trim() || undefined,
        port: port.trim() || undefined,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  if (!pane.context.source)
    return (
      <div className="p-3 text-sm text-muted-foreground">
        Open a flow from the Flow Catalog.
      </div>
    );
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <div className="grid shrink-0 gap-1.5 border-b border-border px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1 [&>button]:px-2">
          <Button
            size="xs"
            variant="outline"
            disabled={save.pending}
            onClick={() => save.run({ id: pane.id })}
          >
            Save draft
          </Button>
          <label className="inline-flex items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={autosave}
              onChange={(event) =>
                store.run(flowCommands.autosave, {
                  id: pane.id,
                  enabled: event.target.checked,
                })
              }
            />
            Autosave
          </label>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => open('flows.versions')}
          >
            Versions
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => open('flows.executions')}
          >
            Executions
          </Button>
          <Popover>
            <PopoverTrigger render={<Button size="xs" variant="ghost" />}>
              Run options
            </PopoverTrigger>
            <PopoverContent
              side="right"
              align="start"
              aria-label="Run options"
              className={`${popoverSurfaceClass} w-64 gap-2 p-3`}
            >
              <label className="grid gap-1 text-xs">
                Run inputs as JSON
                <Input
                  value={inputs}
                  onChange={(event) => setInputs(event.target.value)}
                  className="h-7 font-mono"
                />
              </label>
              <label className="grid gap-1 text-xs">
                Output step
                <Input
                  placeholder="Default"
                  value={output}
                  onChange={(event) => setOutput(event.target.value)}
                  className="h-7"
                />
              </label>
              <label className="grid gap-1 text-xs">
                Output port
                <Input
                  placeholder="Default"
                  value={port}
                  onChange={(event) => setPort(event.target.value)}
                  className="h-7"
                />
              </label>
            </PopoverContent>
          </Popover>
          <Button
            size="xs"
            variant="secondary"
            aria-label="Run on Compute"
            disabled={run.pending}
            onClick={start}
          >
            Run
          </Button>
        </div>
        {(error || save.error || run.error || (liveId && pollError)) && (
          <p role="alert" className="text-xs text-destructive">
            {error ||
              save.error?.message ||
              run.error?.message ||
              (liveId && pollError?.message)}
          </p>
        )}
        {!error && !save.error && !run.error && save.output && (
          <p className="break-all text-xs text-muted-foreground">
            {save.output}
          </p>
        )}
        {execution && (
          <p className="break-all text-xs text-muted-foreground">
            {executionBanner(execution)}
          </p>
        )}
      </div>
      <GraphCanvas {...props} />
    </div>
  );
}
