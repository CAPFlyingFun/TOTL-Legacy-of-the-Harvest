/* =====================================================================
   Body contact (v0.3.48) — her arms keep 2 cm off her own body.
   ---------------------------------------------------------------------
   Joshua (2026-12-10): "the arms and hands automatically stop when it comes
   in contact with itself to prevent clipping … arms from cutting into another
   arm or leg … it will stop short" — 2 cm, like Galaxy Defenders' armClear.

   HOW, in three parts (after Galaxy Defenders' armClear.ts, measured from the
   skin instead of fitted eggs, so breasts, belly and hips are their real shape):

   1. HER SKIN AS SURFACE SAMPLES. When a character is made (and again when her
      belly or pregnancy changes) her body mesh is read once at rest, with her
      belly shapes applied: every skin point goes to the bone that carries most
      of it, and the points are pooled into 3.5 cm cells. Each cell becomes one
      SAMPLE: a point on her skin and the way the skin faces there, held in its
      bone's own frame, so it rides along as that bone moves. About a thousand
      samples a body; nothing is read from the mesh again while she plays.

   2. A FEW BALLS ALONG EACH ARM: two on the upper arm, the elbow, the forearm's
      middle, the wrist and the palm, each as thick as her arm is there
      (measured from the same skin). A ball is IN her body when, at the nearest
      sample, its middle is less than its own size + the 2 cm gap outside the
      skin (along the way the skin faces).

   3. THE ARM MOVES, THE HAND STAYS ON THE GUN.
        - an upper arm or elbow that is in: her elbow swings round the line
          from her shoulder to her wrist (the hand doesn't move at all) to the
          nearest clear spot her shoulder can really reach;
        - a forearm, wrist or palm that is in (the gun itself is held too close):
          the gun is held a little further out from her body until both arms
          are clear (humanCharacter.ts), then eased back in when it can be.
      The other arm and hand count as body too, so arms don't cross through
      each other; her legs count too.

   Visual only: nothing here changes where a shot goes.
   Nothing allocates while the game runs.
   ===================================================================== */
import * as THREE from 'three';

/** GAME TUNING (metres). */
export const BODY_CLEAR = {
  /** the space kept between her arm and her body (Joshua: 2 cm) */
  gap: 0.02,
  /** skin samples are pooled into cells this size */
  cell: 0.035,
  /** a ball only counts samples it is roughly over (sideways distance up to this × the cell) */
  over: 0.9,
  /** deeper than this inside the nearest skin is taken as the far side of a thin part, not a hit */
  deepest: 0.12,
  /** torso samples this near her own shoulder joint are her armpit: never a hit for that arm */
  armpit: 0.1,
  /** the elbow may swing up to this far round (degrees, each way), in steps of `swingStep` */
  swingMost: 120, swingStep: 10,
  /** a swung elbow may not go higher than this under her shoulder (unless her pose already had it higher), nor further behind her than this */
  elbowBelow: 0.07, elbowBehind: 0.14,
  /**
   * HER SIDES: an upper arm resting against her side is how arms hang (a real arm presses in a little there), so on
   * skin that faces sideways the gap becomes this much give instead (negative = may press in). Her front (breasts,
   * belly) and everything else keep the full gap.
   */
  sideGive: -0.015,
};

type Group = 'torso' | 'legs' | 'armL' | 'armR' | 'handL' | 'handR' | 'head';
const GROUP_OF = (bone: string): Group | null => {
  if (/^(upperArm|lowerArm)_L$/.test(bone)) return 'armL';
  if (/^(upperArm|lowerArm)_R$/.test(bone)) return 'armR';
  if (/_L$/.test(bone) && /^(hand|palm|thumb|index|middle|ring|little)/.test(bone)) return 'handL';
  if (/_R$/.test(bone) && /^(hand|palm|thumb|index|middle|ring|little)/.test(bone)) return 'handR';
  if (/^(upperLeg|lowerLeg|foot|toes)/.test(bone)) return 'legs';
  if (bone === 'head' || bone === 'neck2') return 'head';
  if (/^(hips|spine|spine2|chest|neck|shoulder_L|shoulder_R)$/.test(bone)) return 'torso';
  return null;
};

interface Cell { bone: number; p: [number, number, number]; n: [number, number, number]; k: number }
interface Cluster { bone: THREE.Bone; group: Group; start: number; count: number; /** bind-frame centre and radius (m) */ c: THREE.Vector3; r: number }

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _m3 = new THREE.Matrix3();

