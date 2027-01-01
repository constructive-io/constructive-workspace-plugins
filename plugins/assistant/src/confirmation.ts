import type { AgentTool, AgentToolResult } from '@agentic-kit/agent';
import type { JsonSchema } from '@agentic-kit/protocol';
import type {
  PluginActionEffect,
  RegisteredPluginAction,
} from '@constructive-workspace/page-context';

import type { AssistantSessionInfo } from './context.ts';

export const CONFIRMATION_DECISION_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    approved: {
      type: 'boolean',
      description: 'Whether the user approved executing this action',
    },
    reason: {
      type: 'string',
      description: 'Optional user note or cancellation reason',
    },
  },
  required: ['approved'],
};

export interface ConfirmationDecision {
  approved: boolean;
  reason?: string;
}

export interface PendingConfirmationRequest {
  toolCallId: string;
  toolName: string;
  label: string;
  description: string;
  effect: PluginActionEffect;
  bulk: boolean;
  params: Record<string, unknown>;
  schema: JsonSchema;
}

const BULK_OR_DESTRUCTIVE_NAME_RE =
  /\b(bulk|batch|mass|multi|delete|remove|drop|truncate|clear|purge|destroy|reset|archive_all|publish_all)\b|_(bulk|batch|delete|remove|drop|clear|purge|all)(_|$)/i;

const BULK_ARRAY_KEYS = new Set([
  'ids',
  'rows',
  'items',
  'records',
  'slugs',
  'keys',
  'targets',
  'values',
  'entries',
]);

export function isBulkActionDescriptor(
  action: Pick<RegisteredPluginAction, 'name' | 'description' | 'effect'>
): boolean {
  if (action.effect === 'destructive') return true;
  if (action.effect !== 'write') return false;
  return (
    BULK_OR_DESTRUCTIVE_NAME_RE.test(action.name) ||
    /\bbulk\b|\bbatch\b|\ball\s+(rows|records|items|forms|entries)\b/i.test(
      action.description
    )
  );
}

export function hasBulkParams(params?: Record<string, unknown>): boolean {
  if (!params) return false;
  if (params.all === true || params.bulk === true) return true;
  if (typeof params.count === 'number' && params.count > 1) return true;

  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value) && value.length > 1) {
      if (BULK_ARRAY_KEYS.has(key.toLowerCase()) || value.length >= 2) {
        return true;
      }
    }
  }
  return false;
}

export function requiresConfirmation(
  action: Pick<
    RegisteredPluginAction,
    'name' | 'description' | 'effect' | 'action'
  >,
  params?: Record<string, unknown>,
  options?: { confirmAllWrites?: boolean }
): boolean {
  if (action.action.decision) return true;
  if (action.effect === 'destructive') return true;
  if (action.effect === 'write') {
    if (options?.confirmAllWrites) return true;
    if (isBulkActionDescriptor(action)) return true;
    if (hasBulkParams(params)) return true;
  }
  return false;
}

function normalizeReturn(value: unknown): AgentToolResult {
  if (typeof value === 'string') {
    return { content: [{ type: 'text', text: value }] };
  }
  if (value && typeof value === 'object' && 'content' in value) {
    return value as AgentToolResult;
  }
  if (value && typeof value === 'object' && 'text' in value) {
    const record = value as { text: string; details?: unknown };
    return {
      content: [{ type: 'text', text: record.text }],
      ...(record.details !== undefined ? { details: record.details } : {}),
    };
  }
  return { content: [{ type: 'text', text: String(value ?? '') }] };
}

function isConfirmationDecision(value: unknown): value is ConfirmationDecision {
  return (
    typeof value === 'object' &&
    value !== null &&
    'approved' in value &&
    typeof (value as { approved?: unknown }).approved === 'boolean'
  );
}

export interface WrapPluginToolsOptions {
  confirmAllWrites?: boolean;
  requireSignedInForWrites?: boolean;
  getSession?: () => AssistantSessionInfo;
  requestConfirmation?: (
    request: PendingConfirmationRequest
  ) => Promise<ConfirmationDecision>;
  onActionExecuted?: (
    action: RegisteredPluginAction,
    params: Record<string, unknown>,
    result: AgentToolResult
  ) => void;
}

export function wrapPluginToolsForAssistant(
  actions: readonly RegisteredPluginAction[],
  options: WrapPluginToolsOptions = {}
): AgentTool[] {
  return actions.map((registered): AgentTool => {
    const staticNeedsConfirmation = requiresConfirmation(
      registered,
      undefined,
      { confirmAllWrites: options.confirmAllWrites }
    );
    const decisionSchema =
      registered.action.decision ??
      (staticNeedsConfirmation ? CONFIRMATION_DECISION_SCHEMA : undefined);

    return {
      name: registered.name,
      label: registered.label,
      description: registered.description,
      parameters: registered.parameters,
      ...(decisionSchema ? { decision: decisionSchema } : {}),
      async execute(toolCallId, params, decision, signal, onUpdate) {
        if (
          options.requireSignedInForWrites &&
          registered.effect !== 'read'
        ) {
          const session = options.getSession?.();
          if (!session?.signedIn) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Sign in before running "${registered.name}". Write actions execute under your signed-in session and RLS policies.`,
                },
              ],
              details: { authRequired: true },
            };
          }
        }

        let effectiveDecision = decision;

        if (
          !decisionSchema &&
          requiresConfirmation(registered, params, {
            confirmAllWrites: options.confirmAllWrites,
          })
        ) {
          if (options.requestConfirmation) {
            effectiveDecision = await options.requestConfirmation({
              toolCallId,
              toolName: registered.name,
              label: registered.label,
              description: registered.description,
              effect: registered.effect,
              bulk: hasBulkParams(params),
              params,
              schema: CONFIRMATION_DECISION_SCHEMA,
            });
          }
        }

        if (
          !registered.action.decision &&
          isConfirmationDecision(effectiveDecision) &&
          !effectiveDecision.approved
        ) {
          const reason = effectiveDecision.reason?.trim();
          return {
            content: [
              {
                type: 'text',
                text: reason
                  ? `Cancelled "${registered.label}": ${reason}`
                  : `Cancelled "${registered.label}" at user request.`,
              },
            ],
            details: { cancelled: true, reason },
          };
        }

        const rawResult = await registered.action.execute(params, {
          toolCallId,
          decision: effectiveDecision,
          signal,
          onUpdate,
        });
        const result = normalizeReturn(rawResult);
        options.onActionExecuted?.(registered, params, result);
        return result;
      },
    };
  });
}
