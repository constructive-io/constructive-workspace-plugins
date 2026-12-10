import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { piChatDevServer } from './src/pi-dev-server.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), piChatDevServer()],
  optimizeDeps: {
    include: [
      '@constructive-io/ui',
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
