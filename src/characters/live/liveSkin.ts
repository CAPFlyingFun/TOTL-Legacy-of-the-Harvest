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
import { bellyWeights } from '../humanMath';

/** How many kicks at once (the builder's KICKS; kept here so the light code needs none of the builder's). */
export const LIVE_KICKS = 3;
/** How many times the live body's own point moves are smoothed over her skin (each time: the mean with her neighbours). */
export const LIVE_MOVE_SMOOTHING = 4;
/**
 * v0.3.77 HER NAVEL ON THE LIVE BELLY: round her navel (all of it within `full`, fading out by `fade`; her body file's
 * units, about metres) her points take her own keys' shape (mary.glb's approved outie, by how far her womb pushes it in
 * the live body), set where the live body has the skin just outside it (out to `ring`).
 */
export const NAVEL_LIVE = { full: 0.014, fade: 0.03, ring: 0.045, fillSteps: 300 };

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
  /** v0.3.58 her breathing (kickSim.ts): x how far in the breath (0..1), y her chest's rise, z her belly's (metres) */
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

  /**
   * HER POINTS FOUND ON THE LIVE BODY BY PLACE (2026-12-10): the export numbers each of her points as GDM's live body
   * (builder v0.9.79) numbered it, and the builder's newer main numbers its skin's points differently (the same body
   * file and places, other numbers). So, once, when her live body has opened at her base, each of her points is laid on
   * the live skin's nearest triangle by the builder's own tool (liveBody.ts `link`: gameSkin/surfaceGrid.ts) and
   * follows that triangle's three corners from then on, whatever the builder's numbering.
   */
  private follow: { at: Uint32Array; w: Float32Array } | null = null;
  matched: { found: number; of: number } | null = null;
  /** (tests) her points the link found no skin near */
  missed: number[] = [];
  private remap(linker: (P: Float32Array, N: Float32Array) => { at: Uint32Array; w: Float32Array; found: number; missed?: number[] }): void {
    if (this.follow) return;
    const r = linker(this.base, this.baseNormal);
    this.follow = { at: r.at, w: r.w };
    this.matched = { found: r.found, of: this.base.length / 3 }; this.missed = r.missed ?? [];
  }

  /**
   * v0.3.77 HER NAVEL OUT WHEN PREGNANT (Joshua: "her bellybutton when pregnant is on isn't showing as an outie, but an
   * innie like the pregnancy on/off didn't take effect"). The live skin's navel push is a small shape (2 cm across) on
   * a skin much finer than hers, and the live skin at its base stands well in front of her navel (its points there link
   * to skin 16 cm away): followed point by point and smoothed, the push came out as a few millimetres on her dimple, an
   * innie still. So round her navel she takes her own keys' shape (the light model's outie, as the character preview
   * shows it; her pregnancy keys times the live body's own push), set on the live belly where the skin just outside it is.
   */
  private navel: { v: Uint32Array; k: Float32Array; ring: Uint32Array; keys: Map<string, Float32Array> } | null = null;
  /** (tests) her navel's centre point (the one her pregnancy keys push out furthest), -1 if she has none */
  navelCentre = -1;
  /** (tests) how far her navel was pushed out at the last live reading (0..1) */
  navelOut = 0;
  private navelOnBelly(D: Float32Array, A: Float32Array, shape: LiveShape): void {
    const nf = (this.navel ??= this.findNavel());
    const nv = nf.v.length, nr = nf.ring.length;
    if (!nv || !nr) return;
    const out = shape.pregnant ? Math.max(0, Math.min(1.2, shape.navelOut ?? 1)) : 0;
    this.navelOut = out;
    // her shape there as her own keys lay it (`layKeys`: her base, her belly keys, her pregnancy keys times the push)
    const all = [...nf.v, ...nf.ring], K = new Float32Array(all.length * 3), B = this.base;
    all.forEach((p, i) => { K[i * 3] = B[p * 3]; K[i * 3 + 1] = B[p * 3 + 1]; K[i * 3 + 2] = B[p * 3 + 2]; });
    const bellies = [...nf.keys.keys()].filter((n) => n.startsWith('belly_')).map((n) => Number(n.slice(6))).sort((x, y) => x - y);
    for (const { key, weight } of bellyWeights(bellies, shape.belly)) {
      const bm = nf.keys.get(`belly_${key}`), pm = nf.keys.get(`pregnant_${key}`);
      for (let i = 0; i < K.length; i++) K[i] += weight * ((bm ? bm[i] : 0) + (pm ? out * pm[i] : 0));
    }
    // ...set on her live belly. v0.3.77 set it by the mean of the skin round it, which left her belly's curve out: the
    // keys' shape sat lower than the live belly towards its middle, a dip round the outie (Joshua: "it dips inwards
    // first... from the front it looks inward"). Now both skins are filled in smoothly from the skin round her navel
    // (the same fill for each, her mesh's own neighbours), and only what her keys' navel stands out from THEIR fill is
    // laid on the live belly's fill: the live belly's own curve, rising straight up into her outie.
    const fill = this.navelFill(nf), nowAt = (p: number, c: number) => A[p * 3 + c] + D[p * 3 + c];
    if (!fill) return;
    const live = fill.solve((p, c) => nowAt(p, c)), keys = fill.solve((p, c) => { const i = fill.at.get(p); return i === undefined ? NaN : K[i * 3 + c]; });
    for (let i = 0; i < nv; i++) {
      const p = nf.v[i], k = nf.k[i], g = fill.slot[i];
      for (let c = 0; c < 3; c++) {
        const want = live[g * 3 + c] + (K[i * 3 + c] - keys[g * 3 + c]) - A[p * 3 + c];
        D[p * 3 + c] = (1 - k) * D[p * 3 + c] + k * want;
      }
    }
  }
  /**
   * The smooth fill over her navel: her navel's places (copies of a point counted once) each the mean of its
   * neighbours, the places just outside held where they are (`solve`: a value read at each outside point).
   */
  private navelFillCache: { slot: Int32Array; at: Map<number, number>; solve: (read: (p: number, c: number) => number) => Float32Array } | null = null;
  private navelFill(nf: { v: Uint32Array; ring: Uint32Array }): { slot: Int32Array; at: Map<number, number>; solve: (read: (p: number, c: number) => number) => Float32Array } | null {
    if (this.navelFillCache) return this.navelFillCache;
    if (!this.weld || !this.ring) return null;
    const { group } = this.weld, { start, list } = this.ring;
    const inner = new Map<number, number>(), slot = new Int32Array(nf.v.length);
    nf.v.forEach((p, i) => { const g = group[p]; if (!inner.has(g)) inner.set(g, inner.size); slot[i] = inner.get(g)!; });
    // a point of each place (to read the outside places' values at), and her points' rows in K
    const pointOf = new Map<number, number>(); for (let p = 0; p < group.length; p++) if (!pointOf.has(group[p])) pointOf.set(group[p], p);
    const at = new Map<number, number>(); [...nf.v, ...nf.ring].forEach((p, i) => at.set(p, i));
    // for the keys' values, an outside place is read at any of its copies that has a row in K
    const rowPoint = new Map<number, number>(); for (const p of at.keys()) if (!rowPoint.has(group[p])) rowPoint.set(group[p], p);
    const n = inner.size, gids = [...inner.keys()];
    const solve = (read: (p: number, c: number) => number): Float32Array => {
      const X = new Float32Array(n * 3), Y = new Float32Array(n * 3);
      const outside = new Map<number, number[]>();
      const valueOut = (q: number): number[] | null => {
        if (outside.has(q)) return outside.get(q)!;
        const p = rowPoint.get(q) ?? pointOf.get(q)!; const v = [read(p, 0), read(p, 1), read(p, 2)];
        const ok = v.every((x) => Number.isFinite(x)) ? v : null; outside.set(q, ok as number[]); return ok;
      };
      // (start each inside place at the mean of the outside ones: it settles from there)
      let ox = 0, oy = 0, oz = 0, on = 0;
      gids.forEach((g) => { for (let k = start[g]; k < start[g + 1]; k++) { const q = list[k]; if (inner.has(q)) continue; const v = valueOut(q); if (v) { ox += v[0]; oy += v[1]; oz += v[2]; on++; } } });
      for (let i = 0; i < n; i++) { X[i * 3] = ox / (on || 1); X[i * 3 + 1] = oy / (on || 1); X[i * 3 + 2] = oz / (on || 1); }
      for (let it = 0; it < NAVEL_LIVE.fillSteps; it++) {
        gids.forEach((g, i) => {
          let x = 0, y = 0, z = 0, c = 0;
          for (let k = start[g]; k < start[g + 1]; k++) {
            const q = list[k], j = inner.get(q);
            if (j !== undefined) { x += X[j * 3]; y += X[j * 3 + 1]; z += X[j * 3 + 2]; c++; }
            else { const v = valueOut(q); if (v) { x += v[0]; y += v[1]; z += v[2]; c++; } }
          }
          if (c) { Y[i * 3] = x / c; Y[i * 3 + 1] = y / c; Y[i * 3 + 2] = z / c; } else { Y[i * 3] = X[i * 3]; Y[i * 3 + 1] = X[i * 3 + 1]; Y[i * 3 + 2] = X[i * 3 + 2]; }
        });
        X.set(Y);
      }
      return X;
    };
    return (this.navelFillCache = { slot, at, solve });
  }
  private findNavel(): { v: Uint32Array; k: Float32Array; ring: Uint32Array; keys: Map<string, Float32Array> } {
    const keys = new Map<string, Float32Array>(), none = { v: new Uint32Array(0), k: new Float32Array(0), ring: new Uint32Array(0), keys };
    const centreKey = this.keys.get('pregnant_100') ?? this.keys.get('pregnant_200');
    if (!centreKey) return none;
    let big = 0, c0 = -1;
    for (let i = 0; i < centreKey.points.length; i++) { const m = Math.hypot(centreKey.moves[i * 3], centreKey.moves[i * 3 + 1], centreKey.moves[i * 3 + 2]); if (m > big) { big = m; c0 = centreKey.points[i]; } }
    if (c0 < 0) return none;
    this.navelCentre = c0;
    const B = this.base, cx = B[c0 * 3], cy = B[c0 * 3 + 1], cz = B[c0 * 3 + 2];
    const v: number[] = [], k: number[] = [], ring: number[] = [];
    for (let p = 0; p < B.length / 3; p++) {
      const d = Math.hypot(B[p * 3] - cx, B[p * 3 + 1] - cy, B[p * 3 + 2] - cz);
      if (d < NAVEL_LIVE.fade) { const t = d <= NAVEL_LIVE.full ? 1 : 1 - (d - NAVEL_LIVE.full) / (NAVEL_LIVE.fade - NAVEL_LIVE.full); v.push(p); k.push(t * t * (3 - 2 * t)); }
      else if (d < NAVEL_LIVE.ring) ring.push(p);
    }
    // each belly and pregnancy key's moves at those points (her navel's first, then the ring's)
    const all = [...v, ...ring], where = new Map<number, number>(); all.forEach((p, i) => where.set(p, i));
    for (const [name, s] of this.keys) {
      const mv = new Float32Array(all.length * 3);
      for (let i = 0; i < s.points.length; i++) { const at = where.get(s.points[i]); if (at === undefined) continue; mv[at * 3] = s.moves[i * 3]; mv[at * 3 + 1] = s.moves[i * 3 + 1]; mv[at * 3 + 2] = s.moves[i * 3 + 2]; }
      keys.set(name, mv);
    }
    return { v: Uint32Array.from(v), k: Float32Array.from(k), ring: Uint32Array.from(ring), keys };
  }

  /** A settled reading of her live body: her exact shape. */
  applyLive(shape: LiveShape, pointsAtBase: Float32Array, weightsAtBase: Readonly<Record<string, number>>, linker: (P: Float32Array, N: Float32Array) => { at: Uint32Array; w: Float32Array; found: number; missed?: number[] }): void {
    this.remap(linker);
    for (const [name, w] of Object.entries(weightsAtBase)) this.meta.baseWeights[name] = w;
    // her body shapes (WITH her motion shapes, her bump's resting tilt among them: GDM leaves them out because its own
    // motion moves them; TOTL has no belly motion of its own, so the builder's resting tilt is hers too)...
    this.shapes.apply(shape.weights, null, null, true);
    this.beforeMoves = this.workedNow();
    // ...and the points the live body moves itself, followed as found by `remap` (the export's toExport: identity)
    const f = this.follow!, P = this.body.geometry.getAttribute('position') as THREE.BufferAttribute, A = P.array as Float32Array;
    const now = shape.points, m = this.meta.toExport, nv = A.length / 3;
    const D = (this.moves ??= new Float32Array(nv * 3));
    for (let v = 0; v < nv; v++) {
      let dx = 0, dy = 0, dz = 0;
      for (let k = 0; k < 3; k++) {
        const wk = f.w[v * 3 + k]; if (!wk) continue;
        const s = f.at[v * 3 + k] * 3;
        dx += wk * (now[s] - pointsAtBase[s]); dy += wk * (now[s + 1] - pointsAtBase[s + 1]); dz += wk * (now[s + 2] - pointsAtBase[s + 2]);
      }
      D[v * 3] = m[0] * dx + m[3] * dy + m[6] * dz; D[v * 3 + 1] = m[1] * dx + m[4] * dy + m[7] * dz; D[v * 3 + 2] = m[2] * dx + m[5] * dy + m[8] * dz;
    }
    // (the moves smoothed a little over her skin: her body is a coarser mesh than the live skin, and a move followed point
    //  by point left small dents between neighbours -- a lumpy shine over her hips)
    this.smoothMoves(D, LIVE_MOVE_SMOOTHING);
    this.navelOnBelly(D, A, shape);
    for (let i = 0; i < A.length; i++) A[i] += D[i];
    P.needsUpdate = true;
    this.relight();
    this.body.geometry.computeBoundingSphere();
    this.live = true;
  }

  /**
   * HER SKIN'S LIGHTING FOLLOWS THE LIVE SHAPE (2026-12-10: at 200 % her belly showed dark creases and ragged stripe
   * edges). Her body shapes carry their own turns of her normals, but the points the live body moves itself carried
   * none. So the turn those moves make is worked out from her points (each point's normal from the triangles round
   * every copy of it: copies at her picture's seams share one, so no seam shows) and added to her normals.
   */
  private weld: { group: Uint32Array; groups: number } | null = null;
  private moves: Float32Array | null = null;
  private ring: { start: Uint32Array; list: Uint32Array } | null = null;
  /** Each move made the mean of itself and its neighbours' (`times` over), copies of one place kept together. */
  private smoothMoves(D: Float32Array, times: number): void {
    const g = this.body.geometry, index = g.getIndex(); if (!index || times <= 0) return;
    this.workedNow();   // (makes the weld)
    const { group, groups } = this.weld!, n = group.length, I = index.array as ArrayLike<number>;
    if (!this.ring) {
      const sets: Set<number>[] = Array.from({ length: groups }, () => new Set());
      for (let t = 0; t < I.length; t += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) sets[group[I[t + a]]].add(group[I[t + b]]);
      const start = new Uint32Array(groups + 1); sets.forEach((s, i) => { start[i + 1] = start[i] + s.size; });
      const list = new Uint32Array(start[groups]); sets.forEach((s, i) => { let k = start[i]; for (const q of s) list[k++] = q; });
      this.ring = { start, list };
    }
    const { start, list } = this.ring;
    let G = new Float32Array(groups * 3), H = new Float32Array(groups * 3); const count = new Uint32Array(groups);
    for (let i = 0; i < n; i++) { const k = group[i] * 3; G[k] += D[i * 3]; G[k + 1] += D[i * 3 + 1]; G[k + 2] += D[i * 3 + 2]; count[group[i]]++; }
    for (let q = 0; q < groups; q++) { const c = count[q] || 1; G[q * 3] /= c; G[q * 3 + 1] /= c; G[q * 3 + 2] /= c; }
    for (let it = 0; it < times; it++) {
      for (let q = 0; q < groups; q++) {
        let x = G[q * 3], y = G[q * 3 + 1], z = G[q * 3 + 2], c = 1;
        for (let k = start[q]; k < start[q + 1]; k++) { const r = list[k] * 3; x += G[r]; y += G[r + 1]; z += G[r + 2]; c++; }
        H[q * 3] = x / c; H[q * 3 + 1] = y / c; H[q * 3 + 2] = z / c;
      }
      [G, H] = [H, G];
    }
    for (let i = 0; i < n; i++) { const k = group[i] * 3; D[i * 3] = G[k]; D[i * 3 + 1] = G[k + 1]; D[i * 3 + 2] = G[k + 2]; }
  }
  private beforeMoves: Float32Array | null = null;
  /** her normals worked out from her points as they are now (null without triangles) */
  private workedNow(): Float32Array | null {
    const g = this.body.geometry, index = g.getIndex(); if (!index) return null;
    const P = g.getAttribute('position').array as Float32Array, n = P.length / 3;
    if (!this.weld) {
      // (her points that are copies of one place, found once on her base points)
      const ids = new Map<string, number>(), group = new Uint32Array(n);
      for (let i = 0; i < n; i++) {
        const k = `${Math.round(this.base[i * 3] * 1e5)},${Math.round(this.base[i * 3 + 1] * 1e5)},${Math.round(this.base[i * 3 + 2] * 1e5)}`;
        let id = ids.get(k); if (id === undefined) { id = ids.size; ids.set(k, id); } group[i] = id;
      }
      this.weld = { group, groups: ids.size };
    }
    return this.worked(P, index.array as ArrayLike<number>, this.weld.group, this.weld.groups);
  }
  /**
   * The normals her body shapes give her are kept (their own turns, authored on her fine body), and only what the
   * live body's own point moves change is added: (worked out after the moves) - (worked out before them).
   */
  private relight(): void {
    const before = this.beforeMoves, after = this.workedNow();
    if (!before || !after) return;
    const N = this.body.geometry.getAttribute('normal') as THREE.BufferAttribute, A = N.array as Float32Array;
    for (let i = 0; i < A.length; i += 3) {
      const x = A[i] + after[i] - before[i], y = A[i + 1] + after[i + 1] - before[i + 1], z = A[i + 2] + after[i + 2] - before[i + 2], l = Math.hypot(x, y, z) || 1;
      A[i] = x / l; A[i + 1] = y / l; A[i + 2] = z / l;
    }
    N.needsUpdate = true;
  }
  /** Each point's normal from the area of the triangles round every copy of its place (unit length). */
  private worked(P: ArrayLike<number>, I: ArrayLike<number>, group: Uint32Array, groups: number): Float32Array {
    const acc = new Float32Array(groups * 3), n = group.length;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [I[t], I[t + 1], I[t + 2]]) { const gk = group[k] * 3; acc[gk] += nx; acc[gk + 1] += ny; acc[gk + 2] += nz; }
    }
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const gk = group[i] * 3, l = Math.hypot(acc[gk], acc[gk + 1], acc[gk + 2]) || 1;
      out[i * 3] = acc[gk] / l; out[i * 3 + 1] = acc[gk + 1] / l; out[i * 3 + 2] = acc[gk + 2] / l;
    }
    return out;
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
  transformed += uLiveMesh * restMove;
}`);
    };
    own.customProgramCacheKey = () => `${key.call(shared)}|livekick2`;
    return own;
  }
}
