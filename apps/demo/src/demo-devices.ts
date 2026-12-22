import type {
  PiChatMachinesService,
  PiChatMachinesSnapshot,
  PiChatService,
  PiChatSummary,
  PiChatSyncService,
  PiChatSyncSnapshot,
} from '@constructive-workspace/plugin-pi-chat';

export function createDemoDevices(chat: PiChatService): {
  piChat: PiChatService;
  piChatMachines: PiChatMachinesService;
  piChatSync: PiChatSyncService;
} {
  const syncListeners = new Set<() => void>();
  const chatListeners = new Set<() => void>();
  let saved: PiChatSummary[] = [
    {
      id: 'demo-review',
      title: 'Review the workspace setup',
      source: 'synced',
    },
    { id: 'demo-docs', title: 'Update the onboarding guide', source: 'remote' },
    { id: 'demo-tests', title: 'Investigate the flaky test', source: 'local' },
  ];
  let summaries = [...saved];
  let sync: PiChatSyncSnapshot = { status: 'ready' };
  function publishSessions() {
    const current = chat.listSessions();
    summaries = [
      ...current,
      ...saved.filter(({ id }) => !current.some((item) => item.id === id)),
    ];
    chatListeners.forEach((listener) => listener());
  }
  chat.subscribe(publishSessions);
  const machines: PiChatMachinesSnapshot = {
    status: 'ready',
    targets: [
      {
        label: 'This device',
        placement: { kind: 'local' },
        status: 'available',
      },
      {
        label: 'Studio Mac',
        placement: { kind: 'machine', id: 'studio' },
        status: 'available',
      },
      {
        label: 'Build workstation',
        placement: { kind: 'machine', id: 'build' },
        status: 'offline',
      },
    ],
  };

  return {
    piChat: {
      ...chat,
      listSessions: () => summaries,
      subscribe(listener) {
        chatListeners.add(listener);
        return () => {
          chatListeners.delete(listener);
        };
      },
    },
    piChatMachines: {
      getSnapshot: () => machines,
      subscribe: () => () => {},
      async refresh() {},
      async createSession(placement) {
        const target = machines.targets.find((entry) => {
          if (placement.kind === 'machine')
            return (
              entry.placement.kind === 'machine' &&
              entry.placement.id === placement.id
            );
          return entry.placement.kind === placement.kind;
        });
        if (!target || target.status !== 'available')
          throw new Error('That execution target is unavailable.');
        return chat.createSession();
      },
    },
    piChatSync: {
      getSnapshot: () => sync,
      subscribe(listener) {
        syncListeners.add(listener);
        return () => {
          syncListeners.delete(listener);
        };
      },
      async syncNow() {
        saved = saved.map((item) => ({ ...item, source: 'synced' }));
        publishSessions();
        sync = { status: 'ready', lastSyncedAt: Date.now() };
        syncListeners.forEach((listener) => listener());
      },
    },
  };
}
