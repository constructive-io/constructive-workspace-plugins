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
  formatParameterValue,
  parseParameterDraft,
  isFlow,
  parameterMetadata,
  promotionName,
  scopeOf,
  nodeLabel,
  type Property,
} from '@constructive-workspace/plugin-flow-graph';

function RangeParameter({
  label,
  range,
  item,
  onChange,
}: {
  label: string;
  range: { min: number; max: number; step: number };
  item: Property & { value: number };
  onChange: (value: Json) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const { min, max, step } = range;
  const sliderValue = Math.min(
    max,
    Math.max(min, min + Math.round((item.value - min) / step) * step)
  );
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        {draft === null ? (
          <Parameter
            key={item.value}
            item={item}
            label={`${label} (exact)`}
            onChange={onChange}
            className="h-6 w-24 max-w-full px-1.5 text-right text-xs"
          />
        ) : (
          <span className="h-6 font-mono tabular-nums text-muted-foreground">
            {draft}
          </span>
        )}
      </div>
      <Slider
        {...range}
        aria-label={label}
        value={draft ?? sliderValue}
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

function Parameter({
  item,
  label,
  metadata,
  valueFormat,
  onChange,
  className = '',
}: {
  item: Property;
  label: string;
  metadata?: ReturnType<typeof parameterMetadata>;
  valueFormat?: Parameters<typeof formatParameterValue>[1];
  onChange: (value: Json) => void;
  className?: string;
}) {
  const format = (value: Json) => formatParameterValue(value, valueFormat);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const choices = valueFormat === 'json' ? undefined : metadata?.choices;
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
  if (
    (!valueFormat || valueFormat === 'boolean') &&
    typeof item.value === 'boolean'
  )
    return (
      <Switch
        aria-label={label}
        checked={item.value}
        onCheckedChange={onChange}
      />
    );
  const commit = () => {
    if (draft === null) return;
    try {
      const value = parseParameterDraft(draft, item.value, valueFormat);
      if (value !== undefined) onChange(value);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Invalid value.');
    } finally {
      setDraft(null);
    }
  };
  return (
    <div className="grid min-w-0 gap-1">
      <Input
        aria-label={label}
        aria-invalid={!!error}
        type={
          valueFormat === 'number' ||
          (!valueFormat && typeof item.value === 'number')
            ? 'number'
            : 'text'
        }
        step="any"
        size="sm"
        value={draft ?? format(item.value)}
        className={`border-transparent bg-muted/50 font-mono shadow-none ${className}`}
        onChange={(event) => setDraft(event.target.value)}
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
              {nodeLabel(scope, node.type)}
            </span>
          </div>
          {[...sections].map(([section, fields]) => (
            <fieldset key={section} className="min-w-0 space-y-3">
              <legend className="mb-2 flex w-full items-center gap-2 text-2xs font-semibold uppercase tracking-wide text-muted-foreground after:h-px after:flex-1 after:bg-border">
                {section}
              </legend>
              {fields.map(({ item, wire, format }) => {
                const metadata = parameterMetadata(node.type, item.name);
                const label = metadata?.label ?? item.name;
                const range =
                  (!format || format === 'number') &&
                  !wire &&
                  metadata?.range &&
                  typeof item.value === 'number'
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
                            item={{ ...item, value: item.value }}
                            onChange={change}
                          />
                        ) : (
                          <Parameter
                            key={JSON.stringify([
                              leader.id,
                              leader.context.scope,
                              node.name,
                              item.name,
                              item.value,
                              format,
                            ])}
                            item={item}
                            label={label}
                            metadata={metadata}
                            valueFormat={format}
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
