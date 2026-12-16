/* =====================================================================
   Human character library — Mary and John, loaded once and shared.
   ---------------------------------------------------------------------
   What every copy on the field SHARES (loaded once, kept for the session):
     • the GLB scenes (geometry, morph targets, skeleton layout, clips),
       near and far versions
     • the pictures (colour, normal, roughness/metal, hair, emblem) and
       the palette masks
     • one set of materials PER PALETTE (two teams = two sets), made the
       first time a palette is asked for
     • the measured rest facts the hands need (finger curl axes, the palm's
       frame) — measured once from the skeleton at rest

   What each copy OWNS (humanCharacter.ts): its own skeleton copy, clip
   player, belly / pregnancy shape weights, weapon and pose.

   Files (public/assets/characters/, from Galaxy Defenders' TOTL export:
   exports/totl-legacy/README.md there; v0.3.123 one model a body, named for the body):
     female-hd.glb  female-hd-live.glb  female-hd.json  female-palette-mask.png  female-skin.png
     male-hd.glb    male-palette-mask.png  male-skin.png
   ===================================================================== */
import type { TotlLiveMeta } from './export/totlCharacters';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HUMAN_PALETTES, type HumanPalette } from './humanMath';
import { characterUrl } from '../pwa/deviceFiles';
import { addSkinDepth } from './skinDepth';
import { BodyDetail } from './detail/bodyDetail';

export type HumanId = 'mary' | 'john';
/**
 * v0.3.123 each body's files (Joshua: "name them generic Male/Female, since names can change per model, but the models
 * don't"): the ids stay the code's own names for the two bodies, the files are named for the body.
 */
export const FILE_OF: Readonly<Record<HumanId, 'female' | 'male'>> = { mary: 'female', john: 'male' };
export const HUMAN_IDS: readonly HumanId[] = ['mary', 'john'];

/** John's soles: a dark shade of the accent (each sRGB channel times this: the export's `soleShade`). */
const SOLE_SHADE = 0.3;

/** The rest facts of one hand, in its WRIST bone's own frame (so they hold in any pose). */
export interface HandRest {
  /** the wrist bone (hand_L / hand_R) */
  readonly wrist: string;
  /** the straight fingers' direction and the palm's facing, in the wrist's frame (unit) */
  readonly d: THREE.Vector3;
  readonly n: THREE.Vector3;
  /** where the palm closes on a grip, in the wrist's frame (metres from the wrist) */
  readonly contact: THREE.Vector3;
  /** each finger bone: its rest turn and the axis it curls about (its own frame) */
  readonly fingers: readonly { readonly bone: string; readonly finger: 'thumb' | 'index' | 'other'; readonly joint: 0 | 1 | 2; readonly rest: THREE.Quaternion; readonly axis: THREE.Vector3 }[];
}

export interface HumanAsset {
  readonly id: HumanId;
  /**
   * v0.3.56: the LIVE version (Mary pregnant: mary-live.glb, all 40 of her Character Builder body shapes, and mary.json's
   * `live` numbers), or null for the light one. Its body takes the hidden live body's shape (humanCharacter.ts).
   */
  readonly live: TotlLiveMeta | null;
  /** the model every system works on (v0.3.96: the HIGH-DETAIL one when there is one, `<id>-hd.glb`, shown within 10 m) */
  readonly near: THREE.Group;
  /** v0.3.96 the middle model (`<id>.glb`, the light one: shown past 10 m) when `near` is the high-detail one, else null */
  readonly mid: THREE.Group | null;
  readonly far: THREE.Group | null;
  readonly clips: Record<string, THREE.AnimationClip>;
  /** the bellies the clip sets were taken at (Mary 0, 100, 200; John 0) */
  readonly clipBellies: readonly number[];
  /** belly keys (Mary 0..200 by 25; John none) and the keys with a pregnancy target */
  readonly bellies: readonly number[];
  readonly pregnantBellies: readonly number[];
  /** the suit's own accent (what the palette mask marks) */
  readonly ownAccent: string;
  readonly hands: { readonly L: HandRest; readonly R: HandRest };
  /** every bone's rest turn and place (its glTF node), by name */
  readonly restLocal: ReadonlyMap<string, THREE.Quaternion>;
  readonly restPosition: ReadonlyMap<string, THREE.Vector3>;
  /** the file sizes loaded (bytes), for the readout */
  readonly bytes: number;
  /** v0.3.123 its body's detail levels, made at runtime from this one model (detail/bodyDetail.ts), shared by every copy */
  readonly detail: BodyDetail | null;
  /** the palette's materials (one set per palette, shared by every copy wearing it) */
  materials(palette: HumanPalette | string): Map<string, THREE.Material>;
  /**
   * v0.3.127 THE BODY'S OWN MATERIAL AS LOADED (no palette swap, no skin depth) and how its skin depth is laid on a
   * material: an outfit from the clothing library (characters/outfits/outfitWear.ts) is drawn on a copy of it, with its
   * own pictures, and given the same skin depth as the body's own outfit.
   */
  readonly bodyBase: THREE.MeshStandardMaterial | null;
  addBodyDepth(material: THREE.MeshStandardMaterial): void;
  /**
   * THE BOOTS AS ONE SKINNED MESH (near or far model) in a palette's accent: the GLB's boots are 8 rigid pieces (each
   * boot's foot and shaft, in its gear and its accent), 8 draw calls a character; merged here into one, each piece's
   * points bound wholly to the bone it rode, coloured on its points. Shared by every copy wearing the palette.
   */
  boots(model: 'near' | 'mid' | 'far', palette: HumanPalette | string): { geometry: THREE.BufferGeometry; material: THREE.Material } | null;
}

