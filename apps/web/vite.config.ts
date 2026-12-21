import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { prerender } from './plugins/prerender.ts';
import { seo, siteOrigin } from './plugins/seo.ts';
import { APP_NAME, APP_TAGLINE } from './src/brand.ts';

const root = import.meta.dirname;

const shared = {
  resolve: {
    // use the engine's source directly: no build step in between, one copy of the code
    alias: { '@ascii-ai/core': resolve(root, '../../packages/core/src/index.ts') },
  },
  // Excalidraw's build checks this at runtime
  define: { 'process.env.IS_PREACT': JSON.stringify('false') },
};

export default defineConfig(({ mode }) => ({
  ...shared,
  server: { fs: { allow: [resolve(root, '../..')] } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        app: resolve(root, 'app/index.html'),
        guide: resolve(root, 'guide/index.html'),
      },
    },
  },
  plugins: [
    react(),
    seo(siteOrigin(loadEnv(mode, root, ''))),
    prerender(root, shared),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: APP_TAGLINE,
        start_url: '/app/',
        scope: '/',
        display: 'standalone',
        background_color: '#0b1120',
        theme_color: '#5b5bd6',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}', 'fonts/Excalifont/*.woff2', 'fonts/Assistant/*.woff2'],
        // Excalidraw lazily loads Mermaid, KaTeX and its translations for features we don't use;
        // they are cached on first use instead of being precached.
        globIgnores: ['og.png', '**/assets/*Diagram*', '**/assets/katex*', '**/assets/cytoscape*', '**/assets/mermaid*', '**/assets/*-[A-Z][A-Z]-*.js', '**/assets/dagre*', '**/assets/d3-*'],
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/'), handler: 'CacheFirst', options: { cacheName: 'lazy-assets' } },
        ],
        navigateFallbackDenylist: [/^\/fonts\//, /^\/(robots\.txt|sitemap\.xml|og\.png)$/],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
}));
