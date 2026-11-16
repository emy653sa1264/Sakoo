import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    setupFiles: ['test/setup-env.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
  resolve: { alias: { '@seko/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)) } },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
