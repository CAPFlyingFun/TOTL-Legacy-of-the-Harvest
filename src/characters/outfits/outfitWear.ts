/* =====================================================================
   v0.3.127 WEARING AN OUTFIT FROM THE CLOTHING LIBRARY ON A TOTL CHARACTER (Trello 02.05-C).
   ---------------------------------------------------------------------
   GDM's clothingLibrary.ts (copied beside this file, unchanged, as the library's reference) wears an outfit in plain
   three.js: it gives the body a NEW material with the outfit's pictures and binds the outfit's 3D pieces to the
   character's bones. TOTL's body material is a CHAIN (humanCharacter.ts layBodyCopies): the team's palette swap ->
   her skin depth -> her appearance (eyes, brows, skin tone) -> her breathing -> the live body's kicks -> the detail
   fade or first person's head hiding. So TOTL does the same steps as the library, but at the BOTTOM of that chain:

     1. THE OUTFIT'S BODY MATERIAL (`outfitBodyMaterial`): a copy of the body's own material as loaded (library.ts
        `bodyBase`) with the outfit's three pictures (colour, surface, normal), its palette swap (the outfit's own mask,
        its accent moved to the team's: only an outfit with a palette) and its TWO TONES (the library's shader, word for
        word: the top colour above a level line on her shape now and down her arms, its edges from the tone mask), then
        the body's own skin depth. Every layer above it (appearance, breathing, kicks, fades) chains it as it chained the
        body's own, so all of them keep working, and the body's runtime detail levels (detail/bodyDetail.ts: the same
        points and texture layout, fewer triangles) wear it as they are.
     2. THE PIECES (`wearGear`): each rigid piece on the character's bone of the same name; the belt and its straps
        (skinned) bound to the character's bones by name with the outfit's own bind, which is the body file's as made:
        a character built taller or wider (appearance/characterBuild.ts) moved her bones' rest places, so the belt
        follows those moves as her skin did. The belt's belly targets (belly_25 ... belly_200) follow her belly.
     3. THE APPEARANCE KIT gets the outfit's own skin mask (`kitForOutfit`): her skin tone is laid where this outfit
        leaves her skin bare.

   ONE COPY IN MEMORY AN OUTFIT: an outfit's pictures and pieces are loaded once for every character wearing it
   (`acquireOutfit`), and let go of when the last one takes it off (`releaseOutfit`). Its pictures are made at the
   Character texture size (core/textureSizes.ts: 1024 on a phone) and remade with it.
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { sizedPictureAsync } from '../../homestead/core/textureSizes';
import { outfitFileUrl } from './outfitCatalog';
import { nearestPoints } from '../appearance/characterBuild';
import type { OutfitInfo, PictureRef, TwoTone } from './clothingLibrary';

/** An outfit loaded once, shared by everyone wearing it. */
export interface LoadedOutfit {
  readonly folder: string;
  readonly info: OutfitInfo;
  readonly colour: THREE.Texture;
  readonly surface: THREE.Texture;
  readonly normal: THREE.Texture;
  readonly paletteMask: THREE.Texture | null;
  readonly toneEdges: THREE.Texture | null;
  readonly skinMask: THREE.Texture;
  readonly gear: THREE.Object3D | null;
}

interface Held { outfit: Promise<LoadedOutfit>; users: number }
const held = new Map<string, Held>();

/** Load an outfit (or take the copy already loaded): call `releaseOutfit` when done with it. */
export function acquireOutfit(folder: string): Promise<LoadedOutfit> {
  let h = held.get(folder);
  if (!h) {
    h = { outfit: loadOutfit(folder), users: 0 };
    held.set(folder, h);
    const mine = h;
    h.outfit.catch(() => { if (held.get(folder) === mine) held.delete(folder); });
  }
  h.users++;
  return h.outfit;
}

/** One wearer fewer: the last lets its pictures and pieces go. */
export function releaseOutfit(folder: string): void {
  const h = held.get(folder);
  if (!h) return;
  if (--h.users > 0) return;
  held.delete(folder);
  void h.outfit.then(disposeOutfit, () => {});
}

