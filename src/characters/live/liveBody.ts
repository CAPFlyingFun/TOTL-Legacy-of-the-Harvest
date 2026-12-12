// characters/live/liveBody.ts
// ------------------------------------------------------------
// v0.3.56 (Phase 5) THE LIVE BODY of a pregnant woman: the Character Builder's own Character Room (ccbs/, a copy of the
// builder's code) opened out of sight and stepped, NEVER DRAWN. Its womb, baby, kicks, springs and the belly shape the
// builder gives her are read off it; what players see is mary-live.glb taking that shape (humanCharacter.ts).
//
// Followed from Galaxy Defenders: Motherlands (Game/src/heroine/fast/liveBody.ts: `takeShape`, the navel pushed out,
// the kicks) and PocketForge (src/ccbsLive/liveBody.ts and ccbsRoom.ts: the room opened from a saved character, its
// page-listener leak caught).
//
// IT OPENS BARE (GDM `bareLook`): no clothes, fabrics or hair (never seen), her light skin, and IN HER SNEAKERS: with
// no shoes the builder fits her whole skeleton inside her on every load, which froze the iPhone in GDM.
//
// IT OPENS AT HER BASE (belly 0 %, pregnancy off): its points then are `pointsAtBase`, what mary-live.glb's own points
// were exported against. Only then is she made pregnant and her belly set (the room's own PREGNANT button and BELLY
// slider), and each settled change read back: her body-shape weights, her skin's points (with her navel's push, as the
// builder's own readers add it) and the kicks, every frame.
// ------------------------------------------------------------
import * as THREE from 'three';
import { KICKS } from '@ccbs/sarahlab/softBody';
import { HAIR_STYLE_NONE } from '@ccbs/sarahlab/hairStyles';
import { readPregnancy } from '@ccbs/sarahlab/pregnancy';
import { navelOffsetOf } from '@ccbs/sarahlab/navelSoft';
import { jiggleOf, jiggleAt } from '@ccbs/sarahlab/softBody';
import { gameShapeWeights } from '@ccbs/sarahlab/gameSkin/gameShapes';
import { parseShape } from '@ccbs/actor/bodyShape';
import { SurfaceGrid } from '@ccbs/sarahlab/gameSkin/surfaceGrid';
import { SARAH_LAB_ACTION, SARAH_LAB_FIELD } from '@ccbs/sarahlab/sarahLabTool';
import type { CharacterBook } from '@ccbs/sarahlab/characterSaves';
import { openCcbsRoom, type CcbsRoom } from './ccbsRoom';
import { MARY_BODY, MARY_LOOK_NAME } from './maryLook';

export { KICKS };

/** Her belly follows once it has stayed put this long (seconds; GDM / PocketForge)... */
const BELLY_SETTLE = 0.35;
/** ...or, while it keeps changing, at most this often. */
const BELLY_EVERY = 1;
/**
 * HOW LONG AFTER A CHANGE HER SHAPE IS READ (seconds): GDM's 0.2 s for the room to settle, then the builder's crease
 * worker (its CREASE_SETTLE_MS, 120 ms, and the worker's own time), so a second reading a little later takes its answer.
 */
const SHAPE_SETTLE = [0.2, 0.9] as const;

/** Her shape as the builder has it: each body shape's weight, and her skin's points (x, y, z each, metres). */
export interface LiveShape {
  readonly belly: number;
  readonly pregnant: boolean;
  readonly weights: Readonly<Record<string, number>>;
  readonly points: Float32Array;
  /** v0.3.77 how far her womb pushes her navel out now (the builder's navelSoft `out`: 0 none .. 1 all of it) */
  readonly navelOut?: number;
}

