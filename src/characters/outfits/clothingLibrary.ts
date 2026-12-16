// ============================================================================
// clothingLibrary.ts -- WEAR AN OUTFIT FROM THE CLOTHING LIBRARY (exports/clothing-library; README.md). Plain three.js:
// nothing of Galaxy Defenders, the Character Builder or TOTL is needed. Copy this file into a game beside its
// characters.
//
// AN OUTFIT IS NOT A CHARACTER. Every Character Builder body of one kind (hers: the builder's v2 body; his: its male
// base) has ONE texture layout and ONE skeleton, whatever detail it is exported at. So an outfit is:
//   - three pictures for the body's own material: COLOUR (the outfit and her skin and face as designed), SURFACE
//     (roughness green, metal blue: glTF's order) and NORMAL;
//   - a PALETTE MASK where the outfit has an accent colour that can change (M1-M3, John's black suit);
//   - a SKIN MASK (where her skin is bare in this outfit: the game's skin tone is laid there);
//   - TWO TONES as a rule (the two-tone catsuits): the top colour drawn live above a level line on her shape as it is
//     now and down her arms, so the line stays straight at any belly (drawn into a picture it rode her skin and dripped);
//   - GEAR: its 3D pieces (boots, gloves, plates, capes, the belt and its holsters and pouches) on the same skeleton,
//     rigid pieces on their bone and pieces on her skin skinned to her bones, the belt with her belly's morph targets.
// Wearing one puts the pictures on the body, hangs the pieces on the character's own bones (by name) and hides the
// pieces of whatever outfit the character was exported in.
//
//   const outfit = await loadOutfit('clothing/Female/ARCH-Research-Suit-M1/', { gdm: 'gdm/' });
//   const worn = wearOutfit(her.root, outfit);          // her.root: the loaded character (its skeleton and body mesh)
//   worn.setPalette('#ff7a00');                          // only an outfit with a palette changes
//   worn.setBelly(120);                                  // with the body's own belly (the belt rides it)
//   ...later: worn.remove() (the character's own outfit back), outfit.dispose()
// ============================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/** A picture in outfit.json: its own file in the outfit's folder, or one GDM keeps (a path in the GDM repo). */
export interface PictureRef { readonly file?: string; readonly gdm?: string; readonly size: number; readonly scale?: readonly [number, number] }

/** One 3D piece of an outfit (outfit.json `gear.parts`). */
export interface GearPart {
  readonly name: string;
  readonly kind: 'outfit' | 'belt' | 'holster' | 'pouches';
  readonly bone: string | null;
  readonly triangles: number;
  readonly bellyTargets: boolean;
  readonly accent: boolean;
}

/** outfit.json (README.md lists every field). */
export interface OutfitInfo {
  readonly name: string;
  readonly id: string;
  readonly body: 'female' | 'male';
  readonly pictures: { readonly colour: PictureRef; readonly surface: PictureRef; readonly normal: PictureRef };
  readonly palette: { readonly accent: string; readonly mask: string; readonly choices: Record<string, { readonly name: string; readonly accent: string }> } | null;
  /** Two tones (null: none): see `TwoTone`. */
  readonly twoTone?: TwoTone | null;
  readonly appearance: { readonly skinMask: string; readonly skinAsBaked: string | null };
  readonly gear: { readonly file: string; readonly parts: readonly GearPart[] } | null;
}

