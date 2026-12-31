import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    // One jsdom per worker, each test file still in its own context: ~6× faster than a new
    // jsdom per file (275 s → 45 s on 4 cores, 2026-12-07).
    pool: 'vmThreads',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    // The mock server answers at once in unit tests.
    env: { NEXT_PUBLIC_API_MOCK_LATENCY_MS: '0' },
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    css: true,
    // Measuring (npm run test:coverage) makes every test about three times slower.
    ...(process.argv.includes('--coverage') ? { testTimeout: 30_000 } : {}),
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.d.ts', 'src/types/**'],
      reporter: ['text-summary', 'html'],
      // Just under what was measured (2026-12-31): raise them as it grows, never lower them.
      thresholds: { statements: 54, branches: 46, functions: 48, lines: 54 },
    },
  },
});
