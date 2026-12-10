/* =====================================================================
   v0.3.54 SEE-THROUGH (Phase 3, Joshua: "like the roof, so if close or
   something is blocking, it becomes transparent so you can still see
   through it").

   In the 3D views, anything solid standing between the camera and your
   character — a headquarters pillar, a turret, a shield wall, the arena's
   side walls — or that the camera is right up against, fades to see-through
   (the same 22 % the roofs use) and comes back when it's clear. The roofs
   keep their own rule (battlefield.ts fadeRoofs).

   Each faded piece gets its own copy of its material while it is faded
   (materials are shared between pieces: fading the shared one would fade
   them all) and goes back to the shared one once it is solid again.
   ===================================================================== */
import * as THREE from 'three';

/** How see-through a piece in the way gets (the roofs' value), and how quickly it fades (per second). */
export const SEE = Object.freeze({ opacity: 0.22, speed: 12 });

interface Piece {
  mesh: THREE.Mesh;
  box: THREE.Box3;
  /** the box is the piece's own (static) or worked out each frame (equipment can turn) */
  moving: boolean;
  shared: THREE.Material | THREE.Material[];
  own: THREE.Material | THREE.Material[] | null;
  op: number;
  seen: number;
}

export class SeeThrough {
  private pieces = new Map<THREE.Mesh, Piece>();
  private frame = 0;
  private readonly ray = new THREE.Ray();
  private readonly hit = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly grown = new THREE.Box3();
  /** how many pieces are see-through now (for tests and the readout) */
  faded = 0;

  /**
   * Each frame. `roots`: the solid things that may get in the way (their meshes are found; flat ones and the roofs are
   * left out). `points`: what must stay visible (her feet, middle and head). `near`: how close (room units) the camera
   * may come to a piece before that piece fades. `on`: false fades everything back.
   */
  update(dt: number, camera: THREE.Camera, roots: readonly THREE.Object3D[], points: readonly THREE.Vector3[], near: number, on: boolean): void {
    this.frame++;
    for (const r of roots) this.collect(r, r.userData.seeMoving === true);
    const cam = camera.getWorldPosition(_c);
    const k = Math.min(1, dt * SEE.speed);
    this.faded = 0;
    for (const [mesh, p] of this.pieces) {
      if (p.seen !== this.frame || !mesh.parent) { this.restore(p); this.pieces.delete(mesh); continue; }
      // (worked out from the piece's real place: its parents' too — a base just added had not been placed yet; moving
      //  pieces each frame, the others now and then)
      if (p.moving || this.frame % 60 === 0) { mesh.updateWorldMatrix(true, false); p.box.setFromObject(mesh); }
      const block = on && points.length > 0 && this.blocks(p.box, cam, points, near);
      const want = block ? SEE.opacity : 1;
      p.op += (want - p.op) * k;
      if (Math.abs(p.op - 1) < 0.01 && !block) { p.op = 1; this.restore(p); continue; }
      this.fade(p);
      this.faded++;
    }
  }

  /** Is the piece in the way of any point, or is the camera right up against it? */
  private blocks(box: THREE.Box3, cam: THREE.Vector3, points: readonly THREE.Vector3[], near: number): boolean {
    this.grown.copy(box).expandByScalar(near);
    if (this.grown.containsPoint(cam)) {
      // (right up against it — but not if she is inside it too: standing on a base floor, between its pillars)
      return !points.some(pt => box.containsPoint(pt));
    }
    for (const pt of points) {
      if (box.containsPoint(pt)) continue;
      this.dir.copy(cam).sub(pt);
      const dist = this.dir.length();
      if (dist < 1e-3) continue;
      this.ray.set(pt, this.dir.divideScalar(dist));
      if (this.ray.intersectBox(box, this.hit) && this.hit.distanceTo(pt) < dist) return true;
    }
    return false;
  }

  private collect(root: THREE.Object3D, moving: boolean): void {
    root.traverse(o => {
      if (o.name === 'roof') return;   // (the roofs have their own rule)
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || !m.visible) return;
      if (inRoof(m)) return;
      let p = this.pieces.get(m);
      if (!p) {
        const g = m.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const s = g.boundingBox!.getSize(_s);
        if (Math.min(s.x, s.y, s.z) < 1 || hasTransparent(m.material)) return;   // flat (a floor, a decal) or see-through already
        m.updateWorldMatrix(true, false);
        p = { mesh: m, box: new THREE.Box3().setFromObject(m), moving, shared: m.material, own: null, op: 1, seen: 0 };
        this.pieces.set(m, p);
      }
      p.seen = this.frame;
    });
  }

  private fade(p: Piece): void {
    if (!p.own) {
      const copy = (x: THREE.Material) => { const c = x.clone(); c.transparent = true; return c; };
      p.own = Array.isArray(p.shared) ? p.shared.map(copy) : copy(p.shared);
      p.mesh.material = p.own;
    }
    for (const mat of Array.isArray(p.own) ? p.own : [p.own]) { mat.opacity = p.op; mat.depthWrite = p.op > 0.99; }
  }

  private restore(p: Piece): void {
    if (!p.own) return;
    p.mesh.material = p.shared;
    for (const mat of Array.isArray(p.own) ? p.own : [p.own]) mat.dispose();
    p.own = null;
  }

  /** Everything back to solid (a new match, the setting off). */
  clear(): void { for (const p of this.pieces.values()) this.restore(p); this.pieces.clear(); this.faded = 0; }
}

function inRoof(o: THREE.Object3D): boolean {
  for (let a = o.parent; a; a = a.parent) if (a.name === 'roof') return true;
  return false;
}
function hasTransparent(m: THREE.Material | THREE.Material[]): boolean {
  return (Array.isArray(m) ? m : [m]).some(x => x.transparent || x.alphaTest > 0);
}
const _c = new THREE.Vector3(), _s = new THREE.Vector3();
