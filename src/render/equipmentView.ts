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
  hpBack: new THREE.PlaneGeometry(1, 1),
  // bar fill grows from its left edge
  barFill: new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0),
};
/**
 * v0.3.29 equipment indicators (equipment CAN take damage, characters can't):
 *   every piece: an overhead HP bar (green → yellow at half → red at a quarter)
 *   attackers (turret, cannon): a thin amber reload bar under it while reloading
 * Small, fixed world size: they shrink with the battlefield when zoomed out.
 */
const BAR_W = 26, BAR_H = 3.2, BAR_Y = 40;
const BAR = {
  back: new THREE.MeshBasicMaterial({ color: 0x101c23, depthTest: false, transparent: true, opacity: 0.85 }),
  hpHigh: new THREE.MeshBasicMaterial({ color: 0x7be25a, depthTest: false }),
  hpMid: new THREE.MeshBasicMaterial({ color: 0xffd84a, depthTest: false }),
  hpLow: new THREE.MeshBasicMaterial({ color: 0xff5a4a, depthTest: false }),
  reload: new THREE.MeshBasicMaterial({ color: 0xffb94a, depthTest: false }),
};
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

/** Build one piece (real or ghost). */
function build(kind: DeployKind, w: number, h: number, team: TeamId, ghost?: THREE.Material): THREE.Group {
  const g = new THREE.Group(), t = T(), m = MATS[team];
  const pick = (real: THREE.Material) => ghost ?? real;
  if (kind === 'rapidGunTurret') {
    const pad = new THREE.Mesh(G.pad, pick(m.body)); pad.scale.set(w * t * 0.92, 4, h * t * 0.92); pad.position.y = 2;
    const base = new THREE.Mesh(G.turretBase, pick(m.trim)); base.scale.set(w * t * 0.62, 14, h * t * 0.62); base.position.y = 11;
    const head = new THREE.Group(); head.name = 'head'; head.position.y = 22;
    const hb = new THREE.Mesh(G.turretHead, pick(m.body)); hb.scale.setScalar(w * t * 0.62);
    const barrel = new THREE.Mesh(G.barrel, pick(m.trim)); barrel.scale.set(w * t * 0.55, w * t * 0.55, 18); barrel.position.set(0, 1, -12);
    head.add(hb, barrel);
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
    gun.add(barrel, muzzle);
    if (!ghost) { const bore = new THREE.Mesh(G.cannonBore, BORE); bore.scale.setScalar(13); bore.position.z = -32.1; bore.rotation.y = Math.PI; gun.add(bore); }
    head.add(carriage, hub, gun);
    g.add(head);
  } else {
    const wall = new THREE.Mesh(G.wall, pick(m.wall)); wall.scale.set(w * t * 0.96, 26, h * t * 0.96); wall.position.y = 13;
    const cap = new THREE.Mesh(G.pad, pick(m.trim)); cap.scale.set(w * t * 0.96, 3, h * t * 0.96); cap.position.y = 27.5;
    g.add(wall, cap);
  }
  return g;
}

export class EquipmentView {
  readonly group = new THREE.Group();
  private shown = new Map<number, { obj: THREE.Group; head: THREE.Object3D | null; facing: number; bar: THREE.Group; hp: THREE.Mesh; rl: THREE.Mesh | null; rlBack: THREE.Mesh | null; flash: number }>();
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

  /** v0.3.29: highlight the piece whose panel is open (0 = none). */
  setSelected(uid: number): void { this.selUid = uid; }

