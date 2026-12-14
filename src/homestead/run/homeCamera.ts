/* =====================================================================
   homestead/run/homeCamera.ts — THE HOMESTEAD'S CAMERA, first or third person, in metres (TOTL Homestead, 2026-12-13).

   GDM's home camera (Game/src/camera/cameraRig.ts), the parts the Homestead uses:
     FIRST PERSON  at the played one's eyes (TOTL's own first person: humanCharacter.ts `eyeWorld`, her head hidden from
                   her own camera), looking where the player drags; near plane 1 cm (GDM FIRST_NEAR), so turning her head
                   never cuts into her clothes.
     THIRD PERSON  following them from behind and above, dragged round, pinched in and out (GDM's Follow style, its zoom
                   0.8 m .. 6 m). On the Homestead it goes where it would on open ground: the walls and furniture between
                   it and them are drawn see-through and the roof fades (world/homestead/seeThrough.ts, v0.2.207), so it
                   is never pushed into a ceiling. Only the orange trees' crowns keep it out (farmScene.ts `keepClear`).
   The strategy view (camera/strategyCamera.ts) places it itself while it is open.
   ===================================================================== */
import { cameraFov } from '../../ui/visualSettings';
import * as THREE from 'three';
import { StyleCamera, STYLE, STYLE_PITCH, STYLE_ZOOM, CAM_STYLES, type CamStyle, type CamSubject, type CamScene } from '../../render/cameraStyles';
import { UNITS_PER_METRE } from '../../characters/humanMath';

/**
 * v0.3.104 THE ARENA'S TEN CAMERAS AT HOME (Joshua: "missing a lot of cameras and 3rd person feels disconnected and not
 * following the characters"; "Yes, all 10 cameras"). First person stays the Homestead's own (GDM's, above); the other
 * nine are the arena's StyleCamera itself (render/cameraStyles.ts), worked in room units on a copy of the farm moved by
 * FARM_OFFSET (its corner at 0, as the arena's is) and brought back to metres. Tactical, the arena's angled battlefield
 * camera, is at home the same angled view from high over them, following them (the Top style's placing, its own tilt).
 */
const U = UNITS_PER_METRE;
/** metres: the farm's square (1 km) moved so its corner is at the arena's origin */
const FARM_OFFSET = 550;
/** Tactical at home: its tilt (degrees, lowest, highest, start) and zoom at the start */
const TACTICAL = { pitch: [30, 75, 50] as const, zoom: 0.55 };
const D = Math.PI / 180;

/** GAME TUNING (GDM cameraRig.ts: FIRST_NEAR, THIRD_NEAR, the Follow style's zoom). */
export const HOME_CAMERA = {
  /** near planes, metres */
  firstNear: 0.01, thirdNear: 0.06, far: 6000,
  /** third person: nearest and farthest from them, and where it starts, metres */
  zoomLeast: 0.8, zoomMost: 6, zoomStart: 2.8,
  /** third person: how far up it looks at them from (their chest), metres over their feet */
  pivotUp: 1.35,
  /** how far a drag of one pixel turns the view, radians (GDM's 100 % camera sensitivity was 0.006; TOTL starts at 60 %) */
  dragTurn: 0.0042,
  /** how far down (positive) or up the view can look, radians */
  pitchDown: 1.3, pitchUp: 1.0,
  /** third person: the camera follows their body with this much ease (a share of the way a second, 1 - e^-k dt) */
  follow: 14,
  /** a pinch's or wheel's step: the zoom times e^(this x the pinch) */
  zoomStep: 1.1,
} as const;

