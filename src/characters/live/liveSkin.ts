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
  /** her belly keys from mary.glb (belly_N, pregnant_N), kept sparse on the processor for before the live body opens */
  private keys = new Map<string, KeyShape>();
  private base: Float32Array; private baseNormal: Float32Array;
  /** true once the live body has given her its shape */
  live = false;
  /** the highest of her points' numbers in the builder's body file, and how many of hers are past the live body's last */
  readonly maxSource: number;
  outside = 0;
  private padNow: Float32Array | null = null; private padBase: Float32Array | null = null;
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
    let mx = 0; for (const v of this.shapes.sourceIndex) mx = Math.max(mx, v);
    this.maxSource = mx;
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
  /**
   * HER POINTS FOUND AGAIN ON THE LIVE BODY (measured 2026-12-10): the export numbers each of her points as GDM's live
   * body (builder v0.9.79) numbered it; the builder's newer main numbers its skin's points differently (the same body
   * file, the same places, other numbers: her point 5,000 was its 13,260 there and is 13,259 here). So, once, when her
   * live body has opened at her base, each of her points is matched to the live point in the same place (the nearest,
   * within a hash of 2 mm cells): `sourceIndex` rewritten in place. How many matched exactly (under 0.5 mm) is kept.
   */
  remap(pointsAtBase: Float32Array): void {
    if (this.remapped) return;
    this.remapped = true;
    const src = this.shapes.sourceIndex, P = this.base, n = pointsAtBase.length / 3, cell = 0.002;
    const key = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    const grid = new Map<string, number[]>();
    for (let i = 0; i < n; i++) { const k = key(pointsAtBase[i * 3], pointsAtBase[i * 3 + 1], pointsAtBase[i * 3 + 2]); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i); }
    let exact = 0, near = 0, far = 0;
    for (let v = 0; v < src.length; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      let best = Infinity, bi = -1;
      for (let r = 1; r <= 6 && bi < 0; r += 5) {   // (the 27 cells round it; then, missing, a wider look)
        for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
          const c = grid.get(`${cx + i},${cy + j},${cz + k}`); if (!c) continue;
          for (const q of c) { const d = (pointsAtBase[q * 3] - x) ** 2 + (pointsAtBase[q * 3 + 1] - y) ** 2 + (pointsAtBase[q * 3 + 2] - z) ** 2; if (d < best) { best = d; bi = q; } }
        }
      }
      if (bi < 0) { far++; src[v] = n; continue; }   // (no live point within 12 mm: no point moves of its own, its weights alone)
      src[v] = bi;
      if (best < 0.0005 ** 2) exact++; else near++;
    }
    this.matched = { exact, near, far };
  }
  private remapped = false;
  /** how her points matched the live body's (remap) */
  matched: { exact: number; near: number; far: number } | null = null;

  applyLive(shape: LiveShape, pointsAtBase: Float32Array, weightsAtBase?: Readonly<Record<string, number>>): void {
    this.remap(pointsAtBase);
    if (weightsAtBase) for (const [name, w] of Object.entries(weightsAtBase)) this.meta.baseWeights[name] = w;
    // (a few of her points are numbered past the live body's last one -- 115,712 against its 115,710: measured
    //  2026-12-10 -- and so have no live point to follow: they keep her shape from the weights alone, their point
    //  moves read as none)
    let mxs = 0; for (const v of this.shapes.sourceIndex) if (v > mxs) mxs = v;
    const need = (mxs + 1) * 3;
    let now = shape.points, base = pointsAtBase;
    if (now.length < need) {
      if (!this.padNow || this.padNow.length !== need) { this.padNow = new Float32Array(need); this.padBase = new Float32Array(need); }
      this.padNow.fill(0); this.padNow.set(now); this.padBase!.fill(0); this.padBase!.set(base);
      now = this.padNow; base = this.padBase!;
      if (!this.outside) { const last = shape.points.length / 3; for (const v of this.shapes.sourceIndex) if (v >= last) this.outside++; }
    }
    this.shapes.apply(shape.weights, now, base);
    this.body.geometry.computeBoundingSphere();
    this.live = true;
  }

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
    const at = this.kickAt, dir = this.kickDir;
    // her skin's own units into her rest frame (metres, her soles on the floor, facing +Z) and back: where her body
    // mesh sits in the glTF scene (GDM skinBreath.ts `toRest` / `toUnits`)
    const toRest = { value: this.toRest.clone() }, toMesh = { value: new THREE.Matrix3().setFromMatrix4(this.toRest).invert() };
    own.onBeforeCompile = (shader, renderer) => {
      before.call(shared, shader, renderer);
      shader.uniforms.uLiveKickAt = at; shader.uniforms.uLiveKickDir = dir;
      shader.uniforms.uLiveRest = toRest; shader.uniforms.uLiveMesh = toMesh;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform vec4 uLiveKickAt[${LIVE_KICKS}];\nuniform vec4 uLiveKickDir[${LIVE_KICKS}];\nuniform mat4 uLiveRest;\nuniform mat3 uLiveMesh;`)
        // (on her points as shaped, before her bones move her: the builder's own sum, softBody.ts)
        .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
{
  vec3 restPoint = (uLiveRest * vec4(transformed, 1.0)).xyz, restMove = vec3(0.0);
  for (int k = 0; k < ${LIVE_KICKS}; k++) {
    if (uLiveKickAt[k].w <= 0.0) continue;
    vec3 kd = restPoint - uLiveKickAt[k].xyz;
    restMove += uLiveKickDir[k].xyz * (uLiveKickAt[k].w * exp(-dot(kd, kd) / (uLiveKickDir[k].w * uLiveKickDir[k].w)));
  }
  transformed += uLiveMesh * restMove;
}`);
    };
    own.customProgramCacheKey = () => `${key.call(shared)}|livekick`;
    return own;
  }
}
