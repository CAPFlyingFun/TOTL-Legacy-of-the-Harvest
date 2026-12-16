// ============================================================================
// farmBatch.ts -- THE FARM'S BATCH: every piece of one material merged into one mesh (one draw), as the Homestead's own
// Batch does. Moved out of farmScene.ts (2026-12-16) so the workshop's interior (workshopInterior.ts) can build with it
// too, without the two files importing each other.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HomesteadMaterials, MaterialName } from '../homestead/homesteadMaterials';

/** The farm's own materials beside the Homestead's: the solar panels' (`solarMaterial`), and the workshop's few plain
 *  colours (workshopInterior.ts: `ws_...`, no pictures), handed to `build` in `extra`. */
export type FarmMaterialName = MaterialName | 'solar' | `ws_${string}`;

/** Texture places in METRES across each face (as the Homestead's pieces have them: its textures repeat by the metre). */
export function boxUV(g: THREE.BufferGeometry): void {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); }
    else if (ay >= az) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
    else { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Every piece of one material merged into one mesh (one draw), as the Homestead's Batch does. */
export class Batch {
  private readonly parts = new Map<FarmMaterialName, THREE.BufferGeometry[]>();
  add(material: FarmMaterialName, g: THREE.BufferGeometry, frame?: THREE.Matrix4): void {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    if (!n.attributes.normal) n.computeVertexNormals();
    boxUV(n);
    if (frame) n.applyMatrix4(frame);
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') n.deleteAttribute(name);
    n.clearGroups();
    const list = this.parts.get(material) ?? [];
    list.push(n);
    this.parts.set(material, list);
  }
  box(material: FarmMaterialName, w: number, h: number, d: number, x: number, y: number, z: number, frame?: THREE.Matrix4, r = 0): void {
    const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = rr > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    this.add(material, g, frame);
  }
  cylinder(material: FarmMaterialName, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 16, frame?: THREE.Matrix4): void {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides);
    g.translate(x, y, z);
    this.add(material, g, frame);
  }
  /** A strip from a to b (world x, z), t thick, from y0 to y1. */
  along(material: FarmMaterialName, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, t: number): void {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const g = new THREE.BoxGeometry(len, y1 - y0, t);
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2));
    this.add(material, g);
  }
  /** Is anything waiting to be built? */
  get empty(): boolean { return this.parts.size === 0; }
  build(group: THREE.Group, M: HomesteadMaterials, name: string, solar?: THREE.Material, extra?: ReadonlyMap<string, THREE.Material>): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [m, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const material = m === 'solar' ? (solar ?? M.get('graphite_brushed')) : m.startsWith('ws_') ? extra?.get(m) ?? M.get('graphite_brushed') : M.get(m as MaterialName);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `${name} ${m}`;
      mesh.matrixAutoUpdate = false;
      if (material.transparent) mesh.renderOrder = 10;
      group.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}