export class HomeCamera {
  readonly camera: THREE.PerspectiveCamera;
  mode: 'first' | 'third' = 'first';
  /** the way the view looks, GDM compass yaw (0 toward +z) */
  yaw = 0;
  /** how far it looks down, radians (negative: up) */
  pitch = 0.12;
  /** third person: how far from them, metres */
  zoom: number = HOME_CAMERA.zoomStart;
  /** the trees' crowns keep the third-person camera out (farmScene.ts `keepClear`): from the pivot to the camera */
  keepClear: ((from: THREE.Vector3, to: THREE.Vector3) => void) | null = null;
  /** the ground's height (the farm's hills): the camera never goes under it */
  groundAt: (x: number, z: number) => number = () => 0;
  private readonly pivot = new THREE.Vector3();
  private pivotSet = false;
  /** v0.3.104 the style on (first: the Homestead's own first person), the arena's camera, its turn (game angle), tilt
   *  (degrees, STYLE_PITCH's meaning) and zoom (0 .. 1), each style's own kept */
  style: CamStyle = 'first';
  readonly styleCam = new StyleCamera();
  private sYaw = 0; private sPitch = 16; private sZoom = 0.25;
  private readonly kept: Partial<Record<CamStyle, { pitch: number; zoom: number }>> = {};
  private readonly unitsCam = new THREE.PerspectiveCamera();
  private styled = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, HOME_CAMERA.firstNear, HOME_CAMERA.far);
    this.camera.rotation.order = 'YXZ';
  }

  /** A drag of the view (pixels): turned and tipped. */
  drag(dx: number, dy: number): void {
    if (this.styledNow) {
      this.sYaw = Math.atan2(Math.sin(this.sYaw + dx * HOME_CAMERA.dragTurn), Math.cos(this.sYaw + dx * HOME_CAMERA.dragTurn));
      const r = this.pitchRange();
      this.sPitch = THREE.MathUtils.clamp(this.sPitch + (dy * HOME_CAMERA.dragTurn) / D, r[0], r[1]);
      return;
    }
    this.yaw -= dx * HOME_CAMERA.dragTurn;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * HOME_CAMERA.dragTurn, -HOME_CAMERA.pitchUp, HOME_CAMERA.pitchDown);
  }
  /** A pinch (as GDM Controls.takeZoom: apart is less than 0): third person nearer or further. */
  pinch(amount: number): void {
    if (this.styledNow) { this.sZoom = THREE.MathUtils.clamp(this.sZoom + amount * HOME_CAMERA.zoomStep * 0.45, 0, 1); return; }
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(amount * HOME_CAMERA.zoomStep), HOME_CAMERA.zoomLeast, HOME_CAMERA.zoomMost);
  }

  /** v0.3.104 the arena's style placing the camera now (third person: any style but first; lying, first is Follow) */
  get styledNow(): boolean { return this.mode === 'third'; }
  /** the style the camera is placed by when it isn't first person (lying while in first person: Follow) */
  private get placing(): Exclude<CamStyle, 'first'> { return this.style === 'first' ? 'follow' : this.style; }
  private pitchRange(): readonly [number, number, number] {
    const st = this.placing;
    return st === 'tactical' ? TACTICAL.pitch : STYLE_PITCH[st];
  }
  /**
   * Choose a style (the CAM button); each style keeps its own tilt and zoom. v0.3.111 (Joshua: "each camera is different
   * and shouldn't be using last camera when switching"): given `facing` (the way their head faces, GDM compass yaw), each
   * starts from them -- first person looking where their head looks, the others from behind them -- not from the way the
   * camera before looked.
   */
  setStyle(style: CamStyle, facing?: number): void {
    if (this.style !== 'first') this.kept[this.style] = { pitch: this.sPitch, zoom: this.sZoom };
    const lookGame = Math.PI - (facing ?? this.yaw);   // (GDM compass yaw -> the arena's game angle)
    if (style === 'first' && facing !== undefined) { this.yaw = facing; this.pitch = 0.12; }
    this.style = style;
    this.mode = style === 'first' ? 'first' : 'third';
    this.styleCam.reset(); this.styled = false;
    if (style === 'first') return;
    this.sYaw = Math.atan2(Math.sin(lookGame), Math.cos(lookGame));
    const r = this.pitchRange(), k = this.kept[style];
    this.sPitch = THREE.MathUtils.clamp(k?.pitch ?? r[2], r[0], r[1]);
    this.sZoom = THREE.MathUtils.clamp(k?.zoom ?? (style === 'tactical' ? TACTICAL.zoom : STYLE_ZOOM[style]), 0, 1);
  }
  /** The next style (CAM tapped), or the one before. */
  cycle(dir = 1, facing?: number): CamStyle {
    const i = CAM_STYLES.indexOf(this.style);
    this.setStyle(CAM_STYLES[(i + dir + CAM_STYLES.length) % CAM_STYLES.length], facing);
    return this.style;
  }
  /** For saving: the style and each style's tilt and zoom. */
  get styleState(): { style: CamStyle; kept: Partial<Record<CamStyle, { pitch: number; zoom: number }>> } {
    const kept = { ...this.kept };
    if (this.style !== 'first') kept[this.style] = { pitch: this.sPitch, zoom: this.sZoom };
    return { style: this.style, kept };
  }
  loadStyles(s: { style?: CamStyle; kept?: Partial<Record<CamStyle, { pitch: number; zoom: number }>> } | undefined): void {
    if (!s) return;
    Object.assign(this.kept, s.kept ?? {});
    if (s.style && (CAM_STYLES as readonly string[]).includes(s.style)) this.setStyle(s.style);
  }

  /**
   * v0.3.104 the arena's style on `who` (metres: feet, facing as GDM compass yaw, head and eyes in room units as
   * drawn), with `others` for the cinematic director. The camera's look along the ground comes back as `yaw` (the stick
   * walks that way).
   */
  placeStyled(dt: number, who: { feet: THREE.Vector3; facing: number; head: THREE.Vector3 | null; eye: THREE.Vector3 | null }, others: { feet: THREE.Vector3; facing: number; head: THREE.Vector3 | null }[]): void {
    const st = this.placing, O = FARM_OFFSET;
    const subj = (w: { feet: THREE.Vector3; facing: number; head: THREE.Vector3 | null; eye?: THREE.Vector3 | null }): CamSubject => ({
      x: (w.feet.x + O) * U, z: (w.feet.z + O) * U, ground: w.feet.y * U,
      facing: Math.PI - w.facing, aim: Math.PI - w.facing,
      head: w.head ? w.head.clone().add(new THREE.Vector3(O * U, 0, O * U)) : null,
      eye: w.eye ? w.eye.clone().add(new THREE.Vector3(O * U, 0, O * U)) : null,
    });
    const s = subj(who), scene: CamScene = { others: others.map(subj) };
    if (st === 'orbit') this.sYaw = Math.atan2(Math.sin(this.sYaw + STYLE.orbitSpeed * dt), Math.cos(this.sYaw + STYLE.orbitSpeed * dt));
    const u = this.unitsCam, cam = this.camera;
    u.aspect = cam.aspect;
    const close = st === 'shoulder' || st === 'follow' || st === 'orbit';
    u.fov = cameraFov(close ? 'close' : 'far', u.aspect);   // (v0.3.112 Settings → Cameras → Field of view)
    if (!this.styled) { u.position.set(s.x, s.ground + 2 * U, s.z + 3 * U); this.styled = true; }
    const placeAs: Exclude<CamStyle, 'tactical' | 'first'> = st === 'tactical' ? 'top' : st;
    this.styleCam.place(dt, u, placeAs, s, this.sYaw, this.sPitch, this.sZoom, { w: 2 * O * U, h: 2 * O * U }, 1, scene);
    // back to metres: the same view
    cam.fov = u.fov;
    cam.near = HOME_CAMERA.thirdNear; cam.far = HOME_CAMERA.far;
    cam.position.set(u.position.x / U - O, u.position.y / U, u.position.z / U - O);
    cam.quaternion.copy(u.quaternion);
    // (never under the farm's hills; the orchard's crowns keep it out, as GDM's third person)
    if (st === 'follow' || st === 'orbit' || st === 'shoulder') {
      const at = new THREE.Vector3(this.styleCam.at.x / U - O, this.styleCam.at.y / U, this.styleCam.at.z / U - O);
      this.keepClear?.(at, cam.position);
    }
    cam.position.y = Math.max(cam.position.y, this.groundAt(cam.position.x, cam.position.z) + 0.25);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // (the stick walks the way the picture looks; first person's yaw takes it back when chosen)
    this.yaw = Math.PI - this.styleCam.lookYaw;
  }

  /** The view's look along the ground (unit, metres): stick forward walks this way. */
  forward(out: THREE.Vector3): THREE.Vector3 { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  /**
   * Places the camera: first person at `eye` (their eyes, world metres); third person behind `feet` (where they stand)
   * at the view's yaw and pitch, eased.
   */
  place(dt: number, eye: THREE.Vector3 | null, feet: THREE.Vector3, headLook: THREE.Vector3 | null = null): void {
    const cam = this.camera;
    const cy = Math.cos(this.pitch);
    // (the way it looks: yaw round, pitch down; v0.3.114 first person, the way their head faces as drawn -- GDM: the
    //  camera is her head, so it turns, tips and bobs with it)
    const look = this.mode === 'first' && eye && headLook ? headLook.clone()
      : new THREE.Vector3(Math.sin(this.yaw) * cy, -Math.sin(this.pitch), Math.cos(this.yaw) * cy);
    if (this.mode === 'first' && eye) {
      cam.near = HOME_CAMERA.firstNear;
      cam.fov = cameraFov('first', cam.aspect);   // (v0.3.112 Settings → Cameras → Field of view: 1st person)
      cam.position.copy(eye);
      this.pivotSet = false;
    } else {
      cam.near = HOME_CAMERA.thirdNear;
      cam.fov = cameraFov('close', cam.aspect);
      const want = new THREE.Vector3(feet.x, feet.y + HOME_CAMERA.pivotUp, feet.z);
      if (!this.pivotSet) { this.pivot.copy(want); this.pivotSet = true; }
      // (a big jump -- a teleport, a swap: straight there)
      if (this.pivot.distanceTo(want) > 3) this.pivot.copy(want);
      else this.pivot.lerp(want, 1 - Math.exp(-HOME_CAMERA.follow * dt));
      const at = this.pivot.clone().addScaledVector(look, -this.zoom);
      this.keepClear?.(this.pivot, at);
      at.y = Math.max(at.y, this.groundAt(at.x, at.z) + 0.25);
      cam.position.copy(at);
    }
    cam.lookAt(cam.position.clone().add(look));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
