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
        replacement: path.resolve(here, 'web/src/screens/registry.static.ts'),
      },
    ],
  },
  plugins: [react()],
  define: { __SSR__: 'true' },
  build: {
    ssr: 'web/src/entry-server.tsx',
    outDir: 'dist-ssr',
    emptyOutDir: true,
    rollupOptions: { output: { format: 'es' } },
  },
});
