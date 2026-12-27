import { defineConfig } from '@playwright/test';

// Agents that test at the same time each need their own port.
const port = Number(process.env.E2E_PORT ?? 4173);
const url = `http://localhost:${port}/mahjong-mobile/`;

// The end-to-end tests run against the production build: `npm run build` first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // The tests mostly wait for animations and taps, so they need few cores. CI has 4.
  workers: process.env.CI ? 4 : 8,
  // Without the block, every test installs the service worker, which loads the whole app into its cache.
  use: { baseURL: url, serviceWorkers: 'block' },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    url,
    reuseExistingServer: false,
  },
  projects: [
    // Firefox runs only the animation measurements and the start of the fall; isMobile is not supported there.
    // It comes first: its few long tests would leave most workers idle at the end.
    {
      name: 'firefox',
      testMatch: /(animation|fall)\.spec\.ts/,
      use: {
        browserName: 'firefox',
        viewport: { width: 1280, height: 800 },
        // When several start at once on a slow machine, its check of the graphics can take too long, and then it turns WebGL off.
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
});
