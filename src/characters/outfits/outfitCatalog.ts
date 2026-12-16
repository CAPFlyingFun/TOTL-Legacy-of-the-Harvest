/* =====================================================================
   v0.3.127 THE CLOTHING LIBRARY'S OUTFITS, DOWNLOADED ON DEMAND (Trello 02.05-C).
   ---------------------------------------------------------------------
   Joshua, Task 02.05-C: "ALL 45 outfits are offered, but each is DOWNLOADED ON DEMAND: only their preview pictures ship
   with the game ... The list shows every outfit's preview, its name, its size and a download icon. Joshua can look
   through them and download one, or pass. A downloaded outfit is kept on the device (works offline) and can be worn;
   it can also be removed again. Outfits not downloaded cost nothing."

   THE FILES: public/clothing/, brought in from Galaxy Defenders' exports/clothing-library with its own copy_outfit.py
   (every picture an outfit needs in its own folder: nothing points at GDM at runtime). `catalog.json` (written with
   them) lists each outfit: its name, body, folder, palette, the size of its own files and its preview pictures.

   ON THE DEVICE: each outfit's own files are in the build's device-files.json as group `outfit:<folder>` with their
   fingerprints, and are kept in the same store as the characters (pwa/deviceFiles.ts; the service worker answers from
   it, so a kept outfit plays offline). They are never part of Settings → On this device's "Everything". The previews
   ship with the game (the service worker's install list).

   `npm run dev` has no device list: every outfit is simply fetched from the dev server when worn ('here').
   ===================================================================== */
import { deviceList, dropKept, keepFiles, keptOf, urlOf, type DeviceFile } from '../../pwa/deviceFiles';

/** One outfit of the library (public/clothing/catalog.json). */
export interface OutfitEntry {
  readonly name: string;
  /** its look in GDM */
  readonly id: string;
  readonly body: 'female' | 'male';
  /** its folder (what a character keeps): 'Female/ARCH-Research-Suit-M1' */
  readonly folder: string;
  readonly family: string | null;
  readonly neck: string | null;
  /** an accent colour that takes the team's (M1-M3, John's black suit) */
  readonly palette: boolean;
  readonly twoTone: boolean;
  /** its own files (what downloading it costs), bytes */
  readonly bytes: number;
  readonly files: readonly string[];
  /** its preview pictures, from its folder ('previews/worn-front.jpg' ...) */
  readonly previews: readonly string[];
}

/** Where an outfit stands on this device. */
export type OutfitState = 'kept' | 'missing' | 'here';

const base = (): string => (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : './');
export const CLOTHING_DIR = (): string => `${base()}clothing/`;

let catalogOnce: Promise<readonly OutfitEntry[]> | null = null;
/** Every outfit, hers first then his, as the library lists them. */
export function outfitCatalog(): Promise<readonly OutfitEntry[]> {
  return (catalogOnce ??= (async () => {
    try {
      const r = await fetch(`${CLOTHING_DIR()}catalog.json`);
      if (!r.ok) throw new Error(String(r.status));
      return ((await r.json()) as { outfits: OutfitEntry[] }).outfits ?? [];
    } catch (e) { catalogOnce = null; console.warn('[outfits] no catalog', e); return []; }
  })());
}

/** The outfits a body can wear. */
export async function outfitsFor(body: 'female' | 'male'): Promise<readonly OutfitEntry[]> {
  return (await outfitCatalog()).filter((o) => o.body === body);
}
export async function outfitByFolder(folder: string): Promise<OutfitEntry | null> {
  return (await outfitCatalog()).find((o) => o.folder === folder) ?? null;
}

/** A preview picture's address (shipped with the game). */
export const previewUrl = (o: OutfitEntry, picture: string): string => `${CLOTHING_DIR()}${o.folder}/${picture}`;
/** The preview the list shows (the outfit worn from the front), or its first. */
export const mainPreview = (o: OutfitEntry): string | null => o.previews.find((p) => p.endsWith('worn-front.jpg')) ?? o.previews[0] ?? null;

/** An outfit's files in this build's device list (none in `npm run dev`). */
async function filesOf(o: OutfitEntry): Promise<DeviceFile[]> {
  return (await deviceList()).filter((f) => f.group === `outfit:${o.folder}`);
}

/** Is it kept on this device? ('here': no device list -- the dev server -- so it is fetched when worn.) */
export async function outfitState(o: OutfitEntry): Promise<OutfitState> {
  const files = await filesOf(o);
  if (!files.length) return 'here';
  const kept = await keptOf(files);
  return kept.size === files.length ? 'kept' : 'missing';
}

/** Every outfit's state at once (one look at the store). */
export async function outfitStates(list: readonly OutfitEntry[]): Promise<Map<string, OutfitState>> {
  const all = await deviceList(), out = new Map<string, OutfitState>();
  if (!all.length) { for (const o of list) out.set(o.folder, 'here'); return out; }
  const mine = all.filter((f) => f.group.startsWith('outfit:'));
  const kept = await keptOf(mine);
  for (const o of list) {
    const files = mine.filter((f) => f.group === `outfit:${o.folder}`);
    out.set(o.folder, !files.length ? 'here' : files.every((f) => kept.has(f.path)) ? 'kept' : 'missing');
  }
  return out;
}

/** Download an outfit and keep it (`progress(done, total)` in bytes). True if every file is now kept. */
export async function downloadOutfit(o: OutfitEntry, progress: (done: number, total: number) => void = () => {}): Promise<{ ok: boolean; full: boolean }> {
  const files = await filesOf(o);
  if (!files.length) return { ok: true, full: false };
  const r = await keepFiles(files, progress);
  return { ok: r.failed === 0, full: r.full };
}

/** Let an outfit's files go from this device (worn again only after downloading it again). */
export async function removeOutfit(o: OutfitEntry): Promise<void> {
  await dropKept(await filesOf(o));
}

/** The address an outfit's file is read from: with its fingerprint, so the device's kept copy answers. */
export async function outfitFileUrl(folder: string, file: string): Promise<string> {
  const path = `clothing/${folder}/${file}`;
  const f = (await deviceList()).find((d) => d.path === path);
  return f ? urlOf(f) : `${CLOTHING_DIR()}${folder}/${file}`;
}

/** "2.4 MB" */
export const sizeText = (bytes: number): string => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
