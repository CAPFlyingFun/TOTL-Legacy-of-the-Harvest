/* =====================================================================
   Equipment view (v0.3.27, Phase 4A) — draws deployed fixed equipment and
   the placement preview. Never changes game state.

   Cheap by design: ONE shared set of geometries and team materials for every
   turret / shield wall (no per-unit textures or shaders); meshes are pooled
   and reused as equipment comes and goes. The preview reuses the same shapes
   with a see-through green (valid) or red (invalid) material plus a range ring.
   ===================================================================== */
import * as THREE from 'three';
import { CONFIG, TEAM, type TeamId } from '../sim/config';
import type { Equip, DeployKind, EquipEvent } from '../sim/equipment';
import { visual } from '../ui/visualSettings';
import { headOutline, baseOutline } from '../sim/hitShapes';
import { cardFacing } from '../sim/reloadTables';
import { buildReloadTable, tableSize } from './reloadTableModel';
import { release } from './release';

const T = () => CONFIG.grid.tile;

// shared geometry (unit sizes, scaled per footprint)
const G = {
  pad: new THREE.BoxGeometry(1, 1, 1),
  turretBase: new THREE.CylinderGeometry(0.42, 0.5, 1, 14),
  turretHead: new THREE.BoxGeometry(0.55, 0.42, 0.62),
  barrel: new THREE.CylinderGeometry(0.07, 0.07, 1, 8),
  wall: new THREE.BoxGeometry(1, 1, 1),
  ring: new THREE.RingGeometry(0.97, 1, 72),
  // v0.3.29 cannon: stepped base, carriage, thick barrel with a muzzle ring
  cannonBarrel: new THREE.CylinderGeometry(0.5, 0.56, 1, 16),
  cannonMuzzle: new THREE.CylinderGeometry(0.66, 0.66, 1, 16),
  cannonBore: new THREE.CircleGeometry(0.42, 16),
  hub: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  selRing: new THREE.RingGeometry(0.86, 1, 48),
  burst: new THREE.RingGeometry(0.7, 1, 40),
};
/**
 * v0.3.31: the HP and reload bars are drawn by the screen-space combat
 * overlay (src/render/combatOverlay.ts) so they stay readable at any zoom.
 * This view keeps the models, the selection ring, the hit flash and the
 * shutdown effect.
 */