export class HumanLibrary {
  private assets = new Map<string, HumanAsset>();
  private loading = new Map<string, Promise<HumanAsset>>();
  loadedBytes = 0;
  readonly failed: string[] = [];

  constructor(private readonly baseUrl: string) {}

  /** The character, if it has finished loading. */
  get(id: HumanId, live = false): HumanAsset | null { return this.assets.get(live ? `${id}-live` : id) ?? null; }

  /** Load a character (once; later calls get the same promise). `live`: its live version (v0.3.56; Mary only). */
  load(id: HumanId, live = false): Promise<HumanAsset> {
    const key = live ? `${id}-live` : id;
    let p = this.loading.get(key);
    if (!p) {
      p = this.read(id, live).then((a) => { this.assets.set(key, a); this.loadedBytes += a.bytes; return a; });
      p.catch((e) => this.failed.push(`${key}: ${String(e)}`));
      this.loading.set(key, p);
    }
    return p;
  }

  private async read(id: HumanId, live = false): Promise<HumanAsset> {
    const dir = `${this.baseUrl}assets/characters/`;
    let bytes = 0;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const counted = async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      const buf = await res.arrayBuffer();
      bytes += buf.byteLength;
      return buf;
    };
    // v0.3.123 ONE MODEL A BODY (Joshua, 2026-12-15, Task 02.05-B: "only the max model, with its detail lowered in the
    // game, the way GDM does it"): `female-hd.glb` / `male-hd.glb` (the female one's live version `female-hd-live.glb`
    // with `female-hd.json`'s live numbers), GDM's own near set from its TOTL export. No middle or far model: lighter
    // levels are worked out from this one at runtime (characters/detail/, GDM's detailLevels.ts and detailWorker.ts).
    const file = FILE_OF[id];
    const [hdBuf, hdMetaBuf, maskBuf, skinBuf] = await Promise.all([
      // (v0.3.57: each address carries the file's fingerprint: kept on the device until it changes, pwa/deviceFiles.ts)
      counted(characterUrl(dir, `${file}-hd${live ? '-live' : ''}.glb`)),
      live ? counted(characterUrl(dir, `${file}-hd.json`)) : Promise.resolve(null),
      counted(characterUrl(dir, `${file}-palette-mask.png`)),
      // (v0.3.112 her skin depth, GDM's: skinDepth.ts; none for an older export)
      counted(characterUrl(dir, `${file}-skin.png`)).catch(() => null),
    ]);
    const liveMeta = hdMetaBuf ? ((JSON.parse(new TextDecoder().decode(hdMetaBuf)) as { live?: TotlLiveMeta }).live ?? null) : null;
    if (live && !liveMeta) throw new Error(`${file}-hd.json has no "live" numbers`);
    const near = await loader.parseAsync(hdBuf, dir);
    rootIntoHips(near.scene); carryBellyWithHips(near.scene);
    blurHipWeights(near.scene); addHipHalves(near.scene);
    const mask = await pictureOf(maskBuf);
    // v0.3.112 HER SKIN'S DEPTH (GDM's hybrid: skinDepth.ts), on her body in every palette; the pore tile shared by all
    const skin = skinBuf ? await pictureOf(skinBuf, THREE.RGFormat) : null;
    // (no pore tile, no skin depth: never a character left out for want of it)
    const tile = skin ? await poreTile(dir, counted).catch(() => { poreTileOnce = null; return null; }) : null;
    let bodyUnitsPerMetre = 1;
    near.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh.material as THREE.Material).name !== 'body') return;
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!;
      bodyUnitsPerMetre = (b.max.y - b.min.y) / BELLY_CARRY.heightM;
    });

    const clips: Record<string, THREE.AnimationClip> = {};
    for (const c of near.animations) clips[c.name] = c;
    const clipBellies = [0, ...new Set(Object.keys(clips).filter((n) => n.includes('@')).map((n) => Number(n.split('@')[1])))].sort((a, b) => a - b);

    const bellyKeys = new Set<number>([0]), pregKeys = new Set<number>();
    let ownAccent = '#ffffff';
    const baseMaterials = new Map<string, THREE.Material>();
    near.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!baseMaterials.has(mat.name)) baseMaterials.set(mat.name, mat);
      if (mat.name === 'body' && mat.userData.accent) ownAccent = mat.userData.accent as string;
      for (const name of Object.keys(mesh.morphTargetDictionary ?? {})) {
        if (name.startsWith('belly_')) bellyKeys.add(Number(name.slice(6)));
        if (name.startsWith('pregnant_')) pregKeys.add(Number(name.slice(9)));
      }
    });
    const bellies = bellyKeys.size > 1 ? [...bellyKeys].sort((a, b) => a - b) : [];

    // the rest facts, from the skeleton at rest (the scene as loaded: no clip applied)
    near.scene.updateMatrixWorld(true);
    const restLocal = new Map<string, THREE.Quaternion>(), restPosition = new Map<string, THREE.Vector3>();
    near.scene.traverse((o) => { if ((o as THREE.Bone).isBone) { restLocal.set(o.name, o.quaternion.clone()); restPosition.set(o.name, o.position.clone()); } });
    const hands = { L: measureHand(near.scene, clips.idle, 'L', restLocal), R: measureHand(near.scene, clips.idle, 'R', restLocal) };

    // the materials of each palette, made the first time it is asked for
    const perPalette = new Map<string, Map<string, THREE.Material>>();
    const materials = (palette: HumanPalette | string): Map<string, THREE.Material> => {
      const accent = palette in HUMAN_PALETTES ? HUMAN_PALETTES[palette as HumanPalette].accent : palette;
      let set = perPalette.get(accent);
      if (set) return set;
      set = new Map();
      for (const [name, base] of baseMaterials) {
        const m = (base as THREE.MeshStandardMaterial).clone();
        if (name === 'body') withPaletteSwap(m, mask, ownAccent, accent);
        if (name === 'body' && skin && tile) addSkinDepth(m, skin, tile, bodyUnitsPerMetre);
        if (name === 'accent' || name === 'emblem-mark') m.color.set(accent);
        if (name === 'accent-sole') m.color.set(shadeOf(accent, SOLE_SHADE));
        set.set(name, m);
      }
      perPalette.set(accent, set);
      return set;
    };

    const bootParts = { near: bootPieces(near.scene), mid: null, far: null };
    const bootMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.42, name: 'boots' });
    const bootCache = new Map<string, THREE.BufferGeometry>();
    const boots = (model: 'near' | 'mid' | 'far', palette: HumanPalette | string) => {
      const parts = bootParts[model];
      if (!parts) return null;
      const accent = palette in HUMAN_PALETTES ? HUMAN_PALETTES[palette as HumanPalette].accent : palette;
      const key = `${model}|${accent}`;
      let g = bootCache.get(key);
      if (!g) { g = paintBoots(parts, new THREE.Color(accent), new THREE.Color(shadeOf(accent, SOLE_SHADE))); bootCache.set(key, g); }
      return { geometry: g, material: bootMaterial };
    };

    // v0.3.123 its body's detail levels (the body mesh as loaded: its points, texture layout and shapes)
    let detail: BodyDetail | null = null;
    near.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!detail && m.isSkinnedMesh && (m.material as THREE.Material).name === 'body') {
        try { detail = new BodyDetail(m, id === 'mary'); } catch (e) { console.warn('[detail] none for this body', e); }
      }
    });
    const bodyBase = (baseMaterials.get('body') as THREE.MeshStandardMaterial | undefined) ?? null;
    const addBodyDepth = (m: THREE.MeshStandardMaterial): void => { if (skin && tile) addSkinDepth(m, skin, tile, bodyUnitsPerMetre); };
    return { id, live: liveMeta, detail, near: near.scene, mid: null, far: null, clips, clipBellies, bellies, pregnantBellies: [...pregKeys].sort((a, b) => a - b), ownAccent, hands, restLocal, restPosition, bytes, materials, boots, bodyBase, addBodyDepth };
  }
}

