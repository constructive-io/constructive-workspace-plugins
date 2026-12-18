// Refresh the editable registry block only from its reviewed, pinned upstream.
// Run: node --experimental-strip-types plugins/drafts/install-blocks.ts
import { writeFile } from 'node:fs/promises';
const commit = '6f795a74add51c8e718c16b2e0dc1dd489637b36';
const url = `https://raw.githubusercontent.com/constructive-io/blocks/${commit}/packages/ui/src/components/text-review.tsx`;
const response = await fetch(url);
if (!response.ok) throw new Error(`Blocks source: HTTP ${response.status}`);
const source = (await response.text())
  .replace("from './button'", "from '@constructive-io/ui/button'")
  .replace("from '../lib/utils'", "from '@constructive-io/ui'");
await writeFile(
  new URL('./src/blocks.tsx', import.meta.url),
  `// Installed from Constructive Blocks text-review (${commit}).\n// MIT © Constructive. Canonical source: ${url}\n// Refresh with plugins/drafts/install-blocks.ts; make reusable changes upstream.\n${source}`
);
