import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  type RegisteredPluginAction,
  usePageContext,
  type WorkspacePageContextSnapshot,
} from '@constructive-workspace/page-context';
import { Play, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export function PageContextInspectorPane() {
  const { plugins, actions, scan, invokeAction, toAgentTools } =
    usePageContext();
  const [snapshot, setSnapshot] = useState<WorkspacePageContextSnapshot>(() =>
    scan()
  );
  const [lastOutput, setLastOutput] = useState<string | null>(null);
  const [runningAction, setRunningAction] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setSnapshot(scan());
  }, [scan]);

  useEffect(() => {
    refresh();
  }, [plugins, actions, refresh]);

  const runAction = useCallback(
    async (action: RegisteredPluginAction) => {
      setRunningAction(action.name);
      try {
        const defaultParams: Record<string, unknown> = {};
        if (action.name === 'forms_select_table') {
          defaultParams.table = 'contacts';
        } else if (action.name === 'forms_publish') {
          const formsPlugin = plugins.find((p) => p.pluginId === 'forms');
          const visible = (formsPlugin?.state.forms ?? []) as Array<{
            slug?: string;
            published?: boolean;
          }>;
          const draft = visible.find((f) => !f.published) ?? visible[0];
          defaultParams.slug = draft?.slug ?? 'project-brief';
        }
        const result = await invokeAction(action.name, defaultParams);
        const text = result.content
          .map((block) =>
            'text' in block ? block.text : JSON.stringify(block)
          )
          .join('\n');
        setLastOutput(`${action.name}: ${text}`);
        refresh();
      } catch (err) {
        setLastOutput(
          `${action.name} failed: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setRunningAction(null);
      }
    },
    [invokeAction, plugins, refresh]
  );

  const agentTools = toAgentTools();

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
        <div>
          <h3 className="text-sm font-semibold">Page Context + Agent Tools</h3>
          <p className="text-muted-foreground">
            Canonical Blocks DOM markers + live plugin state + agentic-kit tools
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={refresh}>
          <RefreshCw className="mr-1 h-3 w-3" />
          Scan
        </Button>
      </div>

      {lastOutput && (
        <div className="rounded-md border border-border bg-muted/40 px-2.5 py-2 font-mono text-[11px]">
          {lastOutput}
        </div>
      )}

      <section className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-medium text-foreground">
            Agentic-Kit Tools ({agentTools.length})
          </span>
          <Badge variant="outline">AgentTool[]</Badge>
        </div>
        {actions.length === 0 ? (
          <p className="text-muted-foreground">
            No plugin actions registered on this layout yet.
          </p>
        ) : (
          <div className="space-y-1.5">
            {actions.map((action) => (
              <div
                key={action.name}
                className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <code className="font-mono font-medium">{action.name}</code>
                    <Badge variant="secondary" className="text-[10px]">
                      {action.effect ?? 'read'}
                    </Badge>
                  </div>
                  <p className="truncate text-muted-foreground">
                    {action.description}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={runningAction === action.name}
                  onClick={() => void runAction(action)}
                >
                  <Play className="mr-1 h-3 w-3" />
                  Run
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-1.5">
        <span className="font-medium text-foreground">
          Registered Plugins ({plugins.length})
        </span>
        {plugins.length === 0 ? (
          <p className="text-muted-foreground">No active plugin context.</p>
        ) : (
          plugins.map((entry) => (
            <div
              key={entry.id}
              className="rounded-md border border-border/70 bg-card p-2"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="font-medium">{entry.label}</span>
                <code className="text-[10px] text-muted-foreground">
                  {entry.id}
                </code>
              </div>
              <pre className="max-h-40 overflow-auto rounded bg-muted/50 p-2 font-mono text-[10px]">
                {JSON.stringify(entry.state, null, 2)}
              </pre>
            </div>
          ))
        )}
      </section>

      <section className="space-y-1.5">
        <span className="font-medium text-foreground">
          DOM Snapshot (`scanPageContext`)
        </span>
        <pre className="max-h-48 overflow-auto rounded-md border border-border/70 bg-muted/50 p-2 font-mono text-[10px]">
          {JSON.stringify(snapshot.dom, null, 2)}
        </pre>
      </section>
    </div>
  );
}
