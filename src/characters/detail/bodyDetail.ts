/* =====================================================================
   characters/detail/bodyDetail.ts — A BODY'S DETAIL LEVELS, MADE AT RUNTIME FROM ITS ONE MODEL (v0.3.123, Task 02.05-B).

   Joshua, 2026-12-15: "only the max model, with its detail lowered in the game, the way GDM does it". GDM's way
   (fastHeroine.ts section 3, detailLevels.ts, detailWorker.ts), on TOTL's body mesh:
     • A LEVEL IS ONLY A LIGHTER TRIANGLE LIST over the SAME points (meshoptimizer's simplifyWithAttributes, in a worker):
       her skeleton, every shape (belly keys, the live shapes), skin weights, palette, appearance and clothing all fit
       it, because nothing but the list of triangles changes.
     • TWO SETS: the SHARP set (the camera within SHARP_WITHIN of her): head and face, hands, arms, bust, belly and navel
       kept at 100 %, her shoulder band at 60 %, the rest at the level; the PLAIN set (past SHARP_LEAVE): her shoulders
       at 30 %, the rest of her, belly too, at the level. (GDM: the shoulder band only on a female body.)
     • Only the last KEEP_LEVELS levels worn are kept, with 100 %; any other is let go (and made again if wanted: its
       triangle list is quick to make again in the worker).
   One of these a body FILE (the female body, its live version, the male body), shared by every copy of it: each copy
   asks for the key it wants and wears its index while it is drawn (humanCharacter.ts `wearDetail`).
   ===================================================================== */
import * as THREE from 'three';
import { DetailLevels, DetailMaker, sharpParts, shoulderPart, skinImportance, type ShapeMoves } from './detailLevels';

/** GDM fastHeroine.ts: the camera within this many metres of her middle: the sharp set; far again only past SHARP_LEAVE. */
export const SHARP_WITHIN = 12, SHARP_LEAVE = 12.5;
/** GDM fastHeroine.ts KEEP_LEVELS: levels kept made besides 100 % (the ones worn last). */
export const KEEP_LEVELS = 3;
/** GDM fastHeroine.ts: her shoulder band near the camera (sharp set) and far off (plain set), percent. */
export const SHOULDERS_NEAR_DETAIL = 60, SHOULDERS_DETAIL = 30;
/** A level's key: its percent for the sharp set, its percent + PLAIN_KEY for the plain one (GDM shapedBody.ts PLAIN_KEY). */
export const PLAIN_KEY = 1000;
export const keyOf = (detail: number, sharp: boolean): number => (detail >= 100 || sharp ? detail : detail + PLAIN_KEY);
export const detailOfKey = (key: number): number => (key >= PLAIN_KEY ? key - PLAIN_KEY : key);

/** Every number of an attribute as plain floats (the file's are packed: KHR_mesh_quantization). */
function floats(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): Float32Array {
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) {
    out[i * size] = a.getX(i);
    if (size > 1) out[i * size + 1] = a.getY(i);
    if (size > 2) out[i * size + 2] = a.getZ(i);
  }
  return out;
}

/**
 * GDM's shape names, as TOTL's bodies have them: the live version carries the Character Builder's own (`body:belly`,
 * `body:breastGrow`, `body:navelFlat`); the plain one its belly keys (the biggest belly, and its pregnancy, which
 * grows her bust too). A male body has none of them: his head, hands and arms alone are kept sharp.
 */
const SHAPE_NAMES: Readonly<Record<string, readonly string[]>> = {
  belly: ['body:belly', 'belly_200'],
  breastGrow: ['body:breastGrow', 'pregnant_200'],
  navelIn: [], navelOut: [], navelFlat: ['body:navelFlat'],
};

