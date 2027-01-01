import type { CardSpec } from '@constructive-io/ui/stack';
import {
  findPane,
  type WorkspaceState,
} from '@constructive-workspace/core';
import type {
  PageContextRecord,
  WorkspacePageContextSnapshot,
} from '@constructive-workspace/page-context';
import type { ConstructiveSnapshot } from '@constructive-workspace/plugin-constructive';

export interface AssistantSessionInfo {
  signedIn: boolean;
  userId?: string;
  email?: string;
  api?: string;
}

export interface AssistantCardInfo {
  id: string;
  title?: string;
  description?: string;
}

export interface AssistantActivePaneInfo {
  id: string;
  kind: string;
  title?: string;
}

export interface AssistantContextSummary {
  activeTable: string | null;
  filters: Record<string, unknown>;
  selection: string[];
  openCard: AssistantCardInfo | null;
  openCards: AssistantCardInfo[];
  activePane: AssistantActivePaneInfo | null;
  session: AssistantSessionInfo;
  snapshot: WorkspacePageContextSnapshot;
}

export interface BuildAssistantContextSummaryInput {
  snapshot: WorkspacePageContextSnapshot;
  workspaceState?: WorkspaceState;
  openCards?: readonly CardSpec[];
  session?: AssistantSessionInfo;
}

export function resolveConstructiveSession(
  constructiveSnapshot?: ConstructiveSnapshot | null
): AssistantSessionInfo {
  const first = constructiveSnapshot?.sessions[0];
  if (!first) {
    return { signedIn: false };
  }
  return {
    signedIn: true,
    userId: first.userId,
    email: first.email,
    api: first.api,
  };
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatRecordId(record: PageContextRecord): string {
  if (typeof record.id === 'string') return record.id;
  return JSON.stringify(record.id);
}

function extractActiveTable(
  snapshot: WorkspacePageContextSnapshot,
  activePaneContext?: Record<string, unknown>
): string | null {
  if (activePaneContext) {
    const paneTable =
      asNonEmptyString(activePaneContext.table) ??
      asNonEmptyString(activePaneContext.selectedTable) ??
      asNonEmptyString(activePaneContext.tableName);
    if (paneTable) return paneTable;
  }

  for (const plugin of snapshot.plugins) {
    if (plugin.pluginId === 'assistant') continue;
    const candidate =
      asNonEmptyString(plugin.state.selectedTable) ??
      asNonEmptyString(plugin.state.activeTable) ??
      asNonEmptyString(plugin.state.table) ??
      asNonEmptyString(plugin.state.tableName);
    if (candidate) return candidate;
  }

  for (const collection of snapshot.dom.collections) {
    if (isPlainObject(collection.query)) {
      const queryTable = asNonEmptyString(collection.query.table);
      if (queryTable) return queryTable;
    }
    const entity = asNonEmptyString(collection.entity);
    if (entity) return entity;
  }

  return null;
}

function extractFilters(
  snapshot: WorkspacePageContextSnapshot
): Record<string, unknown> {
  const filters: Record<string, unknown> = {};

  for (const collection of snapshot.dom.collections) {
    if (isPlainObject(collection.query)) {
      for (const [key, value] of Object.entries(collection.query)) {
        if (value !== undefined && value !== null && value !== '') {
          filters[key] = value;
        }
      }
    }
  }

  for (const plugin of snapshot.plugins) {
    if (plugin.pluginId === 'assistant') continue;
    if (isPlainObject(plugin.state.filters)) {
      for (const [key, value] of Object.entries(plugin.state.filters)) {
        if (value !== undefined && value !== null && value !== '') {
          filters[key] = value;
        }
      }
    }
    const selectedTable = asNonEmptyString(plugin.state.selectedTable);
    if (selectedTable && filters.table === undefined) {
      filters.table = selectedTable;
    }
  }

  return filters;
}

function extractSelection(
  snapshot: WorkspacePageContextSnapshot,
  workspaceState?: WorkspaceState
): string[] {
  const selected = new Set<string>();

  if (workspaceState) {
    const paneId = workspaceState.active ?? workspaceState.focus;
    if (paneId) {
      const paneSelection = workspaceState.selection[paneId];
      if (paneSelection) {
        for (const item of paneSelection) {
          if (item.trim()) selected.add(item);
        }
      }
    }
  }

  for (const record of snapshot.dom.records) {
    if (record.state?.includes('selected')) {
      selected.add(record.label ?? formatRecordId(record));
    }
  }

  for (const record of snapshot.dom.focus) {
    if (record.state?.includes('selected')) {
      selected.add(record.label ?? formatRecordId(record));
    }
  }

  for (const plugin of snapshot.plugins) {
    if (plugin.pluginId === 'assistant') continue;
    const raw = plugin.state.selection ?? plugin.state.selectedIds;
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === 'string' && item.trim()) {
          selected.add(item);
        }
      }
    }
  }

  return Array.from(selected);
}

