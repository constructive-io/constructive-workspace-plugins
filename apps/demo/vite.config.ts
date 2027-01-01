import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { draftsDevServer } from './src/drafts-dev-server.ts';
import { piChatDevServer } from './src/pi-dev-server.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), piChatDevServer(), draftsDevServer()],
  build: {
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        drafts: new URL('./drafts.html', import.meta.url).pathname,
      },
    },
  },
  optimizeDeps: {
    include: [
      '@constructive-io/ui',
      '@constructive-io/ui/alert-dialog',
      '@constructive-io/ui/command',
      '@constructive-io/ui/kbd',
      '@constructive-io/ui/select',
      '@constructive-io/ui/sheet',
      '@constructive-io/ui/stack',
      '@constructive-io/ui/tabs',
      '@constructive-io/ui/workspace-kit',
    ],
  },
  resolve: {
    dedupe: ['react', 'react-dom', '@constructive-workspace/core'],
  },
});
