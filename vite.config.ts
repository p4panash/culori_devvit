import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devvit } from '@devvit/start/vite';

/**
 * `@devvit/analytics/server/reddit` re-exports a ready-built Express router
 * we don't use (our journey routes are Hono). Marking that one file free of
 * side effects lets the build drop it, and Express with it (PLAN §9.34).
 */
const unusedRouter = /@devvit[\\/]analytics[\\/]server[\\/]reddit[\\/]router\.js$/;

export default defineConfig({
  plugins: [
    react(),
    devvit({
      server: {
        build: {
          rollupOptions: {
            treeshake: { moduleSideEffects: (id) => !unusedRouter.test(id) },
          },
        },
      },
    }),
  ],
});