export function buildAssistantContextSummary({
  snapshot,
  workspaceState,
  openCards = [],
  session = { signedIn: false },
}: BuildAssistantContextSummaryInput): AssistantContextSummary {
  const activePaneNode =
    workspaceState && (workspaceState.active ?? workspaceState.focus)
      ? findPane(workspaceState, (workspaceState.active ?? workspaceState.focus)!)
      : undefined;

  const activePane: AssistantActivePaneInfo | null = activePaneNode
    ? {
        id: activePaneNode.id,
        kind: activePaneNode.kind,
        title: activePaneNode.title,
      }
    : null;

  const activePaneContext =
    activePaneNode && isPlainObject(activePaneNode.context)
      ? activePaneNode.context
      : undefined;

  const mappedCards: AssistantCardInfo[] = openCards.map((card) => ({
    id: card.id,
    title: card.title,
    description: card.description,
  }));

  const openCard =
    mappedCards.length > 0 ? mappedCards[mappedCards.length - 1]! : null;

  return {
    activeTable: extractActiveTable(snapshot, activePaneContext),
    filters: extractFilters(snapshot),
    selection: extractSelection(snapshot, workspaceState),
    openCard,
    openCards: mappedCards,
    activePane,
    session,
    snapshot,
  };
}

export function buildAssistantSystemPrompt(
  summary: AssistantContextSummary,
  customSystemPrompt?: string
): string {
  const lines: string[] = [
    customSystemPrompt?.trim() ||
      'You are the Constructive Workspace Assistant. Help the user inspect and act on the live workspace using the registered plugin tools.',
    '',
    'Security & execution rules:',
    '- All tool actions execute under the signed-in user session and database RLS policies.',
    '- Bulk or destructive writes require explicit user confirmation before executing.',
    '- Prefer invoking registered tools over guessing or fabricating state.',
    '',
    'Live workspace context:',
    `- Session: ${
      summary.session.signedIn
        ? `signed in as ${summary.session.email ?? summary.session.userId ?? 'authenticated user'}${summary.session.api ? ` (${summary.session.api})` : ''}`
        : 'local session (not signed in to a remote auth API)'
    }`,
    `- Active pane: ${summary.activePane ? `${summary.activePane.kind} (${summary.activePane.id})` : 'none'}`,
    `- Active table: ${summary.activeTable ?? 'all / none'}`,
    `- Filters: ${
      Object.keys(summary.filters).length > 0
        ? JSON.stringify(summary.filters)
        : 'none'
    }`,
    `- Selection: ${
      summary.selection.length > 0 ? summary.selection.join(', ') : 'none'
    }`,
    `- Open CardStack card: ${
      summary.openCard
        ? `${summary.openCard.title ?? summary.openCard.id} (${summary.openCard.id})`
        : 'none'
    }`,
  ];

  if (summary.snapshot.dom.scope.api || summary.snapshot.dom.scope.databaseId) {
    lines.push(
      `- Scope: ${JSON.stringify(summary.snapshot.dom.scope)}`
    );
  }

  if (summary.snapshot.plugins.length > 0) {
    lines.push('', 'Registered plugins:');
    for (const plugin of summary.snapshot.plugins) {
      lines.push(
        `- ${plugin.label} (${plugin.pluginId}): ${JSON.stringify(plugin.state)}`
      );
    }
  }

  if (summary.snapshot.actions.length > 0) {
    lines.push('', 'Available plugin actions:');
    for (const action of summary.snapshot.actions) {
      lines.push(
        `- ${action.name} [${action.effect}]: ${action.description}`
      );
    }
  }

  return lines.join('\n');
}
