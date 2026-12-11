/* Vite build config.
   base './' = all paths relative, so the same build works on GitHub Pages
   (https://capflyingfun.github.io/TOTL-Legacy-of-the-Harvest/) and locally. */
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

/* v0.3.56 THE CHARACTER BUILDER, LIVE (ccbs/): a copy of the Custom Character Builder System's code, never edited by
   hand (ccbs/COPIED_FROM.md), read through the "@ccbs" alias, as PocketForge and Galaxy Defenders read theirs. Its
   models and pictures are NOT copied: the builder's loader builds every address from `import.meta.env.BASE_URL`, which
   is changed here (as the file is read) to the builder's own site, the same website as TOTL; the service worker keeps
   them on the device (workbox below: `ccbs-files-v<version>`). */
const CCBS_SRC = resolve(process.cwd(), 'ccbs/src').split('\\').join('/');
const CCBS_SITE = process.env.TOTL_CCBS_SITE || 'https://capflyingfun.github.io/Custom-Character-Builder-System/';
const CCBS_VERSION = (JSON.parse(readFileSync('./ccbs/package.json', 'utf8')) as { version: string }).version;
function ccbs(): Plugin {
  return {
    name: 'totl-ccbs',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0].split('\\').join('/');
      if (!file.startsWith(CCBS_SRC + '/')) return null;
      if (!code.includes('import.meta.env.BASE_URL')) {
        if (file.endsWith('/assets/assets.ts')) this.error('ccbs/src/assets/assets.ts no longer reads import.meta.env.BASE_URL: update the ccbs() plugin in vite.config.ts.');
        return null;
      }
      // (a test page can point it elsewhere: window.__TOTL_CCBS_SITE__)
      return { code: code.replaceAll('import.meta.env.BASE_URL', `((globalThis).__TOTL_CCBS_SITE__ ?? ${JSON.stringify(CCBS_SITE)})`), map: null };
    }
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // (the builder's own build stamps, which its code reads: TOTL has none of its own)
    __BUILD_COMMIT__: JSON.stringify('in-totl'), __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __RELAY_URL__: JSON.stringify(''), __PUBLIC_REV__: JSON.stringify({}), __PUBLIC_SIZE__: JSON.stringify({}),
    __KEEP_LIST__: JSON.stringify([]), __CCBS_PREVIEW__: 'false', __CCBS_VERSION__: JSON.stringify(CCBS_VERSION)
  },
  resolve: { alias: { '@ccbs': resolve(process.cwd(), 'ccbs/src') } },
  build: {
    target: 'es2020', chunkSizeWarningLimit: 900,
    // v0.3.30: two pages: the game, and the human characters' isolated preview
    rollupOptions: {
      input: { main: 'index.html', characters: 'characters.html' },
      // three.js in its own file, shared by both pages (with two pages Rollup would otherwise name the shared chunk
      // after whichever of our modules it met first)
      // (v0.3.56: three.js's CORE only: its add-ons go with what uses them, so the Character Builder's KTX2 loader and
      //  friends stay in the live body's own files, loaded only for a pregnant woman)
      output: { manualChunks: (id: string) => (id.includes('node_modules/three/build/') ? 'three' : undefined) }
    }
  },
  plugins: [
    ccbs(),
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
        globIgnores: ['version.json', 'assets/characters/**',
          // v0.3.56: the Character Builder's code (the live body's, a few MB): not stored at install, only when a pregnant
          // woman first needs it (runtime cache below)
          'assets/liveBody-*', 'assets/creaseWorker-*', 'assets/meshopt*', 'assets/basis_transcoder*', 'assets/KTX2Loader-*'],
        // v0.3.33: the humans are the default now, so their files ARE kept for
        // offline play — on first use, not at install (only the characters you
        // actually see are downloaded), and refreshed in the background when a
        // newer copy is online (stale-while-revalidate).
        runtimeCaching: [{
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/assets/characters/'),
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'tovl-characters', expiration: { maxEntries: 40 } }
        }, {
          // v0.3.56: the Character Builder's model files (about 30 MB for Mary), only for a pregnant woman's live body:
          // downloaded the first time one is used, then kept on the device and never fetched again until TOTL takes a
          // newer copy of the builder (a new cache name: the old one is cleared, src/pwa/pwa.ts)
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/Custom-Character-Builder-System/'),
          handler: 'CacheFirst',
          options: { cacheName: `ccbs-files-v${CCBS_VERSION}`, expiration: { maxEntries: 200 }, cacheableResponse: { statuses: [0, 200] } }
        }, {
          // (the live body's own code: hashed names, so kept as they are)
          urlPattern: ({ url }: { url: URL }) => /\/assets\/(liveBody|creaseWorker|meshopt|basis_transcoder|KTX2Loader)[^/]*$/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'totl-live-code', expiration: { maxEntries: 30 } }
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
