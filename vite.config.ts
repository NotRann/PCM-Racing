import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so a build can be hosted from any sub-path.
  base: './',
  build: { target: 'es2023', sourcemap: true, chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
