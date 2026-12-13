// characters/live/liveSkin.ts
// ------------------------------------------------------------
// v0.3.56 (Phase 5) THE DRAWN BODY OF A LIVE WOMAN: mary-live.glb's body taking the hidden live body's shape.
//
//   • Before she is first drawn, every target comes OFF her body (the export's `takeBodyShapes`): her 40 Character
//     Builder body shapes are kept in the page, only the points each moves (about 8 MB), never sent to the graphics
//     chip as morph targets (about 30 MB more).
//   • Until her live body has opened (its files downloading, the room settling), she wears her belly keys as mary.glb
//     has them (belly_N, pregnant_N: kept here the same way, on the processor), so she looks exactly as the light model.
//   • Then each settled reading of the live body: `apply(weights, points, pointsAtBase)`, exact (0 mm, measured by GDM;
//     weights alone would be 27-37 mm off at her hips).
//   • Her baby's KICKS on her skin: the builder's own smooth bump round each kick, in her rest frame (metres, her feet
//     at the origin, facing +Z: mary-live.glb's own space), added in her body's shader (GDM skinBreath.ts, kicks only).
// ------------------------------------------------------------
import * as THREE from 'three';
import { takeBodyShapes, type TotlBodyShapes, type TotlInstance, type TotlLiveMeta } from '../export/totlCharacters';
import type { LiveShape } from './liveBody';

/** How many kicks at once (the builder's KICKS; kept here so the light code needs none of the builder's). */
/** v0.3.100 where a full stomach shows (rest metres): GDM's from her pubic bone's top to her breastbone's foot (skinBreath.ts
 *  MALE_BREATH_MARKS pubisTop 0.850, xiphoid 1.194: TOTL's live skin has no measured marks of its own) */
export const FULL_BAND = { from: 0.85, to: 1.194 } as const;

export const LIVE_KICKS = 3;

interface KeyShape { points: Uint32Array; moves: Float32Array; turns: Float32Array }

export class LiveSkin {
  readonly shapes: TotlBodyShapes;
  /**
   * GDM's rule is "each weight now minus its weight when the live body opened". The export's `baseWeights` are those of
   * GDM's live body (builder v0.9.79); TOTL's runs the builder's newer main (ccbs/COPIED_FROM.md), which weighs some
   * shapes differently at her base (its navel laid by itself, `navelFlat` 0 now). So the weights at her base are taken
   * from TOTL's own live body when it opens: the same rule, measured on the builder she runs with.
   */
  /** her body's points into her rest frame (metres, soles on the floor, facing +Z) */
  readonly toRest: THREE.Matrix4;
  private readonly meta: TotlLiveMeta & { baseWeights: Record<string, number> };
  readonly body: THREE.SkinnedMesh;
  /** the kicks now (her rest frame, metres): where and how far out (w), and which way and how wide (w) */
  readonly kickAt = { value: Array.from({ length: LIVE_KICKS }, () => new THREE.Vector4()) };
  readonly kickDir = { value: Array.from({ length: LIVE_KICKS }, () => new THREE.Vector4(0, 0, 1, 0.03)) };
  /** v0.3.58 her breathing (kickSim.ts): x how far in the breath (0..1), y her chest's rise, z her belly's (metres);
   *  v0.3.100 w her belly's front out for her stomach's contents (metres where most: GDM skinBreath.ts `breathFull`) */
  readonly breath = { value: new THREE.Vector4(0, 0, 0, 0) };
  /** her belly keys from mary.glb (belly_N, pregnant_N), kept sparse on the processor for before the live body opens */
  private keys = new Map<string, KeyShape>();
  private base: Float32Array; private baseNormal: Float32Array;
  /** true once the live body has given her its shape */
  live = false;
  /** bytes kept in the page for her shapes (body shapes + belly keys) */
  readonly bytes: number;

