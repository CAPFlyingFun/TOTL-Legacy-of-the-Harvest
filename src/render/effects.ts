/* =====================================================================
   CombatEffects — aim line, landing reticle, projectiles, impacts and
   the reload ring under the commander. Read-only view of the match.

   Draw calls: aim dots 1 + reticle 2 + projectiles 1 + reload ring 1
   + one per impact still fading (pooled, max 16).
   ===================================================================== */
import * as THREE from 'three';
import { decal as zDecal } from './construct';
import { CONFIG } from '../sim/config';
import type { Projectile } from '../sim/combat';
import { TEAM_COLORS } from './models';

const MAX_DOTS = 120, DOT_GAP = 16, MAX_SHOTS = 160, MAX_IMPACTS = 24, IMPACT_TIME = 0.55;
/** v0.3.132 the Paint Launcher's 8 x 8 bursts: pooled, each a flash of the square it paints (seconds) */
const MAX_BURSTS = 6, BURST_TIME = 0.9;
/** v0.3.132 a Scatter pellet drawn this much of a ball, a Launcher shell this much bigger */
const PELLET_SCALE = 0.62, AREA_SHELL_SCALE = 1.25;
/** v0.3.33 paintball look: radius in room units (36.5 units = 1 m, so about 4.5 cm — a real one is 1.7 cm, a bit bigger to be seen). */
const BALL_R = 1.6, SHELL_R = 4.6;
/** Over this distance a ball's drawn path eases from the muzzle onto the simulated line (room units). */
const MUZZLE_BLEND = 60;

/**
 * v0.3.33: where a shot starts on screen and where it will come down. Filled
 * by the battlefield the first time a projectile is drawn (the muzzle of the
 * weapon / turret / cannon that fired it, and the end of its path).
 */
export interface ShotLook { ox: number; oy: number; oh: number; sx: number; sy: number; end: number }

export class CombatEffects {
  readonly group = new THREE.Group();
  private dots: THREE.InstancedMesh;
  private reticle: THREE.Mesh;
  private splashBox: THREE.LineSegments;
  private shots: THREE.InstancedMesh;
  private impacts: { mesh: THREE.Mesh; age: number; size: number }[] = [];
  private shells: THREE.InstancedMesh;
  /** v0.3.132 the Launcher's bursts: a filled square and its bright edge, fading */
  private bursts: { fill: THREE.Mesh; edge: THREE.LineSegments; age: number }[] = [];
  /** v0.3.33: each projectile's drawn start (muzzle) and end, made the first time it is drawn. */
  private looks = new WeakMap<Projectile, ShotLook>();
  private reloadRing: THREE.Mesh;
  private reloadMat: THREE.ShaderMaterial;
  private tmp = new THREE.Object3D();
  /** Grows aim marks / shots when zoomed out so they stay readable on a phone. */
  private k = 1;
  setScreenScale(cssPxPerUnit: number): void { this.k = Math.min(3, Math.max(1, 1.1 / Math.max(0.05, cssPxPerUnit))); }

  constructor() {
    // (v0.3.91 construct.ts decals: a depth bias, so floor markings never flicker against the floor)
    const decal = (color: number, opacity = 1, level = 2) =>
      zDecal(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), level);

