// characters/live/shapeCache.ts
// ------------------------------------------------------------
// v0.3.58 HER LIVE SHAPE KEPT ON THE DEVICE, by belly (Joshua: the other characters "frozen live to hold the
// visuals"). Once the live body has given a pregnant Mary her shape at a belly (its first two settled readings), her
// drawn body's points and normals at that belly are kept here (about 0.8 MB a belly). The next match with that belly
// takes them straight from here: no Character Builder to open for a frozen character, and your own character is in
// her exact shape from the very first frame while her live body opens.
// (v0.3.77 shape-v2, v0.3.79 shape-v3: her points follow the live body by point number; v0.3.80 shape-v4: her normals are
// the builder's own and her soft belly's rest is in her points: shapes kept before are made again.)
// Kept in the browser's store `totl-shapes`; keyed by her body file's fingerprint and the builder's version, so a new
// body file or builder makes them again by themselves.
// ------------------------------------------------------------
import { characterUrl } from '../../pwa/deviceFiles';

declare const __CCBS_VERSION__: string;
const STORE = 'totl-shapes';
/** At most this many bellies kept (the oldest let go of first). */
const KEEP = 24;

export interface KeptShape { points: Float32Array; normals: Float32Array }

const memory = new Map<string, KeptShape>();
const supported = (): boolean => typeof caches !== 'undefined' && typeof location !== 'undefined';
// (v0.3.103, the look agent: her BUILD in the key too -- a height, width or shape changes her base shape, and the shape
//  kept is her drawn one: characters/appearance/characterBuild.ts. '' as made: the same keys as before)
function keyOf(belly: number, pregnant: boolean, build = ''): string {
  let v = 'dev';
  try { v = typeof __CCBS_VERSION__ === 'string' ? __CCBS_VERSION__ : 'dev'; } catch { /* (tests) */ }
  const rev = characterUrl('', 'female-hd-live.glb').split('?r=')[1] ?? 'none';
  return `shape-v4/${rev}/${v}/${Math.round(belly)}-${pregnant ? 'p' : 'n'}${build ? `-${encodeURIComponent(build)}` : ''}`;
}
const urlOf = (key: string): string => new URL(`__totl-shapes/${key}`, location.href).href;

/** Her kept shape at this belly, or null (from the page's memory first, then the device). */
export async function keptShape(belly: number, pregnant: boolean, build = ''): Promise<KeptShape | null> {
  const key = keyOf(belly, pregnant, build), hit = memory.get(key);
  if (hit) return hit;
  if (!supported()) return null;
  try {
    const r = await (await caches.open(STORE)).match(urlOf(key));
    if (!r) return null;
    const buf = new Float32Array(await r.arrayBuffer()), n = buf.length / 2;
    const shape = { points: buf.slice(0, n), normals: buf.slice(n) };
    memory.set(key, shape);
    return shape;
  } catch { return null; }
}

/** Keep her shape at this belly (best effort). */
export async function keepShape(belly: number, pregnant: boolean, shape: KeptShape, build = ''): Promise<void> {
  const key = keyOf(belly, pregnant, build);
  const copy = { points: shape.points.slice(), normals: shape.normals.slice() };
  memory.set(key, copy);
  if (!supported()) return;
  try {
    const store = await caches.open(STORE);
    const all = new Float32Array(copy.points.length + copy.normals.length);
    all.set(copy.points); all.set(copy.normals, copy.points.length);
    await store.put(urlOf(key), new Response(all.buffer, { headers: { 'Content-Type': 'application/octet-stream' } }));
    const keys = await store.keys();
    for (let i = 0; i < keys.length - KEEP; i++) await store.delete(keys[i]);
  } catch { /* (no room: it is read from the builder again next time) */ }
}

/** (Settings → Clear kept files, tests) let go of every kept shape. */
export async function clearShapes(): Promise<void> {
  memory.clear();
  if (supported()) await caches.delete(STORE);
}