/**
 * v0.3.95 HER BELLY IS CARRIED BY HER HIPS, NOT HER THIGHS (Joshua, 2026-12-12: seated in the tower her belly looked
 * creased and flattened). The file gives the skin low on her belly a share of her thighs, and sitting draws the thighs
 * up 80-90 degrees: her belly's underside went up with them and folded flat. Where her belly keys move her skin (the
 * most any `belly_`/`pregnant_` key moves it: none under `foot[0]`, all from `foot[1]`, metres) her thighs' share is
 * handed to her hips. The same fix as Galaxy Defenders' MALE_BELLY_CARRY. Done once, at load: the geometry is shared.
 * GAME TUNING.
 */
export const BELLY_CARRY = Object.freeze({ foot: [0.004, 0.02] as const, heightM: 1.7, thighs: ['upperLeg_L', 'upperLeg_R'] as const, to: 'hips' });
export function carryBellyWithHips(root: THREE.Object3D): number {
  let moved = 0;
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.morphTargetDictionary) return;
    const g = mesh.geometry, moves = g.morphAttributes.position ?? [], dict = mesh.morphTargetDictionary;
    const keys = Object.entries(dict).filter(([n]) => n.startsWith('belly_') || n.startsWith('pregnant_')).map(([, i]) => moves[i]).filter(Boolean);
    if (!keys.length || !g.attributes.skinIndex) return;
    const bones = mesh.skeleton.bones, hips = bones.findIndex((b) => b.name === BELLY_CARRY.to);
    const thighs = new Set(BELLY_CARRY.thighs.map((n) => bones.findIndex((b) => b.name === n)).filter((i) => i >= 0));
    if (hips < 0 || !thighs.size) return;
    g.computeBoundingBox();
    const perM = (g.boundingBox!.max.y - g.boundingBox!.min.y) / BELLY_CARRY.heightM;   // the file's units in a metre
    const [lo, hi] = BELLY_CARRY.foot.map((m) => m * perM);
    const si = g.attributes.skinIndex as THREE.BufferAttribute, sw = g.attributes.skinWeight as THREE.BufferAttribute;
    const rel = g.morphTargetsRelative;
    const P = g.attributes.position;
    for (let v = 0; v < si.count; v++) {
      let most = 0;
      for (const k of keys) {
        let dx = k.getX(v), dy = k.getY(v), dz = k.getZ(v);
        if (!rel) { dx -= P.getX(v); dy -= P.getY(v); dz -= P.getZ(v); }
        most = Math.max(most, Math.hypot(dx, dy, dz));
      }
      if (most <= lo) continue;
      const t = Math.min(1, (most - lo) / (hi - lo)), share = t * t * (3 - 2 * t);
      let give = 0, hipSlot = -1, free = -1;
      for (let c = 0; c < 4; c++) {
        const b = si.getComponent(v, c), w = sw.getComponent(v, c);
        if (thighs.has(b) && w > 0) { give += w * share; sw.setComponent(v, c, w * (1 - share)); if (free < 0 && share >= 0.999) free = c; }
        else if (b === hips && w > 0) hipSlot = c;
        else if (w === 0 && free < 0) free = c;
      }
      if (give <= 0) continue;
      if (hipSlot < 0) {
        if (free < 0) {   // no room: put the hips in the slot with the least weight, its share to the hips too
          let least = 0; for (let c = 1; c < 4; c++) if (sw.getComponent(v, c) < sw.getComponent(v, least)) least = c;
          give += sw.getComponent(v, least); free = least;
        }
        si.setComponent(v, free, hips); sw.setComponent(v, free, 0); hipSlot = free;
      }
      sw.setComponent(v, hipSlot, sw.getComponent(v, hipSlot) + give);
      moved++;
    }
    si.needsUpdate = true; sw.needsUpdate = true;
  });
  return moved;
}