/**
 * TWO TONES (outfit.json `twoTone`; GDM's outfitMaterial.ts): where the colour picture is the suit's own colour (`on`,
 * within 0.03-0.07 in linear light), above a level line on her trunk or anywhere on her arms, it is drawn in `top`, as
 * light or dark as the suit is there. The line is a plane (nx x + ny y + nz z > d: above it) in the BIND SPACE of the bone
 * `frame`: a point's place there is its bone's inverse bind matrix times the mesh's bind matrix times the point, the same
 * in every copy of her body whatever space it keeps its points in (a gltfpack copy's are quantized). The point is her
 * shape AS IT IS NOW (after her belly's targets, before her bones turn it), so the line is straight at any belly.
 * `lineByBelly` ([belly %, d], straight between): the plane's `d` at each of the body's belly keys. The line RISES a
 * little as her belly grows (1.6 cm from 100 %), so the band of `top` under her bust keeps its width along her skin as the
 * top of her bump fills in under it; `setBelly` follows it.
 * `edges` (GDM's scripts/make_tone_mask.py): THE EDGES WHERE THE SUIT MEETS HER SKIN (or a trim in a shade of its own).
 * A texel there is part suit, part neighbour; by the rule alone the ones too far from `on` stayed as they were and the
 * nearer ones came out far too light (her skin's light counted as the suit's): a dotted rim. Its red is the suit's share
 * of the texel, its green the band along the edges; in the band the texel is drawn as itself plus red x (`top` - `on`).
 */
export interface TwoTone {
  readonly on: string;
  readonly top: string;
  readonly frame: string;
  readonly plane: readonly [number, number, number, number];
  readonly lineByBelly?: readonly (readonly [number, number])[];
  readonly arms: readonly string[];
  readonly edges?: PictureRef;
}

export interface LibraryOutfit {
  readonly info: OutfitInfo;
  readonly colour: THREE.Texture;
  readonly surface: THREE.Texture;
  readonly normal: THREE.Texture;
  readonly paletteMask: THREE.Texture | null;
  /** The two tones' edges (`TwoTone.edges`; null: none, the rule alone). */
  readonly toneEdges: THREE.Texture | null;
  readonly skinMask: THREE.Texture;
  /** Its 3D pieces as loaded (each wearing takes its own copy). */
  readonly gear: THREE.Object3D | null;
  dispose(): void;
}

/**
 * Load an outfit. `folder`: the address of its folder (ending in '/'). `gdm`: where a picture GDM keeps is fetched
 * from (the GDM repo's root as the game serves it, or a function from its path in that repo to an address): a game that
 * copies the outfit with copy_outfit.py has every picture in the folder and needs none.
 */
export async function loadOutfit(folder: string, options: { gdm?: string | ((path: string) => string) } = {}): Promise<LibraryOutfit> {
  const info = await (await fetch(`${folder}outfit.json`)).json() as OutfitInfo;
  const gdm = typeof options.gdm === 'function' ? options.gdm : (path: string) => `${options.gdm ?? ''}${path}`;
  const at = (ref: PictureRef | string): string => (typeof ref === 'string' ? `${folder}${ref}` : ref.file ? `${folder}${ref.file}` : gdm(ref.gdm!));
  const loader = new THREE.TextureLoader();
  // (laid on as glTF pictures are: never turned; the colour in sRGB, the rest plain numbers)
  const picture = async (ref: PictureRef | string, colour: boolean): Promise<THREE.Texture> => {
    const t = await loader.loadAsync(at(ref));
    t.flipY = false;
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const [colour, surface, normal, skinMask, paletteMask, toneEdges, gear] = await Promise.all([
    picture(info.pictures.colour, true), picture(info.pictures.surface, false), picture(info.pictures.normal, false),
    picture(info.appearance.skinMask, false),
    info.palette ? picture(info.palette.mask, false) : Promise.resolve(null),
    info.twoTone?.edges ? picture(info.twoTone.edges, false) : Promise.resolve(null),
    info.gear ? new GLTFLoader().loadAsync(`${folder}${info.gear.file}`).then((g) => g.scene) : Promise.resolve(null),
  ]);
  return {
    info, colour, surface, normal, paletteMask, toneEdges, skinMask, gear,
    dispose() {
      for (const t of [colour, surface, normal, skinMask, paletteMask, toneEdges]) t?.dispose();
      gear?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const x of ([] as THREE.Material[]).concat(m.material)) x.dispose(); } });
    },
  };
}