export class BodyDetail {
  private readonly maker = new DetailMaker();
  private readonly sharp: DetailLevels;
  private readonly plain: DetailLevels;
  /** each level's index, made (shared by every copy of this body) */
  private readonly indexes = new Map<number, THREE.BufferAttribute>();
  /** the keys worn last, latest first (KEEP_LEVELS of them kept besides 100 %) */
  private worn: number[] = [];
  /** how many copies wear each key now (a level worn by someone is never let go) */
  private readonly wearing = new Map<number, number>();
  private readonly waiting = new Set<number>();
  /** its full triangle list */
  readonly full: THREE.BufferAttribute;
  readonly fullTriangles: number;

  constructor(body: THREE.Mesh, female: boolean) {
    const g = body.geometry;
    const points = floats(g.getAttribute('position'), 3);
    const uvAttr = g.getAttribute('uv');
    const uv = uvAttr ? floats(uvAttr, 2) : null;
    const index = g.index ? Uint32Array.from(g.index.array as ArrayLike<number>) : Uint32Array.from({ length: points.length / 3 }, (_, i) => i);
    this.full = g.index ?? new THREE.BufferAttribute(index, 1);
    this.fullTriangles = index.length / 3;
    const box = new THREE.Box3().setFromArray(points);
    const dict = body.morphTargetDictionary ?? {}, moves = g.morphAttributes.position ?? [];
    const shape: ShapeMoves = (name) => {
      for (const n of SHAPE_NAMES[name] ?? [name]) { const at = dict[n]; if (at !== undefined && moves[at]) return moves[at]; }
      return undefined;
    };
    const importance = skinImportance(points, box, shape);
    // (GDM: her shoulders and neck at their own percent -- 60 near the camera, 30 far off; not on a male body)
    const shoulders = female ? shoulderPart(points, box) : null;
    this.maker.setMesh(0, points, index, box, uv, importance, sharpParts(points, box, shape), shoulders ? [{ points: shoulders, detail: SHOULDERS_NEAR_DETAIL }] : []);
    this.maker.setMesh(2, points, index, box, uv, importance, null, shoulders ? [{ points: shoulders, detail: SHOULDERS_DETAIL }] : []);
    this.sharp = new DetailLevels(this.maker, 0, index);
    this.plain = new DetailLevels(this.maker, 2, index);
  }

  /** The index of a level if it is made (null: being made now, worn once it is). 100 % at once. */
  request(key: number): THREE.BufferAttribute | null {
    if (detailOfKey(key) >= 100) return this.full;
    const have = this.indexes.get(key);
    if (have) return have;
    if (this.waiting.has(key)) return null;
    this.waiting.add(key);
    const detail = detailOfKey(key);
    (key >= PLAIN_KEY ? this.plain : this.sharp).get(detail).then((list) => {
      this.waiting.delete(key);
      this.indexes.set(key, new THREE.BufferAttribute(list, 1));
    }).catch((e: unknown) => { this.waiting.delete(key); console.warn(`[detail] ${detail}% could not be made`, e); });
    return null;
  }

  /** A copy puts a level on (and takes off the one it wore): the levels no one wears past the last KEEP_LEVELS let go. */
  wear(key: number, was: number | null): void {
    if (was === key) return;
    if (was !== null) this.wearing.set(was, Math.max(0, (this.wearing.get(was) ?? 0) - 1));
    this.wearing.set(key, (this.wearing.get(key) ?? 0) + 1);
    this.worn = [key, ...this.worn.filter((k) => k !== key)];
    for (const old of this.worn.slice(KEEP_LEVELS)) {
      if (old === key || detailOfKey(old) >= 100 || (this.wearing.get(old) ?? 0) > 0) continue;
      this.indexes.delete(old);
      this.worn = this.worn.filter((k) => k !== old);
    }
  }

  /** How many triangles a key draws (the readout), or null if not made. */
  triangles(key: number): number | null {
    if (detailOfKey(key) >= 100) return this.fullTriangles;
    const i = this.indexes.get(key);
    return i ? i.count / 3 : null;
  }

  /** levels made now (the readout and the tests) */
  get made(): number[] { return [...this.indexes.keys()]; }

  dispose(): void { this.maker.dispose(); this.indexes.clear(); }
}
