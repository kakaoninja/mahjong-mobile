import { defineConfig } from '@playwright/test';

// The end-to-end tests run against the production build: `npm run build` first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  use: { baseURL: 'http://localhost:4173/mahjong-mobile/' },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/mahjong-mobile/',
    reuseExistingServer: false,
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    // Firefox runs only the animation measurements and the start of the fall; isMobile is not supported there.
    { name: 'firefox', testMatch: /(animation|fall)\.spec\.ts/, use: { browserName: 'firefox', viewport: { width: 1280, height: 800 } } },
  ],
});
