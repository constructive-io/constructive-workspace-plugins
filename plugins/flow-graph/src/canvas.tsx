import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

import { graphCommands, isFlow } from './commands.ts';
import {
  GROUP,
  localTypes,
  previewValue,
  scopeOf,
  stepCard,
  stepPosition,
  typeInfo,
  type FlowContext,
  type Step,
} from './model.ts';

const { width, height } = stepCard;
const catalog = [
  ...Object.entries(localTypes).map(([value, { label }]) => ({ value, label })),
  { value: GROUP, label: 'Group' },
];

export function revealOffset(start: number, end: number, viewport: number) {
  const padding = 8;
  if (start < padding || end - start + 2 * padding > viewport)
    return start - padding;
  return Math.max(0, end + padding - viewport);
}

export function GraphCanvas({ pane, store }: PaneProps<FlowContext>) {
  const { leader, selection } = useFollowed(pane.id);
  const [notice, setNotice] = useState('');
  const [wireFrom, setWireFrom] = useState<string | null>(null);
  const [drag, setDrag] = useState<null | {
    name: string;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
  }>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const reveal = useRef<{ id: string; name: string } | null>(null);
  const flow = leader && isFlow(leader) ? leader : null;
  const scope = flow ? scopeOf(flow.context.graph, flow.context.scope) : null;
  const active = scope?.nodes.find((step) => step.name === selection[0]);
  const flowId = flow?.id;
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const selected = selectedRef.current;
    const pending = reveal.current;
    if (
      !viewport ||
      !selected ||
      !pending ||
      pending.id !== flowId ||
      pending.name !== active?.name
    )
      return;
    reveal.current = null;
    const view = viewport.getBoundingClientRect();
    const card = selected.getBoundingClientRect();
    const x = view.left + viewport.clientLeft;
    const y = view.top + viewport.clientTop;
    viewport.scrollBy(
      revealOffset(card.left - x, card.right - x, viewport.clientWidth),
      revealOffset(card.top - y, card.bottom - y, viewport.clientHeight)
    );
  }, [active, flowId]);
  if (!flow || !scope) return null;
  const { id, context } = flow;
  const { graph, scope: path } = context;
  const source = scope.nodes.find((step) => step.name === wireFrom);
  const points = new Map(
    scope.nodes.map((node, index) => {
      const { x, y } = stepPosition(node, index);
      return [
        node.name,
        node.name === drag?.name
          ? { x: Math.max(0, x + drag.dx), y: Math.max(0, y + drag.dy) }
          : { x, y },
      ];
    })
  );
  const boardWidth = Math.max(
    530,
    ...[...points.values()].map(({ x }) => x + width + 25)
  );
  const boardHeight = Math.max(
    235,
    ...[...points.values()].map(({ y }) => y + height + 25)
  );
  const act = (run: () => unknown) => {
    try {
      run();
      setNotice('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };
  const select = (name: string) =>
    store.run('workspace.select', { id, items: [name] });
  const finish = (event: PointerEvent, node: Step) => {
    if (drag?.name !== node.name) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const { x, y } = stepPosition(node, scope.nodes.indexOf(node));
    if (Math.abs(dx) + Math.abs(dy) > 3)
      act(() =>
        store.run(graphCommands.move, {
          id,
          node: node.name,
          x: x + dx,
          y: y + dy,
        })
      );
    setDrag(null);
  };
  const inputs = active
    ? [
        ...new Set<string>([
          ...(typeInfo(active.type)?.inputs ?? []),
          ...(active.props ?? []).map(({ name }) => name),
          ...scope.edges
            .filter(({ dst }) => dst.node === active.name)
            .map(({ dst }) => dst.port),
        ]),
      ]
    : [];

  return (
    <section className="flex min-h-40 min-w-0 flex-1 flex-col overflow-hidden bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold">{graph.name}</span>
          <Badge variant="outline" className="shrink-0 font-mono text-2xs">
            {scope.nodes.length} steps
          </Badge>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
          {path.length > 0 && (
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                act(() => {
                  setWireFrom(null);
                  store.run(graphCommands.scope, { id });
                })
              }
            >
              ← {path.at(-1)}
            </Button>
          )}
          <Select
            items={catalog}
            value={null}
            onValueChange={(type) => {
              if (!type) return;
              const label =
                catalog.find((item) => item.value === type)?.label ?? type;
              let name = label;
              for (
                let count = 2;
                scope.nodes.some((node) => node.name === name);
                count++
              )
                name = `${label} ${count}`;
              act(() => {
                store.run(graphCommands.add, { id, name, type });
                reveal.current = { id, name };
                select(name);
              });
            }}
          >
            <SelectTrigger
              aria-label="Add a step"
              size="sm"
              className="h-7 w-auto min-w-0 text-xs"
            >
              <SelectValue placeholder="+ Add step" />
            </SelectTrigger>
            <SelectPopup>
              {catalog.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => act(() => store.run(graphCommands.run, { id }))}
          >
            ▶ Preview
          </Button>
        </div>
      </div>
      {notice && (
        <p
          role="alert"
          className="border-b border-border px-3 py-1.5 text-xs text-destructive"
        >
          {notice}
        </p>
      )}
      <div
        ref={viewportRef}
        className="min-h-0 flex-1 overflow-auto bg-muted/55 [background-image:radial-gradient(circle,var(--border)_1px,transparent_1px)] [background-size:16px_16px]"
      >
        <div
          className="relative mx-auto"
          style={{ width: boardWidth, height: boardHeight }}
        >
          <svg
            aria-hidden="true"
            width={boardWidth}
            height={boardHeight}
            className="pointer-events-none absolute inset-0 text-info-foreground"
          >
            {scope.edges.map(({ src, dst }, index) => {
              const a = points.get(src.node);
              const b = points.get(dst.node);
              if (!a || !b) return null;
              const x = a.x + width;
              const y = a.y + height / 2;
              const toY =
                b.y +
                height / 2 +
                (dst.port === 'b' ? 9 : dst.port === 'a' ? -9 : 0);
              const tangent = Math.max(24, Math.abs(b.x - x) * 0.45);
              return (
                <g key={index} opacity=".72">
                  <path
                    d={`M ${x} ${y} C ${x + tangent} ${y}, ${b.x - tangent} ${toY}, ${b.x} ${toY}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                  />
                  <circle cx={b.x} cy={toY} r="3" fill="currentColor" />
                </g>
              );
            })}
          </svg>
          {scope.nodes.length === 0 && (
            <div className="absolute left-7 top-7 text-sm text-muted-foreground">
              Add a step to begin this graph.
            </div>
          )}
          {scope.nodes.map((node) => {
            const at = points.get(node.name)!;
            const selected = active?.name === node.name;
            const result = previewValue(context.runs, path, node.name);
            return (
              <Card
                key={node.name}
                className={`absolute gap-0 overflow-hidden rounded-lg border bg-card p-0 shadow-sm ${selected ? 'border-info-foreground ring-2 ring-info/20' : 'border-border'}`}
                style={{ left: at.x, top: at.y, width, height }}
              >
                <Button
                  ref={selected ? selectedRef : undefined}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`Select ${node.name}`}
                  variant="ghost"
                  className="h-full w-full touch-none select-none flex-col items-start justify-center gap-1 rounded-none px-2.5 text-left"
                  onClick={() => select(node.name)}
                  onDoubleClick={() =>
                    node.nodes &&
                    act(() => {
                      setWireFrom(null);
                      store.run(graphCommands.scope, { id, group: node.name });
                    })
                  }
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDrag({
                      name: node.name,
                      startX: event.clientX,
                      startY: event.clientY,
                      dx: 0,
                      dy: 0,
                    });
                  }}
                  onPointerMove={(event) => {
                    if (drag?.name === node.name)
                      setDrag({
                        ...drag,
                        dx: event.clientX - drag.startX,
                        dy: event.clientY - drag.startY,
                      });
                  }}
                  onPointerUp={(event) => finish(event, node)}
                  onPointerCancel={() => setDrag(null)}
                >
                  <span className="w-full truncate text-xs font-semibold">
                    {node.name}
                  </span>
                  <span className="w-full truncate font-mono text-2xs text-muted-foreground">
                    {node.nodes ? 'group' : node.type}
                  </span>
                  {result !== undefined && (
                    <span className="w-full truncate font-mono text-2xs text-info-foreground">
                      {JSON.stringify(result)}
                    </span>
                  )}
                </Button>
              </Card>
            );
          })}
        </div>
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 border-t border-border px-3 py-1">
        {active && (
          <>
            {active.nodes && (
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  act(() => {
                    setWireFrom(null);
                    store.run(graphCommands.scope, { id, group: active.name });
                  })
                }
              >
                Open group
              </Button>
            )}
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                act(() =>
                  store.run(graphCommands.run, { id, node: active.name })
                )
              }
            >
              Preview step
            </Button>
            <Button
              size="xs"
              variant={source?.name === active.name ? 'secondary' : 'outline'}
              onClick={() =>
                setWireFrom(source?.name === active.name ? null : active.name)
              }
            >
              {source?.name === active.name ? 'Cancel wire' : 'Wire from step'}
            </Button>
            {source && source !== active && inputs.length > 0 && (
              <Select
                value={null}
                onValueChange={(input) => {
                  if (!input) return;
                  act(() => {
                    const output =
                      typeInfo(source.type)?.output ??
                      scope.edges.find(({ src }) => src.node === source.name)
                        ?.src.port ??
                      'value';
                    store.run(graphCommands.connect, {
                      id,
                      from: source.name,
                      output,
                      to: active.name,
                      input,
                    });
                    setWireFrom(null);
                  });
                }}
              >
                <SelectTrigger
                  aria-label="Connect input"
                  size="sm"
                  className="h-7 w-auto text-xs"
                >
                  <SelectValue placeholder="Connect input…" />
                </SelectTrigger>
                <SelectPopup>
                  {inputs.map((input) => (
                    <SelectItem key={input} value={input}>
                      {input}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            )}
            <Button
              size="xs"
              variant="ghost"
              className="ml-auto text-muted-foreground"
              onClick={() =>
                act(() =>
                  store.run(graphCommands.remove, { id, node: active.name })
                )
              }
            >
              Remove
            </Button>
          </>
        )}
        {!active && (
          <span className="text-xs text-muted-foreground">
            Select a step to inspect its parameters.
          </span>
        )}
      </div>
    </section>
  );
}

export default function Canvas(props: PaneProps<FlowContext>) {
  return <GraphCanvas key={props.pane.id} {...props} />;
}
