import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'sandbox.html'] } },
  test: { testTimeout: 60000 },
});
