/* =====================================================================
   v0.3.103 HAIRSTYLES ON TOTL'S OWN MODELS (GDM heroine/fast/fastHair.ts `loadFastHair` / `hangOnBody`, ported).
   ---------------------------------------------------------------------
   Each style is the Character Builder's own file (public/ccbs/models/hair/, his under hair/male/: copied from GDM's
   Char_B, the builder's files), loaded once and HUNG ON A CHARACTER'S SKELETON BY BONE: no new GLB export.

   HOW A FILE'S BONES MEET TOTL'S. The builder's files name their bones Bone_000..Bone_068 (a Meshy auto-rig); TOTL's
   export (GDM totlExport.ts) renamed the same skeleton's bones by ROLE (hips, spine, head, upperArm_L...) and kept
   their ORDER. So the hair file's bone k is TOTL's bone k, by role; each pairing is checked by the skeleton's shape
   (bone k's parent is bone p in both) before it is used, and a file whose skeleton does not match is not worn.

   HOW IT IS BOUND (GDM `hangOnBody`): the hair keeps its own file's inverse binds, on TOTL's bones. TOTL's export laid
   each bone's own rest on its parent exactly as the builder's file has it and only re-placed the root, so every TOTL
   bone at rest is the builder's bone carried by one and the same move: the hair lands on TOTL's head as it lies on the
   builder's. A BUILT body (characterBuild.ts) moves each bone; the hair on that bone moves with it, as her skin does.
   (`hang` measures that one move on every paired bone and says how far they disagree: `spreadMm`.)

   LOD (GDM: "the full file at 25 % detail and over, the light one below"): the full file on the high-detail model, the
   style's LIGHT file (about a fifth of the triangles) on the middle and far ones, each bound to that model's skeleton.
   The colour is the builder's own hair shader (ccbs hairMaterial.ts `patchHairMaterial`, `setHairColour`), on the
   character's own copy of the file's material (shared by its three models, so the dither fade between them and the
   first-person head hiding chain from it). Not ported: GDM's game-side strand shader (hairStrands.ts) and its braid's
   face-lock easing -- the builder's own look is worn.
   ===================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HAIR_LENGTH_MORPH, hairStyle } from '@ccbs/sarahlab/hairStyles';
import { patchHairMaterial, setHairColour } from '@ccbs/sarahlab/hairMaterial';
import type { HairStyleChoice } from './appearance';

declare const __PUBLIC_REV__: Record<string, string>;

/** The address of one of the builder's files as TOTL serves them (public/ccbs/), with its fingerprint (vite.config.ts). */
export function ccbsUrl(path: string): string {
  let rev = '';
  try { rev = (typeof __PUBLIC_REV__ === 'object' && __PUBLIC_REV__?.[path]) || ''; } catch { /* (tests: no table) */ }
  const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : './';
  return `${base}ccbs/${path}${rev ? `?r=${rev}` : ''}`;
}

/** A hair file as loaded: its one skinned mesh (never drawn itself: each character wears a copy). */
interface HairFile { readonly mesh: THREE.SkinnedMesh; readonly bones: number; readonly parents: Int32Array }
const files = new Map<string, Promise<HairFile>>();

function loadFile(path: string): Promise<HairFile> {
  let p = files.get(path);
  if (!p) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    p = loader.loadAsync(ccbsUrl(path)).then((gltf) => {
      let mesh: THREE.SkinnedMesh | null = null;
      gltf.scene.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
      if (!mesh) throw new Error(`${path}: no skinned mesh`);
      const m = mesh as THREE.SkinnedMesh;
      gltf.scene.updateMatrixWorld(true);
      return { mesh: m, bones: m.skeleton.bones.length, parents: parentsOf(m.skeleton.bones) };
    });
    p.catch(() => files.delete(path));
    files.set(path, p);
  }
  return p;
}

/** Each bone's parent's place in the list (-1 for one whose parent is not a bone of it). */
export function parentsOf(bones: readonly THREE.Object3D[]): Int32Array {
  const at = new Map(bones.map((b, i) => [b, i]));
  return Int32Array.from(bones, (b) => (b.parent && at.has(b.parent) ? at.get(b.parent)! : -1));
}

/**
 * THE PAIRING: the hair file's bone k is the body's bone k when the two skeletons have the same shape (the same parent
 * for every bone; the body's extra bones -- the HD model's hip half-turns -- come after and are not looked at). Null
 * when they do not match.
 */
export function pairBones(hairParents: Int32Array, body: readonly THREE.Bone[]): THREE.Bone[] | null {
  const own = body.filter((b) => !b.name.startsWith('hipHalf_'));
  if (own.length < hairParents.length) return null;
  const bodyParents = parentsOf(own);
  for (let k = 0; k < hairParents.length; k++) if (hairParents[k] !== bodyParents[k]) return null;
  return own.slice(0, hairParents.length);
}

/**
 * Hang a COPY of a hair file's mesh on a body's skeleton (its bones paired by role). Its geometry and picture stay the
 * file's; its material is `material`. Returns null if the skeletons do not match.
 */
