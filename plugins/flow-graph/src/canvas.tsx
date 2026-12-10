import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import type {
  PaneNode,
  PaneProps,
  WorkspaceStore,
} from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

import { graphCommands, isFlow } from './commands.ts';
import { nodeDefinition } from './definitions.ts';
import { InlineValue } from './inline-value.tsx';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  popoverSurfaceClass,
} from '@constructive-io/ui/popover';
import {
  boxHits,
  clampToViewport,
  copySteps,
  fitZoom,
  paletteMime,
  quickPaletteAnchor,
  toGraphPoint,
  zoomScroll,
  type GraphFragment,
  type Point,
} from './editing.ts';
import { NodePalette } from './palette.tsx';
import {
  EDITOR_KIND,
  cardWidth,
  executionSteps,
  inputName,
  inspectedInputs,
  nodeLabel,
  outputName,
  portRows,
  previewValue,
  scopeOf,
  stepCard,
  stepHeight,
  stepPorts,
  stepLayout,
  subnetCard,
  type FlowContext,
  type Port,
  type Step,
} from './model.ts';

const { width: defaultWidth, header, row, result: resultHeight } = stepCard;
const canvasPadding = 10;
const portColors = {
  number: 'bg-success-foreground',
  string: 'bg-info-foreground',
  boolean: 'bg-warning-foreground',
  json: 'bg-muted-foreground',
};
const bend = (from: Point, to: Point) => {
  const tangent = Math.max(0, (to.x - from.x) * 0.45);
  return `M ${from.x} ${from.y} C ${from.x + tangent} ${from.y}, ${to.x - tangent} ${to.y}, ${to.x} ${to.y}`;
};
const origin = { x: 0, y: 0 };
const clipboards = new WeakMap<WorkspaceStore, GraphFragment>();
const scrollPoint = (viewport: HTMLDivElement): Point => ({
  x: viewport.scrollLeft,
  y: viewport.scrollTop,
});
type DragLayout = {
  startPointer: Point;
  startScroll: Point;
  extent: { width: number; height: number };
  start: Point;
  cardHeight: number;
};
type CardDrag = DragLayout & {
  name: string;
  origin: Point;
  pointer: Point;
  position: Point;
};

export function canvasSize(
  steps: Iterable<Point & { height: number }>,
  width = defaultWidth,
  padding = canvasPadding
) {
  let boardWidth = width;
  let boardHeight = header;
  for (const { x, y, height } of steps) {
    boardWidth = Math.max(boardWidth, x + width + padding);
    boardHeight = Math.max(boardHeight, y + height + padding);
  }
  return { width: boardWidth, height: boardHeight };
}

export function dragFrame(
  drag: DragLayout,
  pointer: Point,
  scroll: Point,
  width: number,
  padding: number,
  zoom = 1
) {
  const position = {
    x: Math.max(
      0,
      drag.start.x +
        (pointer.x - drag.startPointer.x + scroll.x - drag.startScroll.x) / zoom
    ),
    y: Math.max(
      0,
      drag.start.y +
        (pointer.y - drag.startPointer.y + scroll.y - drag.startScroll.y) / zoom
    ),
  };
  const needed = canvasSize(
    [{ ...position, height: drag.cardHeight }],
    width,
    padding
  );
  return {
    pointer,
    position,
    extent: {
      width: Math.max(drag.extent.width, needed.width),
      height: Math.max(drag.extent.height, needed.height),
    },
  };
}

export function revealOffset(start: number, end: number, viewport: number) {
  const padding = 8;
  if (start < padding || end - start + 2 * padding > viewport)
    return start - padding;
  return Math.max(0, end + padding - viewport);
}

export function GraphCanvas({ pane, store }: PaneProps<FlowContext>) {
  const { leader, selection } = useFollowed(pane.id);
  if (!leader || !isFlow(leader)) return null;
  return <FlowCanvas flow={leader} selection={selection} store={store} />;
}

