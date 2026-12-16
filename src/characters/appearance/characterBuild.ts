/* =====================================================================
   v0.3.103 HEIGHT, WIDTH AND BODY SHAPE ON TOTL'S OWN MODELS (GDM v0.2.205 heroine/fast/bodyBuild.ts `layBuild`,
   ported to TOTL's exported HD / mid / far GLBs).
   ---------------------------------------------------------------------
   The Character Builder's own build (ccbs actor/bodyBuild.ts turns the controls into amounts; ccbs view/bodyBuild.ts
   lays them on a skinned body) laid on a character's copy of a model ONCE, AS IT IS MADE, on its skin AND its
   skeleton, and the skeleton then BOUND AGAIN where its bones now stand (GDM's way). From then on it is simply a body
   with that build: every system after it (its clips, planted feet, hands, body contact, eyes, seats, the bed, the
   duvet, the camera) measures the body it is given.

   Per model (each of a character's three has its own pass, so all three wear the same build):
     1. its skin's points stretched in its rest space (the builder's field: `applyBuildToMesh`);
     2. its bones' rest places offset (`applyBuildToBones`), and lifted so its lowest sole stays on the floor
        (`standingLift`, the near model's measured once and used for all three so their bones agree);
     3. every point of every skinned mesh on that skeleton (skin, baked hair, emblem, the merged boots: `moveOther`)
        moved by its own bones' moves, its direction with it;
     4. the skeleton bound again: each bone's inverse bind its new rest (times the skeleton's rest frame: TOTL's
        points are packed, placed by their mesh's scale and offset, where GDM's body file's are not).
   Geometry is the library's, shared by every copy: a built character gets its OWN positions and normals (the rest of
   the geometry -- triangles, texture places, weights, belly keys -- still shared) and its own inverse-bind matrices.

   THE LIVE BODY (mary-live / mary-hd-live, liveSkin.ts): the build is laid BEFORE her live skin takes her points, so
   her live skin's base is her BUILT body and every live shape and belly key is added on top of it, unbuilt -- GDM's
   own order ("her body shapes' moves stay as the file has them: they lie on her trunk, whose bones a build only
   shifts"). Her points keep their numbers, so the live shape still lands by point number.

   DIFFERENCE FROM GDM: GDM measures her geometry units with the builder's FACE_REST_SCALE (its female body file) and
   his by his rest frame; TOTL's GLBs are both in metres in their own scenes, so both are measured by their rest frame
   (GDM's `metresPerUnitOf`). The HD model's two hip half-turn bones (library.ts `addHipHalves`, not in the builder's
   skeleton) are left out of the measure and moved as the average of the pelvis's and that thigh's moves.
   ===================================================================== */
import * as THREE from 'three';
import { applyBuildToBones, applyBuildToMesh, buildMeshFields, prepareBuildRig, standingLift } from '@ccbs/view/bodyBuild';
import { BUILD_PROFILES, buildAmounts, isApprovedBuild, standingHeight, type BuildAmounts } from '@ccbs/actor/bodyBuild';
import { clampShape, defaultBodyShape } from '@ccbs/actor/bodyShape';
import { measureHuman } from '@ccbs/actor/humanSkeleton';
import type { BindJoint } from '@ccbs/actor/humanRig';
import { appearanceBuild, type Appearance, type BuildControls } from './appearance';

export { BUILD_PROFILES };

/** The build controls an appearance asks for (null: as made). */
export const buildOf = (a: Appearance | null | undefined): BuildControls | null => (a ? appearanceBuild(a, BUILD_PROFILES) : null);

