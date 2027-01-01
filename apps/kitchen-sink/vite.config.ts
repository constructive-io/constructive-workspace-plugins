import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: /^use-sync-external-store\/shim(\/index\.js)?$/,
        replacement: 'react',
      },
    ],
    dedupe: [
      'react',
      'react-dom',
      '@constructive-workspace/core',
      '@constructive-workspace/page-context',
      '@constructive-io/ui',
    ],
  },
});