/**
 * v0.3.96 HER ROOT BONE'S SKIN GIVEN TO HER HIPS. The files give a third of her belly and lower back and part of her
 * buttocks to the skeleton's root bone (on the floor under her), which only carries her along: measured, it moves that
 * skin within 1.2 cm of where her hips bone would, standing and seated. Sitting is a different matter: her hips come down
 * and her thighs turn up 90 degrees, and the root's skin, neither turning nor coming down with them, was left hanging --
 * her belly flattened (v0.3.95 brought the root bone down with her hips for it) and the backs of her hips in a flap.
 * Given to her hips, it moves with her pelvis as the rest of it does. GAME TUNING.
 */
export function rootIntoHips(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.geometry.userData.rootIntoHips) return;
    const bones = mesh.skeleton.bones, R = bones.findIndex((b) => b.name === 'root'), H = bones.findIndex((b) => b.name === 'hips');
    const si = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute, sw = mesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
    if (R < 0 || H < 0 || !si) return;
    mesh.geometry.userData.rootIntoHips = true;
    for (let v = 0; v < si.count; v++) {
      let cr = -1, ch = -1;
      for (let c = 0; c < 4; c++) { const b = si.getComponent(v, c); if (b === R && sw.getComponent(v, c) > 0) cr = c; else if (b === H) ch = c; }
      if (cr < 0) continue;
      if (ch < 0) si.setComponent(v, cr, H);
      else { sw.setComponent(v, ch, sw.getComponent(v, ch) + sw.getComponent(v, cr)); sw.setComponent(v, cr, 0); }
    }
    si.needsUpdate = true; sw.needsUpdate = true;
  });
}

