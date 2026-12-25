import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['test/temp.ts'],
    // The end-to-end test launches a browser.
    testTimeout: 60_000,
  },
});
