/* =====================================================================
   v0.3.91 THE CONSTRUCTION KIT: rules every building and piece of
   equipment is built with so no two surfaces fight over the same pixels
   (Joshua: "proactively prevent z-fighting… make these preventative
   measures part of the reusable construction system so future buildings
   and equipment don't introduce the same issues").

   Z-fighting: two surfaces in the same plane (or nearly) and overlapping
   flicker between each other as the camera moves, worst far away (the
   depth buffer has less precision there). So:

     1. No two visible surfaces share a plane. A surface laid ON another
        (trim, a panel, a badge, a door in its frame, glass in a window)
        stands off it by `ZF.gap(mm)`: 3-10 mm by its size (ZF.SMALL,
        ZF.PANEL, ZF.LARGE).
     2. Flat markings on a floor (decals: rings, splats, arrows, light
        strips) are DECALS: `decal(material, level)` draws them with a
        depth bias (polygon offset) and without writing depth, each level
        a little nearer, so they never flicker against the floor or each
        other. They stand on the floor's layer heights (FLOOR_LAYERS).
     3. Boxes that meet are sized to meet edge to edge or overlap with one
        clearly inside the other (`inset`): never two faces of the same
        size in the same place.
     4. A floor a character walks onto from another (a lift platform, a
        landing) stands at most `ZF.STEP_MOST` above it: small enough to
        step onto without a jump.

   `auditCoplanar(root)` finds what breaks rule 1 in a built scene (dev
   menu and tests): pairs of faces facing the same way in the same plane,
   overlapping.

   Units: room units (1 m = 36.47).
   ===================================================================== */
import * as THREE from 'three';

const U = 62 / 1.7;

export const ZF = {
  /** millimetres to room units */
  gap: (mm: number) => (mm / 1000) * U,
  /** a small part laid on a surface (trim, a light strip, a badge): 3 mm */
  SMALL: 3,
  /** a panel, a door in its frame, glass in a window: 5 mm */
  PANEL: 5,
  /** a big surface over another (a floor plate, a roof cap): 10 mm */
  LARGE: 10,
  /** the most a floor stands above the one you step onto it from (m): a lift platform over its landing */
  STEP_MOST: 0.05,
};

/**
 * The heights (room units) flat things stand at over the arena's floor (the dark well, y = 0), lowest first: each one
 * clear of the one below by more than the depth buffer can lose far away (and drawn as a decal on top of that).
 */
export const FLOOR_LAYERS = {
  well: 0,
  territory: 0.5,      // the painted tiles
  footprint: 0.6,      // a unit's outline under it
  splat: 1.2,          // paint splats
  ring: 1.5,           // ammo / reload rings
  aim: 2.5,            // aim dots
  reticle: 3,          // the aim reticle
};

/**
 * Draw `m` as a DECAL at `level` (1, 2, 3…: higher levels win over lower ones): pulled toward the camera by a depth
 * bias and not writing depth, so a marking never flickers against the floor (or another marking) it lies on.
 */
export function decal<M extends THREE.Material>(m: M, level = 1): M {
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1 * level;
  m.polygonOffsetUnits = -2 * level;
  m.depthWrite = false;
  return m;
}

/** A part laid on a surface, `mm` off it along `normal` (world or local): moves `obj` by that much. */
export function standOff(obj: THREE.Object3D, normal: THREE.Vector3Like, mm: number = ZF.SMALL): THREE.Object3D {
  const d = ZF.gap(mm);
  obj.position.x += normal.x * d; obj.position.y += normal.y * d; obj.position.z += normal.z * d;
  return obj;
}

/** A size made a little smaller than the box it sits in (`mm` each side): no shared faces where two boxes meet. */
export const inset = (size: number, mm: number = ZF.SMALL) => Math.max(0, size - 2 * ZF.gap(mm));

/* ---------------- the audit ---------------- */

export interface CoplanarHit { a: string; b: string; normal: [number, number, number]; plane: number; overlap: number }

