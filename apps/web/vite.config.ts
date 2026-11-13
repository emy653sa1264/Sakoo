/// <reference types="vitest/config" />
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { cachePolicyFor } from './src/features/pwa/cache-rules.ts';
import { swOfflineSource } from './src/features/pwa/sw-offline-source.ts';

const WEEK_SECONDS = 7 * 24 * 60 * 60;

/** Integer build id: CI passes BUILD_NUMBER, otherwise unix seconds at build time. */
const appBuild = Number.parseInt(process.env.BUILD_NUMBER ?? '', 10) || Math.floor(Date.now() / 1000);

/**
 * Workbox serialises a function urlPattern with toString(), so it must be self-contained.
 * cachePolicyFor is written that way; we embed ITS OWN source, so the unit-tested table and the
 * routing inside the generated sw.js cannot drift.
 */
const isNetworkFirst = new Function(
  `return ({ url, request }) => (${cachePolicyFor.toString()})(url, request.method) === 'network-first';`,
)() as (ctx: { url: URL; request: Request }) => boolean;

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify(appBuild) },
  plugins: [
    {
      // Writes sw-offline.js (imported by the service worker) from the shared route list.
      name: 'sakko-sw-offline',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'sw-offline.js', source: swOfflineSource() });
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'سکو',
        short_name: 'سکو',
        lang: 'fa',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#0B3D91',
        background_color: '#F7F9FC',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,webmanifest}'],
        // Navigations are answered by the generated sw-offline.js (network; offline: shell for public routes, else offline.html).
        navigateFallback: null,
        importScripts: ['sw-offline.js'],
        cleanupOutdatedCaches: true,
        // Only the allow-listed public GETs are ever runtime-cached. Everything else (auth, panel,
        // documents, registration, profile, admin, unknown /api, signed storage URLs, non-GET) has
        // NO route here, so the browser goes straight to the network and nothing is stored.
        runtimeCaching: [
          {
            urlPattern: isNetworkFirst,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'public-api',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 50, maxAgeSeconds: WEEK_SECONDS },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: {
    port: 5174,
    proxy: {
      // The API serves everything under /api (same origin, no CORS): proxy without rewrite.
      '/api': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    css: false,
    testTimeout: 10_000,
    env: { VITE_API_URL: 'http://test.local' },
  },
});
