import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    include: [
      '@constructive-io/ui > @base-ui/react > use-sync-external-store/shim',
      '@constructive-io/ui > @xyflow/react > zustand > use-sync-external-store/shim/with-selector',
    ],
  },
  resolve: {
    dedupe: [
      'react',
      'react-dom',
      '@constructive-workspace/core',
      '@constructive-workspace/page-context',
      '@constructive-io/ui',
    ],
  },
});