    // Dotted aim line: one instanced mesh of flat dots.
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(2.6, 10).rotateX(-Math.PI / 2), decal(0xffffff, 0.85), MAX_DOTS);
    this.dots.count = 0; this.dots.renderOrder = 6; this.dots.frustumCulled = false;

    // Landing reticle + the 3 x 3 splash area it will paint.
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(9, 12, 32).rotateX(-Math.PI / 2), decal(0xffffff, 0.95));
    const t = CONFIG.grid.tile * 1.5;
    const box = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-t, 0, -t), new THREE.Vector3(t, 0, -t), new THREE.Vector3(t, 0, -t), new THREE.Vector3(t, 0, t),
      new THREE.Vector3(t, 0, t), new THREE.Vector3(-t, 0, t), new THREE.Vector3(-t, 0, t), new THREE.Vector3(-t, 0, -t)
    ]);
    this.splashBox = new THREE.LineSegments(box, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    this.reticle.renderOrder = this.splashBox.renderOrder = 7;
    this.reticle.visible = this.splashBox.visible = false;

    // v0.3.33 projectiles: small round paintballs (one instanced mesh) and,
    // apart from them, darker bigger cannon shells (a second one)
    this.shots = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAX_SHOTS);
    this.shots.count = 0; this.shots.frustumCulled = false;
    this.shots.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHOTS * 3), 3);
    this.shells = new THREE.InstancedMesh(new THREE.SphereGeometry(SHELL_R, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.35, emissive: 0x111111 }), 16);
    this.shells.count = 0; this.shells.frustumCulled = false;
    this.shells.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(16 * 3), 3);

    // v0.3.33 impacts: a paint splat that spreads and fades (one shared splat picture), pooled.
    const splatGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const splatTex = splatTexture();
    for (let i = 0; i < MAX_IMPACTS; i++) {
      const mesh = new THREE.Mesh(splatGeo, zDecal(new THREE.MeshBasicMaterial({ color: 0xffffff, map: splatTex, transparent: true, opacity: 0, depthWrite: false }), 1));
      mesh.visible = false; mesh.renderOrder = 8;
      this.impacts.push({ mesh, age: IMPACT_TIME, size: 1 });
      this.group.add(mesh);
    }

    // v0.3.132 the Launcher's bursts: a unit square (scaled to the burst's n tiles), filled and edged
    const sq = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const edgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 0, -0.5), new THREE.Vector3(0.5, 0, -0.5), new THREE.Vector3(0.5, 0, 0.5),
      new THREE.Vector3(0.5, 0, 0.5), new THREE.Vector3(-0.5, 0, 0.5), new THREE.Vector3(-0.5, 0, 0.5), new THREE.Vector3(-0.5, 0, -0.5)
    ]);
    for (let i = 0; i < MAX_BURSTS; i++) {
      const fill = new THREE.Mesh(sq, zDecal(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), 1));
      const edge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      fill.visible = edge.visible = false; fill.renderOrder = 8; edge.renderOrder = 9;
      this.bursts.push({ fill, edge, age: BURST_TIME });
      this.group.add(fill, edge);
    }

    // Ammo ring around the commander (v0.3.15): the coloured arc = rounds left
    // (cyan → yellow → red), or amber filling up while the magazine reloads.
    // Progress is a uniform, so there are no geometry rebuilds.
    this.reloadMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { progress: { value: 1 }, color: { value: new THREE.Color(0xffb94a) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float progress; uniform vec3 color; varying vec2 vUv;
        void main(){
          vec2 p = vUv - 0.5; float r = length(p) * 2.0;
          if (r < 0.84 || r > 1.0) discard;
          float a = fract(atan(p.x, p.y) / 6.28318530718 + 1.0);
          float on = a <= progress ? 1.0 : 0.0;
          float edge = smoothstep(0.84, 0.87, r) * (1.0 - smoothstep(0.97, 1.0, r));
          gl_FragColor = vec4(mix(vec3(0.06,0.1,0.14), color, on), mix(0.45, 0.95, on) * edge);
        }`
    });
    this.reloadRing = new THREE.Mesh(new THREE.PlaneGeometry(70, 70).rotateX(-Math.PI / 2), this.reloadMat);
    this.reloadRing.renderOrder = 5;

    this.group.add(this.dots, this.reticle, this.splashBox, this.shots, this.shells, this.reloadRing);
  }

  /** Show the aim line from the commander to where the shot would stop, or hide it. */
  setAim(from: { x: number; y: number } | null, to: { x: number; y: number } | null, team: number, ready: boolean, area = 0): void {
    if (!from || !to) { this.dots.count = 0; this.reticle.visible = this.splashBox.visible = false; return; }
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy);
    const gap = DOT_GAP * this.k;
    const n = Math.min(MAX_DOTS, Math.floor(len / gap));
    this.tmp.rotation.set(0, 0, 0);
    this.tmp.scale.setScalar(this.k);
    for (let i = 1; i <= n; i++) {
      const k = (i * gap) / len;
      this.tmp.position.set(from.x + dx * k, 2.5, from.y + dy * k);
      this.tmp.updateMatrix();
      this.dots.setMatrixAt(i - 1, this.tmp.matrix);
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
    const col = ready ? TEAM_COLORS[team].glow : 0xb8c6d2;
    (this.dots.material as THREE.MeshBasicMaterial).color.setHex(col);
    (this.reticle.material as THREE.MeshBasicMaterial).color.setHex(col);
    (this.splashBox.material as THREE.LineBasicMaterial).color.setHex(col);
    this.reticle.position.set(to.x, 3, to.y);
    this.reticle.scale.setScalar(this.k);
    this.splashBox.position.set(to.x, 3, to.y);
    this.splashBox.scale.setScalar(1);
    // (v0.3.132 a Launcher: its n x n square ahead of where it bursts, along the way it mostly goes -- combat.ts paintArea)
    if (area > 0) {
      const t = CONFIG.grid.tile, ahead = (area / 2 - 0.5) * t, alongX = Math.abs(dx) >= Math.abs(dy);
      this.splashBox.scale.set(area / 3, 1, area / 3);
      this.splashBox.position.set(to.x + (alongX ? Math.sign(dx) * ahead : 0), 3, to.y + (alongX ? 0 : Math.sign(dy) * ahead));
    }
    this.reticle.visible = this.splashBox.visible = true;
  }

  /**
   * v0.3.33 — draw the shots. VISUAL ONLY: the simulation's line, speed and
   * hits are untouched. Each ball leaves its weapon's muzzle (given by `look`
   * the first time it is seen), eases onto the simulated line within
   * MUZZLE_BLEND and comes down to the ground where it will stop. Cannon
   * shells arc high and land on their aim point.
   */
  syncProjectiles(list: readonly Projectile[], look?: (p: Projectile) => ShotLook | null): void {
    const c = this.color;
    let n = 0, ns = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.alive) continue;
      let L = this.looks.get(p);
      if (!L) {
        L = (look && look(p)) || { ox: p.x - p.dx * p.traveled, oy: p.y - p.dy * p.traveled, oh: 30, sx: p.x - p.dx * p.traveled, sy: p.y - p.dy * p.traveled, end: p.maxRange };
        this.looks.set(p, L);
      }
      const t = p.traveled, end = Math.max(1, L.end), f = Math.min(1, t / end);
      const b = Math.min(1, t / MUZZLE_BLEND), e = 1 - (1 - b) * (1 - b);       // ease onto the line
      const x = p.x + (L.ox - L.sx) * (1 - e), y = p.y + (L.oy - L.sy) * (1 - e);
      if (p.area && !p.lob) {
        // (v0.3.132 a Launcher shell: the bigger shell, on the ball's own low line)
        if (ns >= 16) continue;
        const h = Math.max(SHELL_R, L.oh * (1 - f * f));
        this.tmp.position.set(x, h, y);
        this.tmp.rotation.set(0, 0, 0);
        this.tmp.scale.setScalar(Math.min(this.k, 1.6) * AREA_SHELL_SCALE);
        this.tmp.updateMatrix();
        this.shells.setMatrixAt(ns, this.tmp.matrix);
        this.shells.setColorAt(ns++, c.setHex(TEAM_COLORS[p.team].glow).multiplyScalar(0.7));
      } else if (p.lob && !p.high) {   // (v0.3.92: a tower shot is a ball coming down its line, below)
        if (ns >= 16) continue;
        const h = L.oh * (1 - f) + Math.min(140, end * 0.35) * 4 * f * (1 - f) + SHELL_R * f;
        this.tmp.position.set(x, h, y);
        this.tmp.rotation.set(0, 0, 0);
        this.tmp.scale.setScalar(Math.min(this.k, 1.6));
        this.tmp.updateMatrix();
        this.shells.setMatrixAt(ns, this.tmp.matrix);
        this.shells.setColorAt(ns++, c.setHex(TEAM_COLORS[p.team].glow).multiplyScalar(0.45));
      } else {
        if (n >= MAX_SHOTS) continue;
        // a gentle drop from the muzzle to the ground where the ball stops
        const h = p.high ? Math.max(BALL_R, L.oh * (1 - f)) : Math.max(BALL_R, L.oh * (1 - f * f));
        this.tmp.position.set(x, h, y);
        this.tmp.rotation.set(0, 0, 0);
        this.tmp.scale.setScalar(this.k * (p.pellet ? PELLET_SCALE : 1));   // (v0.3.132 a Scatter pellet: smaller)
        this.tmp.updateMatrix();
        this.shots.setMatrixAt(n, this.tmp.matrix);
        this.shots.setColorAt(n++, c.setHex(TEAM_COLORS[p.team].glow).multiplyScalar(1.15));
      }
    }
    this.shots.count = n; this.shells.count = ns;
    this.shots.instanceMatrix.needsUpdate = true; this.shells.instanceMatrix.needsUpdate = true;
    if (this.shots.instanceColor) this.shots.instanceColor.needsUpdate = true;
    if (this.shells.instanceColor) this.shells.instanceColor.needsUpdate = true;
  }
  private color = new THREE.Color();

  /** A paint splat where a shot stopped (bigger for a splash shot such as a cannon shell). */
  impact(x: number, y: number, team: number, splash = 0): void {
    const slot = this.impacts.reduce((a, b) => (b.age > a.age ? b : a));
    slot.age = 0;
    slot.size = splash > 0 ? (splash + 0.5) * CONFIG.grid.tile : 6;
    slot.mesh.position.set(x, 1.2, y);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    (slot.mesh.material as THREE.MeshBasicMaterial).color.setHex(TEAM_COLORS[team].glow);
    slot.mesh.visible = true;
  }

  /**
   * v0.3.132 A LAUNCHER BURST: its n × n square (first col and row) flashes in the team's colour and fades, its edge
   * bright, popping out from a little smaller -- the area it painted, at a glance.
   */
  burst(area: { col: number; row: number; n: number }, team: number): void {
    const b = this.bursts.reduce((a, c) => (c.age > a.age ? c : a));
    // (clipped to the room, as its paint is)
    const g = CONFIG.grid, c0 = Math.max(0, area.col), c1 = Math.min(g.cols, area.col + area.n), r0 = Math.max(0, area.row), r1 = Math.min(g.rows, area.row + area.n);
    if (c1 <= c0 || r1 <= r0) return;
    const w = (c1 - c0) * g.tile, d = (r1 - r0) * g.tile;
    const x = g.originX + ((c0 + c1) / 2) * g.tile, z = g.originY + ((r0 + r1) / 2) * g.tile;
    b.age = 0;
    b.fill.position.set(x, 1.4, z); b.edge.position.set(x, 2.2, z);
    b.fill.scale.set(w, 1, d); b.edge.scale.set(w, 1, d);
    (b.fill.material as THREE.MeshBasicMaterial).color.setHex(TEAM_COLORS[team].glow);
    (b.edge.material as THREE.LineBasicMaterial).color.setHex(0xffffff);
    b.fill.visible = b.edge.visible = true;
  }

  /** v0.3.22: ammo rings for the other commanders (the Lettuce bot), same look. */
  private extraRings: THREE.Mesh[] = [];
  setExtraAmmoRings(items: { x: number; y: number; progress: number; color: number; h?: number }[]): void {
    while (this.extraRings.length < items.length) {
      const mat = this.reloadMat.clone();
      mat.uniforms = { progress: { value: 1 }, color: { value: new THREE.Color(0x8ee9ff) } };
      const mesh = new THREE.Mesh(this.reloadRing.geometry, mat);
      mesh.renderOrder = 5;
      this.extraRings.push(mesh);
      this.group.add(mesh);
    }
    this.extraRings.forEach((mesh, k) => {
      const it = items[k];
      mesh.visible = !!it;
      if (!it) return;
      const mat = mesh.material as THREE.ShaderMaterial;
      mesh.position.set(it.x, 1.5 + (it.h ?? 0), it.y);
      mat.uniforms.progress.value = Math.max(0, Math.min(1, it.progress));
      mat.uniforms.color.value.setHex(it.color);
    });
  }

  /** Ammo ring around the commander: arc 0..1 in the given colour (always shown during a match). */
  setAmmoRing(x: number, y: number, progress: number, color: number, show: boolean, h = 0): void {
    this.reloadRing.visible = show;
    if (!show) return;
    this.reloadRing.position.set(x, 1.5 + h, y);   // h: v0.3.44, standing on a base floor
    this.reloadMat.uniforms.progress.value = Math.max(0, Math.min(1, progress));
    this.reloadMat.uniforms.color.value.setHex(color);
  }

  /** Fade impacts. Returns true while something is animating. */
  update(dt: number): boolean {
    let busy = false;
    for (const b of this.bursts) {
      if (b.age >= BURST_TIME) continue;
      b.age += dt;
      const k = Math.min(1, b.age / BURST_TIME), pop = 0.82 + 0.18 * Math.min(1, k * 5);
      b.edge.scale.set(b.fill.scale.x * pop, 1, b.fill.scale.z * pop);
      (b.fill.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55;
      (b.edge.material as THREE.LineBasicMaterial).opacity = (1 - k) * (1 - k) * 0.95;
      b.fill.visible = b.edge.visible = k < 1;
      busy = true;
    }
    for (const s of this.impacts) {
      if (s.age >= IMPACT_TIME) continue;
      s.age += dt;
      const k = Math.min(1, s.age / IMPACT_TIME);
      // splat: pops out fast, then just fades (subtle, so the tile colour change stays the main signal)
      s.mesh.scale.setScalar(s.size * (0.55 + 0.45 * Math.min(1, k * 4)) * Math.min(this.k, 1.6));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (1 - k) * 0.85;
      s.mesh.visible = k < 1;
      busy = true;
    }
    return busy;
  }

  clear(): void {
    for (const r of this.extraRings) r.visible = false;
    this.dots.count = 0; this.shots.count = 0; this.shells.count = 0;
    this.reticle.visible = this.splashBox.visible = false;
    for (const s of this.impacts) { s.age = IMPACT_TIME; s.mesh.visible = false; }
    for (const b of this.bursts) { b.age = BURST_TIME; b.fill.visible = b.edge.visible = false; }
  }
}

/** v0.3.33: one soft-edged paint splat (white; tinted per team by the material). */
function splatTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(32, 32, 15, 0, Math.PI * 2); g.fill();
  // a few droplets round it
  const drops: [number, number, number][] = [[52, 30, 5], [14, 40, 4], [40, 52, 4], [22, 14, 3.5], [48, 12, 3], [8, 22, 2.5], [56, 48, 2.5]];
  for (const [x, y, r] of drops) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