/**
 * v0.3.96 HER WEIGHTS EVENED ROUND HER HIPS (CCBS birthWeights.ts: "where her buttock's skin and her thigh's meet, their
 * weights change abruptly, so a deep hip bend drove the two skins through each other in a saw-tooth seam; blurred over
 * her mesh, the two bend together into one smooth fold"). Within `near` metres of a hip joint (all of it; none past
 * `far`) and under `above` metres over them, her pelvis's and thighs' shares are evened with her neighbours' `passes`
 * times, `rate` of the way each time; her other bones' shares are kept. Her points at one place (a seam in her texture)
 * count as one. Standing she is unchanged (weights only move skin as she bends). GAME TUNING.
 */
export const HIP_BLUR = Object.freeze({ near: 0.12, far: 0.22, above: 0.12, passes: 12, rate: 0.5, bones: ['hips', 'upperLeg_L', 'upperLeg_R'] as const });
export function blurHipWeights(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    const g = mesh.geometry;
    if (!mesh.isSkinnedMesh || !g?.index || g.userData.hipBlur || !(mesh.morphTargetDictionary && Object.keys(mesh.morphTargetDictionary).some((n) => n.startsWith('belly_') || n.startsWith('body:')) || (mesh.material as THREE.Material).name === 'body')) return;
    const sk = mesh.skeleton, ix = (n: string) => sk.bones.findIndex((b) => b.name === n);
    const set = HIP_BLUR.bones.map(ix);
    if (set.some((i) => i < 0)) return;
    g.userData.hipBlur = true;
    const P = g.attributes.position, si = g.attributes.skinIndex as THREE.BufferAttribute, sw = g.attributes.skinWeight as THREE.BufferAttribute, n = P.count;
    g.computeBoundingBox();
    const bb = g.boundingBox!, perM = (bb.max.y - bb.min.y) / 1.7, Q = 2e5 / (bb.max.y - bb.min.y);
    const joints = [ix('upperLeg_L'), ix('upperLeg_R')].map((t) => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[t].clone().invert()).applyMatrix4(mesh.bindMatrixInverse));
    const jy = (joints[0].y + joints[1].y) / 2;
    // each point's share of the evening, and its place (points at one place as one)
    const share = new Float32Array(n), key = new Int32Array(n), keys = new Map<string, number>();
    const v = new THREE.Vector3();
    let K = 0;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i);
      const d = Math.min(v.distanceTo(joints[0]), v.distanceTo(joints[1])) / perM;
      const t = Math.min(1, Math.max(0, (HIP_BLUR.far - d) / (HIP_BLUR.far - HIP_BLUR.near)));
      share[i] = (v.y - jy) / perM > HIP_BLUR.above ? 0 : t * t * (3 - 2 * t);
      // (her points' own units may be packed small numbers: the place is read against her height)
      const k = `${Math.round((v.x - bb.min.x) * Q)},${Math.round((v.y - bb.min.y) * Q)},${Math.round((v.z - bb.min.z) * Q)}`;
      let at = keys.get(k); if (at === undefined) { at = K++; keys.set(k, at); }
      key[i] = at;
    }
    // neighbours by place
    const nb: Set<number>[] = Array.from({ length: K }, () => new Set<number>());
    const idx = g.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      const a = key[idx[t]], b = key[idx[t + 1]], c = key[idx[t + 2]];
      nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b);
    }
    // the three shares at each place (its first point's), and how much of each place is evened
    const W = new Float32Array(K * 3), S = new Float32Array(K), seen = new Uint8Array(K);
    for (let i = 0; i < n; i++) {
      const k = key[i]; if (seen[k]) continue; seen[k] = 1; S[k] = share[i];
      for (let c = 0; c < 4; c++) { const j = set.indexOf(si.getComponent(i, c)); if (j >= 0) W[k * 3 + j] += sw.getComponent(i, c); }
    }
    const next = new Float32Array(K * 3);
    for (let pass = 0; pass < HIP_BLUR.passes; pass++) {
      next.set(W);
      for (let k = 0; k < K; k++) {
        if (S[k] <= 0 || !nb[k].size) continue;
        const tot = W[k * 3] + W[k * 3 + 1] + W[k * 3 + 2];
        if (tot <= 0) continue;
        let a = 0, b = 0, c = 0, m = 0;
        for (const o of nb[k]) { const ot = W[o * 3] + W[o * 3 + 1] + W[o * 3 + 2]; if (ot <= 0) continue; a += W[o * 3] / ot; b += W[o * 3 + 1] / ot; c += W[o * 3 + 2] / ot; m++; }
        if (!m) continue;
        // (the three keep their own total: only how it is split between them is evened)
        const r = HIP_BLUR.rate * S[k];
        next[k * 3] = W[k * 3] + r * (tot * a / m - W[k * 3]);
        next[k * 3 + 1] = W[k * 3 + 1] + r * (tot * b / m - W[k * 3 + 1]);
        next[k * 3 + 2] = W[k * 3 + 2] + r * (tot * c / m - W[k * 3 + 2]);
      }
      W.set(next);
    }
    // written back: the three in the point's slots (its other bones kept), the least dropped if there is no room
    for (let i = 0; i < n; i++) {
      const k = key[i]; if (S[k] <= 0) continue;
      const others: [number, number][] = [];
      for (let c = 0; c < 4; c++) { const b = si.getComponent(i, c), w = sw.getComponent(i, c); if (w > 0 && !set.includes(b)) others.push([b, w]); }
      const all: [number, number][] = [...others, ...set.map((b, j) => [b, W[k * 3 + j]] as [number, number]).filter(([, w]) => w > 1e-4)];
      if (!all.length) continue;
      all.sort((x, y) => y[1] - x[1]);
      const keep = all.slice(0, 4), sum = keep.reduce((t, [, w]) => t + w, 0) || 1;
      for (let c = 0; c < 4; c++) { si.setComponent(i, c, keep[c]?.[0] ?? 0); sw.setComponent(i, c, keep[c] ? keep[c][1] / sum : 0); }
    }
    si.needsUpdate = true; sw.needsUpdate = true;
  });
}