export interface WearOptions {
  /** The body's material name (the TOTL exports': 'body'). */
  readonly bodyMaterial?: string;
  /** The character's own outfit pieces to hide while it wears this one, by material name (the TOTL exports' boots and emblem). */
  readonly hideMaterials?: readonly string[];
}

export interface WornOutfit {
  /** The body's material now (its pictures this outfit's; a game's appearance patch goes on it after wearing). */
  readonly bodyMaterial: THREE.MeshStandardMaterial;
  /** The outfit's accent colour ('#rrggbb'), or null for its own. Only an outfit with a palette changes. */
  setPalette(colour: string | null): void;
  /** Her belly, 0-200 % (the belt and anything on her skin ride it as the body's own targets do). */
  setBelly(percent: number): void;
  /** Take it off: its pieces removed, the body's own material and the character's own pieces back. */
  remove(): void;
}

/** The TOTL exports' own outfit pieces (exports/totl-legacy: the boots, their accent and sole, the A.R.C.H. emblem). */
const EXPORT_OUTFIT_MATERIALS = ['gear', 'accent', 'accent-sole', 'emblem-mark', 'emblem-letters'];

/** A dark shade of an accent, each sRGB channel times this (GDM's gear.ts `shadeOf`): John's soles. */
const SOLE_SHADE = 0.3;
const shadeOf = (hex: string): string => '#' + [16, 8, 0].map((b) => Math.round(((parseInt(hex.slice(1), 16) >> b) & 255) * SOLE_SHADE).toString(16).padStart(2, '0')).join('');

