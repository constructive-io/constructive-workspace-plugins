import { compileScene, type CompiledScene } from '@vim3d/core';

export type Compiled =
  | { scene: CompiledScene; error?: undefined }
  | { scene?: undefined; error: string };

export function compile(text: string, path = 'scene.vim3d'): Compiled {
  const result = compileScene({ path, text });
  if ('diagnostics' in result)
    return {
      error: result.diagnostics
        .map((d) =>
          d.source ? `Line ${d.source.line}: ${d.message}` : d.message
        )
        .join('\n'),
    };
  return { scene: result.value };
}
