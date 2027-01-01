import type { Json, JsonObject } from '@constructive-workspace/core';

import type { Graph } from './model.ts';

export type PortDefinition = JsonObject & { name: string; type?: string };
export type NodeDefinition = JsonObject & {
  context: string;
  category: string;
  name: string;
  label?: string;
  description?: string;
  inputs?: PortDefinition[];
  outputs?: PortDefinition[];
  props?: (PortDefinition & { default?: Json })[];
  graph?: Graph;
};

export const definitionType = (definition: NodeDefinition) =>
  `${definition.category}:${definition.name}`;

const port = (name: string, type = 'number'): PortDefinition => ({
  name,
  type,
});
const math = (name: string, label: string, result: string): NodeDefinition => ({
  context: 'js',
  category: 'math',
  name,
  label,
  inputs: [port('a'), port('b')],
  outputs: [port(result)],
});
const core = (
  name: string,
  label: string,
  inputs: PortDefinition[],
  outputs: PortDefinition[]
): NodeDefinition => ({
  context: 'js',
  category: 'core',
  name,
  label,
  inputs,
  outputs,
  props:
    name === 'subnet'
      ? []
      : [
          { ...port(name === 'graphProp' ? 'propName' : 'portName', 'string') },
          { ...port('dataType', 'string'), default: 'any' },
          ...(name !== 'graphOutput'
            ? [{ ...port('default', 'any'), default: null }]
            : []),
        ],
});

export const builtinDefinitions: readonly NodeDefinition[] = [
  {
    context: 'js',
    category: 'const',
    name: 'number',
    label: 'Number',
    outputs: [port('value')],
    props: [{ ...port('value'), default: 0 }],
  },
  math('add', 'Add', 'sum'),
  math('multiply', 'Multiply', 'product'),
  math('subtract', 'Subtract', 'difference'),
  math('divide', 'Divide', 'quotient'),
  {
    context: 'js',
    category: 'workspace',
    name: 'format',
    label: 'Format',
    inputs: [port('in', 'any')],
    outputs: [port('value', 'string')],
    props: [
      { ...port('prefix', 'string'), default: '' },
      { ...port('suffix', 'string'), default: '' },
      { ...port('decimals'), default: 2 },
    ],
  },
  {
    context: 'js',
    category: 'workspace',
    name: 'output',
    label: 'Output',
    inputs: [port('in', 'any')],
    outputs: [port('value', 'any')],
  },
  {
    context: 'js',
    category: 'workspace',
    name: 'command',
    label: 'Command text',
    inputs: [port('in', 'any'), port('when', 'boolean')],
    outputs: [port('value', 'string')],
    props: [
      { ...port('line', 'string'), default: '' },
      { ...port('when', 'boolean'), default: true },
    ],
  },
  core('subnet', 'Subnet', [], []),
  core('graphInput', 'Graph input', [], [port('value', 'any')]),
  core(
    'graphOutput',
    'Graph output',
    [port('value', 'any')],
    [port('value', 'any')]
  ),
  core('graphProp', 'Graph property', [], [port('value', 'any')]),
];

export function nodeDefinition(
  type: string,
  definitions: readonly NodeDefinition[] = []
) {
  return (
    definitions.find((definition) => definitionType(definition) === type) ??
    builtinDefinitions.find((definition) => definitionType(definition) === type)
  );
}
