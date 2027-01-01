import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dirs = ['packages', 'plugins'];
const errors = [];
let checked = 0;

const nonPublishableSpec =
  /^(github:|file:|link:|git\+|git:\/\/|https?:\/\/|portal:)/;

function collectPaths(value) {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') {
    return Object.values(value).flatMap(collectPaths);
  }
  return [];
}

for (const dir of dirs) {
  const fullDir = join(root, dir);
  if (!existsSync(fullDir)) continue;
  for (const name of readdirSync(fullDir).sort()) {
    const pkgDir = join(fullDir, name);
    const pkgPath = join(pkgDir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    if (!pkg.name?.startsWith('@constructive-workspace/')) continue;
    checked += 1;

    if (pkg.private === true) {
      errors.push(`${pkg.name}: should not be private (must be publishable)`);
    }
    if (pkg.publishConfig?.access !== 'public') {
      errors.push(`${pkg.name}: missing publishConfig.access = "public"`);
    }
    if (pkg.publishConfig?.directory !== 'dist') {
      errors.push(`${pkg.name}: missing publishConfig.directory = "dist"`);
    }
    if (pkg.files) {
      errors.push(`${pkg.name}: "files" filters the dist folder; remove it`);
    }
    if (pkg.type) {
      errors.push(`${pkg.name}: "type" must be unset; dist/esm sets its own`);
    }

    for (const section of [
      'dependencies',
      'peerDependencies',
      'optionalDependencies',
    ]) {
      for (const [dep, spec] of Object.entries(pkg[section] ?? {})) {
        if (typeof spec === 'string' && nonPublishableSpec.test(spec)) {
          errors.push(
            `${pkg.name}: non-publishable ${section} spec for ${dep} (${spec})`
          );
        }
      }
    }

    // dist is the package root on npm, so every path is relative to it.
    const distDir = join(pkgDir, 'dist');
    const ext = pkg.constructive?.workspace?.extension;
    if (dir === 'plugins' && !ext) {
      errors.push(`${pkg.name}: missing constructive.workspace.extension`);
    }
    for (const field of ['main', 'module', 'types']) {
      if (!pkg[field]) errors.push(`${pkg.name}: missing ${field}`);
    }
    const published = [
      'package.json',
      'README.md',
      'LICENSE',
      'esm/package.json',
      pkg.main,
      pkg.module,
      pkg.types,
      ext,
      ...collectPaths(pkg.exports),
    ].filter(Boolean);
    for (const rel of new Set(published)) {
      if (!existsSync(join(distDir, rel))) {
        errors.push(`${pkg.name}: missing built artifact dist/${rel}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(
    'Export verification failed:\n' + errors.map((e) => `  - ${e}`).join('\n')
  );
  process.exit(1);
}

console.log(
  `Verified dist/ packages for ${checked} @constructive-workspace/* packages.`
);