/** How many outfits are in memory now (the readout, tests). */
export const outfitsLoaded = (): string[] => [...held.keys()];

async function loadOutfit(folder: string): Promise<LoadedOutfit> {
  const url = (file: string) => outfitFileUrl(folder, file);
  const info = await (await fetch(await url('outfit.json'))).json() as OutfitInfo;
  const fileOf = (ref: PictureRef | string): string => {
    const f = typeof ref === 'string' ? ref : ref.file;
    if (!f) throw new Error(`${folder}: a picture not in its folder (copy it with copy_outfit.py)`);
    return f;
  };
  // (as glTF lays its pictures: never turned; the colour in sRGB, the rest plain numbers; at the Character texture size)
  const picture = async (ref: PictureRef | string, colour: boolean): Promise<THREE.Texture> =>
    sizedPictureAsync(await url(fileOf(ref)), 'character', (t) => {
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
    }, { flipY: false });
  const gearOf = async (): Promise<THREE.Object3D | null> => {
    if (!info.gear) return null;
    const buf = await (await fetch(await url(info.gear.file))).arrayBuffer();
    return (await new GLTFLoader().parseAsync(buf, '')).scene;
  };
  const [colour, surface, normal, skinMask, paletteMask, toneEdges, gear] = await Promise.all([
    picture(info.pictures.colour, true), picture(info.pictures.surface, false), picture(info.pictures.normal, false),
    picture(info.appearance.skinMask, false),
    info.palette ? picture(info.palette.mask, false) : Promise.resolve(null),
    info.twoTone?.edges ? picture(info.twoTone.edges, false) : Promise.resolve(null),
    gearOf(),
  ]);
  return { folder, info, colour, surface, normal, paletteMask, toneEdges, skinMask, gear };
}

function disposeOutfit(o: LoadedOutfit): void {
  for (const t of [o.colour, o.surface, o.normal, o.skinMask, o.paletteMask, o.toneEdges]) {
    if (!t) continue;
    const bitmap = t.image as ImageBitmap | undefined;
    t.dispose();
    if (bitmap && typeof bitmap.close === 'function') bitmap.close();
  }
  o.gear?.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of ([] as THREE.Material[]).concat(m.material)) mat.dispose();
  });
}

/**
 * THE APPEARANCE KIT WITH THIS OUTFIT'S SKIN (the library's `kitForOutfit`): where her skin is bare differs from outfit to
 * outfit, so the kit gets this one's skin mask and her skin as baked in its colour picture.
 */
export function kitForOutfit<K extends { readonly skinMask: THREE.Texture; readonly baked: { readonly skin: string } }>(kit: K, outfit: LoadedOutfit): K {
  return { ...kit, skinMask: outfit.skinMask, baked: { ...kit.baked, skin: outfit.info.appearance.skinAsBaked ?? kit.baked.skin } };
}

// ---- 1. the body's material ------------------------------------------------------------------------------------------

/** The two tones' uniforms for one character's body (the library's `twoToneUniforms`): hers alone, her belly moves them. */
export type ToneUniforms = ReturnType<typeof toneUniforms>;
export function toneUniforms(skin: THREE.SkinnedMesh, tone: TwoTone) {
  const bones = skin.skeleton.bones;
  const frame = bones.findIndex((b) => b.name === tone.frame);
  if (frame < 0) throw new Error(`no "${tone.frame}" bone in the body for the outfit's two tones`);
  const arms = new Set(tone.arms);
  return {
    toneOn: { value: new THREE.Color(tone.on) },
    toneTop: { value: new THREE.Color(tone.top) },
    tonePlane: { value: new THREE.Vector4(...tone.plane) },
    toneFrame: { value: skin.skeleton.boneInverses[frame].clone() },
    toneArm: { value: bones.map((b) => (arms.has(b.name) ? 1 : 0)) },
  };
}

/** A table of [belly %, value] read at a belly: straight between its rows, held past its ends (the library's). */
export function readTable(table: readonly (readonly [number, number])[], belly: number): number {
  if (belly <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [b0, v0] = table[i - 1], [b1, v1] = table[i];
    if (belly <= b1) return v0 + (v1 - v0) * (belly - b0) / (b1 - b0 || 1);
  }
  return table[table.length - 1][1];
}