/** What laying a build on one model did. */
export interface LaidBuild {
  readonly amounts: BuildAmounts;
  /** standing height with the build, metres, and over the height without it */
  readonly height: number;
  readonly heightRatio: number;
  /** metres the model was lifted so its lowest sole stays on the floor */
  readonly lift: number;
  /**
   * Move a geometry bound to the model's OLD bind (its skeleton's bones; `bindMatrix` its own) to where the build has
   * it, in place: each point by its own bones' moves. For a piece made after (the merged boots).
   */
  moveOther(position: Float32Array, normal: Float32Array | null, skinIndex: ArrayLike<number>, skinWeight: ArrayLike<number>, bindMatrix: THREE.Matrix4): void;
  /**
   * v0.3.127 A piece WORN ON HER SKIN moved as her skin was by the whole build (stretched, then carried by her bones:
   * steps 1 and 3 below): each of its points as the point of her skin `nearest` it (its number in her body) was, in her
   * skin's own units, at rest (an outfit's belt: outfits/outfitWear.ts, which finds them with `nearestPoints`). Its own
   * skin weights are kept: it is bound to her skeleton as built.
   */
  followSkin(position: Float32Array, nearest: ArrayLike<number>): void;
}

/**
 * A unit's length in metres for a mesh, by its rest frame (GDM `metresPerUnitOf`, the builder's SarahLabScene.ts). Drawn
 * in three's attached bind mode a point lands at bone x inverse bind x bindMatrix x point, whatever the mesh's own
 * matrix: that, at rest, in the model's own space (metres), is what one unit of its points is.
 */
function metresPerUnitOf(mesh: THREE.SkinnedMesh, root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const sk = mesh.skeleton, k = Math.max(0, sk.bones.findIndex((b) => b.name === 'hips')), bone = sk.bones[k];
  const rest = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(bone.matrixWorld).multiply(sk.boneInverses[k]).multiply(mesh.bindMatrix);
  return new THREE.Vector3().setFromMatrixColumn(rest, 1).length();
}

const floats = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): Float32Array => {
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c);
  return out;
};

/** The material name a mesh is known by (humanCharacter.ts keeps it in userData once its palette is laid). */
const nameOf = (m: THREE.Mesh): string => (m.userData.materialName as string | undefined) ?? (Array.isArray(m.material) ? '' : m.material.name);

/** A skinned mesh given its own positions and normals (plain floats, its geometry's units), the rest still shared. */
function ownPoints(mesh: THREE.SkinnedMesh): { position: Float32Array; normal: Float32Array | null } {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(src.attributes)) g.setAttribute(name, a);
  g.setIndex(src.index);
  g.morphAttributes = src.morphAttributes;
  g.morphTargetsRelative = src.morphTargetsRelative;
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.userData = { ...src.userData, ownBuild: true };
  const position = floats(src.getAttribute('position'), 3);
  const n = src.getAttribute('normal');
  const normal = n ? floats(n, 3) : null;
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  if (normal) g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.name = src.name;
  mesh.geometry = g;
  return { position, normal };
}

/**
 * v0.3.127 For each point of `position`, the number of the nearest of `base`'s points (-1: none near), all in the same
 * units: a grid of cells about the size of the spread of `base` over 64, the nearest found in the cells round each point.
 */
export function nearestPoints(base: ArrayLike<number>, position: ArrayLike<number>): Int32Array {
  const n = base.length / 3, found = new Int32Array(position.length / 3).fill(-1);
  if (!n) return found;
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = base[i * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  const cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 64 || 1;
  const key = (x: number, y: number, z: number) => `${x}|${y}|${z}`;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = key(Math.floor((base[i * 3] - lo[0]) / cell), Math.floor((base[i * 3 + 1] - lo[1]) / cell), Math.floor((base[i * 3 + 2] - lo[2]) / cell));
    let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i);
  }
  for (let v = 0; v < position.length / 3; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    const cx = Math.floor((x - lo[0]) / cell), cy = Math.floor((y - lo[1]) / cell), cz = Math.floor((z - lo[2]) / cell);
    let best = -1, bestD = Infinity;
    for (let r = 1; r <= 6 && best < 0; r++)
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        const l = grid.get(key(cx + dx, cy + dy, cz + dz)); if (!l) continue;
        for (const i of l) { const d = (base[i * 3] - x) ** 2 + (base[i * 3 + 1] - y) ** 2 + (base[i * 3 + 2] - z) ** 2; if (d < bestD) { bestD = d; best = i; } }
      }
    found[v] = best;
  }
  return found;
}

