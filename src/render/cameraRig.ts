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
import { StyleCamera, STYLE_PITCH, STYLE_ZOOM, STYLE, type CamStyle, type CamSubject, type CamScene } from './cameraStyles';
import { UNITS_PER_METRE } from '../characters/humanMath';
import { cameraFov } from '../ui/visualSettings';


export type ViewMode = 'top' | 'tactical';

/**
 * v0.3.53 / v0.3.99: whether first person and over the shoulder turn the camera to where she aims (`followAim`): in Auto
 * only. Not in Manual (you aim), not in Semi-Auto (GDM never turns the camera to her aim: you look, and she picks the
 * target most in front of where the camera looks).
 */
export function followAimFor(mode: 'manual' | 'semi' | 'auto', style: string): boolean {
  return mode === 'auto' && (style === 'first' || style === 'shoulder');
}

export class CameraRig {
  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
  readonly persp = new THREE.PerspectiveCamera(CONFIG.camera.tacticalFovDeg, 1, 1, 12000);
  mode: ViewMode = 'top';
  viewW = 1; viewH = 1;
  fitScale = 1;
  zoom = 1;
  maxZoom = 2.5;
  cx: number; cz: number;
  /**
   * v0.3.35 camera follow: on by default — the camera follows your character.
   * Sliding the camera, dragging a card / unit or Fit disconnects it (detach);
   * the battlefield's Follow button reconnects it (resumeFollow). Zooming and
   * turning / tilting the 3D view keep it connected (they work around you).
   */
  following = true;
  /** Tactical view yaw (radians, 0 = looking up the field). v0.3.15 Manual orbit; v0.3.33 full 360°. */
  yaw = 0;
  /**
   * v0.3.33 tactical TILT, degrees above the ground (CONFIG.camera.minPitchDeg
   * = low, close third-person … 89 = overhead). Independent of the
   * character's movement and aim; remembered by the game between matches.
   */
  pitch = CONFIG.camera.tacticalPitchDeg;
  yawTarget = 0;
  /** Set whenever the picture needs redrawing. */
  changed = true;

  /**
   * v0.3.53 CAMERA STYLE of the 3D view (cameraStyles.ts): 'tactical' is the camera above; the others are placed on
   * your character each frame (`updateStyle`). While one is on, yaw is the way it looks (dragging turns it), pitch its
   * own tilt (STYLE_PITCH) and `styleZoom` its distance (0 closest .. 1 furthest).
   */
  style: CamStyle = 'tactical';
  styleZoom = 0.3;
  readonly styleCam = new StyleCamera();
  /** First person / shoulder in Semi-Auto and Auto: the camera looks where she aims (set by the game each frame). */
  followAim = false;
  /** v0.3.55 Settings → Cameras: smoothing (1 = normal) and degrees added to the close cameras' lens (set each frame). */
  styleSmooth = 1;
  /** v0.3.58 DRONE: ▲ ▼ / U O held this frame (+1 up, -1 down): its height is the style's zoom. */
  droneClimb = 0;
  /** The 3D view is on and a character style is chosen. */
  get onCharacter(): boolean { return this.mode === 'tactical' && this.style !== 'tactical'; }
  /** The way the picture really looks (game angle): what the stick and Manual aim go by. */
  get viewYaw(): number { return this.onCharacter ? this.styleCam.lookYaw : this.yaw; }
  /** The tactical camera's own turn / tilt / zoom, kept while another style is on. */
  private tacticalKept: { yaw: number; pitch: number; zoom: number } | null = null;