export function hang(file: { mesh: THREE.SkinnedMesh; parents: Int32Array }, body: THREE.SkinnedMesh, material: THREE.Material): { mesh: THREE.SkinnedMesh; spreadMm: number } | null {
  const bones = pairBones(file.parents, body.skeleton.bones);
  if (!bones) return null;
  const src = file.mesh;
  const mesh = new THREE.SkinnedMesh(src.geometry, material);
  mesh.name = 'hair-style';
  mesh.morphTargetDictionary = src.morphTargetDictionary ? { ...src.morphTargetDictionary } : undefined;
  mesh.morphTargetInfluences = src.morphTargetInfluences ? [...src.morphTargetInfluences] : undefined;
  mesh.frustumCulled = false;
  mesh.userData.materialName = 'hair-style';
  const inverses = src.skeleton.boneInverses.map((m) => m.clone());
  mesh.bind(new THREE.Skeleton(bones, inverses), src.bindMatrix.clone());
  // how far the one move from the builder's skeleton to this body's disagrees between bones (each bone's position at
  // the body's bind, carried back through the hair's inverse, against the head's), millimetres: as made, the pairing's
  // check (about 1 mm); a built body's bones moved apart by its build show here too (centimetres)
  const bodyAt = (b: THREE.Bone): THREE.Matrix4 => {
    const k = body.skeleton.bones.indexOf(b);
    return new THREE.Matrix4().copy(body.skeleton.boneInverses[k]).invert();
  };
  const head = bones.findIndex((b) => b.name === 'head');
  let spread = 0;
  if (head >= 0) {
    const A = bodyAt(bones[head]).multiply(inverses[head]);
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    bones.forEach((b, k) => {
      const Ak = bodyAt(b).multiply(inverses[k]);
      // (a point a hand's width from the bone, through either move)
      const at = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(inverses[k]).invert()).add(new THREE.Vector3(0.05, 0.05, 0.05));
      p.copy(at).applyMatrix4(Ak); q.copy(at).applyMatrix4(A);
      spread = Math.max(spread, p.distanceTo(q));
    });
  }
  // (the body's units in metres: a bone's skinning move's size over the size of the space the body hangs in, whatever
  //  its pose; TOTL's points are packed whole numbers, so a unit is a tenth of a millimetre)
  const k0 = Math.max(0, body.skeleton.bones.findIndex((b) => b.name === 'hips'));
  const move = new THREE.Matrix4().multiplyMatrices(body.skeleton.bones[k0].matrixWorld, body.skeleton.boneInverses[k0]).multiply(body.bindMatrix);
  const metres = new THREE.Vector3().setFromMatrixColumn(move, 1).length() / (body.parent ? body.parent.getWorldScale(new THREE.Vector3()).y : 1);
  return { mesh, spreadMm: spread * metres * 1000 };
}

/** A character's hairstyle on its models: the full file on the near one, the light one on the middle and far. */
export interface WornHair {
  readonly style: string;
  readonly meshes: { readonly near: THREE.SkinnedMesh | null; readonly mid: THREE.SkinnedMesh | null; readonly far: THREE.SkinnedMesh | null };
  /** the character's own hair material (all its models share it) */
  readonly material: THREE.Material;
  /** the paired bones' disagreement, mm (for the readout and tests; a build adds its own moves) */
  readonly spreadMm: number;
  setColour(colour: string | null): void;
  dispose(): void;
}

/**
 * GDM's length kept for a style chosen (hairChoices.ts `hairWorn`: "a style chosen keeps the outfit's own length", her
 * looks 0.6; his outfits are bald, so the file's longest). GAME TUNING.
 */
const LENGTH = { female: 0.6, male: 1 } as const;

/**
 * Load a style (its full and light files, once a session) and hang it on a character's models (`bodies`: each model's
 * skinned body). Throws if the builder has no such style or the skeletons do not match.
 */
export async function wearHair(choice: HairStyleChoice, male: boolean, bodies: { near: THREE.SkinnedMesh; mid: THREE.SkinnedMesh | null; far: THREE.SkinnedMesh | null }, colour: string | null): Promise<WornHair> {
  const style = hairStyle(choice.style, choice.his || male);
  if (!style) throw new Error(`the Character Builder has no hairstyle "${choice.style}"`);
  const full = await loadFile(style.file);
  const light = bodies.mid || bodies.far ? await loadFile(style.lightFile).catch(() => full) : full;
  const base = (Array.isArray(full.mesh.material) ? full.mesh.material[0] : full.mesh.material) as THREE.MeshStandardMaterial;
  const material = base.clone();
  patchHairMaterial(material);
  setHairColour(material, colour);
  const length = male ? LENGTH.male : LENGTH.female;
  let spreadMm = 0;
  const put = (file: HairFile, body: THREE.SkinnedMesh | null): THREE.SkinnedMesh | null => {
    if (!body) return null;
    const made = hang(file, body, material);
    if (!made) throw new Error(`hair "${choice.key}": its skeleton does not match the body's`);
    spreadMm = Math.max(spreadMm, made.spreadMm);
    const at = made.mesh.morphTargetDictionary?.[HAIR_LENGTH_MORPH];
    if (at !== undefined && made.mesh.morphTargetInfluences) made.mesh.morphTargetInfluences[at] = 1 - length;
    body.parent!.add(made.mesh);
    return made.mesh;
  };
  const meshes = { near: put(full, bodies.near), mid: put(light, bodies.mid), far: put(light, bodies.far) };
  return {
    style: choice.key, meshes, material, spreadMm,
    setColour: (c) => setHairColour(material, c),
    dispose(): void {
      for (const m of [meshes.near, meshes.mid, meshes.far]) if (m) { m.removeFromParent(); m.skeleton.dispose(); }
      material.dispose();
    },
  };
}