function FlowCanvas({
  flow,
  selection,
  store,
}: {
  flow: PaneNode<FlowContext>;
  selection: ReturnType<typeof useFollowed>['selection'];
  store: WorkspaceStore;
}) {
  const [notice, setNotice] = useState('');
  const [naming, setNaming] = useState<'wrap' | 'type' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [wireFrom, setWireFrom] = useState<{
    port: Port;
    process: string;
  } | null>(null);
  const [wireEnd, setWireEnd] = useState<Point | null>(null);
  const gesture = useRef<{ x: number; y: number; dragged: boolean } | null>(
    null
  );
  const suppressClick = useRef(false);
  const [pinnedBoard, setPinnedBoard] = useState<Point | null>(null);
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>(origin);
  const [quick, setQuick] = useState<{
    screen: ReturnType<typeof quickPaletteAnchor>;
    at: Point;
  } | null>(null);
  const [box, setBox] = useState<{ from: Point; to: Point } | null>(null);
  const cursor = useRef<Point | null>(null);
  const leaveCanvas = useRef(false);
  const zoomAnchor = useRef<{ screen: Point; at: Point } | null>(null);
  const space = useRef(false);
  const background = useRef<
    | { mode: 'pan'; start: Point; pan: Point }
    | { mode: 'box'; start: Point; from: Point; extend: boolean }
    | null
  >(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLDivElement>(null);
  const reveal = useRef<{ id: string; name: string } | null>(null);
  const scope = scopeOf(flow.context.graph, flow.context.scope);
  const active = scope.nodes.find((step) => step.name === selection[0]);
  const flowId = flow.id;
  const process = JSON.stringify([flowId, flow.context.scope]);
  useLayoutEffect(() => {
    setPinnedBoard(null);
    setDrag(null);
    setZoom(1);
    setPan(origin);
    setQuick(null);
    setBox(null);
    background.current = null;
    zoomAnchor.current = null;
    cursor.current = null;
    leaveCanvas.current = false;
    viewportRef.current?.scrollTo(0, 0);
  }, [process]);
  const graphPoint = (client: Point) => {
    const rect = boardRef.current!.getBoundingClientRect();
    return toGraphPoint(client, { x: rect.left, y: rect.top }, zoom);
  };
  const zoomAt = (value: number, screen: Point) => {
    const next = Math.max(0.2, Math.min(2.5, value));
    if (next === zoom || drag || background.current || gesture.current) return;
    zoomAnchor.current = { screen, at: graphPoint(screen) };
    setPinnedBoard(null);
    setPan(origin);
    setZoom(next);
  };
  useLayoutEffect(() => {
    const anchor = zoomAnchor.current;
    const viewport = viewportRef.current;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!anchor || !viewport || !rect) return;
    zoomAnchor.current = null;
    const target = zoomScroll(
      anchor,
      { x: rect.left, y: rect.top },
      scrollPoint(viewport),
      zoom
    );
    viewport.scrollTo(target.x, target.y);
    const actual = scrollPoint(viewport);
    setPan({ x: actual.x - target.x, y: actual.y - target.y });
  }, [zoom]);
  const wheelZoom = useEffectEvent((event: WheelEvent) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    zoomAt(zoom * Math.exp(-event.deltaY * 0.008), {
      x: event.clientX,
      y: event.clientY,
    });
  });
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handle = (event: WheelEvent) => wheelZoom(event);
    viewport.addEventListener('wheel', handle, { passive: false });
    return () => viewport.removeEventListener('wheel', handle);
  }, [flowId]);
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
  const { id, context } = flow;
  const { graph, scope: path } = context;
  const runSteps = executionSteps(context.runs, path);
  const layout = stepLayout(scope);
  const width = cardWidth(scope);
  const steps = new Map(
    scope.nodes.map((node, index) => {
      const { x, y, ports } = layout[index]!;
      const point = node.name === drag?.name ? drag.position : { x, y };
      const result = previewValue(context.runs, path, node.name);
      return [
        node.name,
        {
          ...point,
          ports,
          result,
          height: stepHeight(ports, result !== undefined),
        },
      ];
    })
  );
  const anchor = (port: Port, output: boolean) => {
    const step = steps.get(port.node);
    if (!step) return;
    const index = (output ? step.ports.outputs : step.ports.inputs).findIndex(
      ({ name }) => name === port.port
    );
    if (index < 0) return;
    return {
      x: step.x + (output ? width : 0),
      y:
        step.y +
        (output && index === 0
          ? header / 2
          : header + row * (index + (output ? -0.5 : 0.5))),
    };
  };
  const source =
    wireFrom?.process === process && anchor(wireFrom.port, true)
      ? wireFrom.port
      : null;
  const wireStart = source && anchor(source, true);
  const centered = scope.compact && scope.nodes.length > 0;
  const padding = scope.compact ? subnetCard.inset : canvasPadding;
  const boardOrigin = drag?.origin ?? (centered ? pinnedBoard : null);
  const board = drag?.extent ?? canvasSize(steps.values(), width, padding);
  const compute = flow.kind === EDITOR_KIND;
  const fit = () => {
    const viewport = viewportRef.current!;
    const size = canvasSize(steps.values(), width, padding);
    zoomAnchor.current = null;
    viewport.scrollTo(0, 0);
    setPan(origin);
    setPinnedBoard(null);
    setZoom(
      fitZoom(
        size,
        { width: viewport.clientWidth, height: viewport.clientHeight },
        compute ? 0.75 : undefined
      )
    );
  };
  const fitOnOpen = useEffectEvent(fit);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!compute || !viewport) return;
    if (viewport.clientWidth && viewport.clientHeight) {
      fitOnOpen();
      return;
    }
    const observer = new ResizeObserver(() => {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      observer.disconnect();
      fitOnOpen();
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [compute, flowId]);
  const arrange = () => {
    store.run(graphCommands.arrange, { id, nodes: selectedNames });
    if (!selectedNames.length) {
      setPinnedBoard(null);
      setPan(origin);
      viewportRef.current?.scrollTo(0, 0);
    }
  };
  const act = (run: () => unknown) => {
    try {
      run();
      setNotice('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };
  const select = (name: string, extend = false) =>
    store.run('workspace.select', {
      id,
      items: extend
        ? selection.includes(name)
          ? selection.filter((item) => item !== name)
          : [...selection, name]
        : [name],
    });
  const selectedNames = selection.filter((name) => steps.has(name));
  const removeSelection = () => {
    store.run(graphCommands.removeMany, { id, nodes: selectedNames });
    store.run('workspace.select', { id, items: [] });
  };
  const paste = (fragment: GraphFragment) => {
    store.run(graphCommands.paste, { id, fragment });
    const name = store.getState().selection[id]?.[0];
    if (name) reveal.current = { id, name };
  };
  const insert = (type: string, label: string, at?: Point) => {
    const name = nextName(label);
    act(() => {
      store.run(graphCommands.add, { id, name, type, ...at });
      reveal.current = { id, name };
      select(name);
    });
  };
  const quickInsert = () => {
    const view = viewportRef.current!.getBoundingClientRect();
    const screen =
      cursor.current &&
      cursor.current.x >= view.left &&
      cursor.current.x < view.right &&
      cursor.current.y >= view.top &&
      cursor.current.y < view.bottom
        ? cursor.current
        : { x: view.left + view.width / 2, y: view.top + view.height / 2 };
    const cards = Array.from(
      boardRef.current!.querySelectorAll('[data-graph-card]'),
      (card) => card.getBoundingClientRect()
    );
    setQuick({
      screen: quickPaletteAnchor(screen, cards, window.innerWidth),
      at: graphPoint(screen),
    });
  };
  const keyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      (event.target as HTMLElement).closest(
        'input, textarea, select, [contenteditable]'
      )
    )
      return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    let action: (() => unknown) | undefined;
    if (mod && key === 'z')
      action = () =>
        store.run(event.shiftKey ? 'workspace.redo' : 'workspace.undo');
    else if (mod && key === 'y') action = () => store.run('workspace.redo');
    else if (mod && key === 'a')
      action = () =>
        store.run('workspace.select', { id, items: [...steps.keys()] });
    else if (mod && key === 'c' && selectedNames.length)
      action = () => {
        clipboards.set(store, copySteps(scope, selectedNames));
      };
    else if (mod && key === 'v' && clipboards.has(store))
      action = () => paste(clipboards.get(store)!);
    else if (mod && key === 'd' && selectedNames.length)
      action = () => paste(copySteps(scope, selectedNames));
    else if ((key === 'delete' || key === 'backspace') && selectedNames.length)
      action = removeSelection;
    else if (
      key === 'tab' &&
      !event.shiftKey &&
      !mod &&
      event.target === event.currentTarget
    ) {
      if (leaveCanvas.current) leaveCanvas.current = false;
      else action = quickInsert;
    } else if (key === ' ' && event.target === event.currentTarget)
      action = () => {
        space.current = true;
      };
    else if (key === 'f' && !mod) action = fit;
    else if (!mod && ['+', '=', '-'].includes(key))
      action = () => {
        const rect = viewportRef.current!.getBoundingClientRect();
        zoomAt(zoom * (key === '-' ? 1 / 1.2 : 1.2), {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
      };
    else if (key === 'l' && !mod) action = arrange;
    else if (key === 'escape')
      action = () => {
        cancelWire();
        store.run('workspace.select', { id, items: [] });
      };
    else if (key === 'u' && path.length && !mod)
      action = () =>
        store.run(graphCommands.scope, { id, depth: path.length - 1 });
    else if (
      key === 'enter' &&
      active?.nodes &&
      event.target === event.currentTarget
    )
      action = () => store.run(graphCommands.scope, { id, group: active.name });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    act(action);
  };
  const onBackgroundDown = (event: PointerEvent<HTMLDivElement>) => {
    if (
      !event.currentTarget.contains(event.target as Node) ||
      !event.isPrimary ||
      drag ||
      gesture.current
    )
      return;
    const screen = { x: event.clientX, y: event.clientY };
    const panning =
      event.button === 1 ||
      (event.button === 0 &&
        (space.current ||
          event.altKey ||
          (event.pointerType === 'touch' &&
            !(event.target as HTMLElement).closest('[data-graph-card]'))));
    if (
      !panning &&
      (event.button !== 0 ||
        (event.target as HTMLElement).closest('[data-graph-card]'))
    )
      return;
    background.current = panning
      ? { mode: 'pan', start: screen, pan }
      : {
          mode: 'box',
          start: screen,
          from: graphPoint(screen),
          extend: event.shiftKey,
        };
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onBackgroundMove = (event: PointerEvent<HTMLDivElement>) => {
    const screen = { x: event.clientX, y: event.clientY };
    cursor.current = screen;
    const current = background.current;
    if (!current) return;
    if (current.mode === 'pan') {
      setPan({
        x: current.pan.x + screen.x - current.start.x,
        y: current.pan.y + screen.y - current.start.y,
      });
    } else if (
      Math.hypot(screen.x - current.start.x, screen.y - current.start.y) > 3
    ) {
      const view = event.currentTarget.getBoundingClientRect();
      setBox({
        from: current.start,
        to: clampToViewport(screen, view),
      });
    }
  };
  const onBackgroundUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = background.current;
    background.current = null;
    setBox(null);
    if (current?.mode !== 'box') return;
    const screen = { x: event.clientX, y: event.clientY };
    const end = clampToViewport(
      screen,
      event.currentTarget.getBoundingClientRect()
    );
    const items =
      Math.hypot(screen.x - current.start.x, screen.y - current.start.y) > 3
        ? boxHits(steps, current.from, graphPoint(end), width)
        : [];
    act(() =>
      store.run('workspace.select', {
        id,
        items: current.extend
          ? [...new Set([...selectedNames, ...items])]
          : items,
      })
    );
  };
  const nextName = (label: string) => {
    let name = label;
    for (let count = 2; scope.nodes.some((node) => node.name === name); count++)
      name = `${label} ${count}`;
    return name;
  };
  const frame = (drag: CardDrag, pointer: Point, scroll: Point) =>
    dragFrame(drag, pointer, scroll, width, padding, zoom);
  const finish = (event: PointerEvent, node: Step) => {
    if (drag?.name !== node.name) return;
    const { position } = frame(
      drag,
      { x: event.clientX, y: event.clientY },
      scrollPoint(viewportRef.current!)
    );
    if (
      Math.abs(position.x - drag.start.x) +
        Math.abs(position.y - drag.start.y) >
      3 / zoom
    )
      act(() => {
        store.run(graphCommands.move, {
          id,
          node: node.name,
          ...position,
        });
        if (centered) setPinnedBoard(drag.origin);
      });
    setDrag(null);
  };
  const cancelWire = () => {
    gesture.current = null;
    setWireFrom(null);
    setWireEnd(null);
  };
  const connect = (from: Port, to: Port) => {
    cancelWire();
    act(() =>
      store.run(graphCommands.connect, {
        id,
        from: from.node,
        output: from.port,
        to: to.node,
        input: to.port,
      })
    );
  };
  const outputHandle = (
    node: Step,
    port: ReturnType<typeof stepPorts>['outputs'][number]
  ) => {
    const selected = source?.node === node.name && source.port === port.name;
    const output = { node: node.name, port: port.name };
    return (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="absolute top-1/2 left-full z-10 size-5 -translate-1/2 touch-none rounded-full p-0 hover:bg-transparent"
        aria-label={`Wire from ${node.name}.${port.name} (${port.type})`}
        aria-pressed={selected}
        title={`${port.name} · ${port.type}`}
        onPointerDown={(event) => {
          if (
            event.button !== 0 ||
            !event.isPrimary ||
            space.current ||
            event.altKey
          )
            return;
          suppressClick.current = false;
          gesture.current = {
            x: event.clientX,
            y: event.clientY,
            dragged: false,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = gesture.current;
          const board = boardRef.current;
          if (
            !start ||
            !board ||
            !event.currentTarget.hasPointerCapture(event.pointerId)
          )
            return;
          if (
            !start.dragged &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5
          )
            return;
          start.dragged = true;
          setWireFrom({ port: output, process });
          setWireEnd(graphPoint({ x: event.clientX, y: event.clientY }));
        }}
        onPointerUp={(event) => {
          if (!gesture.current?.dragged) {
            gesture.current = null;
            return;
          }
          gesture.current = null;
          suppressClick.current = true;
          const target = document
            .elementFromPoint(event.clientX, event.clientY)
            ?.closest<HTMLElement>('[data-flow-input]');
          const input = target?.dataset.flowInput;
          const to = target?.dataset.flowNode;
          if (
            target &&
            input !== undefined &&
            to !== undefined &&
            boardRef.current?.contains(target)
          )
            connect(output, { node: to, port: input });
          else cancelWire();
        }}
        onPointerCancel={() => {
          gesture.current = null;
          cancelWire();
        }}
        onClick={(event) => {
          if (event.detail && suppressClick.current) return;
          if (selected) cancelWire();
          else setWireFrom({ port: output, process });
        }}
      >
        <span
          className={`size-2.5 rounded-full ring-2 ring-card ${portColors[port.type]} ${selected ? 'outline-2 outline-offset-2 outline-ring' : ''}`}
        />
      </Button>
    );
  };

  return (
    <section
      className={`flex min-w-0 flex-1 flex-col overflow-hidden bg-card ${compute ? 'min-h-0' : 'min-h-40'}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && source) {
          event.stopPropagation();
          cancelWire();
        }
      }}
    >
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 ${compute ? 'py-1' : 'py-2'}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold">{graph.name}</span>
          <Badge variant="outline" className="shrink-0 font-mono text-2xs">
            {scope.nodes.length} steps
          </Badge>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-1.5">
          <NodePalette definitions={graph.definitions ?? []} onAdd={insert} />
          {quick && (
            <NodePalette
              definitions={graph.definitions ?? []}
              anchor={quick.screen}
              onClose={() => {
                setQuick(null);
                leaveCanvas.current = true;
                viewportRef.current?.focus({ preventScroll: true });
              }}
              onAdd={(type, label) => insert(type, label, quick.at)}
            />
          )}
          <Button
            size="xs"
            variant="ghost"
            aria-label="Fit graph to view"
            title="Fit to view (F) · Ctrl/⌘ + scroll to zoom"
            onClick={fit}
          >
            Fit{zoom !== 1 ? ` ${Math.round(zoom * 100)}%` : ''}
          </Button>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => act(() => store.run(graphCommands.run, { id }))}
          >
            ▶ Preview
          </Button>
        </div>
      </div>
      {path.length > 0 && (
        <nav
          aria-label="Subnet path"
          className="flex flex-wrap items-center gap-0.5 px-2 py-1 text-xs text-muted-foreground"
        >
          {[graph.name, ...path].map((name, depth) =>
            depth === path.length ? (
              <span
                key={depth}
                className="px-1 font-medium text-foreground"
                aria-current="location"
              >
                {name}
              </span>
            ) : (
              <span key={depth} className="flex items-center">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    act(() => {
                      cancelWire();
                      setNaming(null);
                      store.run(graphCommands.scope, { id, depth });
                    })
                  }
                >
                  {name}
                </Button>
                <span aria-hidden="true">/</span>
              </span>
            )
          )}
        </nav>
      )}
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
        tabIndex={0}
        role="region"
        aria-label="Graph canvas"
        title="Drag to box-select · Space or middle-button drag to pan · Tab to add a step"
        className={`min-h-0 flex-1 touch-none overflow-auto bg-muted/55 [background-image:radial-gradient(circle,var(--border)_1px,transparent_1px)] [background-size:16px_16px] focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring ${centered ? 'flex flex-col' : ''} ${scope.compact ? '' : '[scrollbar-gutter:stable] [scrollbar-width:thin]'}`}
        style={{ overflowAnchor: 'none' }}
        onKeyDown={keyboard}
        onKeyUp={(event) => {
          if (event.key === ' ') space.current = false;
        }}
        onBlur={() => {
          space.current = false;
        }}
        onPointerDown={onBackgroundDown}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(paletteMime)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(event) => {
          const type = event.dataTransfer.getData(paletteMime);
          const definition = nodeDefinition(type, graph.definitions);
          if (!definition) return;
          event.preventDefault();
          insert(
            type,
            definition.label ?? definition.name,
            graphPoint({ x: event.clientX, y: event.clientY })
          );
        }}
        onPointerMove={onBackgroundMove}
        onPointerUp={onBackgroundUp}
        onPointerCancel={() => {
          background.current = null;
          setBox(null);
        }}
        onScroll={(event) => {
          if (!drag) return;
          const scroll = scrollPoint(event.currentTarget);
          setDrag(
            (current) =>
              current && {
                ...current,
                ...frame(current, current.pointer, scroll),
              }
          );
        }}
      >
        <div
          className={`relative mx-auto ${centered ? 'my-auto shrink-0' : 'min-h-full'}`}
          style={{
            width: board.width * zoom,
            height: board.height * zoom,
            translate: `${pan.x}px ${pan.y}px`,
            overflow: 'clip',
            overflowClipMargin: '10px',
            ...(boardOrigin && {
              marginLeft: boardOrigin.x,
              marginTop: boardOrigin.y,
              marginBottom: 0,
            }),
          }}
        >
          <div
            ref={boardRef}
            className="absolute inset-0 origin-top-left"
            style={{ ...board, transform: `scale(${zoom})` }}
          >
            <svg
              aria-hidden="true"
              width={board.width}
              height={board.height}
              className="pointer-events-none absolute inset-0 text-muted-foreground"
            >
              {scope.edges.map(({ src, dst }, index) => {
                const a = anchor(src, true);
                const b = anchor(dst, false);
                if (!a || !b) return null;
                return (
                  <path
                    key={index}
                    d={bend(a, b)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                );
              })}
              {wireStart && wireEnd && (
                <path
                  d={bend(wireStart, wireEnd)}
                  className="text-info-foreground"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
              )}
            </svg>
            {scope.nodes.length === 0 && (
              <div className="absolute left-7 top-7 text-sm text-muted-foreground">
                Add a step to begin this graph.
              </div>
            )}
            {scope.nodes.map((node) => {
              const at = steps.get(node.name)!;
              const selected = selection.includes(node.name);
              const { ports, result } = at;
              const parameters = inspectedInputs(scope, node);
              const updateValue = (
                parameter: string,
                value: Parameters<typeof InlineValue>[0]['value']
              ) =>
                store.run(graphCommands.set, {
                  id,
                  node: node.name,
                  parameter,
                  value,
                });
              const extra = parameters.filter(
                ({ item, wire }) =>
                  !wire && !ports.inputs.some(({ name }) => name === item.name)
              );
              const execution = runSteps.get(node.name);
              const boundary =
                inputName(node) !== undefined || outputName(node) !== undefined;
              const title =
                node.meta?.promotion === true
                  ? `In · ${inputName(node)}`
                  : node.name;
              const boundaryName = boundary
                ? title.replace(/^(In|Out) · /, '')
                : title;
              return (
                <div
                  key={node.name}
                  data-graph-card=""
                  ref={active?.name === node.name ? selectedRef : undefined}
                  className={`absolute rounded-lg bg-card shadow-sm ring-1 ${selected ? 'z-1 ring-info-foreground' : 'ring-border'}`}
                  style={{ left: at.x, top: at.y, width }}
                >
                  <div
                    className={`relative flex items-center rounded-t-lg border-b border-dashed border-border bg-muted ${execution ? `before:pointer-events-none before:absolute before:inset-x-1.5 before:top-0 before:z-1 before:h-0.5 before:rounded-full ${execution.error || execution.status === 'failed' ? 'before:bg-destructive' : execution.status === 'completed' ? 'before:bg-success-foreground' : execution.status === 'running' ? 'before:bg-info-foreground' : 'before:bg-warning-foreground'}` : ''}`}
                    style={{ height: header }}
                    title={
                      execution &&
                      (execution.error
                        ? `Compute: ${execution.status} — ${execution.error}`
                        : `Compute: ${execution.status}`)
                    }
                  >
                    <Button
                      type="button"
                      aria-pressed={selected}
                      aria-label={`Select ${node.name}`}
                      aria-description={
                        execution ? `Compute: ${execution.status}` : undefined
                      }
                      variant="ghost"
                      className={`h-full w-full min-w-0 flex-1 cursor-grab touch-none select-none rounded-t-lg rounded-b-none px-1.5 text-left active:cursor-grabbing ${boundary || scope.compact || node.type.startsWith('asset:') ? 'flex-col items-start justify-center gap-0' : 'justify-between gap-0.5'}`}
                      onClick={(event) => {
                        if (event.detail)
                          viewportRef.current?.focus({ preventScroll: true });
                        select(node.name, event.shiftKey);
                      }}
                      onDoubleClick={() =>
                        node.nodes &&
                        act(() => {
                          cancelWire();
                          store.run(graphCommands.scope, {
                            id,
                            group: node.name,
                          });
                        })
                      }
                      onPointerDown={(event) => {
                        if (event.button !== 0 || space.current || event.altKey)
                          return;
                        const viewport = viewportRef.current!;
                        const boardRect =
                          boardRef.current!.getBoundingClientRect();
                        const view = viewport.getBoundingClientRect();
                        const scroll = scrollPoint(viewport);
                        const origin = {
                          x: boardRect.left - view.left + scroll.x - pan.x,
                          y: boardRect.top - view.top + scroll.y - pan.y,
                        };
                        const start = { x: at.x, y: at.y };
                        const pointer = { x: event.clientX, y: event.clientY };
                        event.currentTarget.setPointerCapture(event.pointerId);
                        setDrag({
                          name: node.name,
                          pointer,
                          startPointer: pointer,
                          startScroll: scroll,
                          origin,
                          extent: {
                            width: Math.max(
                              board.width,
                              (viewport.clientWidth - origin.x) / zoom
                            ),
                            height: Math.max(
                              board.height,
                              (viewport.clientHeight - origin.y) / zoom
                            ),
                          },
                          start,
                          cardHeight: at.height,
                          position: start,
                        });
                      }}
                      onPointerMove={(event) => {
                        if (drag?.name !== node.name) return;
                        const pointer = { x: event.clientX, y: event.clientY };
                        const scroll = scrollPoint(viewportRef.current!);
                        setDrag(
                          (current) =>
                            current && {
                              ...current,
                              ...frame(current, pointer, scroll),
                            }
                        );
                      }}
                      onPointerUp={(event) => finish(event, node)}
                      onPointerCancel={() => setDrag(null)}
                    >
                      <span
                        className="max-w-full truncate text-xs leading-none font-semibold"
                        title={node.name}
                      >
                        {boundaryName}
                      </span>
                      {boundary ? (
                        <span className="text-2xs leading-none font-normal text-muted-foreground">
                          {inputName(node) !== undefined ? 'In' : 'Out'}
                        </span>
                      ) : (
                        <span
                          className={`shrink-0 truncate text-2xs leading-none font-normal text-muted-foreground ${scope.compact || node.type.startsWith('asset:') ? 'max-w-full' : 'max-w-[48%]'}`}
                          title={node.type}
                        >
                          {node.nodes ||
                          nodeDefinition(node.type, graph.definitions)?.graph
                            ? 'Subnet'
                            : nodeLabel(scope, node.type)}
                        </span>
                      )}
                    </Button>
                    {extra.length > 0 && selected && (
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button
                              size="xs"
                              variant="ghost"
                              aria-label={`Edit ${node.name} parameters`}
                              className="absolute right-2 top-0 h-4 px-1 text-2xs"
                            />
                          }
                        >
                          ···
                        </PopoverTrigger>
                        <PopoverContent
                          className={`${popoverSurfaceClass} w-40 gap-1 p-2`}
                          align="end"
                        >
                          {extra.map(({ item, format }) => (
                            <label
                              key={item.name}
                              className="flex min-w-0 justify-between gap-1 text-xs"
                            >
                              <span className="truncate" title={item.name}>
                                {item.name}
                              </span>
                              <InlineValue
                                key={format}
                                label={`${node.name}: ${item.name}`}
                                value={item.value}
                                format={format}
                                onChange={(value) =>
                                  updateValue(item.name, value)
                                }
                              />
                            </label>
                          ))}
                        </PopoverContent>
                      </Popover>
                    )}
                    {ports.outputs[0] && outputHandle(node, ports.outputs[0])}
                  </div>
                  {Array.from({ length: portRows(ports) }, (_, index) => {
                    const input = ports.inputs[index];
                    const parameter =
                      input &&
                      parameters.find(({ item }) => item.name === input.name);
                    const output = ports.outputs[index + 1];
                    return (
                      <div
                        key={index}
                        className="relative flex items-center justify-between gap-1 px-2 text-2xs text-muted-foreground"
                        style={{ height: row }}
                      >
                        {input && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="absolute top-1/2 left-0 z-10 size-5 -translate-1/2 rounded-full p-0 hover:bg-transparent"
                              aria-label={`Input ${node.name}.${input.name} (${input.type})`}
                              title={`${input.name} · ${input.type}`}
                              data-flow-input={input.name}
                              data-flow-node={node.name}
                              onClick={() =>
                                source
                                  ? connect(source, {
                                      node: node.name,
                                      port: input.name,
                                    })
                                  : select(node.name)
                              }
                            >
                              <span
                                className={`size-2.5 rounded-full ring-2 ring-card ${portColors[input.type]} ${source && source.node !== node.name ? 'outline-1 outline-offset-2 outline-ring/50' : ''}`}
                              />
                            </Button>
                            <span className="truncate" title={input.name}>
                              {input.name}
                            </span>
                            {parameter && !parameter.wire && (
                              <InlineValue
                                key={parameter.format}
                                label={`${node.name}: ${input.name}`}
                                value={parameter.item.value}
                                format={parameter.format}
                                onChange={(value) =>
                                  updateValue(input.name, value)
                                }
                              />
                            )}
                          </>
                        )}
                        {output && (
                          <>
                            <span
                              className="ml-auto truncate"
                              title={output.name}
                            >
                              {output.name}
                            </span>
                            {outputHandle(node, output)}
                          </>
                        )}
                      </div>
                    );
                  })}
                  {result !== undefined && (
                    <div
                      className="flex items-center rounded-b-lg bg-info/10 px-2 font-mono text-2xs text-info-foreground"
                      style={{ height: resultHeight }}
                    >
                      <span className="truncate" title={JSON.stringify(result)}>
                        {JSON.stringify(result)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {box && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-20 border border-info-foreground bg-info/30"
            style={{
              left: Math.min(box.from.x, box.to.x),
              top: Math.min(box.from.y, box.to.y),
              width: Math.abs(box.to.x - box.from.x),
              height: Math.abs(box.to.y - box.from.y),
            }}
          />
        )}
      </div>
      <div
        className={`flex min-h-9 shrink-0 flex-wrap items-center border-t border-border py-1 ${compute ? 'gap-1 px-2 [&>button]:px-1.5' : 'gap-1.5 px-3'}`}
      >
        {naming && (
          <form
            className="flex w-full flex-wrap items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              act(() => {
                const name = draftName.trim();
                if (naming === 'wrap')
                  store.run(graphCommands.wrap, { id, name });
                else if (active?.nodes)
                  store.run(graphCommands.makeType, {
                    id,
                    node: active.name,
                    name,
                  });
                setNaming(null);
              });
            }}
          >
            <Input
              aria-label={naming === 'wrap' ? 'Subnet name' : 'Type name'}
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              size="sm"
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="xs" variant="secondary">
              {naming === 'wrap' ? 'Wrap' : 'Save type'}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setNaming(null)}
            >
              Cancel
            </Button>
          </form>
        )}
        {active && (
          <>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setDraftName(nextName('Subnet'));
                setNaming('wrap');
              }}
            >
              Wrap{selection.length > 1 ? ` ${selection.length} steps` : ''}
            </Button>
            {active.nodes && (
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  act(() => {
                    cancelWire();
                    store.run(graphCommands.scope, { id, group: active.name });
                  })
                }
              >
                Open subnet
              </Button>
            )}
            {active.nodes && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setDraftName(
                    active.name
                      .replace(/[^a-zA-Z0-9_]+/g, '_')
                      .replace(/^[^a-zA-Z]+/, '') || 'Subnet'
                  );
                  setNaming('type');
                }}
              >
                Make type
              </Button>
            )}
            {!active.nodes &&
              nodeDefinition(active.type, graph.definitions)?.graph && (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    act(() =>
                      store.run(graphCommands.inline, { id, node: active.name })
                    )
                  }
                >
                  Inline subnet
                </Button>
              )}
            {path.length > 0 && active.meta?.promotion === true && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() =>
                  act(() =>
                    store.run(graphCommands.demote, { id, node: active.name })
                  )
                }
              >
                Demote parameter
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
              variant="ghost"
              className={
                compute
                  ? 'text-muted-foreground'
                  : 'ml-auto text-muted-foreground'
              }
              onClick={() => act(() => removeSelection())}
            >
              Remove
            </Button>
          </>
        )}
        {source && (
          <Button size="xs" variant="ghost" onClick={cancelWire}>
            Cancel wire
          </Button>
        )}
        {!active && !source && (
          <span className="text-xs text-muted-foreground">
            Select a step to inspect its parameters.
          </span>
        )}
        {scope.nodes.length > 1 && (
          <Button
            size="xs"
            variant="ghost"
            title="Auto-layout from inputs to outputs (L)"
            aria-label={
              selectedNames.length ? 'Layout selection' : 'Auto-layout'
            }
            onClick={() => act(arrange)}
          >
            {compute
              ? 'Layout'
              : selectedNames.length
                ? 'Layout selection'
                : 'Auto-layout'}
          </Button>
        )}
      </div>
    </section>
  );
}

export default function Canvas(props: PaneProps<FlowContext>) {
  return <GraphCanvas key={props.pane.id} {...props} />;
}
