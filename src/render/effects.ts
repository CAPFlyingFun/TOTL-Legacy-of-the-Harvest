/* =====================================================================
   CombatEffects — aim line, landing reticle, projectiles, impacts and
   the reload ring under the commander. Read-only view of the match.

   Draw calls: aim dots 1 + reticle 2 + projectiles 1 + reload ring 1
   + one per impact still fading (pooled, max 16).
   ===================================================================== */
import * as THREE from 'three';
import { CONFIG } from '../sim/config';
import type { Projectile } from '../sim/combat';
import { TEAM_COLORS } from './models';

const MAX_DOTS = 120, DOT_GAP = 16, MAX_SHOTS = 64, MAX_IMPACTS = 16, IMPACT_TIME = 0.45;

export class CombatEffects {
  readonly group = new THREE.Group();
  private dots: THREE.InstancedMesh;
  private reticle: THREE.Mesh;
  private splashBox: THREE.LineSegments;
  private shots: THREE.InstancedMesh;
  private impacts: { mesh: THREE.Mesh; age: number }[] = [];
  private reloadRing: THREE.Mesh;
  private reloadMat: THREE.ShaderMaterial;
  private tmp = new THREE.Object3D();
  /** Grows aim marks / shots when zoomed out so they stay readable on a phone. */
  private k = 1;
  setScreenScale(cssPxPerUnit: number): void { this.k = Math.min(3, Math.max(1, 1.1 / Math.max(0.05, cssPxPerUnit))); }

  constructor() {
    const decal = (color: number, opacity = 1) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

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

    // Projectiles: glowing streaks, long along +Z before rotation.
    const streak = new THREE.CapsuleGeometry(3, 26, 2, 6).rotateX(Math.PI / 2);
    this.shots = new THREE.InstancedMesh(streak, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAX_SHOTS);
    this.shots.count = 0; this.shots.frustumCulled = false;
    this.shots.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHOTS * 3), 3);

    // Impact rings, pooled.
    const ringGeo = new THREE.RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_IMPACTS; i++) {
      const mesh = new THREE.Mesh(ringGeo, decal(0xffffff, 0));
      mesh.visible = false; mesh.renderOrder = 8;
      this.impacts.push({ mesh, age: IMPACT_TIME });
      this.group.add(mesh);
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

    this.group.add(this.dots, this.reticle, this.splashBox, this.shots, this.reloadRing);
  }

  /** Show the aim line from the commander to where the shot would stop, or hide it. */
  setAim(from: { x: number; y: number } | null, to: { x: number; y: number } | null, team: number, ready: boolean): void {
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
    this.reticle.visible = this.splashBox.visible = true;
  }

  syncProjectiles(list: readonly Projectile[]): void {
    const n = Math.min(MAX_SHOTS, list.length), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const p = list[i];
      this.tmp.position.set(p.x, 20, p.y);
      this.tmp.rotation.set(0, Math.atan2(p.dx, p.dy), 0);
      this.tmp.scale.setScalar(this.k);
      this.tmp.updateMatrix();
      this.shots.setMatrixAt(i, this.tmp.matrix);
      this.shots.setColorAt(i, c.setHex(TEAM_COLORS[p.team].glow).multiplyScalar(1.3));
    }
    this.shots.count = n;
    this.shots.instanceMatrix.needsUpdate = true;
    if (this.shots.instanceColor) this.shots.instanceColor.needsUpdate = true;
  }

  impact(x: number, y: number, team: number): void {
    const slot = this.impacts.reduce((a, b) => (b.age > a.age ? b : a));
    slot.age = 0;
    slot.mesh.position.set(x, 4, y);
    (slot.mesh.material as THREE.MeshBasicMaterial).color.setHex(TEAM_COLORS[team].glow);
    slot.mesh.visible = true;
  }

  /** v0.3.22: ammo rings for the other commanders (the Lettuce bot), same look. */
  private extraRings: THREE.Mesh[] = [];
  setExtraAmmoRings(items: { x: number; y: number; progress: number; color: number }[]): void {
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
      mesh.position.set(it.x, 1.5, it.y);
      mat.uniforms.progress.value = Math.max(0, Math.min(1, it.progress));
      mat.uniforms.color.value.setHex(it.color);
    });
  }

  /** Ammo ring around the commander: arc 0..1 in the given colour (always shown during a match). */
  setAmmoRing(x: number, y: number, progress: number, color: number, show: boolean): void {
    this.reloadRing.visible = show;
    if (!show) return;
    this.reloadRing.position.set(x, 1.5, y);
    this.reloadMat.uniforms.progress.value = Math.max(0, Math.min(1, progress));
    this.reloadMat.uniforms.color.value.setHex(color);
  }

  /** Fade impacts. Returns true while something is animating. */
  update(dt: number): boolean {
    let busy = false;
    for (const s of this.impacts) {
      if (s.age >= IMPACT_TIME) continue;
      s.age += dt;
      const k = Math.min(1, s.age / IMPACT_TIME);
      s.mesh.scale.setScalar((10 + k * 34) * Math.min(this.k, 1.6));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
      s.mesh.visible = k < 1;
      busy = true;
    }
    return busy;
  }

  clear(): void {
    for (const r of this.extraRings) r.visible = false;
    this.dots.count = 0; this.shots.count = 0;
    this.reticle.visible = this.splashBox.visible = false;
    for (const s of this.impacts) { s.age = IMPACT_TIME; s.mesh.visible = false; }
  }
}
