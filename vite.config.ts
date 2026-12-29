import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

const commit = (): string => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'unknown';
  }
};

export default defineConfig({
  // Relative base so a build can be hosted from any sub-path.
  base: './',
  define: { __BUILD__: JSON.stringify(commit()) },
  build: { target: 'es2023', sourcemap: true, chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