/**
 * v0.3.96 THE HIP'S HALF-TURN (CCBS birthNormals.ts "THE HIP'S HALF-TURN"; Joshua, 2026-12-12: seated, the tops of her
 * legs and her hips not smooth). Skin her pelvis and a thigh share is skinned by averaging the two bones' moves, and the
 * average of two turns is a shorter reach than either: at a deeply bent hip (sitting) that skin falls in toward the
 * joint and the backs of her hips hang in a flap. As a game rig's helper joint does, a bone at each hip joint turns HALF
 * way between her pelvis and that thigh (humanCharacter.ts `driveHipHalves`), and their shared skin is handed to it:
 * half and half all to the half-turn, mostly pelvis to the pelvis and the half-turn, mostly thigh to the thigh and the
 * half-turn. Standing, all three are as they were bound; a small bend (walking) is near what it was. At load, once.
 */
export const HIP_HALF = Object.freeze({ pelvis: 'hips', sides: [['upperLeg_L', 'hipHalf_L'], ['upperLeg_R', 'hipHalf_R']] as const });
export function addHipHalves(root: THREE.Object3D): void {
  const done = new Map<THREE.Skeleton, THREE.Skeleton>();
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  for (const mesh of meshes) {
    const old = mesh.skeleton;
    let sk = done.get(old);
    if (!sk) {
      const bones = [...old.bones], inverses = old.boneInverses.map((m) => m.clone());
      const hips = bones.find((b) => b.name === HIP_HALF.pelvis);
      if (!hips || bones.some((b) => b.name.startsWith('hipHalf_'))) { done.set(old, old); continue; }
      let top: THREE.Object3D = hips; while (top.parent && (top.parent as THREE.Bone).isBone) top = top.parent;
      const holder = top.parent ?? top;
      for (const [, name] of HIP_HALF.sides) {
        const b = new THREE.Bone(); b.name = name;
        b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false;   // (its world matrix is set each frame)
        holder.add(b); bones.push(b); inverses.push(new THREE.Matrix4());   // (bound as itself: its world IS its skinning)
      }
      sk = new THREE.Skeleton(bones, inverses);
      done.set(old, sk);
    }
    if (sk !== old) mesh.bind(sk, mesh.bindMatrix);
    const g = mesh.geometry, si = g.attributes.skinIndex as THREE.BufferAttribute, sw = g.attributes.skinWeight as THREE.BufferAttribute;
    if (!si || g.userData.hipHalves) continue;
    g.userData.hipHalves = true;
    const ix = (n: string) => sk!.bones.findIndex((b) => b.name === n), P = ix(HIP_HALF.pelvis);
    for (const [thighName, halfName] of HIP_HALF.sides) {
      const T = ix(thighName), H = ix(halfName);
      if (T < 0 || H < 0 || P < 0) continue;
      for (let v = 0; v < si.count; v++) {
        let cp = -1, ct = -1;
        for (let c = 0; c < 4; c++) { const b = si.getComponent(v, c); if (sw.getComponent(v, c) <= 0) continue; if (b === P) cp = c; else if (b === T) ct = c; }
        if (cp < 0 || ct < 0) continue;
        const wp = sw.getComponent(v, cp), wt = sw.getComponent(v, ct), pair = wp + wt, f = wt / pair;
        if (f <= 0.5) { sw.setComponent(v, cp, pair * (1 - 2 * f)); si.setComponent(v, ct, H); sw.setComponent(v, ct, pair * 2 * f); }
        else { sw.setComponent(v, ct, pair * (2 * f - 1)); si.setComponent(v, cp, H); sw.setComponent(v, cp, pair * (2 - 2 * f)); }
      }
    }
    si.needsUpdate = true; sw.needsUpdate = true;
  }
}

