import './index.css';

import { TooltipProvider } from '@constructive-io/ui/tooltip';
import chrome from '@constructive-workspace/chrome';
import { WorkspaceDrawerProvider } from '@constructive-workspace/chrome/drawers';
import { createWorkspaceStore } from '@constructive-workspace/core';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';
import drafts, { draftsAppChrome } from '@constructive-workspace/plugin-drafts';
import { createBrowserDrafts } from '@constructive-workspace/plugin-drafts/browser';
import inference from '@constructive-workspace/plugin-inference';
import { createBrowserInference } from '@constructive-workspace/plugin-inference/browser';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

let appearance: string | null = null;
try {
  appearance = localStorage.getItem('drafts.appearance');
} catch {
  /* Private browser. */
}
document.documentElement.classList.toggle(
  'dark',
  appearance
    ? appearance === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches
);
const service = createBrowserDrafts();
const store = createWorkspaceStore({
  extensions: [chrome, inference, drafts, draftsAppChrome],
  frame: 'drafts.app',
  layout: 'drafts.write',
  services: {
    drafts: service,
    inference: import.meta.env.DEV
      ? createBrowserInference('/__drafts-inference')
      : undefined,
  },
});
store.run('workspace.focus', { id: 'drafts-editor' });
if (import.meta.hot) import.meta.hot.dispose(() => service.documents.dispose());
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delay={350}>
      <WorkspaceProvider store={store}>
        <WorkspaceDrawerProvider>
          <Workspace
            store={store}
            className="drafts-responsive h-full flex-col bg-muted/60 p-2 font-sans text-foreground sm:p-5 [&_[data-workspace-node=content]]:overflow-hidden [&_[data-workspace-node=content]]:rounded-3xl [&_[data-workspace-node=content]]:bg-card [&_[data-workspace-node=content]]:p-2 [&_[data-workspace-node=content]]:shadow-lg [&_[data-workspace-node=content]_[data-workspace-split]]:gap-3"
          />
        </WorkspaceDrawerProvider>
      </WorkspaceProvider>
    </TooltipProvider>
  </StrictMode>
);
