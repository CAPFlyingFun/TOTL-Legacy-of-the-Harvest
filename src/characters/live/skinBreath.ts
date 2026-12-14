// characters/live/skinBreath.ts
// ------------------------------------------------------------
// v0.3.103 EVERY BODY BREATHES (Joshua: "Just confirming visually all the characters still breathe?" ... "even in GDM,
// the male breathes and I can see the chest moves in and out in sync").
//
// v0.3.58-100 breathed only the live skin (liveSkin.ts kickMaterial: two fixed height bands), so only a pregnant Mary
// drawn as the live version breathed. Now every character's body breathes the way GDM's fast heroine
// (Game/src/heroine/fast/skinBreath.ts) and Anthill Airways' crowd (src/crowdBreath.ts) do: the builder's own SKIN
// BREATH, used as it is (@ccbs/sarahlab/breathSkin.ts, nothing copied):
//   - her CHEST's front moves forward and up and its sides out, her BELLY's front forward, by exactly the AIR the breath
//     takes (the room her skin sweeps moving out is her chest's or her belly's share of it: `breathVolumes`); his too,
//     on his own landmarks (HIS_MARKS)
//   - her FULL BELLY: what her stomach holds beyond its room stands her belly out low and round (v0.3.100)
//   - only her trunk: her arms (on her upper arms' bones) are left out by her trunk's width table (`layBreathTable`)
// This file fits it to TOTL's bodies (GDM's fitting, TOTL's bone names):
//   - `lay`: her trunk's width table from her body's own points as shaped (her belly keys or her live shape on), kept
//     for everyone of that body and shape (Anthill's `tableFor`), laid again when her belly changes
//   - `material`: her own copy of the palette's body material with the builder's lines added (GDM's `patch`), on her
//     high-detail and middle models (the far one, a few pixels tall, is not breathed: Anthill's "frozen beyond")
//   - `set`: each frame, the moves' sizes from HER VITALS' reading (breath, breathLitres -- her breathsPerMinute is in
//     `breath`'s pace -- stomachMl, bellyShrinkMl: v0.3.99/100), or a quiet fixed breath with no vitals (previews)
// The live skin's kicks (liveSkin.ts) are laid over this copy: one breathing for everyone, live or not.
// ------------------------------------------------------------
import * as THREE from 'three';
import { BREATH_GLSL, breathVolumes, createBreathUniforms, layBreathTable, type BreathMarks, type BreathUniforms } from '@ccbs/sarahlab/breathSkin';
import { breathFlare, chestShare } from '@ccbs/actor/vitals';
import { stomachGiveMl } from '@ccbs/actor/abdominalOrgans';
import { BREATH } from './breath';

/** Where the moves are anchored, rest metres: MEASURED in the builder (Anthill crowdBreath.ts HER_MARKS / HIS_MARKS: hers
 *  off her own skeleton, pelvis/thorax v2.json; his off the skeleton laid in him, SarahLabScene.ts MALE_BREATH_MARKS). */
export const HER_MARKS: BreathMarks = Object.freeze({ pubisTop: 0.86997, xiphoid: 1.20363, sternumTop: 1.36821, midX: 0.00332, ribsLowest: 1.08736 });
export const HIS_MARKS: BreathMarks = Object.freeze({ pubisTop: 0.85004, xiphoid: 1.19362, sternumTop: 1.38610, midX: 0.00332, ribsLowest: 1.07166 });
/** TOTL's export skeleton's upper arms: everything on them or under them is an arm, and does not breathe (GDM ARM_BONES). */
const ARM_BONES: readonly string[] = ['upperArm_L', 'upperArm_R'];
/** Standing, gravity pulls straight down her rest frame (GDM skinBreath.ts STANDING_DOWN). */
const STANDING_DOWN = { x: 0, y: -1, z: 0 };
/** With no vitals (previews): a quiet breath, 14 a minute, in over 40 % of it (the builder's, Anthill CROWD_BREATH). */
const QUIET = { litres: 0.5, perMinute: 14, inhale: 0.4 } as const;
/** Her vitals' breath unmoved this long (s): they are held, and she breathes on by their rate (`set`). */
const HELD_AFTER = 0.5;

