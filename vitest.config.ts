import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts so tests never load the dev-server plugins or read .env.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