/** Skin bindings of a mesh as plain numbers. */
function skinOf(mesh: THREE.SkinnedMesh): { index: Float32Array; weight: Float32Array } {
  return { index: floats(mesh.geometry.getAttribute('skinIndex'), 4), weight: floats(mesh.geometry.getAttribute('skinWeight'), 4) };
}

/** Is this one of the HD model's hip half-turn bones (library.ts HIP_HALF)? */
const isHipHalf = (b: THREE.Bone): boolean => b.name.startsWith('hipHalf_');

/**
 * Lay a build on one model of a character (its own copy: SkeletonUtils.clone of the library's), in place. Call before
 * the model is put under anything (its scene's space is its own, metres) and before anything measures it. Null (and
 * nothing touched) for no build. `lift`: the near model's, for the middle and far ones (so their bones agree with it).
 */
export function layBuild(model: THREE.Object3D, controls: BuildControls | null, lift?: number): LaidBuild | null {
  if (!controls) return null;
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  const skin = meshes.find((m) => nameOf(m) === 'body');
  if (!skin) return null;
  model.updateMatrixWorld(true);
  const bones = skin.skeleton.bones;
  // (each skeleton its OWN inverse binds: a clone's skeleton holds the library's matrices)
  const skeletons = new Set(meshes.map((m) => m.skeleton));
  for (const sk of skeletons) sk.boneInverses = sk.boneInverses.map((m) => m.clone());

  // her joints at bind, without the HD model's hip half-turns (they hang off the armature, not the skeleton's tree)
  const index = new Map<THREE.Object3D, number>(bones.map((b, i) => [b, i]));
  const bind: BindJoint[] = [];
  const at = new THREE.Vector3();
  for (let i = 0; i < bones.length; i++) {
    if (isHipHalf(bones[i])) continue;
    at.setFromMatrixPosition(new THREE.Matrix4().copy(skin.skeleton.boneInverses[i]).invert());
    const p = bones[i].parent ? index.get(bones[i].parent!) : undefined;
    bind.push({ name: bones[i].name, parent: p === undefined || isHipHalf(bones[p]) ? -1 : p, x: at.x, y: at.y, z: at.z });
  }
  const joints = measureHuman(bind).joints;
  const basePos = floats(skin.geometry.getAttribute('position'), 3);
  const metres = metresPerUnitOf(skin, model);
  const rig = prepareBuildRig(skin, basePos, joints, metres);
  const amounts = buildAmounts(clampShape({ ...defaultBodyShape(), ...controls }), rig.measure);
  if (isApprovedBuild(amounts)) return null;
  const fields = buildMeshFields(rig, skin, basePos);

  // 1. every skinned mesh its own points; the skin's stretched in its rest space
  const owned = new Map<THREE.SkinnedMesh, { position: Float32Array; normal: Float32Array | null }>();
  for (const m of meshes) owned.set(m, ownPoints(m));
  const body = owned.get(skin)!;
  applyBuildToMesh(fields, amounts, body.position, body.normal, true);


  // (each skeleton's REST FRAME: a bone's world times its inverse bind, the same for every bone at rest -- the GLB's
  //  points are packed whole numbers placed by their mesh's own scale and offset, so it is not the identity it is in
  //  GDM's body file; every move below is taken in the points' own units through it)
  const restFrame = new Map<THREE.Skeleton, THREE.Matrix4>();
  for (const sk of skeletons) {
    const k = Math.max(0, sk.bones.findIndex((b) => b.name === 'hips'));
    restFrame.set(sk, new THREE.Matrix4().multiplyMatrices(sk.bones[k].matrixWorld, sk.boneInverses[k]));
  }

  // 2. the bones offset, and lifted so the lowest sole stays on the floor (the near model's lift for all three)
  const raise = lift ?? standingLift(rig, amounts);
  applyBuildToBones(rig, amounts);
  const hips = bones.find((b) => b.name === 'hips');
  if (hips && hips.parent && raise) {
    model.updateMatrixWorld(true);
    const w = hips.getWorldPosition(new THREE.Vector3());
    w.y += raise;
    hips.position.copy(hips.parent.worldToLocal(w));
  }
  model.updateMatrixWorld(true);

  // 3. each bone's move at rest, per skeleton (its own old inverse binds); a hip half-turn the average of its two
  const movesOf = new Map<THREE.Skeleton, THREE.Matrix4[]>();
  for (const sk of skeletons) {
    const frameInv = restFrame.get(sk)!.clone().invert();
    const m = sk.bones.map((b, k) => new THREE.Matrix4().multiplyMatrices(frameInv, b.matrixWorld).multiply(sk.boneInverses[k]));
    sk.bones.forEach((b, k) => {
      if (!isHipHalf(b)) return;
      const P = sk.bones.findIndex((x) => x.name === 'hips'), T = sk.bones.findIndex((x) => x.name === `upperLeg_${b.name.slice(-1)}`);
      if (P < 0 || T < 0) { m[k].identity(); return; }
      const e = m[k].elements, a = m[P].elements, t = m[T].elements;
      for (let i = 0; i < 16; i++) e[i] = (a[i] + t[i]) / 2;
    });
    movesOf.set(sk, m);
  }
  const moveWith = (moves: THREE.Matrix4[], bind: THREE.Matrix4, position: Float32Array, normal: Float32Array | null, si: ArrayLike<number>, sw: ArrayLike<number>): void => {
    const inv = bind.clone().invert();
    const local = moves.map((m) => new THREE.Matrix4().multiplyMatrices(inv, m).multiply(bind));
    const turns = local.map((m) => new THREE.Matrix3().setFromMatrix4(m));
    const p = new THREE.Vector3(), q = new THREE.Vector3(), out = new THREE.Vector3(), n = new THREE.Vector3(), nOut = new THREE.Vector3(), r = new THREE.Vector3();
    for (let v = 0; v < position.length / 3; v++) {
      p.fromArray(position, v * 3); out.set(0, 0, 0); nOut.set(0, 0, 0);
      if (normal) n.fromArray(normal, v * 3);
      let total = 0;
      for (let j = 0; j < 4; j++) {
        const w = sw[v * 4 + j];
        if (!(w > 0)) continue;
        const k = si[v * 4 + j];
        if (!local[k]) continue;
        total += w;
        out.addScaledVector(q.copy(p).applyMatrix4(local[k]), w);
        if (normal) nOut.addScaledVector(r.copy(n).applyMatrix3(turns[k]), w);
      }
      if (!(total > 0)) continue;
      out.divideScalar(total).toArray(position, v * 3);
      if (normal) nOut.normalize().toArray(normal, v * 3);
    }
  };
  for (const m of meshes) {
    const own = owned.get(m)!, s = skinOf(m);
    moveWith(movesOf.get(m.skeleton)!, m.bindMatrix, own.position, own.normal, s.index, s.weight);
    m.geometry.getAttribute('position').needsUpdate = true;
    m.geometry.computeBoundingSphere();
    m.geometry.computeBoundingBox();
  }

  // (v0.3.127 how far the build moved each point of her skin, at rest, for a piece worn on it later: `followSkin`)
  const moved = new Float32Array(basePos.length);
  for (let i = 0; i < moved.length; i++) moved[i] = body.position[i] - basePos[i];

  // 4. bound again where the bones now stand (a hip half-turn stays bound as itself: its world IS its skinning)
  for (const sk of skeletons) sk.bones.forEach((b, k) => { if (!isHipHalf(b)) sk.boneInverses[k].copy(b.matrixWorld).invert().multiply(restFrame.get(sk)!); });

  const height = standingHeight(amounts, rig.measure);
  const bodyMoves = movesOf.get(skin.skeleton)!;
  return {
    amounts, height, heightRatio: height / Math.max(1e-6, rig.measure.height), lift: raise,
    moveOther: (position, normal, si, sw, bindMatrix) => moveWith(bodyMoves, bindMatrix, position, normal, si, sw),
    followSkin: (position, nearest) => {
      for (let v = 0; v < nearest.length; v++) { const i = nearest[v]; if (i < 0) continue; for (let c = 0; c < 3; c++) position[v * 3 + c] += moved[i * 3 + c]; }
    },
  };
}