/**
 * THE BODY'S MATERIAL IN AN OUTFIT: `base` (the body's own, as loaded) copied with the outfit's pictures, its palette
 * swap to `accent` (an outfit with a palette; null: its own colours) and its two tones (`tone`: this character's), then
 * `addDepth` (the body's skin depth). The bottom of her chain: everything else is laid over it.
 */
export function outfitBodyMaterial(base: THREE.MeshStandardMaterial, outfit: LoadedOutfit, accent: string | null, tone: ToneUniforms | null, addDepth: (m: THREE.MeshStandardMaterial) => void): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.name = 'body';
  m.map = outfit.colour;
  m.roughnessMap = outfit.surface; m.metalnessMap = outfit.surface;
  m.roughness = 1; m.metalness = 1;
  m.normalMap = outfit.normal;
  const scale = outfit.info.pictures.normal.scale ?? [1, -1];
  m.normalScale.set(scale[0], scale[1]);
  m.userData = { ...base.userData, outfit: outfit.folder };
  const mask = outfit.info.palette ? outfit.paletteMask : null;
  const shift = new THREE.Vector3();
  if (mask && accent) {
    const a = new THREE.Color(outfit.info.palette!.accent), b = new THREE.Color(accent);
    shift.set(b.r - a.r, b.g - a.g, b.b - a.b);
  }
  const edges = tone ? outfit.toneEdges : null;
  // (the library's shader, as clothingLibrary.ts writes it)
  m.onBeforeCompile = (shader) => {
    let pars = '', after = '';
    if (mask) {
      shader.uniforms.paletteMask = { value: mask };
      shader.uniforms.paletteShift = { value: shift };
      pars += '\nuniform sampler2D paletteMask;\nuniform vec3 paletteShift;';
      after += '\ndiffuseColor.rgb = max(diffuseColor.rgb + texture2D(paletteMask, vMapUv).r * paletteShift, vec3(0.0));';
    }
    if (tone) {
      Object.assign(shader.uniforms, tone);
      // (the vertex: her point now, in the frame bone's bind space, and how much of it her arms' bones carry)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform mat4 toneFrame;\nuniform float toneArm[${tone.toneArm.value.length}];\nvarying vec3 vTonePos;\nvarying float vToneArm;`)
        .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvTonePos = (toneFrame * bindMatrix * vec4(transformed, 1.0)).xyz;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvToneArm = toneArm[int(skinIndex.x)] * skinWeight.x + toneArm[int(skinIndex.y)] * skinWeight.y + toneArm[int(skinIndex.z)] * skinWeight.z + toneArm[int(skinIndex.w)] * skinWeight.w;');
      pars += '\nuniform vec3 toneOn;\nuniform vec3 toneTop;\nuniform vec4 tonePlane;\nvarying vec3 vTonePos;\nvarying float vToneArm;';
      if (edges) {
        shader.uniforms.toneMap = { value: edges };
        pars += '\nuniform sampler2D toneMap;';
      }
      after += [
        '',
        'float toneHere = 1.0 - smoothstep(0.03, 0.07, distance(diffuseColor.rgb, toneOn));',
        'float toneHeight = dot(tonePlane.xyz, vTonePos) - tonePlane.w;',
        'float toneEase = max(fwidth(toneHeight) * 0.75, 1e-6);',
        'float toneUp = max(clamp(vToneArm * 1.6 - 0.3, 0.0, 1.0), clamp(toneHeight / toneEase + 0.5, 0.0, 1.0));',
        'float toneLight = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(dot(toneOn, vec3(0.2126, 0.7152, 0.0722)), 1e-4);',
        ...(edges ? [
          'vec3 toneOld = mix(diffuseColor.rgb, toneTop * toneLight, toneHere * toneUp);',
          'vec2 toneEdge = texture2D(toneMap, vMapUv).rg;',
          'float tonePure = smoothstep(0.9, 1.0, toneEdge.r);',
          'float toneShade = mix(1.0, clamp(toneLight, 0.6, 1.4), tonePure);',
          'vec3 toneSuit = mix(toneOn * toneShade, diffuseColor.rgb, tonePure);',
          'vec3 toneNew = max(diffuseColor.rgb + toneEdge.r * toneUp * (toneTop * toneShade - toneSuit), vec3(0.0));',
          'diffuseColor.rgb = mix(toneOld, toneNew, toneEdge.g);',
        ] : ['diffuseColor.rgb = mix(diffuseColor.rgb, toneTop * toneLight, toneHere * toneUp);']),
      ].join('\n');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${pars}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${after}`);
  };
  const key = `totl-outfit${mask ? '-palette' : ''}${tone ? `-two-tone-${tone.toneArm.value.length}${edges ? '-edges' : ''}` : ''}`;
  m.customProgramCacheKey = () => key;
  addDepth(m);
  return m;
}

// ---- 2. the pieces ---------------------------------------------------------------------------------------------------

/** A dark shade of an accent, each sRGB channel times this (GDM's gear.ts `shadeOf`): John's soles. */
const SOLE_SHADE = 0.3;
const shadeOf = (hex: string): string => '#' + [16, 8, 0].map((b) => Math.round(((parseInt(hex.slice(1), 16) >> b) & 255) * SOLE_SHADE).toString(16).padStart(2, '0')).join('');

/** An outfit's pieces on one character. */
export interface WornGear {
  readonly meshes: readonly THREE.Mesh[];
  setPalette(accent: string | null): void;
  setBelly(percent: number): void;
  dispose(): void;
}

/**
 * Hang an outfit's pieces on a character (the library's `wearOutfit` step 2): `bones` hers by name, `skin` her body
 * (the belt is placed and bound as it is). Each piece its own copy (its colours are this character's).
 */
export interface GearFit {
  /** her body's inverse bind matrices AS MADE (the library's shared body, before any build), by bone name */
  readonly madeInverse: ReadonlyMap<string, THREE.Matrix4>;
  /** her body's points AS MADE (its own units), each the same point of her body now */
  readonly madePoints: ArrayLike<number>;
  /** her build, if she has one (appearance/characterBuild.ts): a piece on her skin is stretched and moved as her skin was */
  readonly build: { followSkin(position: Float32Array, nearest: ArrayLike<number>): void } | null;
}

/**
 * A PIECE ON HER SKIN (the belt and its straps) brought into her body's own space and bound to her body's own skeleton,
 * as the boots are (humanCharacter.ts bootsFor): its points in the outfit's bind (metres) taken into her body's bind as
 * made (each bone's inverse bind as made, inverted, times the piece's own), then stretched and moved by her build as her
 * skin was. So a taller, wider or differently shaped body wears it on its own skin. False if a bone is missing.
 */
function onHerSkin(mesh: THREE.SkinnedMesh, skin: THREE.SkinnedMesh, fit: GearFit): boolean {
  const g = mesh.geometry, joints = mesh.skeleton.bones, own = mesh.skeleton.boneInverses;
  const index = new Map(skin.skeleton.bones.map((b, i) => [b.name, i]));
  const to: THREE.Matrix4[] = [], target: number[] = [];
  for (let j = 0; j < joints.length; j++) {
    const k = index.get(joints[j].name), made = fit.madeInverse.get(joints[j].name);
    if (k === undefined || !made) return false;
    to.push(made.clone().invert().multiply(own[j]));
    target.push(k);
  }
  const turns = to.map((m) => new THREE.Matrix3().setFromMatrix4(m));
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), SI = g.getAttribute('skinIndex'), SW = g.getAttribute('skinWeight');
  const n = P.count, pos = new Float32Array(n * 3), nor = N ? new Float32Array(n * 3) : null;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const q = new THREE.Vector3(), out = new THREE.Vector3(), a = new THREE.Vector3(), nn = new THREE.Vector3(), nOut = new THREE.Vector3();
  const share: number[][] = [];   // (each point's bones and weights, for its belly moves)
  for (let v = 0; v < n; v++) {
    q.fromBufferAttribute(P, v); out.set(0, 0, 0); nOut.set(0, 0, 0);
    if (N) nn.fromBufferAttribute(N, v);
    let total = 0;
    const mine: number[] = [];
    for (let c = 0; c < 4; c++) {
      const w = SW.getComponent(v, c), j = SI.getComponent(v, c);
      si[v * 4 + c] = target[j] ?? 0; sw[v * 4 + c] = w;
      if (!(w > 0) || !to[j]) continue;
      total += w; mine.push(j, w);
      out.addScaledVector(a.copy(q).applyMatrix4(to[j]), w);
      if (N) nOut.addScaledVector(a.copy(nn).applyMatrix3(turns[j]), w);
    }
    share.push(mine);
    if (total > 0) { out.divideScalar(total); if (N) nOut.normalize(); } else { out.copy(q); nOut.copy(nn); }
    out.toArray(pos, v * 3);
    if (nor) nOut.toArray(nor, v * 3);
  }
  // (her belly's moves: each a change of place, turned into her body's units the same way)
  const morphs = g.morphAttributes as Record<string, (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[]>;
  for (const [name, list] of Object.entries(morphs)) {
    morphs[name] = list.map((attr) => {
      const moved = new Float32Array(attr.count * 3), d = new THREE.Vector3();
      for (let v = 0; v < attr.count; v++) {
        d.fromBufferAttribute(attr, v); out.set(0, 0, 0);
        const mine = share[v]; let total = 0;
        for (let i = 0; i < mine.length; i += 2) { out.addScaledVector(a.copy(d).applyMatrix3(turns[mine[i]]), mine[i + 1]); total += mine[i + 1]; }
        if (total > 0) out.divideScalar(total); else out.copy(d);
        out.toArray(moved, v * 3);
      }
      const b = new THREE.BufferAttribute(moved, 3); b.name = attr.name;
      return b;
    });
  }
  // (her build: each point moved as the point of her skin nearest it was -- stretched and carried by her bones -- so the
  //  piece stays on her skin however tall, wide or shaped she is; its own smooth weights kept)
  if (fit.build) fit.build.followSkin(pos, nearestPoints(fit.madePoints, pos));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.computeBoundingSphere(); g.computeBoundingBox();
  skin.parent!.add(mesh);
  mesh.position.copy(skin.position); mesh.quaternion.copy(skin.quaternion); mesh.scale.copy(skin.scale);
  mesh.bind(skin.skeleton, skin.bindMatrix);
  return true;
}

export function wearGear(outfit: LoadedOutfit, bones: ReadonlyMap<string, THREE.Bone>, skin: THREE.SkinnedMesh, fit: GearFit | null = null, leave: ((name: string) => boolean) | null = null): WornGear | null {
  if (!outfit.gear) return null;
  const copy = SkeletonUtils.clone(outfit.gear);
  const rigid: THREE.Mesh[] = [], skinned: THREE.SkinnedMesh[] = [];
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // (v0.3.129 pieces not worn here: at home, the belt, holsters and pouches)
    if (leave && (leave(mesh.name) || leave(mesh.parent?.name ?? '') && !bones.has(mesh.parent?.name ?? ''))) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(mesh as THREE.SkinnedMesh);
    else if (mesh.parent && bones.has(mesh.parent.name)) rigid.push(mesh);
  });
  const added: THREE.Mesh[] = [];
  const recolours: { colour: THREE.BufferAttribute; base: Float32Array; mark: ArrayLike<number> | null; sole: ArrayLike<number> | null }[] = [];
  const accentMaterials: THREE.MeshStandardMaterial[] = [], glowMaterials: THREE.MeshStandardMaterial[] = [];
  const bellyMeshes: THREE.Mesh[] = [];
  const take = (mesh: THREE.Mesh): void => {
    mesh.frustumCulled = false;
    mesh.name = mesh.name || 'outfit-piece';
    mesh.userData.outfitPiece = true;
    mesh.material = ([] as THREE.Material[]).concat(mesh.material).map((m) => m.clone()) as unknown as THREE.Material;
    if (Array.isArray(mesh.material) && mesh.material.length === 1) mesh.material = mesh.material[0];
    for (const m of ([] as THREE.Material[]).concat(mesh.material) as THREE.MeshStandardMaterial[]) {
      if (m.userData.accentColour) accentMaterials.push(m);
      if (m.userData.accentGlow) glowMaterials.push(m);
    }
    const g = mesh.geometry = mesh.geometry.clone();
    const colour = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const mark = g.getAttribute('_accent') ?? g.getAttribute('accent'), sole = g.getAttribute('_accentsole') ?? g.getAttribute('accentSole');
    if (colour && (mark || sole)) recolours.push({ colour, base: Float32Array.from(colour.array as ArrayLike<number>), mark: (mark?.array as ArrayLike<number>) ?? null, sole: (sole?.array as ArrayLike<number>) ?? null });
    if (mesh.morphTargetDictionary && Object.keys(mesh.morphTargetDictionary).some((n) => n.startsWith('belly_'))) bellyMeshes.push(mesh);
  };
  for (const mesh of rigid) {
    const bone = bones.get(mesh.parent!.name);
    if (!bone) continue;
    take(mesh);
    bone.add(mesh);   // (its place, turn and size on its bone kept)
    added.push(mesh);
  }
  for (const mesh of skinned) {
    const own = mesh.skeleton.bones.map((b) => bones.get(b.name));
    if (own.some((b) => !b)) continue;
    take(mesh);
    // (TOTL: on her own skeleton, in her body's units, her build laid on it; the library's way if that cannot be done)
    if (fit && onHerSkin(mesh as THREE.SkinnedMesh, skin, fit)) { added.push(mesh); continue; }
    skin.parent!.add(mesh);
    mesh.position.copy(skin.position); mesh.quaternion.copy(skin.quaternion); mesh.scale.copy(skin.scale);
    mesh.bind(new THREE.Skeleton(own as THREE.Bone[], mesh.skeleton.boneInverses.map((m) => m.clone())), skin.bindMatrix.clone());
    added.push(mesh);
  }
  const accent = outfit.info.palette?.accent ?? null;
  return {
    meshes: added,
    setPalette(colour) {
      if (!accent) return;
      const want = colour ?? accent;
      const a = new THREE.Color(accent), b = new THREE.Color(want), sa = new THREE.Color(shadeOf(accent)), sb = new THREE.Color(shadeOf(want));
      for (const r of recolours) {
        const n = r.colour.itemSize, out = r.colour.array as Float32Array;
        for (let v = 0; v < r.colour.count; v++) {
          const mk = r.mark ? r.mark[v] : 0, s = r.sole ? r.sole[v] : 0;
          out[v * n] = r.base[v * n] + mk * (b.r - a.r) + s * (sb.r - sa.r);
          out[v * n + 1] = r.base[v * n + 1] + mk * (b.g - a.g) + s * (sb.g - sa.g);
          out[v * n + 2] = r.base[v * n + 2] + mk * (b.b - a.b) + s * (sb.b - sa.b);
        }
        r.colour.needsUpdate = true;
      }
      for (const m of accentMaterials) m.color.set(want);
      for (const m of glowMaterials) m.emissive.set(want);
    },
    setBelly(percent) {
      for (const mesh of bellyMeshes) {
        const dictionary = mesh.morphTargetDictionary!, influences = mesh.morphTargetInfluences!;
        const keys = [0, ...Object.keys(dictionary).filter((n) => n.startsWith('belly_')).map((n) => Number(n.slice(6)))].sort((x, y) => x - y);
        const belly = Math.max(keys[0], Math.min(keys[keys.length - 1], percent));
        influences.fill(0);
        for (let i = 0; i < keys.length - 1; i++) {
          const lo = keys[i], hi = keys[i + 1];
          if (belly < lo || belly > hi) continue;
          const t = (belly - lo) / (hi - lo);
          if (i > 0) influences[dictionary[`belly_${lo}`]] = 1 - t;
          influences[dictionary[`belly_${hi}`]] = t;
          break;
        }
      }
    },
    dispose() {
      for (const o of added) {
        o.removeFromParent();
        o.geometry.dispose();
        for (const x of ([] as THREE.Material[]).concat(o.material)) x.dispose();
        const s = (o as THREE.SkinnedMesh).skeleton;
        if (s && s !== skin.skeleton) s.dispose();
      }
    },
  };
}
