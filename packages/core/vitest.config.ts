import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Excalidraw ships ESM that imports JSON without import attributes; let Vite transform it.
    server: { deps: { inline: [/@excalidraw/, /open-color/] } },
  },
});