  constructor(root: THREE.Object3D, meta: TotlLiveMeta) {
    let body: THREE.SkinnedMesh | null = null;
    root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') body = m; });
    if (!body) throw new Error('live skin: no body mesh');
    this.body = body;
    const b = body as THREE.SkinnedMesh;
    // her belly keys first (takeBodyShapes takes every target off her)
    const g = b.geometry, dict = b.morphTargetDictionary ?? {}, moves = g.morphAttributes.position ?? [], turns = g.morphAttributes.normal ?? [];
    let keyBytes = 0;
    for (const [name, at] of Object.entries(dict)) {
      if (!/^(belly|pregnant)_\d+$/.test(name)) continue;
      const mv = moves[at], tn = turns[at];
      const kept: number[] = [];
      for (let v = 0; v < mv.count; v++) if (mv.getX(v) || mv.getY(v) || mv.getZ(v) || (tn && (tn.getX(v) || tn.getY(v) || tn.getZ(v)))) kept.push(v);
      const shape: KeyShape = { points: Uint32Array.from(kept), moves: new Float32Array(kept.length * 3), turns: new Float32Array(kept.length * 3) };
      kept.forEach((v, i) => {
        shape.moves[i * 3] = mv.getX(v); shape.moves[i * 3 + 1] = mv.getY(v); shape.moves[i * 3 + 2] = mv.getZ(v);
        if (tn) { shape.turns[i * 3] = tn.getX(v); shape.turns[i * 3 + 1] = tn.getY(v); shape.turns[i * 3 + 2] = tn.getZ(v); }
      });
      this.keys.set(name, shape);
      keyBytes += shape.points.byteLength + shape.moves.byteLength + shape.turns.byteLength;
    }
    // (her own copy of the live numbers: her base weights are set from her live body once it opens: applyLive)
    this.meta = { ...meta, baseWeights: { ...meta.baseWeights } };
    this.shapes = takeBodyShapes({ root } as unknown as TotlInstance, this.meta);
    // (her points are the body file's own units, -0.89..1 tall: her bones at rest carry them into her model's metres,
    //  her soles on the floor. One bone's rest carriage, her hips', taken for all: at rest they agree)
    root.updateMatrixWorld(true);
    const sk = b.skeleton, hips = Math.max(0, sk.bones.findIndex((x) => x.name === 'hips'));
    this.toRest = root.matrixWorld.clone().invert().multiply(b.matrixWorld).multiply(b.bindMatrixInverse)
      .multiply(sk.bones[hips].matrixWorld).multiply(sk.boneInverses[hips]).multiply(b.bindMatrix);
    // (her points with no shape on: what a belly key is laid on; `apply` with no change gives exactly these)
    this.shapes.apply({}, null, null);
    this.base = (b.geometry.getAttribute('position').array as Float32Array).slice();
    this.baseNormal = (b.geometry.getAttribute('normal').array as Float32Array).slice();
    this.bytes = this.shapes.bytes + keyBytes + this.base.byteLength * 2;
  }