export interface LiveBody {
  /** Run her insides on by `dt` seconds; afterwards `kickAt` / `kickDir` hold this frame's kicks. Returns ms taken. */
  step(dt: number): number;
  /** Each kick now: where on her skin (x, y, z in her rest frame, metres) and how far out (w, metres; 0 = none). */
  readonly kickAt: readonly THREE.Vector4[];
  /** Each kick's way out (x, y, z) and how wide it is (w, metres). */
  readonly kickDir: readonly THREE.Vector4[];
  kicking(): number;
  setBelly(percent: number): void;
  setPregnant(on: boolean): void;
  /** v0.3.78 read her shape again soon (a match borrowing the kept live body already in her look) */
  readAgain(): void;
  /** Her points at her base (0 %, pregnancy off): what each later reading is measured against. */
  readonly pointsAtBase: Float32Array;
  /** Her body-shape weights at her base, as THIS builder has them (what each later weight is measured against). */
  readonly weightsAtBase: Readonly<Record<string, number>>;
  /** A new reading of her shape since the last call (once settled after a change), or null. */
  takeShape(): LiveShape | null;
  /** Seconds it took to open. */
  readonly openedIn: number;
  /**
   * EACH OF `points` FOUND ON HER LIVE SKIN, BY PLACE (the builder's own way of laying a game skin on her:
   * gameSkin/surfaceGrid.ts, link.ts): the triangle of her live skin, at her base, nearest each point (facing her way,
   * within 4 cm), as its three corners and their weights. Whatever her live skin's points do, a point so linked does
   * too, however the builder numbers them. `normals` (her own, three a point) keep a point on its side of her.
   */
  link(points: Float32Array, normals: Float32Array): { at: Uint32Array; w: Float32Array; found: number; missed: number[] };
  /** The builder's own rule for a game skin's shape weights at a belly (gameSkin/gameShapes.ts), for her body controls. */
  gameWeights(belly: number): Record<string, number>;
  /** (tests) how far the builder's shader moves each of her points now, as its own CPU readers add it (jiggleAt). */
  shaderMoves(): Float32Array | null;
  /** The hidden room's own scene (never drawn by the game: for a test that draws it to check her shape against it). */
  readonly roomScene: THREE.Scene;
  dispose(): void;
}

const NAME = `${MARY_LOOK_NAME} (TOTL live body)`;

/** Her saved character with nothing on that is only for looking at (GDM `bareLook`), at her base: 0 %, not pregnant. */
export function bareBook(): CharacterBook {
  const body = MARY_BODY as Record<string, unknown>;
  const head = (body.head ?? {}) as Record<string, unknown>;
  const pregnancy = readPregnancy(body.pregnancy);
  return {
    version: 1,
    characters: [{
      name: NAME, savedAt: new Date(0).toISOString(),
      body: { ...body, bump: 0, pregnancy: { ...pregnancy, pregnant: false }, head: { ...head, hair: { ...((head.hair ?? {}) as object), style: HAIR_STYLE_NONE } } },
      // (a COMPLETE but empty set of clothes: a missing layer is taken off, an unknown outfit would put the default tee
      //  on; her sneakers ON: see the top of this file)
      clothes: { outfit: 'painted swimsuit', shirtLength: 0, layers: [null, null, null], garments: {}, detail: { nipple: null, navel: null }, shoes: 'sneakers' },
    }],
    outfits: [],
  } as unknown as CharacterBook;
}

/** The uniforms three.js keeps for a compiled material (the very objects the builder's shader patch put there). */
type Uniforms = Record<string, { value: unknown } | undefined>;

/**
 * Open her live body out of sight, at her base, then make her `pregnant` at `belly`. Slow (the first time, the
 * builder's files are downloaded: about 30 MB for Mary, kept on the device after): open it after she is drawn.
 */