  /** Tactical view: ground seen along the bottom edge vs the top view (measured). */
  private nearWidthRatio = 0.8;
  private nearDownRatio = 0.7;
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
    // v0.3.33: double the old limit (it was the zoom where a tile is 18 px; about 4.94x on an iPhone 15 Plus)
    this.maxZoom = Math.max(cam.minMaxZoom, cam.maxTileScreenPx / (CONFIG.grid.tile * this.fitScale)) * cam.zoomBoost;
    this.zoom = Math.min(this.zoom, this.maxZoom);
    this.clamp();
    this.apply();
  }

  setMode(mode: ViewMode): void {
    this.mode = mode;
    this.apply();
    // tactical: make sure the full grid width is visible along the bottom edge
    if (mode === 'tactical' && this.zoom > 1.001) { this.fitNearEdge(CONFIG.grid.cols * CONFIG.grid.tile + 16); this.clamp(); this.apply(); }
  }

  /** Push the shared state into the active Three.js camera. */
  apply(): void {
    // v0.3.34 safety net: a broken number would freeze the camera for good — put it back
    if (!Number.isFinite(this.zoom) || this.zoom < 1) this.zoom = 1;
    if (!Number.isFinite(this.cx)) this.cx = this.worldW / 2;
    if (!Number.isFinite(this.cz)) this.cz = this.worldH / 2;
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    if (!Number.isFinite(this.yawTarget)) this.yawTarget = this.yaw;
    if (!Number.isFinite(this.pitch)) this.pitch = CONFIG.camera.tacticalPitchDeg;
    if (this.onCharacter) { this.changed = true; return; }   // (placed each frame by updateStyle)
    const s = this.scale, halfW = this.viewW / 2 / s, halfH = this.viewH / 2 / s;
    if (this.mode === 'top') {
      const o = this.ortho;
      o.left = -halfW; o.right = halfW; o.top = halfH; o.bottom = -halfH;
      o.position.set(this.cx, 3000, this.cz);
      o.lookAt(this.cx, 0, this.cz);
      o.updateProjectionMatrix();
    } else {
      // Pull back far enough that the ground area seen is about the same as the top view.
      const p = this.persp, pitch = THREE.MathUtils.degToRad(this.pitch);
      p.fov = CONFIG.camera.tacticalFovDeg;
      p.aspect = this.viewW / this.viewH;
      // (the original 52° framing keeps its distance; other tilts see the same ground depth)
      const ref = Math.sin(THREE.MathUtils.degToRad(CONFIG.camera.tacticalPitchDeg));
      let dist = halfH / Math.tan(THREE.MathUtils.degToRad(p.fov / 2)) * Math.max(ref, Math.sin(pitch) * 0.6 + ref * 0.4) * 1.05;
      // v0.3.33: never inside a character or the floor
      dist = Math.max(CONFIG.camera.minCameraDistance, dist);
      // close up, look at chest height instead of the feet (third-person framing)
      const lookH = THREE.MathUtils.clamp((600 - dist) / 500, 0, 1) * 30;
      const back = dist * Math.cos(pitch);
      // behind the look point, turned by yaw (0 = from the bottom of the room)
      p.position.set(this.cx - Math.sin(this.yaw) * back, lookH + dist * Math.sin(pitch), this.cz + Math.cos(this.yaw) * back);
      p.lookAt(this.cx, lookH, this.cz);
      p.near = Math.max(1, dist * 0.05);
      p.far = dist * 6 + 4000;
      p.updateProjectionMatrix();
      p.updateMatrixWorld();
      // measure how much ground the bottom edge shows (depends only on angle + aspect)
      const a = this.screenToGround(0, this.viewH), b = this.screenToGround(this.viewW, this.viewH);
      if (a && b && Math.abs(this.yaw) < 1e-4) {
        this.nearWidthRatio = (b.x - a.x) / (halfW * 2);
        this.nearDownRatio = (a.z - this.cz) / halfH;
      }
    }
    this.changed = true;
  }

  /**
   * Ease the tactical camera's yaw toward yawTarget (short way round).
   * Top view always stays north-up.
   */
  updateYaw(dt: number): void {
    if (this.onCharacter) {   // (the style eases by itself; orbit circles on its own)
      if (this.style === 'orbit') this.yawTarget = Math.atan2(Math.sin(this.yawTarget + STYLE.orbitSpeed * dt), Math.cos(this.yawTarget + STYLE.orbitSpeed * dt));
      this.yaw = this.yawTarget;
      return;
    }
    const target = this.mode === 'tactical' ? this.yawTarget : 0;
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 1e-4) { if (this.yaw !== target) { this.yaw = Math.atan2(Math.sin(target), Math.cos(target)); this.apply(); } return; }
    this.yaw += d * (1 - Math.exp(-CONFIG.camera.orbitSpeed * dt));
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.clamp();
    this.apply();
  }

  /** v0.3.33: zoom without moving the centre (Follow On: toward the followed character). */
  zoomBy(factor: number): void {
    if (this.onCharacter) { this.zoomStyle(factor); return; }
    const z = THREE.MathUtils.clamp(this.zoom * factor, 1, this.maxZoom);
    if (z === this.zoom) return;
    this.zoom = z;
    this.clamp();
    this.apply();
  }

  /** v0.3.33: tilt the tactical camera (degrees above the ground, clamped to the allowed range). */
  setPitch(deg: number): void {
    if (this.onCharacter) {
      const r = STYLE_PITCH[this.style as Exclude<CamStyle, 'tactical'>];
      this.pitch = THREE.MathUtils.clamp(deg, r[0], r[1]);
      this.changed = true;
      return;
    }
    const c = CONFIG.camera, v = THREE.MathUtils.clamp(deg, c.minPitchDeg, c.maxPitchDeg);
    if (v === this.pitch) return;
    this.pitch = v;
    this.clamp();
    this.apply();
  }

  /** Turn the tactical camera right now (player orbit). */
  setYaw(v: number): void {
    this.yaw = this.yawTarget = Math.atan2(Math.sin(v), Math.cos(v));
    this.clamp();
    this.apply();
  }

  /** Screen direction (x right, y down) → room direction, for a given camera yaw. */
  static screenToRoomDir(x: number, y: number, yaw: number): { x: number; y: number } {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: x * c - y * s, y: x * s + y * c };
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
    if (this.onCharacter) { this.zoomStyle(factor); return; }
    const before = this.screenToGround(sx, sy);
    this.zoom = THREE.MathUtils.clamp(this.zoom * factor, 1, this.maxZoom);
    this.apply();
    const after = this.screenToGround(sx, sy);
    // v0.3.34: near the horizon (low tilt) the ground point is very far away and
    // the "glued" shift would throw the camera across the arena — then just
    // zoom where it looks
    // (a true glued zoom never moves further than the pinch point is from the centre)
    if (before && after) {
      const shift = Math.hypot(before.x - after.x, before.z - after.z);
      // what a straight-down camera would move for this zoom step; at low tilt the
      // pinch point can be far away, so never move more than that (same direction)
      const dist = Math.min(Math.hypot(before.x - this.cx, before.z - this.cz), this.worldW / 4);
      const reach = Math.abs(1 - 1 / factor) * dist * 1.5;
      if (shift > 0) {
        const k = Math.min(1, reach / shift);
        this.cx += (before.x - after.x) * k; this.cz += (before.z - after.z) * k;
      }
    }
    this.clamp();
    this.apply();
  }

  zoomCenter(factor: number): void { this.zoomAt(factor, this.viewW / 2, this.viewH / 2); }

  /** Drag the ground from one screen point to another (manual pan stops following). */
  pan(fromX: number, fromY: number, toX: number, toY: number): void {
    if (this.onCharacter) {
      // the drone flies with two fingers (the ground slides the way they go); the other styles stay on her
      if (this.style === 'drone') {
        const m = (this.styleCam.drone.y / (this.viewH / 2)) * 0.9;   // (about the ground's speed under the fingers)
        const d = CameraRig.screenToRoomDir(-(toX - fromX) * m, -(toY - fromY) * m, this.viewYaw);
        this.styleCam.drone.x += d.x; this.styleCam.drone.z += d.y;
        this.changed = true;
      }
      return;
    }
    const a = this.screenToGround(fromX, fromY), b = this.screenToGround(toX, toY);
    // v0.3.34: the finger movement at the scale of the point the camera looks at
    const s = this.scale || 1, tilt = this.mode === 'tactical' ? Math.max(0.5, Math.sin(THREE.MathUtils.degToRad(this.pitch))) : 1;
    const d = CameraRig.screenToRoomDir(-(toX - fromX) / s, -(toY - fromY) / s / tilt, this.mode === 'tactical' ? this.yaw : 0);
    let dx = d.x, dz = d.y;
    // "grab the ground" feels best, but near the horizon (low tilt) a tiny finger
    // move covers huge distances or misses the ground — then use the steady step
    if (a && b) {
      const gx = a.x - b.x, gz = a.z - b.z, g = Math.hypot(gx, gz), steady = Math.hypot(dx, dz);
      if (g <= Math.max(1.5 * steady, 2)) { dx = gx; dz = gz; }
      else if (g > 0) { dx = gx / g * steady; dz = gz / g * steady; } // same direction, steady speed
    }
    this.cx += dx;
    this.cz += dz;
    this.detach();
    this.clamp();
    this.apply();
  }

  fit(): void {
    this.zoom = 1;
    this.cx = this.worldW / 2;
    this.cz = this.worldH / 2;
    this.detach();   // v0.3.35: the whole arena — Follow brings you back to your character
    // v0.3.33: the useful full-arena view — straight up the field at the standard tilt
    this.yaw = this.yawTarget = 0;
    this.pitch = CONFIG.camera.tacticalPitchDeg;
    this.apply();
  }

  /**
   * Zoom until the territory grid's width fills the screen, centred on (tx, tz).
   * Tactical view: the near (bottom) edge of the screen sees less ground, so
   * zoom out until the whole grid width fits there too (v0.3.14).
   */
  fitGridWidth(tx: number, tz: number): void {
    const g = CONFIG.grid, pad = CONFIG.camera.padding * 2;
    const gridW = g.cols * g.tile + 16;
    this.zoom = THREE.MathUtils.clamp((this.viewW - pad) / gridW / this.fitScale, 1, this.maxZoom);
    this.cx = tx; this.cz = tz;
    this.following = true;
    this.clamp();
    this.apply();
    if (this.mode === 'tactical') this.fitNearEdge(gridW);
  }

  /** Tactical: zoom out until the ground across the bottom of the screen is at least `width` wide. */
  private fitNearEdge(width: number): void {
    for (let n = 0; n < 4; n++) {
      const a = this.screenToGround(0, this.viewH - 1), b = this.screenToGround(this.viewW, this.viewH - 1);
      if (!a || !b) return;
      const seen = b.x - a.x;
      if (seen >= width - 1) return;
      this.zoom = THREE.MathUtils.clamp(this.zoom * seen / width, 1, this.maxZoom);
      this.clamp();
      this.apply();
    }
  }

  /** v0.3.35: stop following (you moved the camera or grabbed a unit) — the Follow button appears. */
  detach(): void { if (!this.onCharacter) this.following = false; }   // (the character styles stay on her)
  /** v0.3.35: the Follow button — glide back to your character and keep following. */
  resumeFollow(): void { this.following = true; }

  /** Glide toward a target (the commander) while following. */
  follow(tx: number, tz: number, dt: number): void {
    if (this.onCharacter) { this.cx = tx; this.cz = tz; return; }   // (2D comes back to her)
    const turned = this.mode === 'tactical' && (Math.abs(this.yaw) > 1e-3 || Math.abs(this.yawTarget) > 1e-3);
    if (!this.following) return;
    if (this.zoom <= 1.001 && !turned) return;
    const k = 1 - Math.exp(-CONFIG.camera.followSpeed * dt);
    const nx = this.cx + (tx - this.cx) * k, nz = this.cz + (tz - this.cz) * k;
    if (Math.abs(nx - this.cx) < 0.01 && Math.abs(nz - this.cz) < 0.01) return;
    this.cx = nx; this.cz = nz;
    this.clamp();
    this.apply();
  }

  /**
   * Keep the camera on the room (v0.3.14 rules):
   *  • top view: as before, plus enough extra at the bottom that the last
   *    rows can sit above the joystick / FIRE / ammo counter
   *  • tactical view: the near (bottom) edge of the screen shows less ground
   *    than the top view, so limits use the real visible ground there. If
   *    the whole grid width fits along the bottom edge, stay centred on it;
   *    otherwise you can pan to either side edge. The last row can also
   *    be brought above the bottom controls.
   */
  clamp(): void {
    if (this.onCharacter) return;
    const s = this.scale, halfW = this.viewW / 2 / s, halfH = this.viewH / 2 / s;
    const pad = CONFIG.camera.padding / s, g = CONFIG.grid;
    const gl = g.originX, gr = g.originX + g.cols * g.tile, gt = g.originY, gb = g.originY + g.rows * g.tile;
    const hud = halfH * 2 * 0.16; // bottom controls cover roughly this much of the screen
    if (this.mode === 'top') {
      if (this.worldW + pad * 2 <= halfW * 2) this.cx = this.worldW / 2;
      else this.cx = THREE.MathUtils.clamp(this.cx, halfW - pad, this.worldW + pad - halfW);
      if (this.worldH + pad * 2 <= halfH * 2) this.cz = this.worldH / 2;
      else this.cz = THREE.MathUtils.clamp(this.cz, halfH - pad, Math.max(this.worldH + pad - halfH, gb + hud - halfH));
      return;
    }
    if (Math.abs(this.yaw) > 1e-3 || Math.abs(this.yawTarget) > 1e-3 || this.pitch !== CONFIG.camera.tacticalPitchDeg) {
      // turned camera: any spot on the grid can be centred
      this.cx = THREE.MathUtils.clamp(this.cx, gl, gr);
      this.cz = THREE.MathUtils.clamp(this.cz, gt, gb);
      return;
    }
    const nearHalfW = halfW * this.nearWidthRatio, nearDown = halfH * this.nearDownRatio;
    if (gr - gl + 16 <= nearHalfW * 2) this.cx = (gl + gr) / 2;
    else this.cx = THREE.MathUtils.clamp(this.cx, gl - 8 + nearHalfW, gr + 8 - nearHalfW);
    this.cz = THREE.MathUtils.clamp(this.cz, gt, gb + hud * this.nearDownRatio - nearDown);
  }

  /** v0.3.53: a pinch / the zoom buttons in a character style: in (factor > 1) brings it closer. */
  private zoomStyle(factor: number): void {
    this.styleZoom = THREE.MathUtils.clamp(this.styleZoom - Math.log(factor) * 0.45, 0, 1);
    this.changed = true;
  }

  /**
   * v0.3.53: choose the 3D camera's style. Each keeps its own tilt and zoom (`kept`, the game remembers them); a
   * character style starts looking the way the picture looks now (yaw), so the world doesn't spin round; tactical gets
   * back its own turn, tilt and zoom.
   */
  setStyle(style: CamStyle, kept?: { pitch: number; zoom: number; yaw?: number }): void {
    if (style === this.style) return;
    const look = this.viewYaw;
    if (this.style === 'tactical') this.tacticalKept = { yaw: this.yawTarget, pitch: this.pitch, zoom: this.zoom };
    this.style = style;
    this.styleCam.reset();
    if (style === 'tactical') {
      const t = this.tacticalKept;
      this.following = true;
      if (t) { this.yaw = this.yawTarget = t.yaw; this.pitch = t.pitch; this.zoom = Math.min(this.maxZoom, Math.max(1, t.zoom)); }
      this.clamp(); this.apply();
      return;
    }
    const s = style as Exclude<CamStyle, 'tactical'>, r = STYLE_PITCH[s];
    this.following = true;
    this.yaw = this.yawTarget = kept?.yaw ?? look;
    this.pitch = THREE.MathUtils.clamp(kept?.pitch ?? r[2], r[0], r[1]);
    this.styleZoom = THREE.MathUtils.clamp(kept?.zoom ?? STYLE_ZOOM[s], 0, 1);
    this.changed = true;
  }
  /** The tactical camera's turn / tilt / zoom, whichever style is on (for saving). */
  get tacticalState(): { yaw: number; pitch: number; zoom: number } {
    return this.style === 'tactical' || !this.tacticalKept ? { yaw: this.yawTarget, pitch: this.pitch, zoom: this.zoom } : this.tacticalKept;
  }

  /** v0.3.53: each frame (after the characters have moved): put a character style's camera on `subject`. */
  updateStyle(dt: number, subject: CamSubject | null, scene: CamScene | null = null): void {
    if (!this.onCharacter || !subject) return;
    if (this.style === 'drone' && this.droneClimb) this.styleZoom = THREE.MathUtils.clamp(this.styleZoom + this.droneClimb * STYLE.droneClimb * dt, 0, 1);
    const p = this.persp;
    p.aspect = this.viewW / this.viewH;
    // (a wider lens close to her, as in GDM: tall screens see more)
    const close = this.style === 'first' || this.style === 'shoulder' || this.style === 'follow' || this.style === 'orbit';
    // (v0.3.112 Settings → Cameras → Field of view: visualSettings.ts cameraFov)
    p.fov = cameraFov(this.style === 'first' ? 'first' : close ? 'close' : 'far', p.aspect);
    // (v0.3.97 first person from 1 cm, GDM's FIRST_NEAR: her shoulders, arms and belly whole however near her eyes they come)
    p.near = (this.style === 'first' ? 0.01 : 0.08) * UNITS_PER_METRE;
    p.far = 9000;
    if (this.followAim && (this.style === 'first' || this.style === 'shoulder')) this.yaw = this.yawTarget = subject.aim;
    this.styleCam.place(dt, p, this.style as Exclude<CamStyle, 'tactical'>, subject, this.yaw, this.pitch, this.styleZoom, { w: this.worldW, h: this.worldH }, this.styleSmooth, scene);
    p.updateProjectionMatrix();
    p.updateMatrixWorld();
    this.cx = subject.x; this.cz = subject.z;
    this.changed = true;
  }
}
