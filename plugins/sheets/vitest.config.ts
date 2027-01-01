import { defineConfig } from 'vitest/config';

// Load sibling packages from their ESM build; Vitest defaults to `main` (CJS).
const resolve = { mainFields: ['module', 'main'] };

export default defineConfig({ resolve, ssr: { resolve } });
