import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { build } from 'tsup';

const cwd = process.cwd();
const pkgPath = join(cwd, 'package.json');
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));

function resolveSourceFile(baseName) {
  for (const ext of ['.ts', '.tsx']) {
    const candidate = join(cwd, 'src', `${baseName}${ext}`);
    if (existsSync(candidate)) return `src/${baseName}${ext}`;
  }
  throw new Error(
    `Could not find source file src/${baseName}.ts(x) for package ${pkg.name}`
  );
}

const entry = {};
const cssFiles = [];

const exportsMap = pkg.exports ?? {};
for (const [, target] of Object.entries(exportsMap)) {
  const filePath =
    typeof target === 'string'
      ? target
      : target?.import ?? target?.default ?? target?.node;
  if (!filePath || typeof filePath !== 'string') continue;

  if (filePath.endsWith('.css')) {
    const name = basename(filePath);
    cssFiles.push(name);
    continue;
  }

  if (filePath.startsWith('./dist/') && filePath.endsWith('.js')) {
    const entryName = filePath.slice('./dist/'.length, -'.js'.length);
    entry[entryName] = resolveSourceFile(entryName);
  }
}

if (Object.keys(entry).length === 0) {
  entry.index = resolveSourceFile('index');
}

const depNames = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
  ...Object.keys(pkg.optionalDependencies ?? {}),
];

const external = [
  ...depNames.map(
    (name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:/|$)`)
  ),
  /^react(?:\/|$)/,
  /^react-dom(?:\/|$)/,
  /^node:/,
];

await build({
  entry,
  format: ['esm'],
  target: 'es2022',
  outDir: 'dist',
  clean: true,
  splitting: true,
  sourcemap: true,
  dts: {
    compilerOptions: {
      rewriteRelativeImportExtensions: true,
    },
  },
  external,
  esbuildOptions(options) {
    options.jsx = 'automatic';
  },
});

if (cssFiles.length > 0) {
  mkdirSync(resolve(cwd, 'dist'), { recursive: true });
  for (const name of cssFiles) {
    const src = resolve(cwd, 'src', name);
    const dest = resolve(cwd, 'dist', name);
    if (!existsSync(src)) {
      throw new Error(`Expected CSS asset ${src} for package ${pkg.name}`);
    }
    copyFileSync(src, dest);
  }
}