/** What her skin needs from her vitals each frame (GDM skinBreath.ts `BreathNow`; vitals/heroineVitals.ts reading). */
export interface BreathVitals {
  /** her breath this instant: 0 all out .. 1 all in (at her vitals' breathsPerMinute) */
  readonly breath: number;
  /** how much air a whole breath takes now, litres */
  readonly breathLitres: number;
  /** breaths a minute */
  readonly breathsPerMinute: number;
  /** v0.3.100 what is in her stomach, millilitres (food and water together) */
  readonly stomachMl?: number;
  /** v0.3.100 how far her belly draws in with her stomach nearly empty, millilitres of room */
  readonly bellyShrinkMl?: number;
}

/** One shape's laid breath (Anthill `BreathTable`): its trunk's width table and the room each move sweeps at 1 m. */
interface Table { slices: THREE.Vector4[]; marks: THREE.Vector4; ribsLowest: number; swept: { chest: number; belly: number; full: number } }
const TABLES = new Map<string, Table>();
const ARMS = new Map<string, Float32Array>();
/** (tests, the readout) how many tables have been laid (each a pass over a body's points and triangles) */
export const breathStats = { laid: 0 };

/** v0.3.104 a piece worn on a body (the emblem): its own units to its rest frame and back, taken at rest. */
export function frameOf(root: THREE.Object3D, mesh: THREE.SkinnedMesh): { toRest: { value: THREE.Matrix4 }; toUnits: { value: THREE.Matrix3 } } {
  const toRest = { value: restFrameOf(root, mesh) };
  return { toRest, toUnits: { value: new THREE.Matrix3().setFromMatrix4(toRest.value).invert() } };
}

/**
 * A body mesh's own units into its rest frame (metres, soles on the floor, facing +Z), by its hips bone's rest carriage
 * (at rest every bone agrees). Taken while the character is at rest (as it is made).
 */
export function restFrameOf(root: THREE.Object3D, body: THREE.SkinnedMesh): THREE.Matrix4 {
  root.updateMatrixWorld(true);
  const sk = body.skeleton, hips = Math.max(0, sk.bones.findIndex((x) => x.name === 'hips'));
  return root.matrixWorld.clone().invert().multiply(body.matrixWorld).multiply(body.bindMatrixInverse)
    .multiply(sk.bones[hips].matrixWorld).multiply(sk.boneInverses[hips]).multiply(body.bindMatrix);
}

/**
 * The material a copy was made from (a body's own breathing or kick copy of the material under it -- the character's
 * own appearance copy, or the palette's shared one): what the appearance kit wraps (appearance/characterLook.ts
 * dressMaterials), never the copy itself.
 */
export const SHARED_OF = new WeakMap<THREE.Material, THREE.Material>();

/** One body mesh's breathing (GDM skinBreath.ts `SkinBreath`). */
export class SkinBreath {
  /** the builder's own uniforms: the moves now, the landmarks, the trunk's width at each height */
  readonly uniforms: BreathUniforms = createBreathUniforms();
  private readonly toRest = { value: new THREE.Matrix4() };
  private readonly toUnits = { value: new THREE.Matrix3() };
  private swept = { chest: 0, belly: 0, full: 0 };
  private laidKey = '';
  /** a quiet breath's own place in its cycle (no vitals, or vitals held still) */
  private cycle = Math.random();
  /** her vitals' last breath, and how long it has not moved (their vitals are held: a match's pre-battle screen, its
   *  countdown, a pause, its results) */
  private lastBreath = -1;
  private still = 0;

  /** `mesh` the body (its points as shaped are measured), `root` the character's root (at rest), `male` his landmarks */
  constructor(readonly mesh: THREE.SkinnedMesh, root: THREE.Object3D, private readonly male: boolean) {
    this.toRest.value.copy(restFrameOf(root, mesh));
    this.toUnits.value.setFromMatrix4(this.toRest.value).invert();
  }

  /** How late in a pregnancy (weeks): her lower ribs flare wider (the builder's `breathFlare`). */
  setWeeks(weeks: number): void { this.uniforms.breath.value.z = breathFlare(weeks); }

