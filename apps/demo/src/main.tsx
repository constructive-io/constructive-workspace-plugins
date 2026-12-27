import './index.css';

import { PortalRoot } from '@constructive-io/ui/portal';
import { TooltipProvider } from '@constructive-io/ui/tooltip';
import chrome from '@constructive-workspace/chrome';
import { WorkspaceDrawerProvider } from '@constructive-workspace/chrome/drawers';
import {
  FloatingWindow,
  FloatingWindowTrigger,
  createFloatingWindowStore,
  useWorkspaceFloatingPane,
} from '@constructive-workspace/chrome/floating-window';
import { initThemeMode } from '@constructive-workspace/chrome/settings';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';
import hello from '@constructive-workspace/example-hello';
import terminal from '@constructive-workspace/example-terminal';
import assetStudio from '@constructive-workspace/plugin-asset-studio';
import buildingStudio from '@constructive-workspace/plugin-building-studio';
import cityBuilder from '@constructive-workspace/plugin-city-builder';
import { createConstructiveWorkspace } from '@constructive-workspace/plugin-constructive';
import dataStudio from '@constructive-workspace/plugin-data-studio';
import flowGraph, {
  graphCommands,
} from '@constructive-workspace/plugin-flow-graph';
import flows from '@constructive-workspace/plugin-flows';
import inspector from '@constructive-workspace/plugin-inspector';
import inference from '@constructive-workspace/plugin-inference';
import { createBrowserInference } from '@constructive-workspace/plugin-inference/browser';
import notes from '@constructive-workspace/plugin-notes';
import parameters from '@constructive-workspace/plugin-parameters';
import piChat from '@constructive-workspace/plugin-pi-chat';
import { createBrowserPiChat } from '@constructive-workspace/plugin-pi-chat/browser';
import { createDemoPiChat } from '@constructive-workspace/plugin-pi-chat/demo';
import runLog from '@constructive-workspace/plugin-run-log';
import sheets from '@constructive-workspace/plugin-sheets';
import storage from '@constructive-workspace/plugin-storage';
import constructive3d from '@constructive-workspace/plugin-constructive-3d';
import { StrictMode, useRef } from 'react';
import { createRoot } from 'react-dom/client';

import demo from './demo.ts';
import { createDemoDevices } from './demo-devices.ts';
import { createDemoFlows } from './demo-flows.ts';
import { createDemoStorage } from './demo-storage.ts';

const stopThemeSync = initThemeMode();
const floatingInspector = createFloatingWindowStore({
  storageKey: 'constructive-workspace-demo:floating-inspector',
});

const inferenceService = import.meta.env.DEV
  ? createBrowserInference('/__inference')
  : undefined;
const demoChat = createDemoPiChat();
const liveChat = createBrowserPiChat('/__pi-chat');
const previewDevices =
  new URLSearchParams(window.location.search).get('preview') === 'devices';
const devices = previewDevices ? createDemoDevices(demoChat) : undefined;
const hasLiveChat = () => Boolean(inferenceService?.getSnapshot().configured);
const chat = () => devices?.piChat ?? (hasLiveChat() ? liveChat : demoChat);

const { store, dispose } = createConstructiveWorkspace({
  extensions: [
    chrome,
    terminal,
    notes,
    inspector,
    hello,
    demo,
    buildingStudio,
    assetStudio,
    flowGraph,
    flows,
    parameters,
    piChat,
    inference,
    runLog,
    constructive3d,
    cityBuilder,
    dataStudio,
    storage,
    sheets,
  ],
  frame: 'terminal.drawer',
  layout: previewDevices ? 'demo.devices' : 'demo.flows',
  services: {
    flows: createDemoFlows(),
    storageDemo: createDemoStorage(),
    inference: inferenceService,
    piChatMachines: devices?.piChatMachines,
    piChatSync: devices?.piChatSync,
    piChat: {
      get mode() {
        return chat().mode;
      },
      getSession: (id) => chat().getSession(id),
      listSessions: () => chat().listSessions(),
      subscribe(listener) {
        if (devices) return devices.piChat.subscribe(listener);
        const subscriptions = [
          demoChat.subscribe(listener),
          liveChat.subscribe(listener),
          inferenceService?.subscribe(listener),
        ];
        return () => subscriptions.forEach((unsubscribe) => unsubscribe?.());
      },
      createSession: () => chat().createSession(),
    },
  },
});

if (!previewDevices) {
  for (const id of ['order-flow', 'revenue-flow']) {
    store.run('workspace.select', { id, items: ['Units'] });
    store.run(graphCommands.run, { id });
  }
  store.run('workspace.focus', { id: 'order-flow' });
}

for (const { id, reason } of store.registry.refused)
  console.warn(`The extension "${id}" was left out. ${reason}`);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stopThemeSync();
    dispose();
  });
}

function DemoWorkspace() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { dockToWorkspace, undockFromWorkspace } = useWorkspaceFloatingPane(
    floatingInspector,
    store,
    'inspector.tree'
  );
  return (
    <div className="relative h-full">
      <Workspace
        store={store}
        className="h-full flex-col bg-muted/60 font-sans text-foreground [&_[data-workspace-node=content]]:p-2.5 sm:[&_[data-workspace-node=content]]:p-3 [&_[data-workspace-node=content]_[data-workspace-split]]:gap-2.5"
      />
      <div className="fixed bottom-11 right-3 z-30">
        <FloatingWindowTrigger
          store={floatingInspector}
          label="Floating Inspector"
          buttonRef={triggerRef}
          onDock={dockToWorkspace}
          onUndock={undockFromWorkspace}
          className="border border-border/70 bg-card/95 shadow-md backdrop-blur-xs"
        />
      </div>
      <FloatingWindow
        store={floatingInspector}
        title="Inspector"
        subtitle="Pin, drag, or drop on the right edge to dock"
        anchorRef={triggerRef}
        onDock={dockToWorkspace}
      >
        <p className="text-xs leading-relaxed text-muted-foreground">
          Drag this floating window anywhere to pin it, or drag it toward the
          right edge of the workspace to dock it as an Inspector pane.
        </p>
      </FloatingWindow>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delay={350}>
      <WorkspaceProvider store={store}>
        <WorkspaceDrawerProvider>
          <DemoWorkspace />
        </WorkspaceDrawerProvider>
        <PortalRoot />
      </WorkspaceProvider>
    </TooltipProvider>
  </StrictMode>
);
