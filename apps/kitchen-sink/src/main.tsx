import './index.css';

import { PortalRoot } from '@constructive-io/ui/portal';
import {
  CardStackProvider,
  CardStackViewport,
} from '@constructive-io/ui/stack';
import { TooltipProvider } from '@constructive-io/ui/tooltip';
import assistant, {
  createAssistantService,
} from '@constructive-workspace/assistant';
import chrome from '@constructive-workspace/chrome';
import { WorkspaceDrawerProvider } from '@constructive-workspace/chrome/drawers';
import { initThemeMode } from '@constructive-workspace/chrome/settings';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';
import hello from '@constructive-workspace/example-hello';
import terminal from '@constructive-workspace/example-terminal';
import forms from '@constructive-workspace/forms';
import { PageContextProvider } from '@constructive-workspace/page-context';
import assetStudio from '@constructive-workspace/plugin-asset-studio';
import buildingStudio from '@constructive-workspace/plugin-building-studio';
import cityBuilder from '@constructive-workspace/plugin-city-builder';
import { createConstructiveWorkspace } from '@constructive-workspace/plugin-constructive';
import constructive3d from '@constructive-workspace/plugin-constructive-3d';
import dataStudio from '@constructive-workspace/plugin-data-studio';
import drafts from '@constructive-workspace/plugin-drafts';
import { createBrowserDrafts } from '@constructive-workspace/plugin-drafts/browser';
import flowGraph from '@constructive-workspace/plugin-flow-graph';
import flows from '@constructive-workspace/plugin-flows';
import inference from '@constructive-workspace/plugin-inference';
import inspector from '@constructive-workspace/plugin-inspector';
import notes from '@constructive-workspace/plugin-notes';
import parameters from '@constructive-workspace/plugin-parameters';
import piChat from '@constructive-workspace/plugin-pi-chat';
import { createDemoPiChat } from '@constructive-workspace/plugin-pi-chat/demo';
import runLog from '@constructive-workspace/plugin-run-log';
import sheets from '@constructive-workspace/plugin-sheets';
import storage from '@constructive-workspace/plugin-storage';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

import kitchenSink from './kitchen-sink-extension.ts';
import { PublicFormView } from './public-form-view.tsx';
import { createKitchenSinkFormsService } from './sample-forms.ts';

const stopThemeSync = initThemeMode();
const assistantService = createAssistantService();
const formsService = createKitchenSinkFormsService();
const draftsService = createBrowserDrafts();
const demoChat = createDemoPiChat();

const { store, dispose } = createConstructiveWorkspace({
  extensions: [
    chrome,
    terminal,
    hello,
    kitchenSink,
    assistant,
    forms,
    sheets,
    storage,
    notes,
    drafts,
    inspector,
    flowGraph,
    flows,
    parameters,
    runLog,
    dataStudio,
    buildingStudio,
    assetStudio,
    cityBuilder,
    constructive3d,
    inference,
    piChat,
  ],
  frame: 'terminal.drawer',
  layout: 'kitchen-sink.overview',
  services: {
    assistant: assistantService,
    forms: formsService,
    drafts: draftsService,
    piChat: demoChat,
  },
});

for (const { id, reason } of store.registry.refused) {
  console.warn(`The extension "${id}" was left out. ${reason}`);
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stopThemeSync();
    draftsService.documents.dispose();
    dispose();
  });
}

function getFormRouteSlug(pathname: string): string | null {
  const match = pathname.match(/^\/forms\/([^/]+)\/?$/);
  const slug = match?.[1];
  return slug ? decodeURIComponent(slug) : null;
}

function KitchenSinkApp() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const formSlug = getFormRouteSlug(pathname);

  if (formSlug) {
    return (
      <PublicFormView
        service={formsService}
        slug={formSlug}
        onBack={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  return (
    <PageContextProvider
      scope={{ api: 'kitchen-sink', databaseId: 'demo-db' }}
      className="h-full"
    >
      <CardStackProvider>
        <WorkspaceProvider store={store}>
          <WorkspaceDrawerProvider>
            <Workspace
              store={store}
              className="h-full flex-col bg-muted/60 font-sans text-foreground [&_[data-workspace-node=content]]:p-2.5 sm:[&_[data-workspace-node=content]]:p-3 [&_[data-workspace-node=content]_[data-workspace-split]]:gap-2.5"
            />
          </WorkspaceDrawerProvider>
          <CardStackViewport />
          <PortalRoot />
        </WorkspaceProvider>
      </CardStackProvider>
    </PageContextProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delay={350}>
      <KitchenSinkApp />
    </TooltipProvider>
  </StrictMode>
);
