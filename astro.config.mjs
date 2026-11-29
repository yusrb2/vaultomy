import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { AstroPWAIntegration } from '@vite-pwa/astro';

export default defineConfig({
  output: 'static',
  integrations: [
    AstroPWAIntegration({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      manifest: false,
      includeAssets: ['favicon.svg', 'manifest.webmanifest', 'icons/*.png'],
      generateSW: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            urlPattern: /\.(?:js|css|woff2?|svg|png|ico)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'vaultomy-static-cache',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