export async function openLiveBody(renderer: THREE.WebGLRenderer, belly: number, pregnant: boolean, onProgress?: (stage: string) => void): Promise<LiveBody> {
  const began = performance.now();
  const room: CcbsRoom = await openCcbsRoom({ renderer, book: bareBook(), name: NAME, lightSkin: (globalThis as { __TOTL_LIVE_LIGHT__?: boolean }).__TOTL_LIVE_LIGHT__ ?? true, onProgress });
  // (never drawn, so its programs are made once here: the kicks' numbers are on her skin's compiled material)
  try { renderer.compile(room.scene, new THREE.PerspectiveCamera(30, 0.5, 1, 1000)); } catch { /* read below */ }
  let skin: THREE.SkinnedMesh | null = null, at: THREE.Vector4[] | undefined, dir: THREE.Vector4[] | undefined;
  room.model.traverse((n) => {
    const m = n as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || at) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const u = (renderer.properties.get(mat) as { uniforms?: Uniforms }).uniforms;
      const a = u?.uKickAt?.value as THREE.Vector4[] | undefined, d = u?.uKickDir?.value as THREE.Vector4[] | undefined;
      if (a && d) { skin = m; at = a; dir = d; return; }
    }
  });
  if (!skin || !at || !dir) { room.dispose(); throw new Error('her live body has no skin carrying the baby’s kicks (has the builder changed its skin shader?)'); }
  const body = skin as THREE.SkinnedMesh, A = at, D = dir;

  // READING HER SHAPE (GDM takeShape): her skin's body-shape weights by name, and her points (plus her navel's push)
  const names = Object.entries(body.morphTargetDictionary ?? {});
  const readShape = (belly: number, pregnant: boolean, into?: Float32Array): LiveShape => {
    const weights: Record<string, number> = {}, influence = body.morphTargetInfluences ?? [];
    for (const [name, index] of names) weights[name] = influence[index] ?? 0;
    const position = body.geometry.getAttribute('position') as THREE.BufferAttribute;
    const points = into && into.length === position.count * 3 ? into : new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) { points[i * 3] = position.getX(i); points[i * 3 + 1] = position.getY(i); points[i * 3 + 2] = position.getZ(i); }
    // HER NAVEL PUSHED OUT: laid in by the builder, pushed out by its shader by how much her womb presses (navelSoft.ts)
    const navel = navelOffsetOf(body);
    if (navel && navel.out.value) {
      const k = navel.out.value, d = navel.delta, n = Math.min(position.count, Math.floor(d.length / 4));
      for (let v = 0; v < n; v++) { const o = v * 4; if (d[o] || d[o + 1] || d[o + 2]) { points[v * 3] += k * d[o]; points[v * 3 + 1] += k * d[o + 1]; points[v * 3 + 2] += k * d[o + 2]; } }
    }
    // HER WOMB'S PUSH (builder v0.9.93, measured 2026-12-10): the builder fits her womb and baby inside her and pushes
    // her skin out round them in its shader (softBody.ts `setPush`: the push laid on her points, geometry units, three a
    // point). At 200 % this is most of her belly (it was missing: her belly came out far smaller than the builder's).
    // Its resting push is read here as the builder's own CPU readers read it (`jiggleAt`'s `push`), her springs left out.
    const jig = jiggleOf(body);
    if (jig && jig.push.length >= position.count * 3) { const q = jig.push; for (let i = 0; i < position.count * 3; i++) points[i] += q[i]; }
    return { belly, pregnant, weights, points, navelOut: navel?.out.value ?? 0 };
  };
  // (her skin's own points are in her body file's units, metres: the room scales her model by 100 to its centimetres,
  //  not her points; mary-live.glb's `toExport` was measured from these very points)
  const base = readShape(0, false);

  const kickAt = Array.from({ length: KICKS }, () => new THREE.Vector4());
  const kickDir = Array.from({ length: KICKS }, () => new THREE.Vector4(0, 0, 1, 0.03));
  let disposed = false, roomBelly = 0, wantBelly = Math.max(0, Math.min(200, Math.round(belly))), bellyWait = 0, stillFor = BELLY_SETTLE;
  let roomPregnant = false, wantPregnant = pregnant;
  let readAt: number[] = [], fresh: LiveShape | null = null, clock = 0;
  const later = new Float32Array(base.points.length);
  const readSoon = () => { readAt = SHAPE_SETTLE.map((s) => clock + s); };
  return {
    kickAt, kickDir, pointsAtBase: base.points, weightsAtBase: base.weights, roomScene: room.scene,
    shaderMoves: () => {
      const j = jiggleOf(body); if (!j) return null;
      const P = body.geometry.getAttribute('position'), M = body.geometry.morphAttributes.position ?? [], inf = body.morphTargetInfluences ?? [];
      const out = new Float32Array(P.count * 3), o = { x: 0, y: 0, z: 0 };
      for (let v = 0; v < P.count; v++) {
        let x = P.getX(v), y = P.getY(v), z = P.getZ(v);
        for (let t = 0; t < M.length; t++) { const w = inf[t]; if (w) { x += M[t].getX(v) * w; y += M[t].getY(v) * w; z += M[t].getZ(v) * w; } }
        jiggleAt(j, v, o, x, y, z); out[v * 3] = o.x; out[v * 3 + 1] = o.y; out[v * 3 + 2] = o.z;
      }
      return out;
    },
    link: (P: Float32Array, N: Float32Array) => {
      const index = body.geometry.getIndex();
      const tris = index ? (index.array as ArrayLike<number>) : Uint32Array.from({ length: base.points.length / 3 }, (_, i) => i);
      const grid = new SurfaceGrid(base.points, tris);
      const n = P.length / 3, at = new Uint32Array(n * 3), w = new Float32Array(n * 3);
      let found = 0; const missed: number[] = [];
      for (let v = 0; v < n; v++) {
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        const way: [number, number, number] = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
        // (nearest facing her way within 4 cm; else the nearest at all: 407 of her points, a flat piece inside her belly
        //  on her root bone, lie 10-16 cm under her skin at her base, and go where the skin in front of them goes)
        const hit = grid.closest(x, y, z, 0.04, way, 0) ?? grid.closest(x, y, z);
        if (!hit) { missed.push(v); continue; }
        const t = hit.tri * 3;
        at[v * 3] = tris[t]; at[v * 3 + 1] = tris[t + 1]; at[v * 3 + 2] = tris[t + 2];
        w[v * 3] = hit.u; w[v * 3 + 1] = hit.v; w[v * 3 + 2] = hit.w;
        found++;
      }
      return { at, w, found, missed };
    },
    gameWeights: (b: number) => gameShapeWeights(b, parseShape(String((MARY_BODY as { shape?: unknown }).shape ?? ''))), openedIn: (performance.now() - began) / 1000,
    takeShape(): LiveShape | null { const s = fresh; fresh = null; return s; },
    step(dt: number): number {
      if (disposed) return 0;
      const t0 = performance.now();
      clock += dt; bellyWait -= dt; stillFor += dt;
      if (wantPregnant !== roomPregnant) { roomPregnant = wantPregnant; room.press(SARAH_LAB_ACTION.pregnant); readSoon(); }
      if (wantBelly !== roomBelly && (stillFor >= BELLY_SETTLE || bellyWait <= 0)) {
        bellyWait = BELLY_EVERY; roomBelly = wantBelly;
        room.setSlider(SARAH_LAB_FIELD.bump, roomBelly);
        readSoon();
      }
      room.step(dt);
      while (readAt.length && clock >= readAt[0]) { readAt.shift(); fresh = readShape(roomBelly, roomPregnant, later); }
      for (let k = 0; k < KICKS; k++) { if (A[k]) kickAt[k].copy(A[k]); if (D[k]) kickDir[k].copy(D[k]); }
      return performance.now() - t0;
    },
    kicking(): number { let n = 0; for (const k of kickAt) if (k.w > 0) n++; return n; },
    setBelly(percent: number): void { const b = Math.max(0, Math.min(200, Math.round(Number(percent) || 0))); if (b !== wantBelly) { wantBelly = b; stillFor = 0; } },
    setPregnant(on: boolean): void { wantPregnant = on; },
    readAgain(): void { readSoon(); },
    dispose(): void { if (!disposed) { disposed = true; room.dispose(); } },
  };
}

