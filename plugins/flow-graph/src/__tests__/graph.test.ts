import {
  createWorkspaceStore,
  leaderOf,
  openPane,
  runLine,
} from '@constructive-workspace/core';
import { describe, expect, it } from 'vitest';

import { canvasSize, dragFrame, revealOffset } from '../canvas.tsx';
import {
  boxHits,
  clampToViewport,
  copySteps,
  pasteSteps,
  quickPaletteAnchor,
  toGraphPoint,
  fitZoom,
  zoomScroll,
} from '../editing.ts';
import { pinOptions } from '../follow-bar.tsx';
import { hasInlineValueChanged } from '../inline-value.tsx';
import { wrapSubnet } from '../subnets.ts';
import graph, {
  cardWidth,
  evaluate,
  executionSteps,
  flowPane,
  graphCommands,
  inspectedInputs,
  formatParameterValue,
  parseParameterDraft,
  parseParameterValue as parseInlineValue,
  makeExample,
  prop,
  previewValue,
  scopeOf,
  stepCard,
  stepPorts,
  subnetCard,
  type Scope,
  stepLayout,
} from '../index.ts';

describe('flow graph processes', () => {
  it.each([
    ['number', undefined, 'number', '2.5', 2.5],
    ['number', 'string', 'number', '2.5', 2.5],
    ['any', 'number', 'json', '"text"', 'text'],
    [undefined, 'string', 'string', 'false', 'false'],
    [undefined, 'boolean', 'boolean', 'false', false],
    [undefined, undefined, 'json', '{"key":1}', { key: 1 }],
  ] as const)(
    'uses the definition (%s), then the child (%s), then any',
    (outerType, innerType, expectedType, draft, expected) => {
      const instance = { name: 'Instance', type: 'asset:Reusable' };
      const scope: Scope = {
        nodes: [instance],
        edges: [],
        definitions: [
          {
            context: 'js',
            category: 'asset',
            name: 'Reusable',
            inputs: [
              { name: 'parameter', ...(outerType && { type: outerType }) },
            ],
            graph: {
              name: 'Reusable',
              edges: [],
              nodes: [
                {
                  name: 'Input',
                  type: 'core:graphInput',
                  props: [
                    prop('portName', 'parameter'),
                    prop('default', 'old'),
                    ...(innerType ? [prop('dataType', innerType)] : []),
                  ],
                },
              ],
            },
          },
        ],
      };
      const field = inspectedInputs(scope, instance).find(
        ({ item }) => item.name === 'parameter'
      )!;
      expect(field.format).toBe(expectedType);
      expect(stepPorts(scope, instance).inputs).toEqual([
        { name: 'parameter', type: expectedType },
      ]);
      expect(
        parseParameterDraft(draft, field.item.value, field.format)
      ).toEqual(expected);
      if (expectedType === 'number')
        expect(() =>
          parseParameterDraft('"text"', field.item.value, field.format)
        ).toThrow('Enter a finite number.');
    }
  );
  it.each([
    ['data:output', 0, 'json'],
    ['imported:target', 'original', 'string'],
    ['imported:target', 0, 'number'],
    ['imported:target', false, 'boolean'],
  ] as const)(
    'edits %s with a stored value of %j as JSON without losing its wire type',
    (type, value, wireType) => {
      const source = { name: 'Source', type: 'data:number' };
      const target = { name: 'Target', type, props: [prop('value', value)] };
      const scope: Scope = {
        nodes: [source, target],
        edges: [
          {
            src: { node: 'Source', port: 'value' },
            dst: { node: 'Target', port: 'value' },
          },
        ],
      };
      expect(stepPorts(scope, target).inputs).toEqual([
        { name: 'value', type: wireType },
      ]);
      const field = inspectedInputs({ ...scope, edges: [] }, target).find(
        ({ item }) => item.name === 'value'
      )!;
      expect(field.format).toBe('json');
      expect(
        parseParameterDraft('{"key":1}', field.item.value, field.format)
      ).toEqual({ key: 1 });
    }
  );
  it('evaluates a JSON object edited into the example Result after disconnecting it', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Result', 1, 2);
    const id = 'json-result';
    openPane(store, 'graph.canvas', { id, context });
    store.run(graphCommands.disconnect, { id, node: 'Result', input: 'value' });
    const read = () => flowPane(store.getState(), id).context.graph;
    const doc = read();
    const result = doc.nodes.find(({ name }) => name === 'Result')!;
    const field = inspectedInputs(doc, result).find(
      ({ item }) => item.name === 'value'
    )!;
    expect(field.item.value).toBe(0);
    const value = parseParameterDraft(
      '{"total":3}',
      field.item.value,
      field.format
    );
    if (value === undefined) throw new Error('Expected a changed value.');
    store.run(graphCommands.set, {
      id,
      node: 'Result',
      parameter: 'value',
      value,
    });
    expect(evaluate(read(), {}, 'Result').output).toEqual({ total: 3 });
  });
  it('keeps a boolean-valued promoted input open to all JSON types', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Promoted inputs', 1, 2);
    context.graph.nodes.push({
      name: 'Group',
      type: 'core:subnet',
      nodes: [
        {
          name: 'Command',
          type: 'workspace:command',
          props: [prop('when', true)],
        },
      ],
    });
    openPane(store, 'graph.canvas', { id: 'promoted', context });
    const id = 'promoted';
    store.run(graphCommands.scope, { id, group: 'Group' });
    store.run(graphCommands.promote, {
      id,
      node: 'Command',
      parameter: 'when',
      name: 'enabled',
    });
    const doc = flowPane(store.getState(), id).context.graph;
    const inside = scopeOf(doc, ['Group']);
    const boundary = inside.nodes.find(
      ({ name }) => name === 'Input: enabled'
    )!;
    const group = doc.nodes.find(({ name }) => name === 'Group')!;
    for (const [scope, node, name] of [
      [inside, boundary, 'value'],
      [doc, group, 'enabled'],
    ] as const) {
      const { item, format } = inspectedInputs(scope, node).find(
        ({ item }) => item.name === name
      )!;
      expect(item.value).toBe(true);
      expect(format).toBe('json');
      expect(parseParameterDraft('"off"', item.value, format)).toBe('off');
      expect(parseParameterDraft('null', item.value, format)).toBeNull();
    }
    expect(stepPorts(inside, boundary).outputs).toEqual([
      { name: 'value', type: 'json' },
    ]);
    expect(stepPorts(doc, group).inputs).toEqual([
      { name: 'enabled', type: 'json' },
    ]);
  });
  it('parses an any-typed subnet input as JSON even when its default is a string', () => {
    const subnet = {
      name: 'Subnet',
      type: 'core:subnet',
      nodes: [
        {
          name: 'Input',
          type: 'core:graphInput',
          props: [
            prop('portName', 'value'),
            prop('dataType', 'any'),
            prop('default', 'yes'),
          ],
        },
      ],
    };
    const field = inspectedInputs({ nodes: [subnet], edges: [] }, subnet)[0]!;
    expect(formatParameterValue(field.item.value, field.format)).toBe('"yes"');
    expect(parseInlineValue('false', field.item.value, field.format)).toBe(
      false
    );
    expect(parseInlineValue('"false"', field.item.value, field.format)).toBe(
      'false'
    );
  });
  it('treats a graph output value as text when its declared port type is string', () => {
    const output = {
      name: 'Result',
      type: 'core:graphOutput',
      props: [prop('dataType', 'string')],
    };
    const scope = { nodes: [output], edges: [] };
    const field = inspectedInputs(scope, output).find(
      ({ item }) => item.name === 'value'
    )!;
    expect(stepPorts(scope, output).inputs).toEqual([
      { name: 'value', type: 'string' },
    ]);
    expect(formatParameterValue(field.item.value, field.format)).toBe('');
    expect(
      parseParameterDraft(null, field.item.value, field.format)
    ).toBeUndefined();
    expect(parseParameterDraft('', field.item.value, field.format)).toBe('');
    expect(parseInlineValue('false', field.item.value, field.format)).toBe(
      'false'
    );
  });
  it.each([
    ['string', 'false', 'false'],
    ['number', '-2.75', -2.75],
    ['boolean', 'false', false],
    ['any', '{"enabled":false}', { enabled: false }],
  ] as const)(
    'honors a retyped %s port instead of inferring from its old string value',
    (type, draft, expected) => {
      const output = {
        name: 'Result',
        type: 'core:graphOutput',
        props: [prop('dataType', type), prop('value', 'old string')],
      };
      const field = inspectedInputs(
        { nodes: [output], edges: [] },
        output
      ).find(({ item }) => item.name === 'value')!;
      expect(
        parseParameterDraft(null, field.item.value, field.format)
      ).toBeUndefined();
      expect(
        parseParameterDraft(draft, field.item.value, field.format)
      ).toEqual(expected);
    }
  );
  it('distinguishes an inline JSON null from a string with the same display text', () => {
    const next = parseInlineValue('"null"', null);
    expect(next).toBe('null');
    expect(hasInlineValueChanged(next, null)).toBe(true);
    expect(hasInlineValueChanged(parseInlineValue('null', null), null)).toBe(
      false
    );
  });
  it('offers an unwired child input on the parent subnet with its boundary default', () => {
    const subnet = {
      name: 'Subnet',
      type: 'core:subnet',
      nodes: [
        {
          name: 'Input',
          type: 'core:graphInput',
          props: [prop('portName', 'quantity'), prop('default', 5)],
        },
      ],
    };
    expect(inspectedInputs({ nodes: [subnet], edges: [] }, subnet)).toEqual([
      { item: prop('quantity', 5), wire: undefined, format: 'json' },
    ]);
  });
  it('excludes offscreen steps when a selection box is released outside the viewport', () => {
    const viewport = { left: 100, top: 100, right: 400, bottom: 250 };
    const end = clampToViewport({ x: 500, y: 450 }, viewport);
    const steps = new Map([
      ['visible', { x: 20, y: 30, height: 50 }],
      ['offscreen', { x: 20, y: 175, height: 50 }],
    ]);
    expect(
      boxHits(
        steps,
        { x: 0, y: 0 },
        toGraphPoint(end, { x: 100, y: 100 }, 1),
        126
      )
    ).toEqual(['visible']);
  });
  it('imports a copied type and remaps transitive conflicts without overwriting the destination', () => {
    const nested = {
      context: 'js',
      category: 'asset',
      name: 'Inner',
      graph: {
        name: 'Inner',
        nodes: [
          { name: 'Number', type: 'data:number', props: [prop('value', 7)] },
        ],
        edges: [],
      },
    };
    const outer = {
      context: 'js',
      category: 'asset',
      name: 'Outer',
      graph: {
        name: 'Outer',
        nodes: [{ name: 'Nested', type: 'asset:Inner' }],
        edges: [],
      },
    };
    const source = {
      nodes: [{ name: 'Copied', type: 'asset:Outer' }],
      edges: [],
      definitions: [outer, nested],
    };
    const existing = {
      ...nested,
      graph: {
        ...nested.graph,
        nodes: [
          { name: 'Number', type: 'data:number', props: [prop('value', 2)] },
        ],
      },
    };
    const dest = { nodes: [], edges: [], definitions: [outer, existing] };
    const { scope } = pasteSteps(dest, copySteps(source, ['Copied']));
    expect(scope.definitions?.slice(0, 2)).toEqual(dest.definitions);
    expect(scope.nodes[0]?.type).toBe('asset:Outer_2');
    expect(
      scope.definitions?.find(({ name }) => name === 'Outer_2')?.graph?.nodes[0]
        ?.type
    ).toBe('asset:Inner_2');
    expect(evaluate(scope, {}, 'Copied').output).toBe(7);
  });
  it('lays out just the selected steps without moving disconnected neighbours', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.move, { id, node: 'Units', x: 375, y: 100 });
    const before = flowPane(store.getState(), id).context.graph;
    store.run(graphCommands.arrange, { id, nodes: ['Units', 'Subtotal'] });
    const after = flowPane(store.getState(), id).context.graph;
    const get = (name: string) =>
      after.nodes.find((node) => node.name === name)!;
    expect(get('Shipping')).toBe(
      before.nodes.find(({ name }) => name === 'Shipping')
    );
    expect(get('Result')).toBe(
      before.nodes.find(({ name }) => name === 'Result')
    );
    expect(Number(get('Subtotal').meta?.x) - Number(get('Units').meta?.x)).toBe(
      cardWidth(after) + 40
    );
    expect(after.edges).toEqual(before.edges);
  });
  it('inserts a palette drop in graph coordinates and offsets quick insert past the nearest card', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const point = toGraphPoint({ x: 650, y: 480 }, { x: 50, y: 80 }, 2);
    store.run(graphCommands.add, {
      id,
      type: 'math:divide',
      name: 'Divide',
      ...point,
    });
    expect(
      flowPane(store.getState(), id).context.graph.nodes.at(-1)?.meta
    ).toEqual({ x: 300, y: 200 });
    const card = { left: 370, right: 490, top: 185, bottom: 260 };
    expect(quickPaletteAnchor({ x: 400, y: 210 }, [card], 1000)).toEqual({
      x: 498,
      y: 210,
      align: 'start',
    });
    expect(quickPaletteAnchor({ x: 400, y: 210 }, [card], 700)).toEqual({
      x: 362,
      y: 210,
      align: 'end',
    });
  });
  it('edits a decimal inline without changing a wired input', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const set = (node: string, parameter: string) =>
      store.run(graphCommands.set, {
        id,
        node,
        parameter,
        value: parseInlineValue('-2.75', 0),
      });
    set('Units', 'value');
    expect(() => set('Subtotal', 'a')).toThrow('Disconnect the input');
    expect(evaluate(flowPane(store.getState(), id).context.graph).output).toBe(
      5.25
    );
  });
  it('keeps Compute Fit readable when the board is taller than the pane', () => {
    const board = { width: 480, height: 200 };
    expect(fitZoom(board, { width: 496, height: 98 }, 0.75)).toBe(0.75);
    expect(fitZoom(board, { width: 496, height: 98 })).toBeCloseTo(0.41);
    expect(fitZoom(board, { width: 496, height: 196 }, 0.75)).toBe(0.9);
    expect(fitZoom(board, { width: 600, height: 300 }, 0.75)).toBe(1);
  });
  it('keeps the content under the cursor across zoom steps and scroll limits', () => {
    const screen = { x: 650, y: 227 };
    const at = toGraphPoint(screen, { x: 300, y: 142 }, 1);
    const steps = [
      {
        zoom: 1.3,
        unscrolled: { x: 292, y: 142 },
        max: { x: 150, y: 42 },
        before: { x: 0, y: 0 },
      },
      {
        zoom: 2.5,
        unscrolled: { x: 285, y: 137 },
        max: { x: 650, y: 260 },
        before: { x: 97, y: 25 },
      },
      {
        zoom: 0.8,
        unscrolled: { x: 338, y: 150 },
        max: { x: 0, y: 0 },
        before: { x: 0, y: 0 },
      },
    ];
    for (const { zoom, unscrolled, before, max } of steps) {
      const origin = { x: unscrolled.x - before.x, y: unscrolled.y - before.y };
      const target = zoomScroll({ screen, at }, origin, before, zoom);
      const scroll = {
        x: Math.max(0, Math.min(max.x, Math.round(target.x))),
        y: Math.max(0, Math.min(max.y, Math.round(target.y))),
      };
      const pan = { x: scroll.x - target.x, y: scroll.y - target.y };
      const point = toGraphPoint(
        screen,
        {
          x: unscrolled.x - scroll.x + pan.x,
          y: unscrolled.y - scroll.y + pan.y,
        },
        zoom
      );
      expect(point.x).toBeCloseTo(at.x);
      expect(point.y).toBeCloseTo(at.y);
    }
  });
  it('uses board coordinates for box selection, wire endpoints and drags when zoomed', () => {
    const origin = { x: 44, y: 35 };
    expect(toGraphPoint({ x: 244, y: 115 }, origin, 2)).toEqual({
      x: 100,
      y: 40,
    });
    const cards = new Map([
      ['first', { x: 14, y: 14, height: 50 }],
      ['second', { x: 180, y: 14, height: 60 }],
    ]);
    expect(
      boxHits(
        cards,
        toGraphPoint({ x: 364, y: 165 }, origin, 2),
        toGraphPoint({ x: 64, y: 49 }, origin, 2),
        126
      )
    ).toEqual(['first']);
    expect(
      dragFrame(
        {
          startPointer: { x: 60, y: 70 },
          startScroll: { x: 10, y: 10 },
          extent: { width: 300, height: 300 },
          start: { x: 20, y: 30 },
          cardHeight: 70,
        },
        { x: 100, y: 74 },
        { x: 10, y: 42 },
        126,
        10,
        2
      ).position
    ).toEqual({ x: 40, y: 48 });
  });

  it('pastes only internal wires, then removes or restores the group as one edit', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const doc = () => flowPane(store.getState(), id).context.graph;
    const original = doc();
    const fragment = copySteps(original, ['Units', 'Subtotal']);
    store.run(graphCommands.paste, { id, fragment });
    const added = doc().edges.slice(original.edges.length);
    expect(added).toEqual([
      {
        src: { node: 'Units 2', port: 'value' },
        dst: { node: 'Subtotal 2', port: 'a' },
      },
    ]);
    store.run(graphCommands.removeMany, {
      id,
      nodes: ['Units 2', 'Subtotal 2'],
    });
    expect(doc()).toEqual(original);
    store.run('workspace.undo');
    expect(doc().edges.slice(original.edges.length)).toEqual(added);
    store.run('workspace.undo');
    expect(doc()).toEqual(original);
    store.run('workspace.redo');
    expect(doc().edges.slice(original.edges.length)).toEqual(added);
  });

  it('auto-layout orders connected nodes and is one workspace undo step', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const doc = () => flowPane(store.getState(), id).context.graph;
    store.run(graphCommands.move, { id, node: 'Units', x: 700, y: 800 });
    const previous = doc();
    store.run(graphCommands.arrange, { id });
    const layout = stepLayout(doc());
    const byName = new Map(
      doc().nodes.map(({ name }, i) => [name, layout[i]!])
    );
    for (const { src, dst } of doc().edges) {
      expect(
        byName.get(dst.node)!.x - byName.get(src.node)!.x - cardWidth(doc())
      ).toBeGreaterThanOrEqual(40);
    }
    store.run('workspace.undo');
    expect(doc()).toEqual(previous);
  });

  it('shows Compute node states without confusing a local preview or nested names', () => {
    const base = { status: 'running', message: '', output: null, values: {} };
    const step = { id: 'step', name: 'Units', status: 'running', error: null };
    const nested = {
      ...step,
      id: 'child-step',
      path: ['Group'],
      status: 'queued',
    };
    const runs = [
      { ...base, id: 'preview', status: 'completed' },
      {
        ...base,
        id: 'execution',
        kind: 'compute' as const,
        steps: [step, nested],
      },
    ];
    expect(executionSteps(runs, []).get('Units')).toEqual(step);
    expect(executionSteps(runs, ['Group']).get('Units')).toEqual(nested);
    expect(executionSteps(runs, ['Other group']).size).toBe(0);
  });
  const edgeDrag = {
    startPointer: { x: 50, y: 120 },
    startScroll: { x: 0, y: 100 },
    extent: { width: 490, height: 260 },
    start: { x: 30, y: 210 },
    cardHeight: 40,
  };

  it('keeps the canvas extent when dragging the outermost card inward from the scroll limit', () => {
    const inward = dragFrame(
      edgeDrag,
      { x: 50, y: 90 },
      { x: 0, y: 100 },
      88,
      10
    );
    expect(inward.position).toEqual({ x: 30, y: 180 });
    expect(inward.extent).toEqual({ width: 490, height: 260 });
  });

  it('includes mid-drag scrolling in the card position and keeps any newly exposed extent', () => {
    const outward = dragFrame(
      edgeDrag,
      { x: 50, y: 140 },
      { x: 0, y: 100 },
      88,
      10
    );
    expect(outward.extent.height).toBe(280);
    const afterScroll = dragFrame(
      { ...edgeDrag, extent: outward.extent },
      { x: 50, y: 106 },
      { x: 0, y: 120 },
      88,
      10
    );
    expect(afterScroll.position).toEqual({ x: 30, y: 216 });
    expect(afterScroll.extent.height).toBe(280);
  });

  it.each([false, true])(
    'fits the example with preview strips inside the compact canvas (multiply: %s)',
    (multiply) => {
      const { graph } = makeExample('Example', 24, 8, multiply);
      const board = canvasSize(stepLayout(graph));
      expect(board.width).toBeLessThanOrEqual(495);
      expect(board.height).toBeLessThanOrEqual(190);
    }
  );
  it('clears a fractional saved X without getting stuck on the gap boundary', () => {
    const scope: Scope = {
      edges: [],
      nodes: [
        { name: 'Saved Y', type: 'data:number', meta: { y: 28.5 } },
        { name: 'Saved', type: 'data:number', meta: { x: 108.03, y: 28.5 } },
      ],
    };
    expect(stepLayout(scope)).toMatchObject([
      { x: 108.03 + stepCard.width + 40, y: 28.5 },
      { x: 108.03, y: 28.5 },
    ]);
  });
  it('rejects a mismatched replacement wire but permits any ports on either side', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Order', 24, 8);
    context.graph.nodes.push(
      { name: 'Format', type: 'workspace:format' },
      { name: 'Any source', type: 'core:graphInput' }
    );
    const id = 'typed-wires';
    openPane(store, 'graph.canvas', { id, context });
    const read = () => flowPane(store.getState(), id).context.graph;
    const original = read().edges;
    const connect = (from: string, to: string, input: string) =>
      store.run(graphCommands.connect, {
        id,
        from,
        output: 'value',
        to,
        input,
      });
    expect(() => connect('Format', 'Subtotal', 'b')).toThrow(
      'Cannot connect Format.value (string) to Subtotal.b (number).'
    );
    expect(read().edges).toEqual(original);
    connect('Format', 'Result', 'value');
    connect('Any source', 'Subtotal', 'b');
    expect(read().edges).toContainEqual({
      src: { node: 'Format', port: 'value' },
      dst: { node: 'Result', port: 'value' },
    });
    expect(
      read().edges.filter(
        ({ dst }) => dst.node === 'Subtotal' && dst.port === 'b'
      )
    ).toEqual([
      {
        src: { node: 'Any source', port: 'value' },
        dst: { node: 'Subtotal', port: 'b' },
      },
    ]);
  });

  it('accepts a numeric wire into an undeclared input with a string fallback', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Order', 24, 8);
    const target = {
      name: 'Imported',
      type: 'imported:task',
      props: [prop('label', 'fallback')],
    };
    context.graph.nodes.push(target);
    const id = 'undeclared-wire';
    openPane(store, 'graph.canvas', { id, context });
    expect(stepPorts(context.graph, target).inputs).toEqual([
      { name: 'label', type: 'string' },
    ]);
    store.run(graphCommands.connect, {
      id,
      from: 'Shipping',
      output: 'value',
      to: 'Imported',
      input: 'label',
    });
    expect(flowPane(store.getState(), id).context.graph.edges).toContainEqual({
      src: { node: 'Shipping', port: 'value' },
      dst: { node: 'Imported', port: 'label' },
    });
  });

  it.each(['graph:prop', 'core:graphProp'])(
    'rejects replacing a numeric wire with a %s output declared as text',
    (type) => {
      const store = createWorkspaceStore({ extensions: [graph] });
      const context = makeExample('Order', 24, 8);
      context.graph.nodes.push({
        name: 'Label',
        type,
        props: [{ name: 'value', type: 'string', value: 'shipping' }],
      });
      const id = 'graph-property-wire';
      openPane(store, 'graph.canvas', { id, context });
      expect(() =>
        store.run(graphCommands.connect, {
          id,
          from: 'Label',
          output: 'value',
          to: 'Subtotal',
          input: 'b',
        })
      ).toThrow('Cannot connect Label.value (string) to Subtotal.b (number).');
      const graphAfter = flowPane(store.getState(), id).context.graph;
      expect(graphAfter.edges).toEqual(context.graph.edges);
      expect(evaluate(graphAfter, {}).output).toBe(32);
    }
  );

  it('keeps a graph property output available after disconnecting its last wire', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Property output', 24, 8);
    const source = {
      name: 'Property',
      type: 'graph:prop',
      props: [prop('value', 11)],
    };
    context.graph.nodes.push(source);
    openPane(store, 'graph.canvas', { id: 'properties', context });
    const id = 'properties';
    const read = () => flowPane(store.getState(), id).context.graph;
    const connect = (output: string) =>
      store.run(graphCommands.connect, {
        id,
        from: source.name,
        output,
        to: 'Subtotal',
        input: 'b',
      });
    connect('value');
    store.run(graphCommands.disconnect, { id, node: 'Subtotal', input: 'b' });
    const outputs = stepPorts(read(), source).outputs;
    expect(outputs).toEqual([{ name: 'value', type: 'number' }]);
    connect(outputs[0]!.name);
    expect(evaluate(read(), {}, 'Subtotal').output).toBe(35);
  });
  it('moves an inferred card below a tall prior row and a saved card in its path', () => {
    const scope: Scope = {
      edges: [],
      nodes: [
        {
          name: 'Tall',
          type: 'imported:task',
          props: Array.from({ length: 6 }, (_, i) => prop(`input${i}`, 0)),
        },
        { name: 'Second', type: 'data:number' },
        { name: 'Third', type: 'data:number' },
        { name: 'Inferred', type: 'data:number' },
        { name: 'Saved', type: 'data:number', meta: { x: 28, y: 192 } },
        { name: 'Saved Y', type: 'data:number', meta: { y: 192 } },
      ],
    };
    const [tall, , , inferred, saved, savedY] = stepLayout(scope);
    expect(saved).toMatchObject({ x: 28, y: 192 });
    expect(savedY!.y).toBe(192);
    expect(inferred!.x).toBe(tall!.x);
    expect(inferred!.y).toBeGreaterThan(saved!.y + saved!.height);
  });
  it('positions each fallback row below the tallest card in the previous row', () => {
    const scope: Scope = {
      edges: [],
      nodes: [
        { name: 'First', type: 'data:number' },
        {
          name: 'Tall',
          type: 'imported:task',
          props: Array.from({ length: 6 }, (_, index) =>
            prop(`input${index}`, 0)
          ),
        },
        { name: 'Third', type: 'data:number' },
        { name: 'Below', type: 'data:number' },
      ],
    };
    const [first, tall, third, below] = stepLayout(scope);
    expect(first!.x).toBe(below!.x);
    expect([first!.y, third!.y]).toEqual([tall!.y, tall!.y]);
    expect(below!.y).toBeGreaterThan(tall!.y + tall!.height);
  });
  it('uses observed named outputs on unknown nodes without inventing a value port', () => {
    const node = { name: 'Source', type: 'imported:task' };
    const scope = {
      nodes: [node, { name: 'Sink', type: 'data:output' }],
      edges: [
        {
          src: { node: 'Source', port: 'response' },
          dst: { node: 'Sink', port: 'value' },
        },
      ],
    };
    expect(stepPorts(scope, node).outputs).toEqual([
      { name: 'response', type: 'json' },
    ]);
    expect(stepPorts({ ...scope, edges: [] }, node).outputs).toEqual([]);
  });
  it('derives typed handles without turning inspector-only choices into ports', () => {
    const { graph: model } = makeExample('Example', 24, 8);
    const units = model.nodes.find(({ name }) => name === 'Units')!;
    const subtotal = model.nodes.find(({ name }) => name === 'Subtotal')!;
    expect(stepPorts(model, units)).toEqual({
      inputs: [{ name: 'value', type: 'number' }],
      outputs: [{ name: 'value', type: 'number' }],
    });
    expect(stepPorts(model, subtotal)).toEqual({
      inputs: [
        { name: 'a', type: 'number' },
        { name: 'b', type: 'number' },
      ],
      outputs: [{ name: 'sum', type: 'number' }],
    });
    expect(inspectedInputs(model, units).map(({ item }) => item)).toMatchObject(
      [
        { name: 'value', value: 24 },
        { name: 'rounding', value: 'exact' },
      ]
    );
  });
  it('uses the selected rounding option when previewing a number', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.set, {
      id,
      node: 'Units',
      parameter: 'value',
      value: 24.567,
    });
    store.run(graphCommands.set, {
      id,
      node: 'Units',
      parameter: 'rounding',
      value: 'hundredth',
    });
    expect(
      evaluate(flowPane(store.getState(), id).context.graph, {}, 'Units').output
    ).toBe(24.57);
  });
  it('scrolls only as far as needed to reveal the new card', () => {
    expect(revealOffset(238, 314, 255)).toBe(67);
    expect(revealOffset(-20, 56, 255)).toBe(-28);
    expect(revealOffset(12, 88, 255)).toBe(0);
  });
  it('labels pins by pane title and kind and distinguishes duplicate titles by id', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const pane = flowPane(store.getState(), store.getState().active!);
    expect(
      pinOptions([
        { ...pane, id: 'order', title: 'Order Flow' },
        { ...pane, id: 'compute', title: 'Compute Flow', kind: 'flows.editor' },
        {
          ...pane,
          id: 'editor-2',
          title: 'Compute Flow',
          kind: 'flows.editor',
        },
      ])
    ).toEqual([
      { value: 'pin:order', label: 'Pin to Order Flow · graph' },
      { value: 'pin:compute', label: 'Pin to Compute Flow · editor (compute)' },
      {
        value: 'pin:editor-2',
        label: 'Pin to Compute Flow · editor (editor-2)',
      },
    ]);
  });
  it('keeps local canvas values when a Compute execution completes', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.run, { id });
    const { runs } = flowPane(store.getState(), id).context;
    expect(
      previewValue(
        [
          {
            id: 'compute',
            kind: 'compute',
            status: 'completed',
            message: 'Compute run',
            output: 32,
            values: {},
          },
          ...runs,
        ],
        [],
        'Units'
      )
    ).toBe(24);
  });

  it('does not display old values for steps skipped by the latest preview', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.run, { id });
    expect(
      previewValue(flowPane(store.getState(), id).context.runs, [], 'Shipping')
    ).toBe(8);
    store.run(graphCommands.run, { id, node: 'Units' });
    const { runs } = flowPane(store.getState(), id).context;
    expect(previewValue(runs, [], 'Units')).toBe(24);
    expect(previewValue(runs, [], 'Shipping')).toBeUndefined();
  });
  it('keeps inferred positions stable when promoting a parameter into an imported group', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Imported group', 1, 2);
    context.graph.nodes.push({
      name: 'Imported',
      type: 'graph:subnet',
      nodes: [
        { name: 'First', type: 'data:number', props: [prop('value', 8)] },
        {
          name: 'Second',
          type: 'data:number',
          props: [prop('value', 9)],
          meta: { y: 133 },
        },
      ],
    });
    openPane(store, 'graph.canvas', { id: 'imported', context });
    store.run(graphCommands.scope, { id: 'imported', group: 'Imported' });
    const read = () =>
      stepLayout(
        scopeOf(flowPane(store.getState(), 'imported').context.graph, [
          'Imported',
        ])
      ).map(({ x, y }) => ({ x, y }));
    const before = read();
    store.run(graphCommands.promote, {
      id: 'imported',
      node: 'First',
      parameter: 'value',
    });
    const [added, ...positions] = read();
    expect(positions).toEqual(before);
    expect(added).not.toEqual(before[0]);
    expect(added).not.toEqual(before[1]);
  });
  it('only evaluates ancestor inputs that a scoped preview actually reads', () => {
    const graph = {
      nodes: [
        { name: 'Empty', type: 'graph:subnet', nodes: [] },
        {
          name: 'Group',
          type: 'graph:subnet',
          nodes: [
            {
              name: 'Unused',
              type: 'graph:input',
              props: [prop('portName', 'unused')],
            },
            {
              name: 'Standalone',
              type: 'data:number',
              props: [prop('value', 7)],
            },
          ],
        },
      ],
      edges: [
        {
          src: { node: 'Empty', port: 'value' },
          dst: { node: 'Group', port: 'unused' },
        },
      ],
    };
    expect(evaluate(graph, {}, 'Standalone', ['Group']).output).toBe(7);
    expect(() => evaluate(graph, {}, 'Unused', ['Group'])).toThrow(
      'Add a step'
    );
  });
  it('exposes wired inputs in the inspector even without a property default', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.add, { id, type: 'test:step', name: 'Sink' });
    store.run(graphCommands.connect, {
      id,
      from: 'Units',
      output: 'value',
      to: 'Sink',
      input: 'incoming',
    });
    const {
      context: { graph: model },
    } = flowPane(store.getState(), id);
    const sink = model.nodes.find(({ name }) => name === 'Sink')!;
    expect(sink.props).toEqual([]);
    expect(inspectedInputs(model, sink)).toMatchObject([
      { item: { name: 'incoming' }, wire: { src: { node: 'Units' } } },
    ]);
    store.run(graphCommands.disconnect, {
      id,
      node: 'Sink',
      input: 'incoming',
    });
    expect(
      inspectedInputs(flowPane(store.getState(), id).context.graph, sink)
    ).toEqual([]);
  });
  it('promotes two identically named properties without replacing the first input', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.add, { id, type: 'graph:subnet', name: 'Group' });
    store.run(graphCommands.scope, { id, group: 'Group' });
    for (const node of ['First', 'Second']) {
      store.run(graphCommands.add, { id, type: 'data:number', name: node });
      store.run(graphCommands.promote, { id, node, parameter: 'value' });
    }
    const group = flowPane(store.getState(), id).context.graph.nodes.find(
      ({ name }) => name === 'Group'
    );
    expect(group?.props?.map(({ name }) => name)).toEqual([
      'value',
      'Second.value',
    ]);
  });
  it('wraps a wired selection, saves and inlines its type, and demotes edited parameters', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const current = () => flowPane(store.getState(), id).context;
    store.run('workspace.select', { id, items: ['Subtotal', 'Shipping'] });
    store.run(graphCommands.wrap, { id, name: 'Pricing' });
    expect(evaluate(current().graph).output).toBe(32);
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    store.run(graphCommands.promote, {
      id,
      node: 'Shipping',
      parameter: 'value',
      name: 'shipping',
    });
    store.run(graphCommands.scope, { id, depth: 0 });
    store.run(graphCommands.set, {
      id,
      node: 'Pricing',
      parameter: 'shipping',
      value: 6,
    });
    store.run(graphCommands.makeType, { id, node: 'Pricing', name: 'Pricing' });
    expect(current().graph.definitions?.[0]?.name).toBe('Pricing');
    expect(evaluate(current().graph).output).toBe(30);
    store.run(graphCommands.add, {
      id,
      name: 'Second Price',
      type: 'asset:Pricing',
    });
    expect(
      current().graph.nodes.find(({ name }) => name === 'Second Price')?.type
    ).toBe('asset:Pricing');
    store.run(graphCommands.inline, { id, node: 'Pricing' });
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    store.run(graphCommands.demote, { id, node: 'Input: shipping' });
    expect(
      scopeOf(current().graph, ['Pricing']).nodes.find(
        ({ name }) => name === 'Shipping'
      )?.props?.[0]?.value
    ).toBe(6);
    expect(evaluate(current().graph).output).toBe(30);
  });

  it('fills the space freed by wrapping before adding another canvas row', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run('workspace.select', { id, items: ['Units', 'Subtotal'] });
    store.run(graphCommands.wrap, { id, name: 'Subnet' });
    store.run(graphCommands.makeType, { id, node: 'Subnet', name: 'Subnet' });
    store.run(graphCommands.add, {
      id,
      name: 'Subnet 2',
      type: 'asset:Subnet',
    });
    const { graph: doc } = flowPane(store.getState(), id).context;
    const layout = stepLayout(doc);
    const shipping =
      layout[doc.nodes.findIndex(({ name }) => name === 'Shipping')]!;
    const instance =
      layout[doc.nodes.findIndex(({ name }) => name === 'Subnet 2')]!;
    expect(instance.x).toBe(shipping.x);
    expect(instance.y + instance.height).toBeLessThan(shipping.y);
    const neighbour =
      layout[doc.nodes.findIndex(({ name }) => name === 'Subnet')]!;
    expect(instance.y + instance.height).toBeGreaterThan(neighbour.y);
    expect(neighbour.x - instance.x - cardWidth(doc)).toBeGreaterThanOrEqual(
      40
    );
    expect(canvasSize(layout).width).toBeLessThanOrEqual(485);
    expect(canvasSize(layout).height).toBeLessThanOrEqual(175);
  });

  it('preserves a wired property input type when wrapping an imported step', () => {
    const source = {
      name: 'Source',
      type: 'imported:source',
      props: [prop('value', 'connected')],
    };
    const target = {
      name: 'Target',
      type: 'imported:target',
      props: [prop('label', 'original')],
    };
    const scope: Scope = {
      nodes: [source, target],
      edges: [
        {
          src: { node: 'Source', port: 'value' },
          dst: { node: 'Target', port: 'label' },
        },
      ],
    };
    expect(stepPorts(scope, target).inputs).toEqual([
      { name: 'label', type: 'string' },
    ]);
    const wrapped = wrapSubnet(scope, ['Target'], 'Wrapped');
    const subnet = wrapped.nodes.find(({ name }) => name === 'Wrapped')!;
    const boundary = subnet.nodes?.find(
      ({ type }) => type === 'core:graphInput'
    );
    expect(boundary?.props).toContainEqual(prop('dataType', 'string'));
    const unwired = { ...wrapped, edges: [] };
    const field = inspectedInputs(unwired, subnet).find(
      ({ item }) => item.name === wrapped.edges[0]?.dst.port
    )!;
    expect(field.wire).toBeUndefined();
    expect(
      parseParameterDraft('unquoted text', field.item.value, field.format)
    ).toBe('unquoted text');
  });

  it('only reuses the exit position if the larger subnet clears its neighbours', () => {
    const nodes = [
      { name: 'A', x: 14, y: 14 },
      { name: 'B', x: 14, y: 105 },
      { name: 'Exit', x: 174, y: 14 },
      { name: 'Neighbour', x: 40, y: 73 },
      { name: 'In A', x: 14, y: 220 },
      { name: 'In B', x: 174, y: 220 },
    ].map(({ name, x, y }) => ({ name, type: 'data:number', meta: { x, y } }));
    const edges = [
      ['In A', 'A'],
      ['In B', 'B'],
      ['Neighbour', 'Exit'],
    ].map(([from, to]) => ({
      src: { node: from!, port: 'value' },
      dst: { node: to!, port: 'value' },
    }));
    const wrapped = wrapSubnet({ nodes, edges }, ['A', 'B', 'Exit'], 'Wrapped');
    const layout = stepLayout(wrapped);
    const neighbour = layout[0]!;
    const subnet = layout.at(-1)!;
    expect(subnet.ports.inputs).toHaveLength(3);
    expect(
      Math.abs(subnet.x - neighbour.x) - cardWidth(wrapped) >= 40 ||
        subnet.y >= neighbour.y + neighbour.height ||
        neighbour.y >= subnet.y + subnet.height
    ).toBe(true);
  });

  it('lays out a wrapped chain from typed inputs through inner steps to outputs', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run('workspace.select', { id, items: ['Units', 'Subtotal'] });
    store.run(graphCommands.wrap, { id, name: 'Pricing' });
    const { graph: doc } = flowPane(store.getState(), id).context;
    const outer = stepLayout(doc);
    expect(
      outer[doc.nodes.findIndex(({ name }) => name === 'Shipping')]!.x
    ).toBeLessThan(
      outer[doc.nodes.findIndex(({ name }) => name === 'Pricing')]!.x
    );
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    store.run(graphCommands.promote, { id, node: 'Units', parameter: 'value' });
    const scope = scopeOf(flowPane(store.getState(), id).context.graph, [
      'Pricing',
    ]);
    const cards = new Map(
      scope.nodes.map((node, index) => [node.name, stepLayout(scope)[index]!])
    );
    const input = cards.get('In · Subtotal_b')!;
    const output = cards.get('Out · Subtotal')!;
    expect(input.ports.outputs).toEqual([{ name: 'value', type: 'number' }]);
    expect(output.ports.inputs).toEqual([{ name: 'value', type: 'number' }]);
    const ordered = [
      input,
      cards.get('Units')!,
      cards.get('Subtotal')!,
      output,
    ];
    const promoted = cards.get('Input: value')!;
    expect(promoted.x).toBe(input.x);
    expect(
      promoted.y + promoted.height <= input.y ||
        input.y + input.height <= promoted.y
    ).toBe(true);
    for (let i = 1; i < ordered.length; i++)
      expect(
        ordered[i]!.x - ordered[i - 1]!.x - cardWidth(scope)
      ).toBeGreaterThanOrEqual(40);
    const board = canvasSize(
      [...ordered, promoted],
      cardWidth(scope),
      subnetCard.inset
    );
    expect(board.width).toBeLessThanOrEqual(495);
    expect(board.height).toBeLessThanOrEqual(154);
  });

  it('keeps the root result when wrapping it with a step that feeds another output', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run('workspace.select', { id, items: ['Result', 'Units'] });
    store.run(graphCommands.wrap, { id, name: 'Wrapped' });
    const { graph: doc } = flowPane(store.getState(), id).context;
    expect(
      scopeOf(doc, ['Wrapped']).nodes.some(({ name }) => name === 'Result')
    ).toBe(true);
    expect(evaluate(doc).output).toBe(32);
    expect(evaluate(doc, {}, 'Result').output).toBe(32);
  });

  it('previews a nested result that depends on a different output of the same subnet', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run('workspace.select', { id, items: ['Result', 'Units'] });
    store.run(graphCommands.wrap, { id, name: 'Wrapped' });
    const doc = () => flowPane(store.getState(), id).context.graph;
    expect(evaluate(doc(), {}, 'Result', ['Wrapped']).output).toBe(32);
    const exportedResult = doc().edges.find(({ dst }) => dst.node === 'Result')!
      .src.port;
    store.run(graphCommands.connect, {
      id,
      from: 'Wrapped',
      output: exportedResult,
      to: 'Subtotal',
      input: 'a',
    });
    expect(() => evaluate(doc(), {}, 'Result', ['Wrapped'])).toThrow('Cycle');
  });

  it('forwards existing boundary ports through another layer of wrapping', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Boundaries', 1, 2);
    const inner = {
      name: 'Original',
      nodes: [
        {
          name: 'Incoming',
          type: 'core:graphInput',
          props: [prop('portName', 'inlet')],
        },
        {
          name: 'Outgoing',
          type: 'core:graphOutput',
          props: [prop('portName', 'outlet')],
        },
      ],
      edges: [
        {
          src: { node: 'Incoming', port: 'value' },
          dst: { node: 'Outgoing', port: 'value' },
        },
      ],
    };
    context.graph = {
      name: 'Boundaries',
      nodes: [
        {
          name: 'Input',
          type: 'core:graphInput',
          props: [prop('portName', 'count')],
        },
        { ...inner, type: 'core:subnet' },
        { name: 'Result', type: 'data:output' },
      ],
      edges: [
        {
          src: { node: 'Input', port: 'value' },
          dst: { node: 'Original', port: 'inlet' },
        },
        {
          src: { node: 'Original', port: 'outlet' },
          dst: { node: 'Result', port: 'value' },
        },
      ],
    };
    openPane(store, 'graph.canvas', { id: 'test', context });
    store.run(graphCommands.scope, { id: 'test', group: 'Original' });
    store.run('workspace.select', {
      id: 'test',
      items: ['Incoming', 'Outgoing'],
    });
    store.run(graphCommands.wrap, { id: 'test', name: 'Nested' });
    store.run(graphCommands.scope, { id: 'test', depth: 0 });
    store.run('workspace.select', { id: 'test', items: ['Input'] });
    store.run(graphCommands.wrap, { id: 'test', name: 'Wrapped input' });
    const { graph: doc } = flowPane(store.getState(), 'test').context;
    expect(evaluate(doc, { count: 17 }).output).toBe(17);
    expect(
      scopeOf(doc, ['Original', 'Nested']).nodes.map(({ name }) => name)
    ).toEqual(['Incoming', 'Outgoing']);
  });

  it('uses a reusable subnet input default when a new instance has no override', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    const context = makeExample('Defaults', 1, 2);
    context.graph.definitions = [
      {
        name: 'Defaulted',
        category: 'asset',
        context: 'js',
        inputs: [{ name: 'quantity', type: 'number' }],
        outputs: [{ name: 'result', type: 'number' }],
        graph: {
          name: 'Defaulted',
          nodes: [
            {
              name: 'Quantity',
              type: 'core:graphInput',
              props: [prop('portName', 'quantity'), prop('default', 17)],
            },
            {
              name: 'Result',
              type: 'core:graphOutput',
              props: [prop('portName', 'result')],
            },
          ],
          edges: [
            {
              src: { node: 'Quantity', port: 'value' },
              dst: { node: 'Result', port: 'value' },
            },
          ],
        },
      },
    ];
    openPane(store, 'graph.canvas', { id: 'test', context });
    store.run(graphCommands.add, {
      id: 'test',
      type: 'asset:Defaulted',
      name: 'Instance',
    });
    const { graph: doc } = flowPane(store.getState(), 'test').context;
    expect(evaluate(doc, {}, 'Instance').output).toBe(17);
  });

  it('renames parent wires and stored overrides when a nested boundary is renamed', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const doc = () => flowPane(store.getState(), id).context.graph;
    store.run('workspace.select', { id, items: ['Subtotal'] });
    store.run(graphCommands.wrap, { id, name: 'Pricing' });
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    store.run(graphCommands.set, {
      id,
      node: 'In · Subtotal_b',
      parameter: 'portName',
      value: 'shipping',
    });
    store.run(graphCommands.set, {
      id,
      node: 'Out · Subtotal',
      parameter: 'portName',
      value: 'total',
    });
    expect(doc().edges).toContainEqual({
      src: { node: 'Shipping', port: 'value' },
      dst: { node: 'Pricing', port: 'shipping' },
    });
    expect(doc().edges).toContainEqual({
      src: { node: 'Pricing', port: 'total' },
      dst: { node: 'Result', port: 'value' },
    });
    expect(
      doc()
        .nodes.find(({ name }) => name === 'Pricing')
        ?.props?.map(({ name }) => name)
    ).toContain('shipping');
    expect(evaluate(doc()).output).toBe(32);
  });

  it('uses each named source output independently and accepts a selected output', () => {
    const doc: import('../model.ts').Graph = {
      name: 'Split',
      definitions: [
        {
          name: 'splitNumber',
          context: 'js',
          category: 'compute',
          inputs: [{ name: 'value', type: 'number' }],
          outputs: [
            { name: 'whole', type: 'number' },
            { name: 'fraction', type: 'number' },
          ],
        },
      ],
      nodes: [
        {
          name: 'Split',
          type: 'compute:splitNumber',
          props: [prop('value', 7.25)],
        },
        { name: 'Difference', type: 'math:subtract' },
      ],
      edges: [
        {
          src: { node: 'Split', port: 'whole' },
          dst: { node: 'Difference', port: 'a' },
        },
        {
          src: { node: 'Split', port: 'fraction' },
          dst: { node: 'Difference', port: 'b' },
        },
      ],
    };
    expect(evaluate(doc).output).toBe(6.75);
    expect(evaluate(doc, {}, 'Split', [], 'fraction').output).toBe(0.25);
    expect(
      stepPorts(doc, doc.nodes[0]!).outputs.map(({ name }) => name)
    ).toEqual(['whole', 'fraction']);
  });
  it('adds cards in free space both before and after deleting a card', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    const add = (name: string) => {
      store.run(graphCommands.add, { id, type: 'data:number', name });
      const points = stepLayout(flowPane(store.getState(), id).context.graph);
      const next = points.pop()!;
      expect(
        points.every(
          ({ x, y }) =>
            Math.abs(x - next.x) >= stepCard.width ||
            Math.abs(y - next.y) >= stepCard.height
        )
      ).toBe(true);
    };
    add('New step');
    store.run(graphCommands.remove, { id, node: 'Units' });
    add('Another step');
  });
  it('targets the right process when a pinned follower is focused and an active process differs', async () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const first = store.getState().active!;
    store.run('workspace.open', { kind: 'graph.canvas' });
    const second = store.getState().active!;
    store.run('workspace.open', { kind: 'graph.canvas', follow: first });
    expect(leaderOf(store.getState(), store.getState().focus!)?.id).toBe(first);
    expect(store.getState().active).toBe(second);
    await runLine(store, 'graph.set Units value 44');
    expect(
      evaluate(flowPane(store.getState(), first).context.graph).output
    ).toBe(52);
    expect(
      evaluate(flowPane(store.getState(), second).context.graph).output
    ).toBe(32);
    store.undo();
    expect(
      evaluate(flowPane(store.getState(), first).context.graph).output
    ).toBe(32);
  });

  it('promotes an inner parameter and runs with its group override', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    store.run(graphCommands.add, { id, name: 'Pricing', type: 'graph:subnet' });
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    store.run(graphCommands.add, {
      id,
      name: 'Line total',
      type: 'data:number',
    });
    store.run(graphCommands.promote, {
      id,
      node: 'Line total',
      parameter: 'value',
      name: 'total',
    });
    store.run(graphCommands.scope, { id });
    store.run(graphCommands.set, {
      id,
      node: 'Pricing',
      parameter: 'total',
      value: 72,
    });
    const doc = flowPane(store.getState(), id).context;
    expect(scopeOf(doc.graph, ['Pricing']).edges).toHaveLength(1);
    expect(evaluate(doc.graph, {}, 'Pricing').output).toBe(72);
    store.run(graphCommands.run, { id, node: 'Units' });
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    store.run(graphCommands.add, { id, name: 'Units', type: 'data:number' });
    store.run(graphCommands.connect, {
      id,
      from: 'Line total',
      output: 'value',
      to: 'Units',
      input: 'value',
    });
    expect(store.run(graphCommands.run, { id, node: 'Units' })).toBe('72');
    store.run(graphCommands.scope, { id });
    store.run(graphCommands.connect, {
      id,
      from: 'Units',
      output: 'value',
      to: 'Pricing',
      input: 'total',
    });
    store.run(graphCommands.scope, { id, group: 'Pricing' });
    expect(store.run(graphCommands.run, { id, node: 'Units' })).toBe('24');
    const { runs } = flowPane(store.getState(), id).context;
    expect(previewValue(runs.slice(1), ['Pricing'], 'Units')).toBe(72);
    expect(previewValue(runs.slice(1), [], 'Units')).toBe(24);
  });

  it('refuses wired values and records failed previews for this process only', () => {
    const store = createWorkspaceStore({ extensions: [graph] });
    store.run('workspace.open', { kind: 'graph.canvas' });
    const id = store.getState().active!;
    expect(() =>
      store.run(graphCommands.set, {
        id,
        node: 'Subtotal',
        parameter: 'a',
        value: 100,
      })
    ).toThrow('Disconnect');
    store.run(graphCommands.connect, {
      id,
      from: 'Subtotal',
      output: 'sum',
      to: 'Units',
      input: 'value',
    });
    expect(() => store.run(graphCommands.run, { id })).toThrow('Cycle');
    expect(flowPane(store.getState(), id).context.runs[0]?.status).toBe(
      'failed'
    );
    expect(evaluate(makeExample('Revenue', 12, 18, true).graph).output).toBe(
      216
    );
  });
});
