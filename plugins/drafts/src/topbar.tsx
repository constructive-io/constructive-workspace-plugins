import { useState } from 'react';
import type { PaneProps } from '@constructive-workspace/core';
import { Button } from '@constructive-io/ui/button';
import { FilePenLine, Moon, Settings2, Sun } from 'lucide-react';
import { useDraft } from './shared.tsx';
export default function Topbar({ pane }: PaneProps) {
  const { workspace, service, snapshot } = useDraft(pane.id);
  const [mode, setMode] = useState('write');
  const [dark, setDark] = useState(
    () =>
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark')
  );
  return (
    <header className="flex h-full items-center gap-2 border-b border-border/70 bg-background/80 px-3 backdrop-blur-xl sm:gap-3 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <FilePenLine aria-hidden className="size-4" />
        </div>
        <h1 className="text-sm font-semibold tracking-tight">
          Drafts
          <span className="ml-2 hidden text-xs font-normal text-muted-foreground sm:inline">
            A little clearer, every version.
          </span>
        </h1>
      </div>
      <nav
        aria-label="Writing layout"
        className="flex gap-0.5 rounded-lg bg-muted/60 p-0.5"
      >
        {['write', 'review', 'focus'].map((value) => (
          <Button
            key={value}
            size="sm"
            variant={mode === value ? 'secondary' : 'ghost'}
            className="h-7 px-2 text-xs capitalize sm:px-3"
            aria-pressed={mode === value}
            onClick={() => {
              if (snapshot.activeId)
                service.documents.checkpoint(snapshot.activeId);
              const compact = matchMedia('(max-width: 960px)').matches;
              const layout =
                compact && value !== 'focus'
                  ? value === 'write'
                    ? 'compact'
                    : 'compactReview'
                  : value;
              workspace.run('workspace.layout', { name: `drafts.${layout}` });
              setMode(value);
            }}
          >
            {value}
          </Button>
        ))}
      </nav>
      <div className="flex flex-1 justify-end gap-1">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={dark ? 'Use light appearance' : 'Use dark appearance'}
          title="Change appearance"
          onClick={() => {
            const next = !dark;
            document.documentElement.classList.toggle('dark', next);
            setDark(next);
            try {
              localStorage.setItem(
                'drafts.appearance',
                next ? 'dark' : 'light'
              );
            } catch {
              /* Theme is still usable in memory. */
            }
          }}
        >
          {dark ? (
            <Sun aria-hidden className="size-4" />
          ) : (
            <Moon aria-hidden className="size-4" />
          )}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Settings"
          title="Settings"
          onClick={() => workspace.run('chrome.settings')}
        >
          <Settings2 aria-hidden className="size-4" />
        </Button>
      </div>
      {(!service.persistent || snapshot.error) && (
        <span
          role="alert"
          className="hidden text-[10px] text-destructive lg:block"
        >
          {snapshot.error
            ? 'Changes not saved'
            : 'Temporary session · export before leaving'}
        </span>
      )}
    </header>
  );
}
