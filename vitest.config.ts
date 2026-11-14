import { defineConfig } from 'vitest/config';

// Kept apart from vite.config.ts so tests don't load the Devvit build plugin.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Plate generation runs the solver; on GitHub's runners, beside the
    // parallel build and type-check, a test that makes six plates passed
    // 5 s (the default) and failed CI.
    testTimeout: 30_000,
  },
});
