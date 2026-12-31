import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: 'dist',
    chunkSizeWarningLimit: 1100,
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
