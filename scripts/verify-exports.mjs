import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const dirs = ['packages', 'plugins'];
const errors = [];
let checked = 0;

const nonPublishableSpec = /^(github:|file:|link:|git\+|git:\/\/|https?:\/\/|portal:)/;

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
    if (!Array.isArray(pkg.files) || !pkg.files.includes('dist')) {
      errors.push(`${pkg.name}: files array must include "dist"`);
    }

    for (const section of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
      for (const [dep, spec] of Object.entries(pkg[section] ?? {})) {
        if (typeof spec === 'string' && nonPublishableSpec.test(spec)) {
          errors.push(
            `${pkg.name}: non-publishable ${section} spec for ${dep} (${spec})`
          );
        }
      }
    }

    const exportPaths = collectPaths(pkg.exports);
    if (exportPaths.length === 0) {
      errors.push(`${pkg.name}: missing exports map`);
    }
    for (const rel of exportPaths) {
      if (rel.startsWith('./src/')) {
        errors.push(`${pkg.name}: export points to raw src (${rel})`);
      }
      if (!existsSync(join(pkgDir, rel))) {
        errors.push(`${pkg.name}: missing built export artifact ${rel}`);
      }
    }

    const ext = pkg.constructive?.workspace?.extension;
    if (dir === 'plugins') {
      if (!ext) {
        errors.push(`${pkg.name}: missing constructive.workspace.extension`);
      } else {
        if (ext.startsWith('./src/')) {
          errors.push(
            `${pkg.name}: constructive.workspace.extension points to raw src (${ext})`
          );
        }
        if (!existsSync(join(pkgDir, ext))) {
          errors.push(
            `${pkg.name}: missing built extension artifact ${ext}`
          );
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error('Export verification failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Verified compiled dist/ exports for ${checked} @constructive-workspace/* packages.`);
