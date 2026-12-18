import {
  compileScene,
  type CompiledScene,
  type Diagnostic,
} from '@constructive-3d/core';

export type Compiled =
  | { scene: CompiledScene; error?: undefined }
  | { scene?: undefined; error: string };

export const describe = (diagnostics: readonly Diagnostic[]) =>
  diagnostics
    .map((d) => (d.source ? `Line ${d.source.line}: ${d.message}` : d.message))
    .join('\n');

export function compile(text: string, path = 'scene.c3d'): Compiled {
  const result = compileScene({ path, text });
  if ('diagnostics' in result) return { error: describe(result.diagnostics) };
  return { scene: result.value };
}