/** A PNG's bytes as a texture (the palette mask: plain numbers, laid as the colour picture is, not turned). */
/** v0.3.112 GDM's pore and crease tile (the builder's skin-detail-1024.png), loaded once for every character. */
let poreTileOnce: Promise<THREE.Texture> | null = null;
function poreTile(dir: string, counted: (url: string) => Promise<ArrayBuffer>): Promise<THREE.Texture> {
  return (poreTileOnce ??= (async () => {
    const t = await pictureOf(await counted(characterUrl(dir, 'skin-detail.png')));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  })());
}

async function pictureOf(buf: ArrayBuffer, format: THREE.PixelFormat = THREE.RedFormat): Promise<THREE.Texture> {
  const bitmap = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { imageOrientation: 'none', colorSpaceConversion: 'none' } as ImageBitmapOptions);
  const t = new THREE.Texture(bitmap as unknown as HTMLImageElement);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  // (one channel on the graphics chip: the shader reads only .r; a quarter of the memory of a colour picture. The skin
  //  depth picture: two, red and green)
  t.format = format;
  t.needsUpdate = true;
  return t;
}

function shadeOf(hex: string, share: number): string {
  const c = new THREE.Color(hex);
  const s = c.getHexString();
  const v = parseInt(s, 16);
  return '#' + [16, 8, 0].map((b) => Math.round(((v >> b) & 255) * share).toString(16).padStart(2, '0')).join('');
}

/**
 * THE PALETTE SWAP (the same as GDM's and the export's totlCharacters.ts): right after the colour picture is read, the
 * mask's share of each texel is moved from the suit's own accent to the new colour, in linear light. One texture read
 * and one line of shader; every palette uses the same compiled program.
 */
function withPaletteSwap(material: THREE.MeshStandardMaterial, mask: THREE.Texture, own: string, want: string): void {
  const a = new THREE.Color(own), b = new THREE.Color(want);
  const shift = new THREE.Vector3(b.r - a.r, b.g - a.g, b.b - a.b);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paletteMask = { value: mask };
    shader.uniforms.paletteShift = { value: shift };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D paletteMask;\nuniform vec3 paletteShift;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = max(diffuseColor.rgb + texture2D(paletteMask, vMapUv).r * paletteShift, vec3(0.0));');
  };
  material.customProgramCacheKey = () => 'totl-human-palette';
}

/**
 * ONE HAND'S REST FACTS, measured on the skeleton at rest:
 *   • the straight fingers' direction (wrist to the middle knuckle) and the palm's facing (the side the fingertips go to
 *     as the idle clip curls them), both in the wrist bone's own frame;
 *   • the point the palm closes on (between the palm bone and the middle knuckle, 2.5 cm out on the palm side);
 *   • each finger bone's curl axis: the axis the idle clip turns it about from rest (its loose hand is a curl), in the
 *     bone's own frame.
 */
