import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@constructive-io/ui/collapsible';
import {
  RiArrowDownSLine,
  RiFileEditLine,
  RiFileTextLine,
  RiShieldCheckLine,
  RiTerminalBoxLine,
} from '@remixicon/react';
import { useState } from 'react';

import type { Tool } from '../model.ts';

const labels = {
  running: 'Running',
  done: 'Complete',
  error: 'Failed',
  denied: 'Denied',
};

function ToolOutput({ tool }: { tool: Tool }) {
  const output = tool.output || tool.input;
  if (!output) return null;
  const edit = tool.name === 'edit' || tool.name === 'write';
  return (
    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-background/70 p-3 text-xs leading-relaxed">
      {edit && tool.output
        ? output.split('\n').map((line, i) => (
            <span
              key={i}
              className={
                line.startsWith('+')
                  ? 'text-git-add'
                  : line.startsWith('-')
                    ? 'text-git-del'
                    : undefined
              }
            >
              {line}
              {'\n'}
            </span>
          ))
        : output}
    </pre>
  );
}

export function ToolCard({
  tool,
  onDecision,
}: {
  tool: Tool;
  onDecision(id: string, approved: boolean): Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const decide = async (approved: boolean) => {
    setPending(true);
    try {
      await onDecision(tool.id, approved);
    } finally {
      setPending(false);
    }
  };
  const Icon =
    tool.name === 'bash'
      ? RiTerminalBoxLine
      : tool.name === 'read'
        ? RiFileTextLine
        : RiFileEditLine;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-muted/35 text-sm">
      <Collapsible>
        <CollapsibleTrigger className="group flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
          <Icon
            size={16}
            aria-hidden
            className="shrink-0 text-muted-foreground"
          />
          <span className="min-w-0 flex-1 truncate font-mono text-xs font-medium">
            {tool.name}
          </span>
          <Badge
            variant={
              tool.approval
                ? 'warning'
                : tool.status === 'error'
                  ? 'destructive'
                  : 'secondary'
            }
          >
            {tool.approval ? 'Approval required' : labels[tool.status]}
          </Badge>
          <RiArrowDownSLine
            size={16}
            aria-hidden
            className="shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="px-3 pb-3">
          <ToolOutput tool={tool} />
        </CollapsibleContent>
      </Collapsible>
      {tool.approval && (
        <div className="border-t border-border bg-card px-3.5 py-3">
          <div className="flex items-start gap-2.5">
            <RiShieldCheckLine
              size={17}
              aria-hidden
              className="mt-0.5 shrink-0 text-info-foreground"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{tool.approval.title}</p>
              {tool.approval.detail && (
                <p className="mt-1 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-muted-foreground">
                  {tool.approval.detail}
                </p>
              )}
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => void decide(false)}
            >
              Deny
            </Button>
            <Button
              size="sm"
              disabled={pending}
              onClick={() => void decide(true)}
            >
              Approve
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
