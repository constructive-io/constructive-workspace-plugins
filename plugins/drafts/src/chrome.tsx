import './app.css';
import { useEffect, useRef } from 'react';
import {
  API_VERSION,
  defineExtension,
  panesIn,
  type PaneNode,
  type PaneFrameProps,
  type TabsProps,
  type WorkspaceState,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
import { Button } from '@constructive-io/ui/button';
import { Panel } from '@constructive-io/ui/workspace-kit';

/** Recent content focus survives trips through Settings and other chrome. */
export const currentWritingPane = (state: WorkspaceState) =>
  state.recent[0] ?? panesIn(state.content)[0]?.id;

const shortLabel = (kind: string, full: string) =>
  ({ 'drafts.editor': 'Write', 'drafts.agent': 'Partner' })[kind] ?? full;

/** A compact navigator over the existing tree, not a replacement layout.
 * Hiding siblings in app.css keeps editor undo, prompts and review UI mounted. */
export function CompactPaneNavigation({ store }: { store: WorkspaceStore }) {
  const content = useWorkspace((state) => state.content);
  const current = useWorkspace(currentWritingPane);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const panes = panesIn(content).sort((a, b) => {
    const primary = (pane: PaneNode) =>
      ['drafts.editor', 'drafts.compare'].includes(pane.kind) ? 0 : 1;
    return primary(a) - primary(b);
  });
  const show = (pane: PaneNode) => {
    store.run('workspace.focus', { id: pane.id });
    const button = refs.current.get(pane.id);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  if (panes.length < 2) return null;
  return (
    <nav
      aria-label="Open panes"
      className="drafts-compact-navigation"
      onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
          return;
        event.preventDefault();
        const index = panes.findIndex((pane) => pane.id === current);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? panes.length - 1
              : (index + (event.key === 'ArrowLeft' ? -1 : 1) + panes.length) %
                panes.length;
        if (panes[next]) show(panes[next]);
      }}
    >
      {panes.map((pane) => (
        <Button
          key={pane.id}
          ref={(node) => {
            if (node) refs.current.set(pane.id, node);
            else refs.current.delete(pane.id);
          }}
          variant="ghost"
          size="sm"
          aria-pressed={pane.id === current}
          aria-controls={`drafts-surface-${pane.id}`}
          tabIndex={pane.id === current ? 0 : -1}
          className={`h-8 shrink-0 px-2.5 text-xs font-normal ${pane.id === current ? 'text-primary' : 'text-muted-foreground'}`}
          onClick={() => show(pane)}
        >
          {shortLabel(
            pane.kind,
            pane.title ??
              store.registry.panes.get(pane.kind)?.title ??
              pane.kind
          )}
        </Button>
      ))}
    </nav>
  );
}

/** A quiet frame for writing surfaces, opt-in rather than replacing host chrome. */
export function WritingPaneFrame({
  pane,
  store,
  focused,
  definition,
  children,
}: PaneFrameProps) {
  const surface = useRef<HTMLElement>(null);
  const current = useWorkspace(currentWritingPane);
  useEffect(() => {
    if (focused)
      surface.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [focused]);
  return (
    <Panel
      ref={surface}
      id={`drafts-surface-${pane.id}`}
      data-drafts-current={current === pane.id}
      aria-label={definition.title}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-none border-0 bg-transparent p-0 [contain:inline-size] dark:[&_.text-muted-foreground]:text-foreground/70 [&>div]:min-h-0"
      style={{ boxShadow: 'none' }}
      bodyClassName="flex min-h-0 flex-1 flex-col !p-0"
      onMouseDownCapture={() => {
        if (!focused) store.run('workspace.focus', { id: pane.id });
      }}
      onFocusCapture={() => {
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
    const button = refs.current.get(id);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  useEffect(() => {
    refs.current
      .get(shown.id)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [shown.id]);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div
        role="tablist"
        aria-label="Open panes"
        className="drafts-pane-tabs flex min-h-8 shrink-0 gap-0.5 overflow-x-auto rounded-lg p-1"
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
              <span className="sm:hidden">{shortLabel(p.kind, title)}</span>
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