/** The measured body of one character copy. */
export class BodyClear {
  /** sample points and facings in their bone's frame (metres) */
  private lp = new Float32Array(0);
  private ln = new Float32Array(0);
  /** the same in the world this frame (room units) */
  private wp = new Float32Array(0);
  private wn = new Float32Array(0);
  private clusters: Cluster[] = [];
  private clusterWorld: { c: THREE.Vector3; r: number }[] = [];
  /** arm thickness (radius, m): upper arm, forearm, wrist, palm — per side */
  readonly radius = { L: { upper: 0.045, fore: 0.038, wrist: 0.03, palm: 0.035 }, R: { upper: 0.045, fore: 0.038, wrist: 0.03, palm: 0.035 } };
  /** her forward at rest in the model's frame (the way her toes point) */
  readonly forward = new THREE.Vector3(0, 0, 1);
  samples = 0;
  /** world units per metre (the character root's scale) */
  private unit = 1;

  constructor(private readonly mesh: THREE.SkinnedMesh, private readonly bones: ReadonlyMap<string, THREE.Bone>) {}

  /** the body mesh it reads */
  get body(): THREE.SkinnedMesh { return this.mesh; }

  /**
   * Read the skin at rest with these belly / pregnancy shape weights (the body mesh's own influences) into samples.
   * Run when made and whenever her shape changes — never per frame.
   */
  measure(influences: ArrayLike<number>): void {
    const g = this.mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const mp = g.morphAttributes.position ?? [], mn = g.morphAttributes.normal ?? [];
    const sk = this.mesh.skeleton, bind = this.mesh.bindMatrix;
    // each bone's rest (bind) world matrix, and its inverse
    const inv = sk.boneInverses;
    // her forward: from the foot to the toes' end, at rest
    const foot = this.bindPos('foot_R', _v.set(0, 0, 0)), toe = this.bindPos('toesEnd_R', _w.set(0, 0, 0));
    if (foot && toe) { this.forward.copy(toe).sub(foot).setY(0); if (this.forward.lengthSq() > 1e-8) this.forward.normalize(); else this.forward.set(0, 0, 1); }
    // pool every skin point into a cell of its main bone
    const cell = BODY_CLEAR.cell;
    const cells = new Map<string, Cell>();
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      // the main bone
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      const bone = sk.bones[best]; if (!bone) continue;
      const grp = GROUP_OF(bone.name); if (!grp) continue;
      // the rest position and facing with her shape applied (relative morphs)
      p.fromBufferAttribute(pos, i); q.fromBufferAttribute(nrm, i);
      for (let t = 0; t < mp.length; t++) {
        const w = influences[t] ?? 0; if (!w) continue;
        p.x += mp[t].getX(i) * w; p.y += mp[t].getY(i) * w; p.z += mp[t].getZ(i) * w;
        if (mn[t]) { q.x += mn[t].getX(i) * w; q.y += mn[t].getY(i) * w; q.z += mn[t].getZ(i) * w; }
      }
      p.applyMatrix4(bind);
      // into the bone's own frame
      _m.copy(inv[best]);
      p.applyMatrix4(_m);
      q.applyMatrix3(_m3.setFromMatrix4(_m)).normalize();
      const key = `${best}|${Math.floor(p.x / cell)}|${Math.floor(p.y / cell)}|${Math.floor(p.z / cell)}`;
      let c = cells.get(key);
      if (!c) { c = { bone: best, p: [0, 0, 0], n: [0, 0, 0], k: 0 }; cells.set(key, c); }
      c.p[0] += p.x; c.p[1] += p.y; c.p[2] += p.z; c.n[0] += q.x; c.n[1] += q.y; c.n[2] += q.z; c.k++;
    }
    // into flat arrays, by bone
    const byBone = new Map<number, Cell[]>();
    for (const v of cells.values()) { const l = byBone.get(v.bone) ?? []; l.push(v); byBone.set(v.bone, l); }
    const total = cells.size;
    this.lp = new Float32Array(total * 3); this.ln = new Float32Array(total * 3);
    this.wp = new Float32Array(total * 3); this.wn = new Float32Array(total * 3);
    this.clusters = []; this.clusterWorld = [];
    let at = 0;
    const armR: Record<string, number[]> = {};
    for (const [bi, list] of byBone) {
      const bone = sk.bones[bi], grp = GROUP_OF(bone.name)!;
      const start = at;
      const cen = new THREE.Vector3();
      for (const v of list) {
        const x = v.p[0] / v.k, y = v.p[1] / v.k, z = v.p[2] / v.k;
        const l = Math.hypot(v.n[0], v.n[1], v.n[2]) || 1;
        this.lp[at * 3] = x; this.lp[at * 3 + 1] = y; this.lp[at * 3 + 2] = z;
        this.ln[at * 3] = v.n[0] / l; this.ln[at * 3 + 1] = v.n[1] / l; this.ln[at * 3 + 2] = v.n[2] / l;
        cen.x += x; cen.y += y; cen.z += z;
        at++;
      }
      cen.divideScalar(Math.max(1, list.length));
      let r = 0;
      for (let k = start; k < at; k++) r = Math.max(r, Math.hypot(this.lp[k * 3] - cen.x, this.lp[k * 3 + 1] - cen.y, this.lp[k * 3 + 2] - cen.z));
      this.clusters.push({ bone: this.bones.get(bone.name) ?? bone, group: grp, start, count: at - start, c: cen, r });
      this.clusterWorld.push({ c: new THREE.Vector3(), r: 0 });
      // arm thickness: how far its samples sit from the bone's own line (its +Y in the bone frame)
      if (grp === 'armL' || grp === 'armR') {
        const ds: number[] = [];
        for (let k = start; k < at; k++) ds.push(Math.hypot(this.lp[k * 3], this.lp[k * 3 + 2]));
        ds.sort((a, b) => a - b);
        armR[bone.name] = ds;
      }
    }
    this.samples = total;
    const med = (a?: number[]) => (a && a.length ? a[Math.floor(a.length * 0.5)] : 0);
    for (const s of ['L', 'R'] as const) {
      const up = med(armR[`upperArm_${s}`]), fo = med(armR[`lowerArm_${s}`]);
      if (up > 0.015) this.radius[s].upper = up;
      if (fo > 0.012) { this.radius[s].fore = fo; this.radius[s].wrist = fo * 0.8; }
    }
  }

  /** A bone's place at rest in the model's frame (from its inverse bind matrix). */
  private bindPos(name: string, out: THREE.Vector3): THREE.Vector3 | null {
    const sk = this.mesh.skeleton, i = sk.bones.findIndex((b) => b.name === name);
    if (i < 0) return null;
    return out.setFromMatrixPosition(_m.copy(sk.boneInverses[i]).invert());
  }

  private groupOf(k: number): Group | null {
    for (const cl of this.clusters) if (k >= cl.start && k < cl.start + cl.count) return cl.group;
    return null;
  }

  /** Put the samples of these groups where the bones are now (call after the bones move). */
  place(groups: readonly Group[], unit: number): void {
    this.unit = unit;
    for (let ci = 0; ci < this.clusters.length; ci++) {
      const cl = this.clusters[ci];
      if (!groups.includes(cl.group)) continue;
      const mw = cl.bone.matrixWorld;
      _m3.setFromMatrix4(mw);
      for (let k = cl.start; k < cl.start + cl.count; k++) {
        _v.set(this.lp[k * 3], this.lp[k * 3 + 1], this.lp[k * 3 + 2]).applyMatrix4(mw);
        _n.set(this.ln[k * 3], this.ln[k * 3 + 1], this.ln[k * 3 + 2]).applyMatrix3(_m3).normalize();
        this.wp[k * 3] = _v.x; this.wp[k * 3 + 1] = _v.y; this.wp[k * 3 + 2] = _v.z;
        this.wn[k * 3] = _n.x; this.wn[k * 3 + 1] = _n.y; this.wn[k * 3 + 2] = _n.z;
      }
      const cw = this.clusterWorld[ci];
      cw.c.copy(cl.c).applyMatrix4(mw);
      cw.r = cl.r * unit;
    }
  }

  /**
   * How far a ball (world centre, radius in METRES) is inside her body plus the gap, metres (0 = clear).
   * `groups`: which parts count; `armpit`: a shoulder joint (world) whose nearby torso samples never count.
   */
  /** the way out of her skin at the last `depth` hit (world, unit) */
  readonly lastNormal = new THREE.Vector3();
  /** her left at this moment (world, unit): set by the character each frame, for telling her sides from her front */
  readonly left = new THREE.Vector3(1, 0, 0);
  depth(c: THREE.Vector3, radiusM: number, groups: readonly Group[], armpit: THREE.Vector3 | null): number {
    const u = this.unit, reach = (radiusM + BODY_CLEAR.gap + BODY_CLEAR.cell * 2) * u;
    const cellW = BODY_CLEAR.cell * u, pitR = BODY_CLEAR.armpit * u;
    let bestD2 = Infinity, bestH = Infinity, bestK = -1;
    for (let ci = 0; ci < this.clusters.length; ci++) {
      const cl = this.clusters[ci];
      if (!groups.includes(cl.group)) continue;
      const cw = this.clusterWorld[ci];
      if (cw.c.distanceTo(c) > cw.r + reach) continue;
      for (let k = cl.start; k < cl.start + cl.count; k++) {
        const sx = this.wp[k * 3], sy = this.wp[k * 3 + 1], sz = this.wp[k * 3 + 2];
        const dx = c.x - sx, dy = c.y - sy, dz = c.z - sz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > reach * reach || d2 >= bestD2) continue;
        if (armpit && cl.group === 'torso') {
          const ax = sx - armpit.x, ay = sy - armpit.y, az = sz - armpit.z;
          if (ax * ax + ay * ay + az * az < pitR * pitR) continue;
        }
        const h = dx * this.wn[k * 3] + dy * this.wn[k * 3 + 1] + dz * this.wn[k * 3 + 2];
        const side2 = d2 - h * h;
        if (side2 > (cellW * BODY_CLEAR.over + radiusM * u) ** 2) continue;   // not over this bit of skin
        bestD2 = d2; bestH = h; bestK = k;
      }
    }
    if (bestH === Infinity) return 0;
    const hm = bestH / u;
    if (hm < -BODY_CLEAR.deepest) return 0;   // the far side of a thin part
    // her sides give a little; her front and everything else keep the gap
    let gap = BODY_CLEAR.gap;
    if (this.clusters.length && bestK >= 0 && this.groupOf(bestK) === 'torso') {
      const side = Math.abs(this.wn[bestK * 3] * this.left.x + this.wn[bestK * 3 + 1] * this.left.y + this.wn[bestK * 3 + 2] * this.left.z);
      const k = Math.min(1, Math.max(0, (side - 0.5) / 0.3));
      gap = BODY_CLEAR.gap * (1 - k) + BODY_CLEAR.sideGive * k;
    }
    const d = Math.max(0, radiusM + gap - hm);
    if (d > 0) this.lastNormal.set(this.wn[bestK * 3], this.wn[bestK * 3 + 1], this.wn[bestK * 3 + 2]);
    return d;
  }

  /**
   * v0.3.58 HOW FAR A POINT IS OFF HER SKIN (metres, negative = inside), at the skin it is over, and the way out there
   * (`out`, world, unit); null when it is over none of these parts. For a hand laid ON her (a kick): skin to skin.
   */
  surface(c: THREE.Vector3, groups: readonly Group[], out: THREE.Vector3): number | null {
    const u = this.unit, reach = (0.12 + BODY_CLEAR.cell * 2) * u, cellW = BODY_CLEAR.cell * u;
    let bestD2 = Infinity, bestH = Infinity, bestK = -1;
    for (let ci = 0; ci < this.clusters.length; ci++) {
      const cl = this.clusters[ci];
      if (!groups.includes(cl.group)) continue;
      const cw = this.clusterWorld[ci];
      if (cw.c.distanceTo(c) > cw.r + reach) continue;
      for (let k = cl.start; k < cl.start + cl.count; k++) {
        const dx = c.x - this.wp[k * 3], dy = c.y - this.wp[k * 3 + 1], dz = c.z - this.wp[k * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > reach * reach || d2 >= bestD2) continue;
        const h = dx * this.wn[k * 3] + dy * this.wn[k * 3 + 1] + dz * this.wn[k * 3 + 2];
        if (d2 - h * h > (cellW * BODY_CLEAR.over) ** 2) continue;
        bestD2 = d2; bestH = h; bestK = k;
      }
    }
    if (bestK < 0) return null;
    out.set(this.wn[bestK * 3], this.wn[bestK * 3 + 1], this.wn[bestK * 3 + 2]);
    return bestH / u;
  }
}

export type BodyGroup = Group;
