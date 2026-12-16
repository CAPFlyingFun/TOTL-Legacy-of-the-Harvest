/* =====================================================================
   v0.3.57 THE BIG FILES, KEPT ON THIS DEVICE.
   Joshua, 2026-12-10: "add the ability to download and store locally and
   have it read first and if any saved file is old or a newer exists, it
   will update and first time starting a game with a new model or object,
   it will always show a loading screen and save locally after first load"
   … "copy/download all the files needed to play locally and where it could
   still work and play offline (like how we have PocketForge set up and GDM
   now)".

   THE FILES (device-files.json, written by the build, vite.config.ts): the
   characters (Mary's, John's), and a pregnant Mary's live body (her live
   version, the Character Builder's files copied into public/ccbs/, its code).
   About 40 MB in all; none of it is stored when the game installs.

   HOW (as Galaxy Defenders keeps its files, core/keepOnDevice.ts):
   • PHONE FIRST: each is kept in the store `totl-files` (the service worker
     answers from it first, vite.config.ts runtimeCaching), the first time a
     match needs it (behind the loading screen, ui/matchLoading.ts) or ahead
     of time (Settings → On this device).
   • ONLY WHAT CHANGED: each one's address carries a fingerprint of its
     contents (?r=). A new version with a changed file asks for a new
     address: that file is downloaded again, and the old copy is let go of
     when the game starts (tidyKept). Unchanged files are never fetched again.
   • OFFLINE: once kept, a match needs no signal.
   Only in the built game: `npm run dev` has no list (nothing to keep).
   ===================================================================== */

declare const __TOTL_CHARACTER_REV__: Record<string, string> | undefined;

/** (v0.3.103 'hair': the hairstyles' files, fetched when first worn: no match waits for them) */
export type FileGroup = 'mary' | 'john' | 'live' | 'hair' | `outfit:${string}`;
/** v0.3.127 an outfit's own files (the clothing library: characters/outfits/outfitCatalog.ts), each downloaded only when asked for */
export const isOutfitGroup = (g: string): boolean => g.startsWith('outfit:');
export interface DeviceFile { path: string; rev: string; bytes: number; group: FileGroup }
export interface KeptStatus { have: number; total: number; haveBytes: number; totalBytes: number; supported: boolean }

/** The store the service worker reads the big files from (vite.config.ts). */
export const STORE = 'totl-files';
/** Stores of v0.3.30–v0.3.56, now one store: let go of. */
const OLD_STORES = ['tovl-characters', 'totl-live-code'];

/** A character file's address with its fingerprint (library.ts). */
export function characterUrl(dir: string, name: string): string {
  let rev = '';
  try { rev = (typeof __TOTL_CHARACTER_REV__ === 'object' && __TOTL_CHARACTER_REV__?.[name]) || ''; } catch { /* (tests: no table) */ }
  return `${dir}${name}${rev ? `?r=${rev}` : ''}`;
}

const supported = (): boolean => typeof caches !== 'undefined' && typeof document !== 'undefined';
export const urlOf = (f: DeviceFile): string => new URL(f.path + (f.rev ? `?r=${f.rev}` : ''), document.baseURI).href;

let list: Promise<DeviceFile[]> | null = null;
/** This version's list (kept with the game for offline: the service worker stores it at install). */
export function deviceList(): Promise<DeviceFile[]> {
  return (list ??= (async () => {
    try {
      const r = await fetch(new URL('device-files.json', document.baseURI).href);
      if (!r.ok) return [];
      return ((await r.json()) as { files: DeviceFile[] }).files ?? [];
    } catch { list = null; return []; }
  })());
}

async function keptSet(): Promise<Set<string>> {
  const store = await caches.open(STORE);
  return new Set((await store.keys()).map((r) => r.url));
}

/** The files of these groups not on the device yet. */
export async function missingOf(groups: readonly FileGroup[]): Promise<DeviceFile[]> {
  if (!supported() || !groups.length) return [];
  const files = (await deviceList()).filter((f) => groups.includes(f.group));
  const kept = await keptSet();
  return files.filter((f) => !kept.has(urlOf(f)));
}

export async function keptStatus(): Promise<KeptStatus> {
  const s: KeptStatus = { have: 0, total: 0, haveBytes: 0, totalBytes: 0, supported: supported() };
  if (!s.supported) return s;
  const files = await deviceList(), kept = await keptSet();
  for (const f of files) {
    // (v0.3.127 the outfits are counted on their own, in the appearance editor: never part of "everything")
    if (isOutfitGroup(f.group)) continue;
    s.total++; s.totalBytes += f.bytes;
    if (kept.has(urlOf(f))) { s.have++; s.haveBytes += f.bytes; }
  }
  return s;
}