  /**
   * Measure her trunk for the moves, from her points as shaped now (her belly keys' influences, or her live shape on
   * the processor). `key` names this body and shape: a shape laid once is kept for everyone (Anthill `tableFor`).
   */
  lay(key: string): void {
    if (key === this.laidKey) return;
    this.laidKey = key;
    let t = TABLES.get(key);
    if (!t) {
      const rest = shapedRest(this.mesh, this.toRest.value);
      const u = createBreathUniforms();
      layBreathTable(u, rest, armShare(this.mesh, key.split('|').slice(0, 2).join('|')), this.male ? HIS_MARKS : HER_MARKS);
      const g = this.mesh.geometry, index = g.index ? g.index.array : Uint32Array.from({ length: rest.length / 3 }, (_, i) => i);
      t = { slices: u.breathSlices.value, marks: u.breathMarks.value, ribsLowest: u.breath.value.w, swept: breathVolumes(u, rest, index) };
      TABLES.set(key, t);
      breathStats.laid++;
    }
    this.uniforms.breathSlices.value = t.slices;
    this.uniforms.breathMarks.value.copy(t.marks);
    this.uniforms.breath.value.w = t.ribsLowest;
    this.swept = t.swept;
  }

  /**
   * v0.3.104 WHAT IS WORN ON HER BODY BREATHES WITH IT (Joshua, 2026-12-13: "his logo keeps showing and disappearing"):
   * the emblem's two pieces sit a hair over her chest; breathing moved her skin out over them and back, hiding the logo
   * on every breath in. The builder's breath is the same move for anything fitted to her ("moves her skin ... and
   * whatever she wears fitted to her alike", breathSkin.ts), so they take the same lines and uniforms, with their own
   * mesh's frame (`frame`: `restFrameOf` that piece, taken at rest as the body's is).
   */
  material(shared: THREE.Material, frame?: { toRest: { value: THREE.Matrix4 }; toUnits: { value: THREE.Matrix3 } }): THREE.Material {
    const own = shared.clone();
    SHARED_OF.set(own, SHARED_OF.get(shared) ?? shared);
    const before = shared.onBeforeCompile, key = shared.customProgramCacheKey;
    const u = this.uniforms, toRest = frame?.toRest ?? this.toRest, toUnits = frame?.toUnits ?? this.toUnits;
    own.onBeforeCompile = (shader, renderer) => {
      before.call(shared, shader, renderer);
      shader.uniforms.uBreath = u.breath;
      shader.uniforms.uBreathFull = u.breathFull;
      shader.uniforms.uBreathMarks = u.breathMarks;
      shader.uniforms.uBreathSlices = u.breathSlices;
      shader.uniforms.uBreathRest = toRest;
      shader.uniforms.uBreathUnits = toUnits;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform mat4 uBreathRest;\nuniform mat3 uBreathUnits;\n${BREATH_GLSL}`)
        // (after her body shapes are added, before her bones move her: the builder's own line)
        .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\ntransformed += uBreathUnits * breathMove((uBreathRest * vec4(transformed, 1.0)).xyz);');
    };
    own.customProgramCacheKey = () => `${key.call(shared)}|breath`;
    return own;
  }

  /**
   * Each frame: the size of each move (GDM skinBreath.ts `set`, the builder's own sums): the air in her now shared
   * between her chest and her belly as a standing person's is, each over the room its move sweeps; her stomach's
   * contents beyond its room over her full belly's. × BREATH.scale (v0.3.63's Developer setting) on the breath.
   * With no vitals, a quiet breath of her own.
   */
  set(dt: number, vitals?: BreathVitals): void {
    let litres: number, breath: number;
    const i = QUIET.inhale, shape = (c: number) => (c < i ? (1 - Math.cos((Math.PI * c) / i)) / 2 : (1 + Math.cos((Math.PI * (c - i)) / (1 - i))) / 2);
    if (vitals) {
      litres = vitals.breathLitres;
      const b = Math.max(0, Math.min(1, vitals.breath));
      this.still = b === this.lastBreath ? this.still + dt : 0;
      if (this.still > HELD_AFTER) {
        // HER VITALS HELD (the match is not running: pre-battle, countdown, pause, results -- the sim steps them only
        // while it runs, and this never changes the match): she goes on breathing at her vitals' own rate and depth
        this.cycle = (this.cycle + (dt * Math.max(1, vitals.breathsPerMinute)) / 60) % 1;
        breath = shape(this.cycle);
      } else {
        breath = b;
        // (her own cycle kept where her vitals have her, breathing in, so carrying on from them has no jump)
        this.cycle = (i * Math.acos(1 - 2 * b)) / Math.PI;
      }
      this.lastBreath = b;
    } else {
      this.cycle = (this.cycle + (dt * QUIET.perMinute) / 60) % 1;
      breath = shape(this.cycle);
      litres = QUIET.litres;
    }
    const B = this.uniforms.breath.value, s = this.swept;
    if (s.chest > 0 && s.belly > 0) {
      const air = (litres * breath) / 1000, share = chestShare(STANDING_DOWN, false);
      // (v0.3.107, Joshua: "His chest breathing is way too much": v0.3.63's 1.8x was tuned on her; a man breathes at
      //  GDM's own size, 1x -- the Developer setting is hers)
      const scale = this.male ? 1 : BREATH.scale;
      B.x = (share * air * scale) / s.chest;
      B.y = ((1 - share) * air * scale) / s.belly;
    } else { B.x = 0; B.y = 0; }
    const roomMl = stomachGiveMl(vitals?.stomachMl ?? 0) - (vitals?.bellyShrinkMl ?? 0);
    this.uniforms.breathFull.value = vitals && s.full > 0 ? (roomMl * 1e-6) / s.full : 0;
  }

  /** (tests, the readout) her chest's and belly's move now where each moves most, millimetres (GDM `moveMillimetres`) */
  get moveMillimetres(): { chest: number; belly: number } {
    return { chest: this.uniforms.breath.value.x * 1000, belly: this.uniforms.breath.value.y * 1000 };
  }
}

/** Her points as shaped now (her morph targets' influences on, relative as glTF's are), in her rest frame (metres). */
function shapedRest(mesh: THREE.SkinnedMesh, toRest: THREE.Matrix4): Float32Array {
  const g = mesh.geometry, P = g.getAttribute('position') as THREE.BufferAttribute, n = P.count, rest = new Float32Array(n * 3);
  const morphs = g.morphAttributes.position ?? [], inf = mesh.morphTargetInfluences ?? [], rel = g.morphTargetsRelative;
  const on: [THREE.BufferAttribute | THREE.InterleavedBufferAttribute, number][] = [];
  inf.forEach((w, k) => { if (Math.abs(w) > 1e-4 && morphs[k]) on.push([morphs[k], w]); });
  const e = toRest.elements;
  for (let i = 0; i < n; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    for (const [m, w] of on) {
      if (rel) { x += m.getX(i) * w; y += m.getY(i) * w; z += m.getZ(i) * w; }
      else { x += (m.getX(i) - P.getX(i)) * w; y += (m.getY(i) - P.getY(i)) * w; z += (m.getZ(i) - P.getZ(i)) * w; }
    }
    rest[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    rest[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    rest[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return rest;
}

/** Each point's share on her arms' bones (found once a body file). */
function armShare(mesh: THREE.SkinnedMesh, key: string): Float32Array {
  const kept = ARMS.get(key);
  if (kept && kept.length === mesh.geometry.getAttribute('position').count) return kept;
  const bones = mesh.skeleton.bones, isArm = new Uint8Array(bones.length);
  bones.forEach((bone, k) => { for (let b: THREE.Object3D | null = bone; b; b = b.parent) if (ARM_BONES.includes(b.name)) { isArm[k] = 1; break; } });
  const si = mesh.geometry.getAttribute('skinIndex'), sw = mesh.geometry.getAttribute('skinWeight'), n = mesh.geometry.getAttribute('position').count;
  const out = new Float32Array(n);
  if (si && sw) for (let v = 0; v < n; v++) {
    let share = 0;
    for (let c = 0; c < 4; c++) if (isArm[si.getComponent(v, c)]) share += sw.getComponent(v, c);
    out[v] = share;
  }
  ARMS.set(key, out);
  return out;
}
