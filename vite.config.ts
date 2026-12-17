import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: './screens/registry',
        replacement: path.resolve(here, 'web/src/screens/registry.lazy.ts'),
      },
    ],
  },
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
          if (!id.includes('node_modules')) return undefined;
          // The spreadsheet parser is only reached from the import screen, so it
          // must never sit in the chunk the first paint waits for.
          if (id.includes('/xlsx/')) return 'xlsx';
          // three.js is only reached from the 3D map, so it is its own chunk
          if (id.includes('/three/')) return 'three';
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) return 'react';
          if (id.includes('/lucide-react/')) return 'icons';
          return 'vendor';
        },
      },
    },
  },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
