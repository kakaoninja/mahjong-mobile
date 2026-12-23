import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/mahjong-mobile/',
  plugins: [
    VitePWA({
      // A new version waits until every tab is closed. It never reloads a running game.
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Mahjong',
        short_name: 'Mahjong',
        id: '/mahjong-mobile/',
        start_url: '/mahjong-mobile/',
        scope: '/mahjong-mobile/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#2f4a3c',
        theme_color: '#2f4a3c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,txt,webmanifest}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/licences\.txt$/],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
