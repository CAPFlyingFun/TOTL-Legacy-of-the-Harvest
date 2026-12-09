/* Vite build config.
   base './' = all paths relative, so the same build works on GitHub Pages
   (https://capflyingfun.github.io/TOTL-Legacy-of-the-Harvest/) and locally. */
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
  plugins: [
    // Writes dist/version.json so an installed app can ask "is there a newer build?"
    {
      name: 'write-version-json',
      closeBundle() {
        mkdirSync('dist', { recursive: true });
        writeFileSync('dist/version.json', JSON.stringify({ version: pkg.version, built: new Date().toISOString() }));
      }
    },
    VitePWA({
      registerType: 'prompt',          // we show our own "update ready" dialog
      injectRegister: false,           // registered in src/pwa/pwa.ts
      manifest: {
        name: 'Team Orange vs Team Lettuce: Legacy of the Harvest',
        short_name: 'TOTL: Legacy',   // home-screen label; fits iOS without being cut off
        description: 'Territory battle: paint the arena orange or lettuce green.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#081522',
        theme_color: '#081522',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // Everything the game needs is cached for offline play.
        globPatterns: ['**/*.{js,css,html,webp,png,svg,glb,json}'],
        globIgnores: ['version.json'],  // always ask the network for this one
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024
      }
    })
  ],
  test: { environment: 'node' }
} as any);
