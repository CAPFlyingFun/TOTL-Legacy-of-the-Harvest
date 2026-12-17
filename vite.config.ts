/* Vite build config.
   base './' = all paths relative, so the same build works on GitHub Pages
   (https://capflyingfun.github.io/TOTL-Legacy-of-the-Harvest/) and locally. */
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

/* v0.3.56 THE CHARACTER BUILDER, LIVE (ccbs/): a copy of the Custom Character Builder System's code, never edited by
   hand (ccbs/COPIED_FROM.md), read through the "@ccbs" alias, as PocketForge and Galaxy Defenders read theirs.
   v0.3.57: ITS FILES ARE COPIED TOO (as Galaxy Defenders copies Char_B's): the ones a pregnant Mary's live body reads,
   from the same builder commit, in public/ccbs/ (about 29 MB). The builder's loader builds every address from
   `import.meta.env.BASE_URL`, which is changed here (as the file is read) to TOTL's own `./ccbs/`: the files always
   match the code, come from TOTL's own site, and play offline. */
const CCBS_SRC = resolve(process.cwd(), 'ccbs/src').split('\\').join('/');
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
      return { code: code.replaceAll('import.meta.env.BASE_URL', `((globalThis).__TOTL_CCBS_SITE__ ?? './ccbs/')`), map: null };
    }
  };
}

/* v0.3.57 THE BIG FILES KEPT ON THE DEVICE (src/pwa/deviceFiles.ts): the characters, the builder's files and the live
   body's code. Each one's FINGERPRINT (a hash of its contents) goes in its address (`?r=`), so a file kept on the phone
   is used until its contents change, and only the changed ones are downloaded again. */
const fingerprint = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = resolve(dir, name);
    if (statSync(full).isDirectory()) out.push(...filesUnder(full)); else out.push(full);
  }
  return out;
}
const tableOf = (dir: string) => {
  const rev: Record<string, string> = {}, size: Record<string, number> = {};
  for (const full of filesUnder(resolve(process.cwd(), dir))) {
    const key = relative(resolve(process.cwd(), dir), full).split('\\').join('/');
    rev[key] = fingerprint(full); size[key] = statSync(full).size;
  }
  return { rev, size };
};
/** The builder's files, keyed as its loader asks for them (models/..., fabrics/...). */
const CCBS_FILES = tableOf('public/ccbs');
/** TOTL's character files, keyed by file name (library.ts). */
const CHARACTER_FILES = tableOf('public/assets/characters');
/** Which match needs a character file: Mary's, John's, or the live body's. */
// (v0.3.123 one model a body, female-hd / male-hd: the female body is Mary's group, the male John's; appearance/ keeps its names)
const groupOf = (name: string): 'mary' | 'john' | 'live' => (/^female-hd-live\.glb$|^female-hd\.json$/.test(name) ? 'live' : /^(male|appearance\/john)/.test(name) ? 'john' : 'mary');
/* v0.3.127 THE CLOTHING LIBRARY (public/clothing/, GDM's exports/clothing-library brought in by its copy_outfit.py;
   catalog.json lists them): every outfit's files are DOWNLOADED ON DEMAND, one outfit at a time, when the player asks
   (the appearance editor), and kept in the same store as the characters; only their preview pictures ship with the
   game. Group 'outfit:<folder>' (never part of Settings → On this device's "Everything"). */
const CLOTHING_FILES = tableOf('public/clothing');
const outfitGroupOf = (name: string): string | null => {
  const m = /^((?:Female|Male)\/[^/]+)\/(?!previews\/)/.exec(name);
  return m ? `outfit:${m[1]}` : null;
};
const LIVE_CODE = /^assets\/(liveBody|creaseWorker|meshopt|basis_transcoder|KTX2Loader)/;