interface Face { name: string; n: THREE.Vector3; d: number; pts: THREE.Vector3[]; }

/** the visible flat faces of a mesh (world space), merged by plane: only meshes of up to `most` triangles */
function facesOf(mesh: THREE.Mesh, most: number): Face[] {
  const g = mesh.geometry as THREE.BufferGeometry, pos = g.getAttribute('position');
  if (!pos) return [];
  const idx = g.getIndex(), tris = (idx ? idx.count : pos.count) / 3;
  if (tris > most) return [];
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!mat || !mat.visible || (mat as THREE.Material).opacity === 0) return [];
  const doubleSided = mat.side === THREE.DoubleSide;
  mesh.updateWorldMatrix(true, false);
  const M = mesh.matrixWorld, out: Face[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const byPlane = new Map<string, Face>();
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(M); b.fromBufferAttribute(pos, i1).applyMatrix4(M); c.fromBufferAttribute(pos, i2).applyMatrix4(M);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-10) continue;
    n.normalize();
    const d = n.dot(a);
    for (const s of doubleSided ? [1, -1] : [1]) {
      const nn = n.clone().multiplyScalar(s), dd = d * s;
      const key = `${nn.x.toFixed(3)},${nn.y.toFixed(3)},${nn.z.toFixed(3)},${dd.toFixed(1)}`;
      let f = byPlane.get(key);
      if (!f) { const path: string[] = []; for (let o: THREE.Object3D | null = mesh; o && path.length < 3; o = o.parent) if (o.name) path.push(o.name); f = { name: (path.join('<') || mesh.type) + ` [${(mat as THREE.Material).type}]`, n: nn, d: dd, pts: [] }; byPlane.set(key, f); out.push(f); }
      f.pts.push(a.clone(), b.clone(), c.clone());
    }
  }
  return out;
}

/** the overlap area of two faces' outlines in their shared plane (bounding rectangles, a quick upper bound) */
function overlapIn(f: Face, g: Face): number {
  const n = f.n, ax = Math.abs(n.x) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(n, ax).normalize(), v = new THREE.Vector3().crossVectors(n, u);
  const box = (h: Face) => { let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity; for (const p of h.pts) { const pu = p.dot(u), pv = p.dot(v); u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv); } return [u0, u1, v0, v1]; };
  const [a0, a1, b0, b1] = box(f), [c0, c1, d0, d1] = box(g);
  const w = Math.min(a1, c1) - Math.max(a0, c0), h = Math.min(b1, d1) - Math.max(b0, d0);
  return w > 0.05 && h > 0.05 ? w * h : 0;
}

/**
 * Every pair of faces (from different meshes) facing the same way within `eps` room units of the same plane and
 * overlapping: what would z-fight. Skinned and instanced meshes, decals (polygon offset) and big meshes are skipped.
 */
export function auditCoplanar(root: THREE.Object3D, eps = ZF.gap(1), most = 400): CoplanarHit[] {
  const faces: Face[] = [];
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
    let vis = true; for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) { vis = false; break; }
    if (!vis) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat && mat.polygonOffset) return;
    for (const f of facesOf(m, most)) { (f as Face & { mesh: THREE.Mesh }).mesh = m; faces.push(f); }
  });
  const hits: CoplanarHit[] = [];
  for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++) {
    const f = faces[i], g = faces[j];
    if ((f as unknown as { mesh: unknown }).mesh === (g as unknown as { mesh: unknown }).mesh) continue;
    if (f.n.dot(g.n) < 0.999 || Math.abs(f.d - g.d) > eps) continue;
    const ov = overlapIn(f, g);
    if (ov > 0) hits.push({ a: f.name, b: g.name, normal: [+f.n.x.toFixed(2), +f.n.y.toFixed(2), +f.n.z.toFixed(2)], plane: +f.d.toFixed(2), overlap: +ov.toFixed(1) });
  }
  return hits;
}