/** One download at a time, whoever asks (the loading screen and Settings share it). */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

/**
 * Download these files and keep them. `onProgress(doneBytes, totalBytes)` as the bytes come in. A file that fails is
 * left out (tried again next time); `failed` says how many. `stop()` true stops before the next file.
 */
export function keepFiles(files: readonly DeviceFile[], onProgress: (done: number, total: number) => void, stop: () => boolean = () => false): Promise<{ failed: number; full: boolean }> {
  return inTurn(async () => {
    const total = files.reduce((n, f) => n + f.bytes, 0);
    let done = 0, failed = 0, full = false;
    onProgress(0, total);
    if (!supported()) return { failed: files.length, full };
    navigator.storage?.persist?.().catch(() => {});
    const store = await caches.open(STORE);
    for (const f of files) {
      if (stop()) break;
      const url = urlOf(f), base = done;
      try {
        if (!(await store.match(url))) {
          const r = await fetch(url, { cache: 'no-store' });
          if (!r.ok || !r.body) throw new Error(String(r.status));
          // read as it comes, for the bar
          const reader = r.body.getReader(), parts: Uint8Array[] = [];
          let got = 0;
          for (;;) {
            const { done: end, value } = await reader.read();
            if (end) break;
            parts.push(value); got += value.byteLength;
            onProgress(base + Math.min(got, f.bytes), total);
          }
          const headers = new Headers({ 'Content-Type': r.headers.get('Content-Type') ?? 'application/octet-stream', 'Content-Length': String(got) });
          await store.put(url, new Response(new Blob(parts as BlobPart[]), { status: 200, headers }));
        }
      } catch (e) {
        failed++;
        if ((e as Error)?.name === 'QuotaExceededError') { full = true; break; }
      }
      done = base + f.bytes;
      onProgress(done, total);
    }
    return { failed, full };
  });
}

/** v0.3.127 Let go of these kept files (an outfit removed in the appearance editor). */
export async function dropKept(files: readonly DeviceFile[]): Promise<void> {
  if (!supported()) return;
  await inTurn(async () => {
    const store = await caches.open(STORE);
    for (const f of files) await store.delete(urlOf(f));
  });
}

/** v0.3.127 Which of these files are kept on the device now. */
export async function keptOf(files: readonly DeviceFile[]): Promise<Set<string>> {
  if (!supported()) return new Set();
  const kept = await keptSet();
  return new Set(files.filter((f) => kept.has(urlOf(f))).map((f) => f.path));
}

/**
 * At start: let go of every kept copy this version no longer asks for (an older file, now changed), and of the older
 * stores. Never touches a file this version uses.
 */
export async function tidyKept(): Promise<void> {
  if (!supported()) return;
  try {
    for (const name of await caches.keys())
      if (OLD_STORES.includes(name) || name.startsWith('ccbs-files-v')) await caches.delete(name);
    const files = await deviceList();
    if (!files.length) return;   // (no list: nothing known, nothing let go of)
    const wanted = new Set(files.map(urlOf));
    const store = await caches.open(STORE);
    for (const req of await store.keys()) if (!wanted.has(req.url)) await store.delete(req);
  } catch { /* best effort */ }
}

/** Let go of every kept file (downloaded again when a match needs it). */
export async function clearKept(): Promise<void> {
  if (supported()) await inTurn(() => caches.delete(STORE));
  // (v0.3.58: and her kept live shapes: characters/live/shapeCache.ts)
  if (supported()) await caches.delete('totl-shapes');
}

/** The groups a match needs for these looks: each character's, and the live body's for a pregnant Mary. */
export function groupsFor(on: boolean, looks: readonly { character: 'mary' | 'john'; pregnant: boolean }[]): FileGroup[] {
  if (!on) return [];
  const g = new Set<FileGroup>();
  for (const l of looks) {
    g.add(l.character);
    if (l.character === 'mary' && l.pregnant) g.add('live');
  }
  return [...g];
}

/* ---- Settings → On this device: Only what I use / Everything ---- */
export type KeepAhead = 'used' | 'all';
const AHEAD_KEY = 'tovl-keep-ahead';
export function keepAhead(): KeepAhead { try { return localStorage.getItem(AHEAD_KEY) === 'used' ? 'used' : 'all'; } catch { return 'all'; } }
export function setKeepAhead(v: KeepAhead): void { try { localStorage.setItem(AHEAD_KEY, v); } catch { /* no storage */ } }
