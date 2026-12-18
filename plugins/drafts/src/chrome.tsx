import { useEffect, useRef } from 'react';
import {
  API_VERSION,
  defineExtension,
  type PaneFrameProps,
  type TabsProps,
} from '@constructive-workspace/core';
import { Button } from '@constructive-io/ui/button';
import { Panel } from '@constructive-io/ui/workspace-kit';

/** A quiet frame for writing surfaces, opt-in rather than replacing host chrome. */
export function WritingPaneFrame({
  pane,
  store,
  focused,
  definition,
  children,
}: PaneFrameProps) {
  const surface = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focused)
      surface.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [focused]);
  return (
    <Panel
      ref={surface}
      aria-label={definition.title}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-none border-0 bg-transparent p-0 [contain:inline-size] dark:[&_.text-muted-foreground]:text-foreground/70 [&>div]:min-h-0"
      style={{ boxShadow: 'none' }}
      bodyClassName="flex min-h-0 flex-1 flex-col !p-0"
      onMouseDownCapture={() => {
        if (!focused) store.run('workspace.focus', { id: pane.id });
      }}
    >
      {children}
    </Panel>
  );
}

function WritingTabs({ tabs, shown, store, children }: TabsProps) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const focus = (id: string) => {
    store.run('workspace.focus', { id });
    refs.current.get(id)?.focus();
  };
  const label = (kind: string, full: string) =>
    ({ 'drafts.editor': 'Write', 'drafts.agent': 'Partner' })[kind] ?? full;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div
        role="tablist"
        aria-label="Open panes"
        className="flex min-h-8 shrink-0 gap-0.5 overflow-x-auto rounded-lg px-0.5"
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
            return;
          event.preventDefault();
          const index = tabs.children.findIndex((p) => p.id === shown.id);
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? tabs.children.length - 1
                : (index +
                    (event.key === 'ArrowLeft' ? -1 : 1) +
                    tabs.children.length) %
                  tabs.children.length;
          focus(tabs.children[next]!.id);
        }}
      >
        {tabs.children.map((p) => {
          const title =
            p.title ?? store.registry.panes.get(p.kind)?.title ?? p.kind;
          return (
            <Button
              key={p.id}
              ref={(node) => {
                if (node) refs.current.set(p.id, node);
                else refs.current.delete(p.id);
              }}
              id={`drafts-tab-${p.id}`}
              role="tab"
              aria-selected={shown.id === p.id}
              aria-controls={`drafts-panel-${tabs.id}`}
              tabIndex={shown.id === p.id ? 0 : -1}
              variant="ghost"
              size="sm"
              className={`h-8 shrink-0 px-2.5 text-xs font-normal ${shown.id === p.id ? 'text-primary' : 'text-muted-foreground'}`}
              onClick={() => focus(p.id)}
            >
              <span className="sm:hidden">{label(p.kind, title)}</span>
              <span className="hidden sm:inline">{title}</span>
            </Button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`drafts-panel-${tabs.id}`}
        aria-labelledby={`drafts-tab-${shown.id}`}
        className="flex min-h-0 flex-1 flex-col"
      >
        {children}
      </div>
    </div>
  );
}

/** App hosts opt in after the default chrome; adding Drafts panes alone does
 * not replace another application's tab bar. */
export const draftsAppChrome = defineExtension({
  id: 'drafts-chrome',
  apiVersion: API_VERSION,
  tabBar: WritingTabs,
});