const FLASH_TIME = 0.18;
const BOUNDS = new Map<string, { r: number; top: number }>();
G.barrel.rotateX(Math.PI / 2);   // points along -z (up the field) after the head turns
G.cannonBarrel.rotateX(Math.PI / 2); G.cannonMuzzle.rotateX(Math.PI / 2); G.hub.rotateZ(Math.PI / 2);
const SEL_MAT = new THREE.MeshBasicMaterial({ color: 0x6ff0ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
const DARK = new THREE.MeshStandardMaterial({ color: 0x1b2128, metalness: 0.4, roughness: 0.55 });
const BORE = new THREE.MeshBasicMaterial({ color: 0x050607 });

const teamColor = (t: TeamId) => t === TEAM.ORANGE ? 0xff8a1e : 0x76d13a;
const mat = (c: number, emissive = 0) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.5, emissive, emissiveIntensity: emissive ? 0.6 : 0 });
const MATS: Record<number, { body: THREE.Material; trim: THREE.Material; wall: THREE.Material }> = {};
for (const t of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[]) {
  const c = teamColor(t);
  MATS[t] = {
    body: mat(0x2a3a4a),
    trim: mat(c, c),
    wall: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, transparent: true, opacity: 0.72, metalness: 0.2, roughness: 0.3 })
  };
}
const GHOST = {
  ok: new THREE.MeshBasicMaterial({ color: 0x45f08a, transparent: true, opacity: 0.45, depthWrite: false }),
  bad: new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.45, depthWrite: false }),
  ringOk: new THREE.MeshBasicMaterial({ color: 0x45f08a, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
  ringBad: new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
};

/** Build one piece (real or ghost). Exported for the hit-shape test (tests/hitShapes.test.ts). */
export function build(kind: DeployKind, w: number, h: number, team: TeamId, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), t = T(), m = MATS[team];
  const pick = (real: THREE.Material) => ghost ?? real;
  if (kind === 'rapidGunTurret') {
    const pad = new THREE.Mesh(G.pad, pick(m.body)); pad.scale.set(w * t * 0.92, 4, h * t * 0.92); pad.position.y = 2;
    const base = new THREE.Mesh(G.turretBase, pick(m.trim)); base.scale.set(w * t * 0.62, 14, h * t * 0.62); base.position.y = 11;
    const head = new THREE.Group(); head.name = 'head'; head.position.y = 22;
    const hb = new THREE.Mesh(G.turretHead, pick(m.body)); hb.scale.setScalar(w * t * 0.62);
    const barrel = new THREE.Mesh(G.barrel, pick(m.trim)); barrel.scale.set(w * t * 0.55, w * t * 0.55, 18); barrel.position.set(0, 1, -12);
    // v0.3.33: where its shots leave (the barrel's tip)
    const mz = new THREE.Object3D(); mz.name = 'muzzle'; mz.position.set(0, 1, -21);
    head.add(hb, barrel, mz);
    g.add(pad, base, head);
  } else if (kind === 'cannon') {
    // after the card art: dark stepped base with team-colour corners, a team-
    // colour carriage and a thick dark barrel tipped up, with a bright muzzle ring
    const W = w * t, H = h * t;
    const b1 = new THREE.Mesh(G.pad, pick(m.body)); b1.scale.set(W * 0.94, 5, H * 0.94); b1.position.y = 2.5;
    const b2 = new THREE.Mesh(G.pad, pick(m.body)); b2.scale.set(W * 0.74, 5, H * 0.74); b2.position.y = 7.5;
    g.add(b1, b2);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const c = new THREE.Mesh(G.pad, pick(m.trim)); c.scale.set(W * 0.18, 6, H * 0.18); c.position.set(sx * W * 0.38, 3, sz * H * 0.38);
      g.add(c);
    }
    const head = new THREE.Group(); head.name = 'head'; head.position.y = 12;
    const carriage = new THREE.Mesh(G.pad, pick(m.trim)); carriage.scale.set(W * 0.5, 12, H * 0.46); carriage.position.y = 6;
    const hub = new THREE.Mesh(G.hub, pick(ghost ? m.body : DARK)); hub.scale.set(12, W * 0.56, 12); hub.position.set(0, 10, 0);
    const gun = new THREE.Group(); gun.position.set(0, 11, 0); gun.rotation.x = 0.42;   // tipped up toward the sky
    const barrel = new THREE.Mesh(G.cannonBarrel, pick(ghost ? m.body : DARK)); barrel.scale.set(13, 13, 34); barrel.position.z = -12;
    const muzzle = new THREE.Mesh(G.cannonMuzzle, pick(m.trim)); muzzle.scale.set(13, 13, 6); muzzle.position.z = -29;
    const mz = new THREE.Object3D(); mz.name = 'muzzle'; mz.position.z = -32;   // v0.3.33: shells leave here
    gun.add(barrel, muzzle, mz);
    if (!ghost) { const bore = new THREE.Mesh(G.cannonBore, BORE); bore.scale.setScalar(13); bore.position.z = -32.1; bore.rotation.y = Math.PI; gun.add(bore); }
    head.add(carriage, hub, gun);
    g.add(head);
  } else if (kind === 'reloadTable') {
    // v0.3.75 the Reload Table card (render/reloadTableModel.ts): turned the way its team uses it
    const facing = cardFacing(team, w >= h ? 0 : 1), { width, depth } = tableSize(w, h, facing);
    const table = buildReloadTable(team, width, depth, ghost); table.name = 'table'; table.rotation.y = -facing;
    g.add(table);
  } else {
    const wall = new THREE.Mesh(G.wall, pick(m.wall)); wall.scale.set(w * t * 0.96, 26, h * t * 0.96); wall.position.y = 13;
    const cap = new THREE.Mesh(G.pad, pick(m.trim)); cap.scale.set(w * t * 0.96, 3, h * t * 0.96); cap.position.y = 27.5;
    g.add(wall, cap);
  }
  return g;
}

export class EquipmentView {
  readonly group = new THREE.Group();
  // v0.3.31: HP / reload bars moved to the screen-space combat overlay (combatOverlay.ts);
  // each piece has a white hit-flash shell here instead
  /** v0.3.54: the deployed pieces themselves (for the see-through camera; they can turn) */
  solids(): THREE.Object3D[] { const out: THREE.Object3D[] = []; for (const v of this.shown.values()) { v.obj.userData.seeMoving = true; out.push(v.obj); } return out; }
  private shown = new Map<number, { obj: THREE.Group; head: THREE.Object3D | null; facing: number; flashes: THREE.Mesh[]; flashMat: THREE.MeshBasicMaterial; flash: number }>();
  /** v0.3.29: shutdown effects (a piece sinking and shrinking + a burst ring). */
  private fx: { obj: THREE.Group; ring: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; life: number }[] = [];
  private sel = new THREE.Mesh(G.selRing, SEL_MAT);
  private selUid = 0;
  private ghost: THREE.Group | null = null;
  private ghostKey = '';
  private ring = new THREE.Mesh(G.ring, GHOST.ringOk);

  constructor() {
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 11;
    this.ring.visible = false;
    this.group.add(this.ring);
    this.sel.rotation.x = -Math.PI / 2; this.sel.renderOrder = 11; this.sel.visible = false;
    this.group.add(this.sel);
  }

