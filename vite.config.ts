import { configDefaults, defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// On GitHub Pages a project site lives under /<repo>/. The deploy workflow
// sets BASE_PATH so the repo can be renamed without touching this file.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  test: {
    // Playwright golden flows (e2e/) run under @playwright/test, not Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
    // The PWA virtual module exists only in the plugin pipeline; alias it
    // to an inert stub for tests (SPEC-0004). Production builds unaffected.
    alias: {
      'virtual:pwa-register/react': fileURLToPath(
        new URL('./src/test/pwa-register-stub.ts', import.meta.url),
      ),
    },
  },
  plugins: [
    react(),
    VitePWA({
      // 'prompt' (SPEC-0004): a new build waits for the user's Reload
      // click in the update toast instead of swapping in mid-edit.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Website Builder',
        short_name: 'Builder',
        description: 'Build websites with a node tree and an artist-friendly inspector.',
        theme_color: '#121212',
        background_color: '#121212',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
});