function measureHand(root: THREE.Object3D, idle: THREE.AnimationClip | undefined, side: 'L' | 'R', restLocal: Map<string, THREE.Quaternion>): HandRest {
  const bone = (n: string) => root.getObjectByName(`${n}_${side}`) as THREE.Bone;
  const wp = (n: string) => bone(n).getWorldPosition(new THREE.Vector3());
  const wrist = bone('hand');
  const wristQ = wrist.getWorldQuaternion(new THREE.Quaternion()), inv = wristQ.clone().invert();
  const palm = wp('palm'), mid = wp('middle1'), index = wp('index1'), little = wp('little1');
  const d = mid.clone().sub(wp('hand')).normalize();
  const across = little.clone().sub(index);
  let n = new THREE.Vector3().crossVectors(d, across).normalize();
  // the palm side: where the idle clip's curl takes the middle fingertip
  const curls = idle ? clipFirstFrame(idle) : new Map<string, THREE.Quaternion>();
  const m1 = bone('middle1'), rest = restLocal.get(m1.name)!, curled = curls.get(m1.name);
  if (curled) {
    const tip = bone('middleTip') ?? bone('middle3');
    const before = tip.getWorldPosition(new THREE.Vector3());
    m1.quaternion.copy(curled); m1.updateMatrixWorld(true);
    const after = tip.getWorldPosition(new THREE.Vector3());
    m1.quaternion.copy(rest); m1.updateMatrixWorld(true);
    if (after.sub(before).dot(n) < 0) n.negate();
  }
  // remove any part of n along d (a clean frame)
  n = n.sub(d.clone().multiplyScalar(n.dot(d))).normalize();
  const contactWorld = palm.clone().add(mid).multiplyScalar(0.5).add(n.clone().multiplyScalar(0.025));
  const contact = wrist.worldToLocal(contactWorld.clone());

  const fingers: HandRest['fingers'][number][] = [];
  for (const finger of ['thumb', 'index', 'middle', 'ring', 'little']) {
    for (const j of [1, 2, 3] as const) {
      const b = root.getObjectByName(`${finger}${j}_${side}`);
      if (!b) continue;
      const r = restLocal.get(b.name)!, c = curls.get(b.name);
      let axis = new THREE.Vector3(1, 0, 0);
      if (c) {
        const delta = r.clone().invert().multiply(c);
        const s = Math.sqrt(Math.max(0, 1 - delta.w * delta.w));
        if (s > 1e-3) axis = new THREE.Vector3(delta.x, delta.y, delta.z).divideScalar(s * Math.sign(delta.w || 1)).normalize();
      }
      fingers.push({ bone: b.name, finger: finger === 'thumb' ? 'thumb' : finger === 'index' ? 'index' : 'other', joint: (j - 1) as 0 | 1 | 2, rest: r.clone(), axis });
    }
  }
  return { wrist: wrist.name, d: d.applyQuaternion(inv).normalize(), n: n.applyQuaternion(inv).normalize(), contact, fingers };
}

/** A clip's first key of every bone's turn (its name to the turn). */
function clipFirstFrame(clip: THREE.AnimationClip): Map<string, THREE.Quaternion> {
  const out = new Map<string, THREE.Quaternion>();
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    const name = track.name.slice(0, -'.quaternion'.length);
    const v = track.values;
    out.set(name, new THREE.Quaternion(v[0], v[1], v[2], v[3]).normalize());
  }
  return out;
}

/** The boots' rigid pieces of a model, in its skin's bind space, each with the bone it rides and what it is (gear, accent, sole). */
interface BootPieces { readonly position: Float32Array; readonly normal: Float32Array; readonly gearColour: Float32Array; readonly kind: Uint8Array; readonly bone: Uint16Array }
const KIND = { gear: 0, accent: 1, 'accent-sole': 2 } as const;
function bootPieces(root: THREE.Object3D): BootPieces | null {
  root.updateMatrixWorld(true);
  let body: THREE.SkinnedMesh | null = null;
  root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && (m.material as THREE.Material).name === 'body') body = m; });
  if (!body) return null;
  const skin = body as THREE.SkinnedMesh;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], kind: number[] = [], bone: number[] = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), m = new THREE.Matrix4(), nm = new THREE.Matrix3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const name = mesh.isMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh.material as THREE.Material).name : '';
    if (!(name in KIND)) return;
    let b: THREE.Object3D | null = mesh.parent;
    while (b && !(b as THREE.Bone).isBone) b = b.parent;
    const at = b ? skin.skeleton.bones.indexOf(b as THREE.Bone) : -1;
    if (at < 0) return;
    // a piece's point in the skin's BIND space: where it sits on its bone at rest, put where that bone was at bind (the
    // bind space is the GLB's own units, not metres: the skin's inverse bind matrices say so)
    m.copy(skin.skeleton.boneInverses[at]).invert().multiply(new THREE.Matrix4().copy(b!.matrixWorld).invert()).multiply(mesh.matrixWorld);
    nm.getNormalMatrix(m);
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nrm.push(n.x, n.y, n.z);
      if (C) c.fromBufferAttribute(C, i); else c.set(0x222222);
      col.push(c.r, c.g, c.b);
      kind.push(KIND[name as keyof typeof KIND]); bone.push(at);
    }
    if (g !== mesh.geometry) g.dispose();
  });
  if (!pos.length) return null;
  return { position: new Float32Array(pos), normal: new Float32Array(nrm), gearColour: new Float32Array(col), kind: new Uint8Array(kind), bone: new Uint16Array(bone) };
}
/** The boots' one geometry in a palette: gear in its own colours, accent and sole in the palette's (linear). */
function paintBoots(p: BootPieces, accent: THREE.Color, sole: THREE.Color): THREE.BufferGeometry {
  const count = p.kind.length, colour = new Float32Array(count * 3), si = new Uint16Array(count * 4), sw = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const k = p.kind[i], c = k === 1 ? accent : k === 2 ? sole : null;
    if (c) colour.set([c.r, c.g, c.b], i * 3); else colour.set(p.gearColour.subarray(i * 3, i * 3 + 3), i * 3);
    si[i * 4] = p.bone[i]; sw[i * 4] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.computeBoundingSphere();
  return g;
}
