import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  resolve: { alias: [{ find: './screens/registry', replacement: '/downloads/port-gate/web/src/screens/registry.lazy.ts' }] },
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // no inline scripts: the CSP allows script-src 'self' only
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) return 'vendor';
          return undefined;
        }
      }
    }
  },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } }
});