  /** v0.3.29: react to equipment events (hit flash, shutdown effect). Drains the list. */
  events(list: EquipEvent[]): void {
    for (const ev of list) {
      const s = this.shown.get(ev.e.uid);
      if (ev.type === 'hit' && s) s.flash = 0.12;
      else if (ev.type === 'down' && s) {
        // the piece itself becomes the effect: it sinks, shrinks and is gone
        this.group.remove(s.bar);
        this.shown.delete(ev.e.uid);
        const mat = new THREE.MeshBasicMaterial({ color: ev.e.gone?.reason === 'retired' ? 0x9fdcff : 0xffd27a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
        const ring = new THREE.Mesh(G.burst, mat);
        ring.rotation.x = -Math.PI / 2; ring.position.set(ev.e.x, 2, ev.e.y); ring.renderOrder = 12;
        ring.scale.setScalar(Math.max(ev.e.w, ev.e.h) * T() * 0.5);
        this.group.add(ring);
        this.fx.push({ obj: s.obj, ring, mat, t: 0, life: CONFIG.equipment.shutdownFx });
      }
    }
    list.length = 0;
  }

  /** Mirror the match's equipment list (adds / removes / turns turret heads). */
  sync(list: readonly Equip[], dt: number, camQ?: THREE.Quaternion): void {
    const alive = new Set<number>();
    for (const e of list) {
      alive.add(e.uid);
      let s = this.shown.get(e.uid);
      if (!s) {
        const obj = build(e.kind, e.w, e.h, e.team);
        obj.position.set(e.x, 0, e.y);
        // overhead indicators (billboarded below)
        const bar = new THREE.Group();
        const back = new THREE.Mesh(G.hpBack, BAR.back); back.scale.set(BAR_W + 1.5, BAR_H + 1.5, 1);
        const hp = new THREE.Mesh(G.barFill, BAR.hpHigh); hp.scale.set(BAR_W, BAR_H, 1); hp.position.set(-BAR_W / 2, 0, 0.1);
        back.renderOrder = 20; hp.renderOrder = 21;
        bar.add(back, hp);
        let rl: THREE.Mesh | null = null, rlBack: THREE.Mesh | null = null;
        if (e.weapon) {
          rlBack = new THREE.Mesh(G.hpBack, BAR.back); rlBack.scale.set(BAR_W + 1.5, 2.2, 1); rlBack.position.y = -BAR_H - 1;
          rl = new THREE.Mesh(G.barFill, BAR.reload); rl.scale.set(BAR_W, 1.4, 1); rl.position.set(-BAR_W / 2, -BAR_H - 1, 0.1);
          rlBack.renderOrder = 20; rl.renderOrder = 21;
          bar.add(rlBack, rl);
        }
        bar.position.set(e.x, BAR_Y + (e.kind === 'shieldWall' ? -6 : e.kind === 'cannon' ? 6 : 0), e.y);
        this.group.add(obj, bar);
        s = { obj, head: obj.getObjectByName('head') ?? null, facing: e.facing, bar, hp, rl, rlBack, flash: 0 };
        this.shown.set(e.uid, s);
      }
      // HP bar
      const f = Math.max(0, Math.min(1, e.hp / (e.maxHp || 1)));
      s.hp.scale.x = Math.max(0.001, BAR_W * f);
      s.hp.material = f <= 0.25 ? BAR.hpLow : f <= 0.5 ? BAR.hpMid : BAR.hpHigh;
      if (camQ) s.bar.quaternion.copy(camQ);
      // reload indicator: only while the magazine reloads
      if (s.rl && s.rlBack && e.weapon) {
        const on = e.weapon.reloading;
        s.rl.visible = s.rlBack.visible = on;
        if (on) s.rl.scale.x = Math.max(0.001, BAR_W * e.weapon.reloadProgress);
      }
      if (s.head) {
        let d = e.facing - s.facing; d = Math.atan2(Math.sin(d), Math.cos(d));
        s.facing += d * (1 - Math.exp(-12 * dt));
        s.head.rotation.y = -s.facing;
      }
      // hit: a quick squash so you can see it took damage
      if (s.flash > 0) { s.flash -= dt; const k = 1 + Math.max(0, s.flash) * 0.6; s.obj.scale.set(k, 2 - k, k); }
      else if (s.obj.scale.x !== 1) s.obj.scale.set(1, 1, 1);
      if (e.uid === this.selUid) {
        this.sel.visible = true;
        this.sel.position.set(e.x, 1.2, e.y);
        this.sel.scale.setScalar((Math.max(e.w, e.h) / 2 + 0.9) * T());
      }
    }
    if (!this.selUid || !alive.has(this.selUid)) this.sel.visible = false;
    for (const [uid, s] of this.shown) if (!alive.has(uid)) { this.group.remove(s.obj, s.bar); this.shown.delete(uid); }
    // shutdown effects
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]; f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.obj.position.y = -18 * k * k;
      f.obj.scale.setScalar(Math.max(0.01, 1 - 0.7 * k));
      f.ring.scale.setScalar(f.ring.scale.x * (1 + dt * 2.2));
      f.mat.opacity = 0.9 * (1 - k);
      if (k >= 1) { this.group.remove(f.obj, f.ring); f.mat.dispose(); this.fx.splice(i, 1); }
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
    for (const s of this.shown.values()) this.group.remove(s.obj, s.bar);
    this.shown.clear();
    for (const f of this.fx) { this.group.remove(f.obj, f.ring); f.mat.dispose(); }
    this.fx.length = 0;
    this.selUid = 0; this.sel.visible = false;
    this.setGhost(null);
  }
}
