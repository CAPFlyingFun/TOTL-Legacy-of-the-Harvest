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
import { jiggleOf, jiggleAt, softAt } from '@ccbs/sarahlab/softBody';
import { gameShapeWeights } from '@ccbs/sarahlab/gameSkin/gameShapes';
import { parseShape } from '@ccbs/actor/bodyShape';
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
  /**
   * v0.3.80 HER SKIN'S NORMALS AS THE BUILDER DRAWS THEM (unit, its body file's axes): its normal attribute, plus each of
   * its morphs' normals times its weight, plus its navel's normal push (navelSoft.ts `uNavelNrm` times `out`), exactly
   * as its shader adds them. Her drawn body takes them by point number (liveSkin.ts `applyLive`).
   */
  readonly normals: Float32Array;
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
  // (v0.3.80 her navel's normal push, as its shader reads it: navelSoft.ts keeps it in a texture, one texel a point)
  let navelNormals: THREE.DataTexture | undefined;
  room.model.traverse((n) => {
    const m = n as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || at) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const u = (renderer.properties.get(mat) as { uniforms?: Uniforms }).uniforms;
      const a = u?.uKickAt?.value as THREE.Vector4[] | undefined, d = u?.uKickDir?.value as THREE.Vector4[] | undefined;
      if (a && d) { skin = m; at = a; dir = d; navelNormals = u?.uNavelNrm?.value as THREE.DataTexture | undefined; return; }
    }
  });
  if (!skin || !at || !dir) { room.dispose(); throw new Error('her live body has no skin carrying the baby’s kicks (has the builder changed its skin shader?)'); }
  const body = skin as THREE.SkinnedMesh, A = at, D = dir;

  // READING HER SHAPE (GDM takeShape): her skin's body-shape weights by name, and her points (plus her navel's push)
  const names = Object.entries(body.morphTargetDictionary ?? {});
  // (v0.3.80 the soft belly's move, worked out into these, kept between readings)
  let soft: Float32Array | null = null;
  const softPlace = new THREE.Vector3(), softMove = new THREE.Vector3();
  const readShape = (belly: number, pregnant: boolean, into?: Float32Array, intoNormals?: Float32Array): LiveShape => {
    const weights: Record<string, number> = {}, influence = body.morphTargetInfluences ?? [];
    for (const [name, index] of names) weights[name] = influence[index] ?? 0;
    const position = body.geometry.getAttribute('position') as THREE.BufferAttribute;
    const count = position.count;
    const points = into && into.length === count * 3 ? into : new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { points[i * 3] = position.getX(i); points[i * 3 + 1] = position.getY(i); points[i * 3 + 2] = position.getZ(i); }
    // (the morphs with a weight now, as the shader adds them: their moves for the soft belly below, their normals)
    const morphMoves = body.geometry.morphAttributes.position ?? [], morphTurns = body.geometry.morphAttributes.normal ?? [];
    const weighed = influence.map((w, k) => [k, w] as const).filter(([, w]) => w !== 0 && Number.isFinite(w));
    // HER NAVEL PUSHED OUT: laid in by the builder, pushed out by its shader by how much her womb presses (navelSoft.ts)
    const navel = navelOffsetOf(body);
    if (navel && navel.out.value) {
      const k = navel.out.value, d = navel.delta, n = Math.min(count, Math.floor(d.length / 4));
      for (let v = 0; v < n; v++) { const o = v * 4; if (d[o] || d[o + 1] || d[o + 2]) { points[v * 3] += k * d[o]; points[v * 3 + 1] += k * d[o + 1]; points[v * 3 + 2] += k * d[o + 2]; } }
    }
    const jig = jiggleOf(body);
    // v0.3.80 HER SOFT BELLY AT REST (softBody.ts `patchJiggle`, its CPU mirror `jiggleAt`): the builder's shader moves
    // each point of her belly by how far it stands out of her, by its springs' hang, sag and depth (eased toward her
    // lean and her baby's place). At 200 % that carries the front of her belly about 8 mm down; at 100 % under 1 mm.
    // Worked out where the shader works it out: her point after its morphs and navel push, before the womb's push, in
    // her rest metres (`kickRest`), the move back in her skin's units (`kickUnits`). (Her breath and kicks are TOTL's
    // own, so only this resting part is taken; its springs at rest, the room's standing pose.)
    if (jig) {
      const w = jig.weights, u = jig.uniforms, rest = u.kickRest.value, units = u.kickUnits.value;
      soft ??= new Float32Array(count * 3);
      soft.fill(0);
      for (let v = 0; v < count; v++) {
        if (!(w[v * 3] > 0)) continue;
        let x = points[v * 3], y = points[v * 3 + 1], z = points[v * 3 + 2];
        for (const [k, wt] of weighed) { const a = morphMoves[k]; if (a) { x += wt * a.getX(v); y += wt * a.getY(v); z += wt * a.getZ(v); } }
        softAt(u, w[v * 3], softPlace.set(x, y, z).applyMatrix4(rest), softMove).applyMatrix3(units);
        soft[v * 3] = softMove.x; soft[v * 3 + 1] = softMove.y; soft[v * 3 + 2] = softMove.z;
      }
      for (let i = 0; i < count * 3; i++) points[i] += soft[i];
    }
    // HER WOMB'S PUSH (builder v0.9.93, measured 2026-12-10): the builder fits her womb and baby inside her and pushes
    // her skin out round them in its shader (softBody.ts `setPush`: the push laid on her points, geometry units, three a
    // point). At 200 % this is most of her belly (it was missing: her belly came out far smaller than the builder's).
    // Its resting push is read here as the builder's own CPU readers read it (`jiggleAt`'s `push`), her springs left out.
    if (jig && jig.push.length >= count * 3) { const q = jig.push; for (let i = 0; i < count * 3; i++) points[i] += q[i]; }
    // v0.3.80 HER NORMALS, AS ITS SHADER MAKES THEM (three.js `morphnormal_vertex` + navelSoft.ts): its normal attribute
    // (her shape fields' turns in it), + each morph's normal times its weight, + the navel's normal push times `out`,
    // made unit. (Its womb push, soft belly and breath move points only: its shader turns no normals for them, nor here.)
    const nAttr = body.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const normals = intoNormals && intoNormals.length === count * 3 ? intoNormals : new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { normals[i * 3] = nAttr.getX(i); normals[i * 3 + 1] = nAttr.getY(i); normals[i * 3 + 2] = nAttr.getZ(i); }
    for (const [k, wt] of weighed) {
      const a = morphTurns[k]; if (!a) continue;
      for (let i = 0; i < count; i++) { normals[i * 3] += wt * a.getX(i); normals[i * 3 + 1] += wt * a.getY(i); normals[i * 3 + 2] += wt * a.getZ(i); }
    }
    const nd = navelNormals?.image.data as Float32Array | undefined, out = navel?.out.value ?? 0;
    if (nd && out) for (let v = 0, n = Math.min(count, Math.floor(nd.length / 4)); v < n; v++) { const o = v * 4; if (nd[o] || nd[o + 1] || nd[o + 2]) { normals[v * 3] += out * nd[o]; normals[v * 3 + 1] += out * nd[o + 1]; normals[v * 3 + 2] += out * nd[o + 2]; } }
    for (let i = 0; i < count * 3; i += 3) { const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1; normals[i] /= l; normals[i + 1] /= l; normals[i + 2] /= l; }
    return { belly, pregnant, weights, points, normals, navelOut: navel?.out.value ?? 0 };
  };
  // (her skin's own points are in her body file's units, metres: the room scales her model by 100 to its centimetres,
  //  not her points; mary-live.glb's `toExport` was measured from these very points)
  const base = readShape(0, false);

  const kickAt = Array.from({ length: KICKS }, () => new THREE.Vector4());
  const kickDir = Array.from({ length: KICKS }, () => new THREE.Vector4(0, 0, 1, 0.03));
  let disposed = false, roomBelly = 0, wantBelly = Math.max(0, Math.min(200, Math.round(belly))), bellyWait = 0, stillFor = BELLY_SETTLE;
  let roomPregnant = false, wantPregnant = pregnant;
  let readAt: number[] = [], fresh: LiveShape | null = null, clock = 0;
  const later = new Float32Array(base.points.length), laterNormals = new Float32Array(base.points.length);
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
      while (readAt.length && clock >= readAt[0]) { readAt.shift(); fresh = readShape(roomBelly, roomPregnant, later, laterNormals); }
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

