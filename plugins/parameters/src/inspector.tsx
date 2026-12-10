import { useState } from 'react';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import { Input } from '@constructive-io/ui/input';
import { Switch } from '@constructive-io/ui/switch';
import type { Json, PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';
import {
  FollowBar,
  graphCommands,
  isFlow,
  promotionName,
  scopeOf,
  type Property,
} from '@constructive-workspace/plugin-flow-graph';

function Parameter({
  item,
  onChange,
}: {
  item: Property;
  onChange: (value: Json) => void;
}) {
  const format = (value: Json) =>
    typeof value === 'string' ? value : JSON.stringify(value);
  const [text, setText] = useState(format(item.value));
  const [error, setError] = useState('');
  if (typeof item.value === 'boolean')
    return (
      <Switch
        aria-label={item.name}
        checked={item.value}
        onCheckedChange={onChange}
      />
    );
  const commit = () => {
    try {
      const value =
        typeof item.value === 'string'
          ? text
          : typeof item.value === 'number'
            ? Number(text)
            : JSON.parse(text);
      if (
        typeof item.value === 'number' &&
        (!text.trim() || !Number.isFinite(value))
      )
        throw new Error('Enter a finite number.');
      if (format(item.value) !== format(value)) onChange(value);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invalid value.');
      setText(format(item.value));
    }
  };
  return (
    <div className="grid min-w-0 gap-1">
      <Input
        aria-label={item.name}
        aria-invalid={!!error}
        type={typeof item.value === 'number' ? 'number' : 'text'}
        step="any"
        size="sm"
        value={text}
        className="font-mono"
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export default function Inspector({ pane, store }: PaneProps) {
  const followed = useFollowed(pane.id);
  const leader =
    followed.leader && isFlow(followed.leader) ? followed.leader : undefined;
  const scope = leader && scopeOf(leader.context.graph, leader.context.scope);
  const node =
    scope && scope.nodes.find(({ name }) => name === followed.selection[0]);
  const [error, setError] = useState('');
  const act = (run: () => unknown) => {
    try {
      run();
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FollowBar pane={pane} store={store} leader={leader} />
      {leader && scope && node ? (
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
          <Card className="gap-3 rounded-lg p-3">
            <div className="grid gap-1">
              <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
                Selected step
              </span>
              <span className="break-words text-base font-semibold">
                {node.name}
              </span>
              <Badge
                variant="outline"
                className="w-fit max-w-full truncate font-mono"
              >
                {node.type}
              </Badge>
            </div>
            {(node.props ?? []).map((item) => {
              const wire = scope.edges.find(
                ({ dst }) => dst.node === node.name && dst.port === item.name
              );
              return (
                <div
                  key={item.name}
                  className="grid gap-1.5 border-t border-border pt-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="min-w-0 break-all text-xs font-medium">
                      {item.name}
                    </span>
                    <span className="text-2xs text-muted-foreground">
                      {wire ? 'Connected input' : item.type}
                    </span>
                  </div>
                  {wire ? (
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="min-w-0 break-all font-mono text-xs text-info-foreground">
                        {wire.src.node}.{wire.src.port}
                      </span>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          act(() =>
                            store.run(graphCommands.disconnect, {
                              id: leader.id,
                              node: node.name,
                              input: item.name,
                            })
                          )
                        }
                      >
                        Disconnect
                      </Button>
                    </div>
                  ) : (
                    <>
                      <Parameter
                        key={JSON.stringify([
                          leader.id,
                          leader.context.scope,
                          node.name,
                          item.value,
                        ])}
                        item={item}
                        onChange={(value) =>
                          store.run(graphCommands.set, {
                            id: leader.id,
                            node: node.name,
                            parameter: item.name,
                            value,
                          })
                        }
                      />
                      {leader.context.scope.length > 0 && (
                        <Button
                          className="h-auto w-fit max-w-full whitespace-normal"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            act(() =>
                              store.run(graphCommands.promote, {
                                id: leader.id,
                                node: node.name,
                                parameter: item.name,
                              })
                            )
                          }
                        >
                          Expose as{' '}
                          {promotionName(
                            leader.context.graph,
                            leader.context.scope,
                            node.name,
                            item.name
                          )}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
            {(node.props?.length ?? 0) === 0 && (
              <p className="text-xs text-muted-foreground">
                This step has no editable parameters.
              </p>
            )}
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </Card>
        </div>
      ) : (
        <Empty className="min-h-0 flex-1">
          <EmptyHeader>
            <EmptyTitle>
              {leader ? 'No step selected' : 'No flow process selected'}
            </EmptyTitle>
            <EmptyDescription>
              {leader
                ? 'Select a step on the canvas to edit its inputs.'
                : 'Focus a flow or pin this pane to an open flow.'}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
