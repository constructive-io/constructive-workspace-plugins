import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';
import { FilePenLine, Moon, Settings2, Sun } from 'lucide-react';
import { useState } from 'react';

import { CompactPaneNavigation } from './chrome.tsx';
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
    <header className="flex flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2 px-2 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="grid size-8 shrink-0 place-items-center text-foreground">
            <FilePenLine aria-hidden className="size-4" />
          </div>
          <h1 className="sr-only text-sm font-semibold tracking-tight sm:not-sr-only">
            Drafts
          </h1>
        </div>
        <nav aria-label="Writing layout" className="flex shrink-0 gap-0.5">
          {['write', 'review', 'focus'].map((value) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              className={`h-8 px-2 text-xs capitalize sm:px-3 ${mode === value ? 'text-primary' : 'text-muted-foreground'}`}
              aria-pressed={mode === value}
              onClick={() => {
                if (snapshot.activeId)
                  service.documents.checkpoint(snapshot.activeId);
                workspace.run('workspace.layout', { name: `drafts.${value}` });
                const primary = workspace
                  .getState()
                  .recent.find(
                    (id) => id === 'drafts-editor' || id === 'drafts-compare'
                  );
                if (primary) workspace.run('workspace.focus', { id: primary });
                setMode(value);
              }}
            >
              {value}
            </Button>
          ))}
        </nav>
        <div className="flex shrink-0 justify-end gap-1 sm:flex-1">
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
            className="hidden text-xs text-destructive lg:block"
          >
            {snapshot.error
              ? 'Changes not saved'
              : 'Temporary session · export before leaving'}
          </span>
        )}
      </div>
      <CompactPaneNavigation store={workspace} />
    </header>
  );
}