  /** Before the live body opens: her shape at a belly as mary.glb has it (its belly keys blended). */
  layKeys(weights: readonly { key: number; weight: number }[], pregnant: boolean): void {
    const pos = this.body.geometry.getAttribute('position') as THREE.BufferAttribute, nrm = this.body.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const P = pos.array as Float32Array, N = nrm.array as Float32Array;
    P.set(this.base); N.set(this.baseNormal);
    const add = (name: string, w: number) => {
      const s = this.keys.get(name);
      if (!s || !w) return;
      for (let i = 0; i < s.points.length; i++) {
        const k = s.points[i] * 3, j = i * 3;
        P[k] += s.moves[j] * w; P[k + 1] += s.moves[j + 1] * w; P[k + 2] += s.moves[j + 2] * w;
        N[k] += s.turns[j] * w; N[k + 1] += s.turns[j + 1] * w; N[k + 2] += s.turns[j + 2] * w;
      }
    };
    for (const { key, weight } of weights) { add(`belly_${key}`, weight); if (pregnant) add(`pregnant_${key}`, weight); }
    for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; }
    pos.needsUpdate = true; nrm.needsUpdate = true;
    this.body.geometry.computeBoundingSphere();
  }

  /** A settled reading of her live body: her exact shape. */
  applyLive(shape: LiveShape, pointsAtBase: Float32Array, weightsAtBase: Readonly<Record<string, number>>): void {
    for (const [name, w] of Object.entries(weightsAtBase)) this.meta.baseWeights[name] = w;
    // her body shapes (WITH her motion shapes, her bump's resting tilt among them: GDM leaves them out because its own
    // motion moves them; TOTL has no belly motion of its own, so the builder's resting tilt is hers too)...
    this.shapes.apply(shape.weights, null, null, true);
    // ...and the points the live body moves itself (its navel's and womb's push among them), v0.3.79 BY POINT NUMBER
    // (GDM v0.2.203: each of her points carries its own number in the builder's body file, exact now; the body file is
    // the same in CCBS v0.9.79 and v0.9.93): each point follows ITS OWN builder point, nothing smoothed or patched
    const P = this.body.geometry.getAttribute('position') as THREE.BufferAttribute, A = P.array as Float32Array;
    const now = shape.points, m = this.meta.toExport, nv = A.length / 3, src = this.shapes.sourceIndex;
    for (let v = 0; v < nv; v++) {
      const s = src[v] * 3;
      const dx = now[s] - pointsAtBase[s], dy = now[s + 1] - pointsAtBase[s + 1], dz = now[s + 2] - pointsAtBase[s + 2];
      A[v * 3] += m[0] * dx + m[3] * dy + m[6] * dz; A[v * 3 + 1] += m[1] * dx + m[4] * dy + m[7] * dz; A[v * 3 + 2] += m[2] * dx + m[5] * dy + m[8] * dz;
    }
    // v0.3.80 HER NORMALS ARE THE BUILDER'S OWN, BY POINT NUMBER (GDM v0.2.204, measured 2026-12-11): the turns her body
    // shapes add to her normals are made for the builder's own normal, which is not unit and was laid at its own base;
    // added to hers (unit, laid at GDM's base) they point elsewhere. At 100 % her belly's normals were 20 degrees off its
    // shape, at her navel 30 (55 at 200 %): the cone was there but lit as a flat disc, at 200 % as a dent. The builder's
    // own normals at her points' numbers are 1-2 degrees off her shape, and lit as CCBS lights her.
    const N = this.body.geometry.getAttribute('normal') as THREE.BufferAttribute, B = N.array as Float32Array;
    const bn = shape.normals, nm = this.meta.normalToExport ?? this.meta.toExport;
    for (let v = 0; v < nv; v++) {
      const s = src[v] * 3, x = bn[s], y = bn[s + 1], z = bn[s + 2];
      const ex = nm[0] * x + nm[3] * y + nm[6] * z, ey = nm[1] * x + nm[4] * y + nm[7] * z, ez = nm[2] * x + nm[5] * y + nm[8] * z;
      const l = Math.hypot(ex, ey, ez) || 1;
      B[v * 3] = ex / l; B[v * 3 + 1] = ey / l; B[v * 3 + 2] = ez / l;
    }
    N.needsUpdate = true;
    P.needsUpdate = true;
    this.body.geometry.computeBoundingSphere();
    this.live = true;
  }

  /**
   * v0.3.58 HER SHAPE KEPT AND LAID BACK ON (shapeCache.ts): her drawn points and normals as the live body last shaped
   * them, and those laid on her again (a frozen character, or your own before her live body opens).
   */
  shape(): { points: Float32Array; normals: Float32Array } {
    const g = this.body.geometry;
    return { points: (g.getAttribute('position').array as Float32Array).slice(), normals: (g.getAttribute('normal').array as Float32Array).slice() };
  }
  setShape(points: Float32Array, normals: Float32Array): boolean {
    const g = this.body.geometry, P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute;
    if (points.length !== P.array.length || normals.length !== N.array.length) return false;
    (P.array as Float32Array).set(points); (N.array as Float32Array).set(normals);
    P.needsUpdate = true; N.needsUpdate = true;
    g.computeBoundingSphere();
    this.live = true;
    return true;
  }
  /** Back to her belly keys (her look changed and no shape is kept for it yet). */
  unfreeze(): void { this.live = false; }

  /** This frame's kicks (from the live body), or none. */
  setKicks(at: readonly THREE.Vector4[] | null, dir: readonly THREE.Vector4[] | null): void {
    for (let k = 0; k < LIVE_KICKS; k++) {
      if (at && at[k]) this.kickAt.value[k].copy(at[k]); else this.kickAt.value[k].w = 0;
      if (dir && dir[k]) this.kickDir.value[k].copy(dir[k]);
    }
  }

  /** Her body's material with the kicks added (her own copy: the palette's material is shared with other copies). */
  kickMaterial(shared: THREE.Material): THREE.Material {
    const own = shared.clone();
    const before = shared.onBeforeCompile, key = shared.customProgramCacheKey;
    const at = this.kickAt, dir = this.kickDir, breath = this.breath;
    // her skin's own units into her rest frame (metres, her soles on the floor, facing +Z) and back: where her body
    // mesh sits in the glTF scene (GDM skinBreath.ts `toRest` / `toUnits`)
    const toRest = { value: this.toRest.clone() }, toMesh = { value: new THREE.Matrix3().setFromMatrix4(this.toRest).invert() };
    own.onBeforeCompile = (shader, renderer) => {
      before.call(shared, shader, renderer);
      shader.uniforms.uLiveKickAt = at; shader.uniforms.uLiveKickDir = dir;
      shader.uniforms.uLiveRest = toRest; shader.uniforms.uLiveMesh = toMesh; shader.uniforms.uLiveBreath = breath;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform vec4 uLiveKickAt[${LIVE_KICKS}];\nuniform vec4 uLiveKickDir[${LIVE_KICKS}];\nuniform mat4 uLiveRest;\nuniform mat3 uLiveMesh;\nuniform vec4 uLiveBreath;`)
        // (on her points as shaped, before her bones move her: the builder's own sum, softBody.ts)
        .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
{
  vec3 restPoint = (uLiveRest * vec4(transformed, 1.0)).xyz, restMove = vec3(0.0);
  for (int k = 0; k < ${LIVE_KICKS}; k++) {
    if (uLiveKickAt[k].w <= 0.0) continue;
    vec3 kd = restPoint - uLiveKickAt[k].xyz;
    restMove += uLiveKickDir[k].xyz * (uLiveKickAt[k].w * exp(-dot(kd, kd) / (uLiveKickDir[k].w * uLiveKickDir[k].w)));
  }
  // v0.3.58 her breathing: her chest and belly's front rise and fall (her rest frame: y up from the floor, z forward)
  if (uLiveBreath.x > 0.0) {
    float chest = smoothstep(1.02, 1.16, restPoint.y) * (1.0 - smoothstep(1.36, 1.48, restPoint.y));
    float belly = smoothstep(0.80, 0.92, restPoint.y) * (1.0 - smoothstep(1.08, 1.20, restPoint.y));
    float front = smoothstep(-0.04, 0.06, restPoint.z);
    vec3 outward = normalize(vec3(restPoint.x * 0.6, 0.0, max(0.02, restPoint.z + 0.02)));
    restMove += outward * (uLiveBreath.x * front * (chest * uLiveBreath.y + belly * uLiveBreath.z));
  }
  // v0.3.100 HER STOMACH'S CONTENTS (GDM skinBreath.ts uBreathFull, the builder's BREATH_SHAPE full*: fullPeak 0.26,
  //   fullUnder 0.7, fullOver 0.6): her belly's front stands out by w metres where it stands out most, low between her
  //   pubic bone and her breastbone (rest heights ${FULL_BAND.from} .. ${FULL_BAND.to}), the top fixed
  if (uLiveBreath.w != 0.0) {
    float fs = (restPoint.y - ${FULL_BAND.from.toFixed(3)}) / ${(FULL_BAND.to - FULL_BAND.from).toFixed(3)};
    if (fs > 0.0 && fs < 1.0) {
      float fg = fs < 0.26 ? pow(smoothstep(0.0, 0.26, fs), 0.7) : pow(1.0 - smoothstep(0.26, 1.0, fs), 0.6);
      float frontF = smoothstep(-0.02, 0.08, restPoint.z);
      vec3 outF = normalize(vec3(restPoint.x * 0.5, 0.0, max(0.02, restPoint.z + 0.02)));
      restMove += outF * (uLiveBreath.w * fg * frontF);
    }
  }
  transformed += uLiveMesh * restMove;
}`);
    };
    own.customProgramCacheKey = () => `${key.call(shared)}|livekick2`;
    return own;
  }
}
