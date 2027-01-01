// @vitest-environment jsdom
import { CardStackProvider, useCardStack } from '@constructive-io/ui/stack';
import { createWorkspaceStore, findPane } from '@constructive-workspace/core';
import {
  createPageContextRegistry,
  pageContext,
  PageContextProvider,
  type PluginContextAction,
  useRegisterPluginContext,
} from '@constructive-workspace/page-context';
import { act, StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import assistantExtension, {
  type AssistantPaneContext,
  AssistantPanel,
  buildAssistantContextSummary,
  buildAssistantSystemPrompt,
  createAssistantService,
  hasBulkParams,
  requiresConfirmation,
  wrapPluginToolsForAssistant,
} from '../index.ts';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function flushMicrotasks() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 15);
  });
}

function SampleCardContent({ title }: { title: string }) {
  return <div data-testid="sample-card">{title}</div>;
}

function WorkspaceHarness({
  onDestructiveExecute,
  onBulkExecute,
  requireSignedInForWrites = false,
  signedIn = true,
}: {
  onDestructiveExecute: (params: Record<string, unknown>) => void;
  onBulkExecute: (params: Record<string, unknown>) => void;
  requireSignedInForWrites?: boolean;
  signedIn?: boolean;
}) {
  const stack = useCardStack();
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [deletedSlugs, setDeletedSlugs] = useState<string[]>([]);

  const state = useMemo(
    () => ({
      selectedTable,
      filters: selectedTable ? { table: selectedTable } : {},
      selection: ['row-1', 'row-2'],
      deletedSlugs,
    }),
    [selectedTable, deletedSlugs]
  );

  const actions = useMemo<PluginContextAction[]>(() => {
    const list: PluginContextAction[] = [
      {
        name: 'forms_select_table',
        label: 'Filter forms by table',
        description: 'Select a table to filter the Forms view.',
        effect: 'read',
        parameters: {
          type: 'object',
          properties: {
            table: { type: 'string' },
          },
        },
        execute: (params) => {
          const table =
            typeof params.table === 'string' && params.table.trim()
              ? params.table.trim()
              : null;
          setSelectedTable(table);
          return table
            ? `Filtered Forms view to table "${table}".`
            : 'Showing forms for all tables.';
        },
      },
      {
        name: 'forms_open_builder',
        label: 'Open Form Builder',
        description: 'Open the Form Builder CardStack card.',
        effect: 'write',
        parameters: {
          type: 'object',
          properties: {
            table: { type: 'string' },
            slug: { type: 'string' },
          },
        },
        execute: (params) => {
          const label =
            typeof params.table === 'string'
              ? `New ${params.table} Form`
              : 'Form Builder';
          stack.push({
            id: 'forms.builder-card',
            title: label,
            Component: SampleCardContent,
            props: { title: label },
          });
          return `Opened CardStack card "${label}".`;
        },
      },
      {
        name: 'forms_delete_forms',
        label: 'Delete forms',
        description: 'Permanently delete forms by slug.',
        effect: 'destructive',
        parameters: {
          type: 'object',
          properties: {
            slugs: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
        execute: (params) => {
          onDestructiveExecute(params);
          const slugs = Array.isArray(params.slugs)
            ? params.slugs.map(String)
            : [];
          setDeletedSlugs((prev) => [...prev, ...slugs]);
          return `Deleted ${slugs.length} form(s).`;
        },
      },
      {
        name: 'records_update',
        label: 'Update records',
        description: 'Update one or more records.',
        effect: 'write',
        parameters: {
          type: 'object',
          properties: {
            ids: {
              type: 'array',
              items: { type: 'string' },
            },
          },
        },
        execute: (params) => {
          onBulkExecute(params);
          const ids = Array.isArray(params.ids) ? params.ids : [];
          return `Updated ${ids.length} record(s).`;
        },
      },
    ];
    return list;
  }, [stack, onDestructiveExecute, onBulkExecute]);

  useRegisterPluginContext({
    id: 'forms:harness',
    pluginId: 'forms',
    label: 'Forms',
    state,
    actions,
  });

  const service = useMemo(
    () =>
      createAssistantService({
        requireSignedInForWrites,
        resolveSession: () =>
          signedIn
            ? {
                signedIn: true,
                userId: 'user-42',
                email: 'ada@constructive.io',
                api: 'auth',
              }
            : { signedIn: false },
      }),
    [requireSignedInForWrites, signedIn]
  );

  return (
    <div
      data-testid="workspace-root"
      {...pageContext.view({ view: 'forms.list', label: 'Forms' })}
    >
      <div
        data-testid="active-table"
        {...pageContext.collection({
          entity: 'form_page',
          count: 2,
          query: selectedTable ? { table: selectedTable } : undefined,
        })}
      >
        {selectedTable ?? 'all'}
      </div>
      <AssistantPanel service={service} />
    </div>
  );
}

describe('@constructive-workspace/assistant', () => {
  it('detects bulk and destructive writes for confirmation', () => {
    const readAction = {
      name: 'forms_select_table',
      description: 'Filter forms by table',
      effect: 'read' as const,
      action: {
        name: 'forms_select_table',
        label: 'Filter',
        description: 'Filter',
        parameters: { type: 'object' },
        execute: () => 'ok',
      },
    };
    const singleWriteAction = {
      name: 'forms_publish',
      description: 'Publish one form',
      effect: 'write' as const,
      action: {
        name: 'forms_publish',
        label: 'Publish',
        description: 'Publish',
        parameters: { type: 'object' },
        execute: () => 'ok',
      },
    };
    const destructiveAction = {
      name: 'forms_delete',
      description: 'Delete a form',
      effect: 'destructive' as const,
      action: {
        name: 'forms_delete',
        label: 'Delete',
        description: 'Delete',
        parameters: { type: 'object' },
        execute: () => 'ok',
      },
    };

    expect(requiresConfirmation(readAction)).toBe(false);
    expect(requiresConfirmation(singleWriteAction, { slug: 'a' })).toBe(false);
    expect(
      requiresConfirmation(singleWriteAction, { ids: ['1', '2', '3'] })
    ).toBe(true);
    expect(requiresConfirmation(destructiveAction)).toBe(true);
    expect(hasBulkParams({ ids: ['1', '2'] })).toBe(true);
    expect(hasBulkParams({ all: true })).toBe(true);
    expect(hasBulkParams({ id: '1' })).toBe(false);
  });

  it('builds live context summary and system prompt from page context, cards, and session', () => {
    const registry = createPageContextRegistry();
    registry.registerPluginContext({
      id: 'forms:1',
      pluginId: 'forms',
      label: 'Forms',
      getState: () => ({
        selectedTable: 'contacts',
        selection: ['contact-1'],
      }),
    });

    const summary = buildAssistantContextSummary({
      snapshot: registry.getSnapshot(),
      openCards: [
        {
          id: 'forms.builder-card',
          title: 'Contact Intake',
          Component: () => null,
        },
      ],
      session: {
        signedIn: true,
        userId: 'user-1',
        email: 'dan@constructive.io',
        api: 'auth',
      },
    });

    expect(summary.activeTable).toBe('contacts');
    expect(summary.filters).toEqual({ table: 'contacts' });
    expect(summary.selection).toEqual(['contact-1']);
    expect(summary.openCard?.id).toBe('forms.builder-card');

    const prompt = buildAssistantSystemPrompt(summary);
    expect(prompt).toContain('dan@constructive.io');
    expect(prompt).toContain('Active table: contacts');
    expect(prompt).toContain('Open CardStack card: Contact Intake');
  });

  it('ignores assistant self-registration when other plugins clear filters', () => {
    const registry = createPageContextRegistry();
    registry.registerPluginContext({
      id: 'forms:1',
      pluginId: 'forms',
      label: 'Forms',
      getState: () => ({ selectedTable: null }),
    });
    registry.registerPluginContext({
      id: 'assistant:panel',
      pluginId: 'assistant',
      label: 'Assistant',
      getState: () => ({ activeTable: 'contacts' }),
    });

    const summary = buildAssistantContextSummary({
      snapshot: registry.getSnapshot(),
    });
    expect(summary.activeTable).toBeNull();
  });

  it('does not execute actions for help questions or page-context questions and runs queued prompts in StrictMode', async () => {
    const publishSpy = vi.fn(() => 'published');
    const selectTableSpy = vi.fn(() => 'filtered');
    const registry = createPageContextRegistry();
    registry.registerPluginContext({
      id: 'forms:q',
      pluginId: 'forms',
      label: 'Forms',
      getState: () => ({ selectedTable: null }),
      actions: [
        {
          name: 'forms_select_table',
          label: 'Filter forms by table',
          description: 'Filter forms by table',
          effect: 'read',
          parameters: {
            type: 'object',
            properties: { table: { type: 'string' } },
          },
          execute: selectTableSpy,
        },
        {
          name: 'forms_publish',
          label: 'Publish form',
          description: 'Publish form',
          effect: 'write',
          parameters: {
            type: 'object',
            properties: { slug: { type: 'string' } },
          },
          execute: publishSpy,
        },
      ],
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const service = createAssistantService();

    try {
      await act(async () => {
        root.render(
          <StrictMode>
            <PageContextProvider registry={registry}>
              <CardStackProvider>
                <AssistantPanel
                  service={service}
                  queuedPrompt="Filter forms by contacts"
                />
              </CardStackProvider>
            </PageContextProvider>
          </StrictMode>
        );
        await flushMicrotasks();
      });
      await act(async () => {
        await flushMicrotasks();
      });

      expect(selectTableSpy).toHaveBeenCalledWith(
        { table: 'contacts' },
        expect.anything()
      );
      selectTableSpy.mockClear();

      const textarea = host.querySelector(
        'textarea[aria-label="Assistant prompt"]'
      ) as HTMLTextAreaElement;
      const sendBtn = () =>
        host.querySelector('button[aria-label="Send"]') as HTMLButtonElement;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      )?.set;

      for (const question of [
        'How do I publish project-brief?',
        'Show me what is on this page',
        'Show current context',
        'Can you show current context?',
        'Show forms',
      ]) {
        await act(async () => {
          setter?.call(textarea, question);
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {
          sendBtn().click();
          await flushMicrotasks();
        });
        await act(async () => {
          await flushMicrotasks();
        });
      }

      expect(publishSpy).not.toHaveBeenCalled();
      expect(selectTableSpy).not.toHaveBeenCalled();

      // Polite action requests and explicit filter commands still execute
      for (const command of [
        'Can you filter forms by contacts?',
        'Filter forms by status',
        'Show forms for projects',
      ]) {
        await act(async () => {
          setter?.call(textarea, command);
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {
          sendBtn().click();
          await flushMicrotasks();
        });
        await act(async () => {
          await flushMicrotasks();
        });
      }

      expect(selectTableSpy).toHaveBeenCalledWith(
        { table: 'contacts' },
        expect.anything()
      );
      expect(selectTableSpy).toHaveBeenCalledWith(
        { table: 'status' },
        expect.anything()
      );
      expect(selectTableSpy).toHaveBeenCalledWith(
        { table: 'projects' },
        expect.anything()
      );
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('toggles, collapses, and expands the assistant pane via workspace commands', () => {
    const store = createWorkspaceStore({
      extensions: [assistantExtension],
      layout: 'assistant.workspace',
    });

    expect(
      (
        findPane(store.getState(), 'assistant-panel')
          ?.context as AssistantPaneContext
      )?.collapsed
    ).toBe(false);

    store.run('assistant.collapse', { id: 'assistant-panel' });
    expect(
      (
        findPane(store.getState(), 'assistant-panel')
          ?.context as AssistantPaneContext
      )?.collapsed
    ).toBe(true);

    store.run('assistant.toggle', { id: 'assistant-panel' });
    expect(
      (
        findPane(store.getState(), 'assistant-panel')
          ?.context as AssistantPaneContext
      )?.collapsed
    ).toBe(false);
  });

  it('enforces signed-in session for writes when requireSignedInForWrites is enabled', async () => {
    const executeSpy = vi.fn(() => 'done');
    const registry = createPageContextRegistry();
    registry.registerPluginContext({
      id: 'forms:1',
      pluginId: 'forms',
      label: 'Forms',
      getState: () => ({}),
      actions: [
        {
          name: 'forms_publish',
          label: 'Publish form',
          description: 'Publish form',
          effect: 'write',
          parameters: { type: 'object', properties: {} },
          execute: executeSpy,
        },
      ],
    });

    const tools = wrapPluginToolsForAssistant(registry.getActions(), {
      requireSignedInForWrites: true,
      getSession: () => ({ signedIn: false }),
    });
    const result = await tools[0]!.execute('call-1', {}, undefined);
    expect(executeSpy).not.toHaveBeenCalled();
    expect(
      result.content[0] && 'text' in result.content[0]
        ? result.content[0].text
        : ''
    ).toContain('Sign in before running');
  });

  it('drives live UI updates, opens CardStack cards, and confirms destructive/bulk writes', async () => {
    const onDestructive = vi.fn();
    const onBulk = vi.fn();
    const registry = createPageContextRegistry();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      await act(async () => {
        root.render(
          <PageContextProvider
            registry={registry}
            scope={{ databaseId: 'db-1' }}
          >
            <CardStackProvider>
              <WorkspaceHarness
                onDestructiveExecute={onDestructive}
                onBulkExecute={onBulk}
              />
            </CardStackProvider>
          </PageContextProvider>
        );
      });

      expect(host.textContent).toContain('RLS: ada@constructive.io');
      expect(
        host.querySelector('[data-testid="active-table"]')?.textContent
      ).toBe('all');

      // 1. Collapse and expand the panel
      const collapseBtn = host.querySelector(
        'button[aria-label="Collapse assistant"]'
      ) as HTMLButtonElement;
      expect(collapseBtn).toBeTruthy();
      await act(async () => {
        collapseBtn.click();
      });
      expect(
        host.querySelector('[data-assistant-collapsed="true"]')
      ).toBeTruthy();

      const expandBtn = host.querySelector(
        'button[aria-label="Expand assistant"]'
      ) as HTMLButtonElement;
      await act(async () => {
        expandBtn.click();
      });
      expect(
        host.querySelector('[data-assistant-collapsed="false"]')
      ).toBeTruthy();

      // 2. Drive live table filter update via AgentTool
      const textarea = host.querySelector(
        'textarea[aria-label="Assistant prompt"]'
      ) as HTMLTextAreaElement;
      const sendBtn = () =>
        host.querySelector('button[aria-label="Send"]') as HTMLButtonElement;

      const submitPrompt = async (value: string) => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          'value'
        )?.set;
        await act(async () => {
          setter?.call(textarea, value);
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {
          sendBtn().click();
          await flushMicrotasks();
        });
        await act(async () => {
          await flushMicrotasks();
        });
      };

      await submitPrompt('Filter forms by contacts');
      expect(
        host.querySelector('[data-testid="active-table"]')?.textContent
      ).toBe('contacts');

      // 3. Open CardStack card via AgentTool and observe it in live context
      await submitPrompt('Create a new form for contacts');
      expect(host.textContent).toContain('New contacts Form');

      // 4. Destructive write pauses for confirmation; Cancel blocks execution
      await submitPrompt(
        '/run forms_delete_forms {"slugs":["contact-intake","project-brief"]}'
      );
      expect(host.querySelector('[role="alertdialog"]')).toBeTruthy();
      expect(onDestructive).not.toHaveBeenCalled();

      const cancelBtn = Array.from(host.querySelectorAll('button')).find(
        (btn) => btn.textContent?.includes('Cancel')
      );
      expect(cancelBtn).toBeTruthy();
      await act(async () => {
        cancelBtn!.click();
        await flushMicrotasks();
      });
      expect(onDestructive).not.toHaveBeenCalled();
      expect(host.textContent).toContain('Cancelled');

      // 5. Destructive write confirmed executes the underlying action
      await submitPrompt(
        '/run forms_delete_forms {"slugs":["contact-intake","project-brief"]}'
      );
      expect(host.querySelector('[role="alertdialog"]')).toBeTruthy();

      const confirmBtn = Array.from(host.querySelectorAll('button')).find(
        (btn) => btn.textContent?.includes('Confirm')
      );
      expect(confirmBtn).toBeTruthy();
      await act(async () => {
        confirmBtn!.click();
        await flushMicrotasks();
      });
      expect(onDestructive).toHaveBeenCalledWith({
        slugs: ['contact-intake', 'project-brief'],
      });
      expect(host.textContent).toContain('Deleted 2 form(s).');

      // 6. Dynamic bulk write (non-destructive write with >1 ids) also requires confirmation
      await submitPrompt('/run records_update {"ids":["r1","r2","r3"]}');
      expect(host.querySelector('[role="alertdialog"]')).toBeTruthy();
      expect(onBulk).not.toHaveBeenCalled();

      const confirmBulkBtn = Array.from(host.querySelectorAll('button')).find(
        (btn) => btn.textContent?.includes('Confirm')
      );
      await act(async () => {
        confirmBulkBtn!.click();
        await flushMicrotasks();
      });
      expect(onBulk).toHaveBeenCalledWith({ ids: ['r1', 'r2', 'r3'] });
      expect(host.textContent).toContain('Updated 3 record(s).');
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});