/** device-files.json: every big file, its fingerprint, size and group (the live body's code: hashed names, known only now). */
function deviceFilesList(): Plugin {
  return {
    name: 'write-device-files',
    generateBundle(_options, bundle) {
      const files: { path: string; rev: string; bytes: number; group: string }[] = [];
      for (const [name, rev] of Object.entries(CHARACTER_FILES.rev))
        files.push({ path: `assets/characters/${name}`, rev, bytes: CHARACTER_FILES.size[name], group: groupOf(name) });
      for (const [name, rev] of Object.entries(CCBS_FILES.rev))
        // (v0.3.103 the hairstyles' files: no match waits for them, each fetched and kept when first worn -- but Nathan's own
        //  side part, worn by default, comes with John's files; v0.3.104: so does Jerry's crew cut, worn by default in every
        //  2v2 and every 1v1 Nathan plays)
        files.push({ path: `ccbs/${name}`, rev, bytes: CCBS_FILES.size[name], group: /^models\/hair\/male\/(side-part|crew)(-light)?\.glb$/.test(name) ? 'john' : name.startsWith('models/hair/') ? 'hair' : 'live' });
      for (const [name, rev] of Object.entries(CLOTHING_FILES.rev)) {
        const group = outfitGroupOf(name);
        if (group) files.push({ path: `clothing/${name}`, rev, bytes: CLOTHING_FILES.size[name], group });
      }
      for (const [name, out] of Object.entries(bundle)) {
        if (!LIVE_CODE.test(name)) continue;
        const body = out.type === 'chunk' ? out.code : out.source;
        files.push({ path: name, rev: '', bytes: typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength, group: 'live' });
      }
      this.emitFile({ type: 'asset', fileName: 'device-files.json', source: JSON.stringify({ files }) });
    }
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // (the builder's own build stamps, which its code reads: TOTL has none of its own)
    __BUILD_COMMIT__: JSON.stringify('in-totl'), __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    __RELAY_URL__: JSON.stringify(''), __PUBLIC_REV__: JSON.stringify(CCBS_FILES.rev), __PUBLIC_SIZE__: JSON.stringify(CCBS_FILES.size),
    // v0.3.57: TOTL's own character files' fingerprints (library.ts)
    __TOTL_CHARACTER_REV__: JSON.stringify(CHARACTER_FILES.rev),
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
    deviceFilesList(),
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
        globPatterns: ['**/*.{js,css,html,webp,png,svg,glb,json,woff2,mp3,obj}', 'clothing/*/*/previews/*.jpg'],   // (v0.3.72: + the sounds, ~1 MB; v0.3.75: + Joshua's marker)
        // version.json: always ask the network for this one. v0.3.30: the human
        // characters' files (about 3.5 MB) are NOT stored for offline play while
        // they are experimental: only a device that turns them on downloads them.
        // (v0.3.127 the clothing library: its catalog and every outfit's preview pictures ship; each outfit's own files
        //  are downloaded only when asked for: src/characters/outfits/outfitCatalog.ts)
        globIgnores: ['version.json', 'assets/characters/**', 'ccbs/**', 'clothing/*/*/*.*', 'clothing/bodies/**',
          // v0.3.56: the Character Builder's code (the live body's, a few MB): not stored at install (below)
          'assets/liveBody-*', 'assets/creaseWorker-*', 'assets/meshopt*', 'assets/basis_transcoder*', 'assets/KTX2Loader-*'],
        // v0.3.57 THE BIG FILES (the characters, the builder's files, the live body's code: about 40 MB): not stored at
        // install. Each is kept the first time a match needs it (behind a loading screen: src/pwa/deviceFiles.ts) or
        // ahead of time (Settings -> On this device), and after that it always comes from the device. Their addresses
        // carry their fingerprint (?r=), so a changed file has a new address: it is downloaded again, and the old copy
        // is let go of when the game starts (deviceFiles.ts). One store for all of them.
        runtimeCaching: [{
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/assets/characters/') || url.pathname.includes('/ccbs/')
            || (/\/clothing\/(Female|Male)\/[^/]+\/[^/]+$/.test(url.pathname))
            || /\/assets\/(liveBody|creaseWorker|meshopt|basis_transcoder|KTX2Loader)[^/]*$/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'totl-files', cacheableResponse: { statuses: [200] } }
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
  test: { environment: 'node', setupFiles: ['tests/setup.ts'], exclude: ['**/node_modules/**', '**/dist/**', '.claude/**', 'scratch/**'] }
} as any);
