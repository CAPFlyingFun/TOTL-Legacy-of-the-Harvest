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
  build: {
    target: 'es2020', chunkSizeWarningLimit: 900,
    // v0.3.30: two pages: the game, and the human characters' isolated preview
    rollupOptions: {
      input: { main: 'index.html', characters: 'characters.html' },
      // three.js in its own file, shared by both pages (with two pages Rollup would otherwise name the shared chunk
      // after whichever of our modules it met first)
      output: { manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined) }
    }
  },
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
        globPatterns: ['**/*.{js,css,html,webp,png,svg,glb,json,woff2}'],
        // version.json: always ask the network for this one. v0.3.30: the human
        // characters' files (about 3.5 MB) are NOT stored for offline play while
        // they are experimental: only a device that turns them on downloads them.
        globIgnores: ['version.json', 'assets/characters/**'],
        // v0.3.33: the humans are the default now, so their files ARE kept for
        // offline play — on first use, not at install (only the characters you
        // actually see are downloaded), and refreshed in the background when a
        // newer copy is online (stale-while-revalidate).
        runtimeCaching: [{
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/assets/characters/'),
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'tovl-characters', expiration: { maxEntries: 40 } }
        }],
        // v0.3.29 FIX: by default every file under assets/ was treated as if its
        // name already changed with its content (true only for Vite's own hashed
        // .js/.css). Our hand-made art in public/assets/ (card images, models,
        // base sprites) was cached ONCE and never refreshed — phones kept the
        // v0.3.0 card art. Now only real hashed files skip the content check;
        // everything else gets a revision and updates with the app.
        dontCacheBustURLsMatching: /-[A-Za-z0-9_-]{8}\.(?:js|css)$/,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024
      }
    })
  ],
  test: { environment: 'node', setupFiles: ['tests/setup.ts'] }
} as any);