  /** v0.3.33: a piece's muzzle in the world (room units, height as y), or null. */
  muzzleOf(uid: number, out: THREE.Vector3): THREE.Vector3 | null {
    const s = this.shown.get(uid), mz = s?.obj.getObjectByName('muzzle');
    if (!mz) return null;
    s!.obj.updateMatrixWorld();
    return mz.getWorldPosition(out);
  }

  /** v0.3.46: the old cyan selection ring is replaced by the dashed white floor ring (indicatorRings). */
  showSelRing = false;

  /**
   * v0.3.46: a piece's whole model extent — horizontal radius with the head /
   * barrel turned ANY way, and the top height — for placing its HP bar so it
   * never covers its own model. Measured once per kind and size.
   */
  boundsOf(kind: DeployKind, w: number, h: number): { r: number; top: number } {
    const key = `${kind}:${w}x${h}`;
    let b = BOUNDS.get(key);
    if (!b) {
      const g = build(kind, w, h, TEAM.ORANGE);
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g);
      let r = 0;
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) r = Math.max(r, Math.hypot(x, z));
      b = { r, top: box.max.y };
      BOUNDS.set(key, b);
      release(g);   // (v0.3.104 only measured: its own materials let go)
    }
    return b;
  }

  /** v0.3.75: a piece's drawn model (the reload tables' view animates the card tables' tanks) */
  objectOf(uid: number): THREE.Object3D | null { return this.shown.get(uid)?.obj ?? null; }
  /** v0.3.29: highlight the piece whose panel is open (0 = none). */
  setSelected(uid: number): void { this.selUid = uid; }

  /** v0.3.29: react to equipment events (hit flash, shutdown effect). Drains the list. */
  events(list: EquipEvent[]): void {
    for (const ev of list) {
      const s = this.shown.get(ev.e.uid);
      if (ev.type === 'hit' && s) s.flash = FLASH_TIME;
      else if (ev.type === 'down' && s) {
        // the piece itself becomes the effect: it sinks, shrinks and is gone
        // (v0.3.31: destroyed = a bright orange burst; retired = a soft blue one)
        s.flashMat.dispose();
        this.shown.delete(ev.e.uid);
        const mat = new THREE.MeshBasicMaterial({ color: ev.e.gone?.reason === 'retired' ? 0x9fdcff : 0xff8a2a, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
        const ring = new THREE.Mesh(G.burst, mat);
        ring.rotation.x = -Math.PI / 2; ring.position.set(ev.e.x, 2, ev.e.y); ring.renderOrder = 12;
        ring.scale.setScalar(Math.max(ev.e.w, ev.e.h) * T() * 0.5);
        this.group.add(ring);
        this.fx.push({ obj: s.obj, ring, mat, t: 0, life: CONFIG.equipment.shutdownFx });
      }
    }
    list.length = 0;
  }

  /**
   * v0.3.43 dev: draw what shots and bodies actually hit — each unit's floor
   * tiles (cyan) and its turning head / barrel shapes (yellow), on the ground.
   */
  showOutlines = false;
  private outline: THREE.LineSegments | null = null;
  private drawOutlines(list: readonly Equip[]): void {
    if (!this.showOutlines) { if (this.outline) this.outline.visible = false; return; }
    if (!this.outline) {
      const geo = new THREE.BufferGeometry();
      this.outline = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
      this.outline.renderOrder = 30; this.outline.frustumCulled = false;
      this.group.add(this.outline);
    }
    const pos: number[] = [], col: number[] = [], y = 1.5;
    const loop = (pts: { x: number; y: number }[], r: number, gg: number, b: number) => {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], c = pts[(i + 1) % pts.length];
        pos.push(a.x, y, a.y, c.x, y, c.y); col.push(r, gg, b, r, gg, b);
      }
    };
    for (const e of list) {
      // (v0.3.72: what shots really hit: the model's base outline cyan, its turning head / barrel yellow)
      loop(baseOutline(e), 0.2, 0.9, 1);
      for (const pts of headOutline(e)) loop(pts, 1, 0.85, 0.1);
    }
    this.outline.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.outline.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.outline.visible = true;
  }

  /** Mirror the match's equipment list (adds / removes / turns turret heads). */
  sync(list: readonly Equip[], dt: number, _camQ?: THREE.Quaternion): void {
    const alive = new Set<number>();
    for (const e of list) {
      alive.add(e.uid);
      let s = this.shown.get(e.uid);
      if (!s) {
        const obj = build(e.kind, e.w, e.h, e.team);
        obj.position.set(e.x, 0, e.y);
        // v0.3.31 hit flash, v0.3.72 ON THE MODEL'S OWN SURFACE (Joshua: "exact the same size and shape"): a white
        //   glowing copy of every part of the piece (its own shape, laid over it, turning with its head), shown for a
        //   moment per hit — it had been a box 8 % wider than the piece's floor tiles, a big glowing cube round a turret
        const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        const flashes: THREE.Mesh[] = [];
        const parts: THREE.Mesh[] = [];
        obj.traverse(o => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
        for (const part of parts) {
          const f = new THREE.Mesh(part.geometry, flashMat);
          f.name = 'hitFlash'; f.renderOrder = 15; f.visible = false;
          part.add(f);   // (a child with no offset of its own: exactly where the part is, its exact shape)
          flashes.push(f);
        }
        this.group.add(obj);
        s = { obj, head: obj.getObjectByName('head') ?? null, facing: e.facing, flashes, flashMat, flash: 0 };
        this.shown.set(e.uid, s);
      }
      if (s.head) {
        let d = e.facing - s.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
        s.facing += d * (1 - Math.exp(-12 * dt));
        s.head.rotation.y = -s.facing;
      }
      // hit: a white flash and a quick squash (Settings → Combat feedback → hit flashes)
      if (s.flash > 0 && visual.flashes) {
        s.flash -= dt;
        const f = Math.max(0, s.flash / FLASH_TIME);
        const k = 1 + f * 0.1; s.obj.scale.set(k, 2 - k, k);
        s.flashMat.opacity = 0.75 * f;
        if (!s.flashes[0]?.visible) for (const m of s.flashes) m.visible = true;
      } else {
        if (s.flash > 0) s.flash = 0;
        if (s.obj.scale.x !== 1) s.obj.scale.set(1, 1, 1);
        if (s.flashes[0]?.visible) for (const m of s.flashes) m.visible = false;
      }
      if (e.uid === this.selUid && this.showSelRing) {
        this.sel.visible = true;
        this.sel.position.set(e.x, 1.2, e.y);
        this.sel.scale.setScalar((Math.max(e.w, e.h) / 2 + 0.9) * T());
      }
    }
    if (!this.selUid || !alive.has(this.selUid)) this.sel.visible = false;
    this.drawOutlines(list);
    for (const [uid, s] of this.shown) if (!alive.has(uid)) { this.group.remove(s.obj); s.flashMat.dispose(); release(s.obj); this.shown.delete(uid); }
    // shutdown effects
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.obj.position.y = -18 * k * k;
      f.obj.scale.setScalar(Math.max(0.01, 1 - 0.7 * k));
      f.ring.scale.setScalar(f.ring.scale.x * (1 + dt * 2.2));
      f.mat.opacity = 0.9 * (1 - k);
      if (k >= 1) { this.group.remove(f.obj, f.ring); f.mat.dispose(); release(f.obj); this.fx.splice(i, 1); }
    }
  }

  /** Placement preview (null = hide). Range ring only for things that shoot. */
  setGhost(p: { kind: DeployKind; col: number; row: number; w: number; h: number; team: TeamId; valid: boolean; range: number } | null): void {
    if (!p) { if (this.ghost) this.ghost.visible = false; this.ring.visible = false; return; }
    const key = `${p.kind}|${p.w}x${p.h}|${p.valid}`;
    if (key !== this.ghostKey) {
      if (this.ghost) this.group.remove(this.ghost);
      this.ghost = build(p.kind, p.w, p.h, p.team, p.valid ? GHOST.ok : GHOST.bad);
      this.ghost.renderOrder = 12;
      // footprint outline on the ground
      const foot = new THREE.Mesh(G.pad, p.valid ? GHOST.ok : GHOST.bad);
      foot.scale.set(p.w * T(), 1, p.h * T()); foot.position.y = 0.6;
      this.ghost.add(foot);
      this.group.add(this.ghost);
      this.ghostKey = key;
    }
    const g = CONFIG.grid;
    const x = g.originX + (p.col + p.w / 2) * g.tile, y = g.originY + (p.row + p.h / 2) * g.tile;
    this.ghost!.visible = true;
    this.ghost!.position.set(x, 0, y);
    this.ring.visible = p.range > 0;
    if (p.range > 0) {
      this.ring.material = p.valid ? GHOST.ringOk : GHOST.ringBad;
      this.ring.position.set(x, 1.5, y);
      this.ring.scale.setScalar(p.range * g.tile);
    }
  }

  clear(): void {
    for (const s of this.shown.values()) { this.group.remove(s.obj); s.flashMat.dispose(); release(s.obj); }
    this.shown.clear();
    for (const f of this.fx) { this.group.remove(f.obj, f.ring); f.mat.dispose(); release(f.obj); }
    this.fx.length = 0;
    this.selUid = 0; this.sel.visible = false;
    this.setGhost(null);
  }
}
