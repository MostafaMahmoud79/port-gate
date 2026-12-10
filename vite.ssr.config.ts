import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  resolve: { alias: [{ find: './screens/registry', replacement: '/downloads/port-gate/web/src/screens/registry.static.ts' }] },
  plugins: [react()],
  define: { __SSR__: 'true' },
  build: {
    ssr: 'web/src/entry-server.tsx',
    outDir: 'dist-ssr',
    emptyOutDir: true,
    rollupOptions: { output: { format: 'es' } }
  }
});
