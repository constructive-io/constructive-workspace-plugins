// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';

import {
  createPageContextRegistry,
  pageContext,
  PageContextProvider,
  type PluginContextAction,
  usePageContext,
  useRegisterPluginContext,
} from '../index.ts';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe('@constructive-workspace/page-context', () => {
  it('registers plugin state and exposes typed actions as agentic-kit AgentTools', async () => {
    const registry = createPageContextRegistry();
    let count = 1;

    const unregister = registry.registerPluginContext({
      id: 'forms:list',
      pluginId: 'forms',
      label: 'Forms',
      getState: () => ({ table: 'contacts', count }),
      actions: [
        {
          name: 'forms_create',
          label: 'Create form',
          description: 'Create a form for a table',
          effect: 'write',
          parameters: {
            type: 'object',
            properties: {
              table: { type: 'string' },
            },
            required: ['table'],
          },
          execute: (params) => {
            count += 1;
            registry.notify('forms:list');
            return {
              text: `Created form for ${String(params.table)}`,
              details: { count },
            };
          },
        },
      ],
    });

    const tools = registry.toAgentTools();
    expect(tools).toHaveLength(1);
    expect(tools[0]?.name).toBe('forms_create');
    expect(tools[0]?.label).toBe('Create form');

    const result = await tools[0]!.execute(
      'call-1',
      { table: 'contacts' },
      undefined
    );
    expect(result.content).toEqual([
      { type: 'text', text: 'Created form for contacts' },
    ]);
    expect(result.details).toEqual({ count: 2 });
    expect(registry.getPlugins()[0]?.state).toEqual({
      table: 'contacts',
      count: 2,
    });

    unregister();
    expect(registry.getPlugins()).toEqual([]);
    expect(registry.toAgentTools()).toEqual([]);
  });

  it('combines @constructive-io/data/page-context DOM scan with live plugin context in React', async () => {
    const registry = createPageContextRegistry();
    const actions: PluginContextAction[] = [
      {
        name: 'notes_ping',
        label: 'Ping notes',
        description: 'Return current note title',
        effect: 'read',
        parameters: { type: 'object', properties: {} },
        execute: () => 'pong',
      },
    ];

    function SamplePlugin() {
      useRegisterPluginContext({
        id: 'notes:main',
        pluginId: 'notes',
        label: 'Notes',
        state: { title: 'Roadmap' },
        actions,
      });
      return (
        <section {...pageContext.view({ view: 'notes.list', label: 'Notes' })}>
          <div
            {...pageContext.record({
              entity: 'note',
              id: 'note-1',
              label: 'Roadmap',
              state: ['active'],
            })}
          >
            Roadmap
          </div>
        </section>
      );
    }

    let latestCount = 0;
    function Inspector() {
      const ctx = usePageContext();
      latestCount = ctx.plugins.length;
      return <div data-count={ctx.plugins.length} />;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          <PageContextProvider
            registry={registry}
            scope={{ databaseId: 'db-42', orgId: 'org-7' }}
          >
            <SamplePlugin />
            <Inspector />
          </PageContextProvider>
        );
      });

      expect(latestCount).toBe(1);
      const snapshot = registry.getSnapshot(host);
      expect(snapshot.dom.scope).toEqual({
        databaseId: 'db-42',
        orgId: 'org-7',
      });
      expect(snapshot.dom.views).toEqual([
        { view: 'notes.list', label: 'Notes' },
      ]);
      expect(snapshot.plugins).toHaveLength(1);
      expect(snapshot.plugins[0]?.state).toEqual({ title: 'Roadmap' });
      expect(snapshot.actions.map((a) => a.name)).toEqual(['notes_ping']);

      const res = await registry.invokeAction('notes_ping');
      expect(res.content).toEqual([{ type: 'text', text: 'pong' }]);
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});
