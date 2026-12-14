/* =====================================================================
   v0.3.104 LETTING GO OF A MATCH'S OWN 3D (the owner, 2026-12-13: "Let's get the foundational systems stable before
   moving on to farming gameplay"; measured: about +34 geometries on the graphics chip every Test Battle).
   ---------------------------------------------------------------------
   What one match builds for itself -- its two HQs (the canopy, its roof and the command tower, each with geometries and
   materials of its own), its reload tables' glows, the competitors' HP bars -- is MARKED as that object's own (`own`)
   when it is made, and `release` gives it back to the graphics chip when the object goes. What is SHARED (the tower's
   and the tables' unit boxes and cylinders and their module materials, the base art's textures, the robots' loaded
   models) is never marked, so it stays for the next match.
   ===================================================================== */
import * as THREE from 'three';

export type Owned = THREE.BufferGeometry | THREE.Material | THREE.Texture;

/** Mark resources as this object's own: `release` disposes them with it. */
export function own<T extends THREE.Object3D>(o: T, ...items: (Owned | null | undefined)[]): T {
  const list = (o.userData.owned ??= []) as Owned[];
  for (const x of items) if (x && !list.includes(x)) list.push(x);
  return o;
}

/** Mark every geometry and material under `root` as its own, except those `shared` says are kept for everyone. */
export function ownAllBut(root: THREE.Object3D, shared: (x: Owned) => boolean): THREE.Object3D {
  const found = new Set<Owned>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !shared(m.geometry)) found.add(m.geometry);
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const x of mats) if (!shared(x)) found.add(x);
  });
  return own(root, ...found);
}

/** Dispose everything marked as owned under `root` (each once), and forget the marks. */
export function release(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const done = new Set<Owned>();
  root.traverse((o) => {
    const list = o.userData.owned as Owned[] | undefined;
    if (!list) return;
    for (const x of list) if (!done.has(x)) { done.add(x); x.dispose(); }
    delete o.userData.owned;
  });
}
