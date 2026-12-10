import { useState } from 'react';
import { Button } from '@constructive-io/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@constructive-io/ui/empty';
import { Input } from '@constructive-io/ui/input';
import { Slider } from '@constructive-io/ui/slider';
import { Switch } from '@constructive-io/ui/switch';
import type { Json, PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';
import {
  FollowBar,
  graphCommands,
  inspectedInputs,
  isFlow,
  parameterMetadata,
  promotionName,
  scopeOf,
  typeInfo,
  type Property,
} from '@constructive-workspace/plugin-flow-graph';

function RangeParameter({
  label,
  range,
  value,
  onChange,
}: {
  label: string;
  range: { min: number; max: number; step: number };
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="font-mono tabular-nums text-muted-foreground">
          {draft ?? value}
        </span>
      </div>
      <Slider
        {...range}
        aria-label={label}
        value={draft ?? value}
        onValueChange={(next) => setDraft(next as number)}
        onValueCommitted={(next) => {
          setDraft(null);
          onChange(next as number);
        }}
        className="[&_[data-slot=slider-thumb]]:size-3.5 [&_[data-slot=slider-track]]:bg-border"
      />
    </div>
  );
}

const fitsRange = (
  item: Property,
  range: { min: number; max: number; step: number }
) => {
  if (
    typeof item.value !== 'number' ||
    item.value < range.min ||
    item.value > range.max
  )
    return false;
  const ticks = (item.value - range.min) / range.step;
  return Math.abs(ticks - Math.round(ticks)) < 1e-8;
};

function Parameter({
  item,
  label,
  metadata,
  onChange,
}: {
  item: Property;
  label: string;
  metadata: ReturnType<typeof parameterMetadata>;
  onChange: (value: Json) => void;
}) {
  const format = (value: Json) =>
    typeof value === 'string' ? value : JSON.stringify(value);
  const [text, setText] = useState(format(item.value));
  const [error, setError] = useState('');
  const choices = metadata?.choices;
  if (choices?.some(({ value }) => value === item.value))
    return (
      <div
        className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-md bg-muted/60 p-0.5"
        role="group"
        aria-label={label}
      >
        {choices.map(({ label, value }) => (
          <Button
            key={label}
            size="xs"
            variant={value === item.value ? 'secondary' : 'ghost'}
            aria-pressed={value === item.value}
            onClick={() => onChange(value)}
          >
            {label}
          </Button>
        ))}
      </div>
    );
  if (typeof item.value === 'boolean')
    return (
      <Switch
        aria-label={label}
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
        aria-label={label}
        aria-invalid={!!error}
        type={typeof item.value === 'number' ? 'number' : 'text'}
        step="any"
        size="sm"
        value={text}
        className="border-transparent bg-muted/50 font-mono shadow-none"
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
  const inputs = scope && node ? inspectedInputs(scope, node) : [];
  const sections = new Map<string, typeof inputs>();
  if (node)
    for (const input of inputs) {
      const section =
        parameterMetadata(node.type, input.item.name)?.section ?? 'Inputs';
      const fields = sections.get(section) ?? [];
      fields.push(input);
      sections.set(section, fields);
    }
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
        <div className="min-h-0 flex-1 space-y-4 overflow-auto px-3 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <h3 className="min-w-0 break-words text-sm font-semibold">
              {node.name}
            </h3>
            <span className="min-w-0 break-words text-xs text-muted-foreground">
              {typeInfo(node.type)?.label ?? node.type}
            </span>
          </div>
          {[...sections].map(([section, fields]) => (
            <fieldset key={section} className="min-w-0 space-y-3">
              <legend className="mb-2 flex w-full items-center gap-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground after:h-px after:flex-1 after:bg-border">
                {section}
              </legend>
              {fields.map(({ item, wire }) => {
                const metadata = parameterMetadata(node.type, item.name);
                const label = metadata?.label ?? item.name;
                const range =
                  !wire && metadata?.range && fitsRange(item, metadata.range)
                    ? metadata.range
                    : null;
                const change = (value: Json) =>
                  act(() =>
                    store.run(graphCommands.set, {
                      id: leader.id,
                      node: node.name,
                      parameter: item.name,
                      value,
                    })
                  );
                return (
                  <div key={item.name} className="grid min-w-0 gap-1.5">
                    {!range && (
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="min-w-0 break-all text-xs font-medium">
                          {label}
                        </span>
                        <span className="text-2xs text-muted-foreground">
                          {wire ? 'Connected' : null}
                        </span>
                      </div>
                    )}
                    {wire ? (
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="min-w-0 break-all font-mono text-xs text-info-foreground">
                          {wire.src.node}.{wire.src.port}
                        </span>
                        <Button
                          variant="ghost"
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
                        {range && typeof item.value === 'number' ? (
                          <RangeParameter
                            key={JSON.stringify([
                              leader.id,
                              leader.context.scope,
                              node.name,
                              item.name,
                            ])}
                            label={label}
                            range={range}
                            value={item.value}
                            onChange={change}
                          />
                        ) : (
                          <Parameter
                            key={JSON.stringify([
                              leader.id,
                              leader.context.scope,
                              node.name,
                              item.value,
                            ])}
                            item={item}
                            label={label}
                            metadata={metadata}
                            onChange={change}
                          />
                        )}
                        {leader.context.scope.length > 0 && (
                          <Button
                            className="h-auto w-fit max-w-full whitespace-normal"
                            variant="ghost"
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
            </fieldset>
          ))}
          {inputs.length === 0 && (
            <p className="text-xs text-muted-foreground">
              This step has no editable parameters.
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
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
