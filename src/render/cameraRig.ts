/* =====================================================================
   CameraRig — one set of controls, two views of the same battlefield.
     'top'      straight-down orthographic camera (the 2D-style view)
     'tactical' angled perspective camera (the 3D tactical view)
   Both share the same centre (cx, cz), zoom and follow state, so
   switching views keeps you looking at the same spot.

   World axes: X = across the room (0..1024), Z = down the room
   (0..1920, the old 2D "y"), Y = up.
   zoom 1 = "Fit" (whole room visible in top view).
   ===================================================================== */
import * as THREE from 'three';
import { CONFIG } from '../sim/config';

export type ViewMode = 'top' | 'tactical';

export class CameraRig {
  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  readonly persp = new THREE.PerspectiveCamera(CONFIG.camera.tacticalFovDeg, 1, 1, 12000);
  mode: ViewMode = 'top';
  viewW = 1; viewH = 1;
  fitScale = 1;
  zoom = 1;
  maxZoom = 2.5;
  cx: number; cz: number;
  following = true;
  /** Set whenever the picture needs redrawing. */
  changed = true;

  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  constructor(readonly worldW: number, readonly worldH: number) {
    this.cx = worldW / 2;
    this.cz = worldH / 2;
    this.ortho.up.set(0, 0, -1); // so +Z (down the room) points down the screen
  }

  get camera(): THREE.Camera { return this.mode === 'top' ? this.ortho : this.persp; }
  /** Screen pixels per world unit in the top view. */
  get scale(): number { return this.fitScale * this.zoom; }

  setViewport(w: number, h: number): void {
    if (w === this.viewW && h === this.viewH) return;
    this.viewW = Math.max(1, w);
    this.viewH = Math.max(1, h);
    const cam = CONFIG.camera, pad = cam.padding * 2;
    this.fitScale = Math.min((this.viewW - pad) / this.worldW, (this.viewH - pad) / this.worldH);
    this.maxZoom = Math.max(cam.minMaxZoom, cam.maxTileScreenPx / (CONFIG.grid.tile * this.fitScale));
    this.zoom = Math.min(this.zoom, this.maxZoom);
    this.clamp();
    this.apply();
  }

  setMode(mode: ViewMode): void { this.mode = mode; this.apply(); }

  /** Push the shared state into the active Three.js camera. */
  apply(): void {
    const s = this.scale, halfW = this.viewW / 2 / s, halfH = this.viewH / 2 / s;
    if (this.mode === 'top') {
      const o = this.ortho;
      o.left = -halfW; o.right = halfW; o.top = halfH; o.bottom = -halfH;
      o.position.set(this.cx, 3000, this.cz);
      o.lookAt(this.cx, 0, this.cz);
      o.updateProjectionMatrix();
    } else {
      // Pull back far enough that the ground area seen is about the same as the top view.
      const p = this.persp, pitch = THREE.MathUtils.degToRad(CONFIG.camera.tacticalPitchDeg);
      p.fov = CONFIG.camera.tacticalFovDeg;
      p.aspect = this.viewW / this.viewH;
      const dist = halfH / Math.tan(THREE.MathUtils.degToRad(p.fov / 2)) * Math.sin(pitch) * 1.05;
      p.position.set(this.cx, dist * Math.sin(pitch), this.cz + dist * Math.cos(pitch));
      p.lookAt(this.cx, 0, this.cz);
      p.near = Math.max(1, dist * 0.05);
      p.far = dist * 6 + 4000;
      p.updateProjectionMatrix();
    }
    this.changed = true;
  }

  /** Screen pixel → point on the ground (y = 0). Works in both views. */
  screenToGround(sx: number, sy: number): { x: number; z: number } | null {
    this.ndc.set((sx / this.viewW) * 2 - 1, -(sy / this.viewH) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = -o.y / d.y;
    if (t < 0) return null;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  /** Zoom while keeping the ground point under (sx, sy) still — pinch feels "glued". */
  zoomAt(factor: number, sx: number, sy: number): void {
    const before = this.screenToGround(sx, sy);
    this.zoom = THREE.MathUtils.clamp(this.zoom * factor, 1, this.maxZoom);
    this.apply();
    const after = this.screenToGround(sx, sy);
    if (before && after) { this.cx += before.x - after.x; this.cz += before.z - after.z; }
    this.clamp();
    this.apply();
  }

  zoomCenter(factor: number): void { this.zoomAt(factor, this.viewW / 2, this.viewH / 2); }

  /** Drag the ground from one screen point to another (manual pan stops following). */
  pan(fromX: number, fromY: number, toX: number, toY: number): void {
    const a = this.screenToGround(fromX, fromY), b = this.screenToGround(toX, toY);
    if (!a || !b) return;
    this.cx += a.x - b.x;
    this.cz += a.z - b.z;
    this.following = false;
    this.clamp();
    this.apply();
  }

  fit(): void {
    this.zoom = 1;
    this.cx = this.worldW / 2;
    this.cz = this.worldH / 2;
    this.following = true;
    this.apply();
  }

  /** Zoom until the territory grid's width fills the screen, centred on (tx, tz). */
  fitGridWidth(tx: number, tz: number): void {
    const g = CONFIG.grid, pad = CONFIG.camera.padding * 2;
    const gridW = g.cols * g.tile + 16;
    this.zoom = THREE.MathUtils.clamp((this.viewW - pad) / gridW / this.fitScale, 1, this.maxZoom);
    this.cx = tx; this.cz = tz;
    this.following = true;
    this.clamp();
    this.apply();
  }

  /** Glide toward a target (the commander) when zoomed in and following. */
  follow(tx: number, tz: number, dt: number): void {
    if (!this.following || this.zoom <= 1.001) return;
    const k = 1 - Math.exp(-CONFIG.camera.followSpeed * dt);
    const nx = this.cx + (tx - this.cx) * k, nz = this.cz + (tz - this.cz) * k;
    if (Math.abs(nx - this.cx) < 0.01 && Math.abs(nz - this.cz) < 0.01) return;
    this.cx = nx; this.cz = nz;
    this.clamp();
    this.apply();
  }

  /** Keep the room on screen (uses the top-view extents for both views). */
  clamp(): void {
    const s = this.scale, halfW = this.viewW / 2 / s, halfH = this.viewH / 2 / s;
    const pad = CONFIG.camera.padding / s;
    if (this.worldW + pad * 2 <= halfW * 2) this.cx = this.worldW / 2;
    else this.cx = THREE.MathUtils.clamp(this.cx, halfW - pad, this.worldW + pad - halfW);
    if (this.worldH + pad * 2 <= halfH * 2) this.cz = this.worldH / 2;
    else this.cz = THREE.MathUtils.clamp(this.cz, halfH - pad, this.worldH + pad - halfH);
  }
}
