import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/mahjong-mobile/',
  test: { include: ['tests/**/*.test.ts'] },
});