/** Wear an outfit on a loaded character (its root: the body mesh and skeleton under it). */
export function wearOutfit(character: THREE.Object3D, outfit: LibraryOutfit, options: WearOptions = {}): WornOutfit {
  const bodyName = options.bodyMaterial ?? 'body';
  const hide = new Set(options.hideMaterials ?? EXPORT_OUTFIT_MATERIALS);
  let body: THREE.SkinnedMesh | null = null;
  const hidden: THREE.Object3D[] = [];
  const bones = new Map<string, THREE.Bone>();
  character.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const names = ([] as THREE.Material[]).concat(mesh.material).map((m) => m.name);
    if (names.includes(bodyName) && (mesh as THREE.SkinnedMesh).isSkinnedMesh && !body) body = mesh as THREE.SkinnedMesh;
    else if (names.some((n) => hide.has(n)) && mesh.visible) { mesh.visible = false; hidden.push(mesh); }
  });
  if (!body) throw new Error(`no skinned mesh with a "${bodyName}" material in the character`);
  const skin = body as THREE.SkinnedMesh;

  // 1. THE BODY'S PICTURES: this outfit's colour, surface and normal; its palette swap (as GDM's shader does it: right
  //    after the colour is read, the mask's share of each texel moved by the change of accent, in linear light)
  const own = skin.material as THREE.MeshStandardMaterial;
  const material = new THREE.MeshStandardMaterial({
    name: bodyName, map: outfit.colour, roughnessMap: outfit.surface, metalnessMap: outfit.surface, roughness: 1, metalness: 1,
    normalMap: outfit.normal, side: own.side,
  });
  const scale = outfit.info.pictures.normal.scale ?? [1, -1];
  material.normalScale.set(scale[0], scale[1]);
  const shift = new THREE.Vector3();
  const tone = outfit.info.twoTone ?? null;
  const toneUniforms = tone ? twoToneUniforms(skin, tone) : null;
  if (outfit.paletteMask || toneUniforms) {
    const mask = outfit.paletteMask;
    material.onBeforeCompile = (shader) => {
      let pars = '', after = '';
      if (mask) {
        shader.uniforms.paletteMask = { value: mask };
        shader.uniforms.paletteShift = { value: shift };
        pars += '\nuniform sampler2D paletteMask;\nuniform vec3 paletteShift;';
        after += '\ndiffuseColor.rgb = max(diffuseColor.rgb + texture2D(paletteMask, vMapUv).r * paletteShift, vec3(0.0));';
      }
      if (toneUniforms) {
        Object.assign(shader.uniforms, toneUniforms);
        // (the vertex: her point now, in the frame bone's bind space, and how much of it her arms' bones carry)
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform mat4 toneFrame;\nuniform float toneArm[${toneUniforms.toneArm.value.length}];\nvarying vec3 vTonePos;\nvarying float vToneArm;`)
          .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvTonePos = (toneFrame * bindMatrix * vec4(transformed, 1.0)).xyz;')
          .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvToneArm = toneArm[int(skinIndex.x)] * skinWeight.x + toneArm[int(skinIndex.y)] * skinWeight.y + toneArm[int(skinIndex.z)] * skinWeight.z + toneArm[int(skinIndex.w)] * skinWeight.w;');
        pars += '\nuniform vec3 toneOn;\nuniform vec3 toneTop;\nuniform vec4 tonePlane;\nvarying vec3 vTonePos;\nvarying float vToneArm;';
        if (outfit.toneEdges) {
          shader.uniforms.toneMap = { value: outfit.toneEdges };
          pars += '\nuniform sampler2D toneMap;';
        }
        // (GDM's own lines: the suit's colour here, above the line or on an arm, its brightness kept)
        after += [
          '',
          'float toneHere = 1.0 - smoothstep(0.03, 0.07, distance(diffuseColor.rgb, toneOn));',
          'float toneHeight = dot(tonePlane.xyz, vTonePos) - tonePlane.w;',
          'float toneEase = max(fwidth(toneHeight) * 0.75, 1e-6);',
          'float toneUp = max(clamp(vToneArm * 1.6 - 0.3, 0.0, 1.0), clamp(toneHeight / toneEase + 0.5, 0.0, 1.0));',
          'float toneLight = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(dot(toneOn, vec3(0.2126, 0.7152, 0.0722)), 1e-4);',
          ...(outfit.toneEdges ? [
            // (the edges, as GDM draws them: in the band, the texel itself plus its suit share in the top colour)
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
    material.customProgramCacheKey = () => `clothing${mask ? '-palette-swap' : ''}${toneUniforms ? `-two-tone-${toneUniforms.toneArm.value.length}${outfit.toneEdges ? '-edges' : ''}` : ''}`;
  }
  skin.material = material;

  // 2. THE PIECES, each on the character's bone of the same name: a rigid piece hung from it as it hung in GDM, a piece
  //    on her skin bound to the character's skeleton with the outfit's own bind (the same body, so the same bind)
  const added: THREE.Object3D[] = [];
  const recolours: { colour: THREE.BufferAttribute; base: Float32Array; mark: ArrayLike<number> | null; sole: ArrayLike<number> | null }[] = [];
  const accentMaterials: THREE.MeshStandardMaterial[] = [], glowMaterials: THREE.MeshStandardMaterial[] = [];
  const bellyMeshes: THREE.Mesh[] = [];
  if (outfit.gear) {
    const copy = SkeletonUtils.clone(outfit.gear);
    const rigid: THREE.Mesh[] = [], skinned: THREE.SkinnedMesh[] = [];
    copy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(mesh as THREE.SkinnedMesh);
      // (a rigid piece hangs from a node named as one of the skeleton's bones: a Bone, or a plain node in a file with
      //  no skinned piece to make it one)
      else if (mesh.parent && bones.has(mesh.parent.name)) rigid.push(mesh);
    });
    const take = (mesh: THREE.Mesh): void => {
      mesh.frustumCulled = false;
      // (its own materials, so a palette is per character)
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
      bone.add(mesh);   // (its position, turn and size on its bone kept)
      added.push(mesh);
    }
    for (const mesh of skinned) {
      const own = mesh.skeleton.bones.map((b) => bones.get(b.name));
      if (own.some((b) => !b)) continue;
      take(mesh);
      // (beside the body, in the same space: the body's place and bind)
      skin.parent!.add(mesh);
      mesh.position.copy(skin.position); mesh.quaternion.copy(skin.quaternion); mesh.scale.copy(skin.scale);
      mesh.bind(new THREE.Skeleton(own as THREE.Bone[], mesh.skeleton.boneInverses.map((m) => m.clone())), skin.bindMatrix.clone());
      added.push(mesh);
    }
  }

  const accent = outfit.info.palette?.accent ?? null;
  const worn: WornOutfit = {
    bodyMaterial: material,
    setPalette(colour) {
      if (!accent) return;
      const want = colour ?? accent;
      const a = new THREE.Color(accent), b = new THREE.Color(want), sa = new THREE.Color(shadeOf(accent)), sb = new THREE.Color(shadeOf(want));
      shift.set(b.r - a.r, b.g - a.g, b.b - a.b);
      // (each piece's points: moved by the change of accent where marked, in linear light, as GDM's own gear is made)
      for (const r of recolours) {
        const n = r.colour.itemSize, out = r.colour.array as Float32Array;
        for (let v = 0; v < r.colour.count; v++) {
          const m = r.mark ? r.mark[v] : 0, s = r.sole ? r.sole[v] : 0;
          out[v * n] = r.base[v * n] + m * (b.r - a.r) + s * (sb.r - sa.r);
          out[v * n + 1] = r.base[v * n + 1] + m * (b.g - a.g) + s * (sb.g - sa.g);
          out[v * n + 2] = r.base[v * n + 2] + m * (b.b - a.b) + s * (sb.b - sa.b);
        }
        r.colour.needsUpdate = true;
      }
      for (const m of accentMaterials) m.color.set(want);
      for (const m of glowMaterials) m.emissive.set(want);
    },
    setBelly(percent) {
      // (the two tones' line for this belly: its height read between the keys either side)
      if (toneUniforms && tone?.lineByBelly?.length) toneUniforms.tonePlane.value.w = readTable(tone.lineByBelly, percent);
      // (the two belly keys either side, as the body's own targets: each target is the whole change at its key)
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
    remove() {
      for (const o of added) { o.removeFromParent(); const m = o as THREE.Mesh; m.geometry.dispose(); for (const x of ([] as THREE.Material[]).concat(m.material)) x.dispose(); }
      skin.material = own;
      material.dispose();
      for (const o of hidden) o.visible = true;
    },
  };
  return worn;
}

/** A table of [belly %, value] read at a belly: straight between its rows, held past its ends. */
function readTable(table: readonly (readonly [number, number])[], belly: number): number {
  if (belly <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [b0, v0] = table[i - 1], [b1, v1] = table[i];
    if (belly <= b1) return v0 + (v1 - v0) * (belly - b0) / (b1 - b0 || 1);
  }
  return table[table.length - 1][1];
}

/**
 * TWO TONES' UNIFORMS for a body (see `TwoTone`): the colours in linear light, the line, the frame bone's inverse bind
 * matrix (with the mesh's bind matrix, a point's place in that bone's bind space) and 1 for each of her arms' bones, by
 * their number in the body's own skeleton.
 */
function twoToneUniforms(skin: THREE.SkinnedMesh, tone: TwoTone) {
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

/**
 * THE APPEARANCE KIT WITH THIS OUTFIT'S SKIN (exports/totl-legacy/totlAppearance.ts): where the skin is bare differs
 * from outfit to outfit, so a kit made for the body's own outfit is given this one's skin mask and its skin as baked.
 * Lay the appearance on `worn.bodyMaterial` after wearing.
 */
export function kitForOutfit<K extends { readonly skinMask: THREE.Texture; readonly baked: { readonly skin: string } }>(kit: K, outfit: LibraryOutfit): K {
  return { ...kit, skinMask: outfit.skinMask, baked: { ...kit.baked, skin: outfit.info.appearance.skinAsBaked ?? kit.baked.skin } };
}
