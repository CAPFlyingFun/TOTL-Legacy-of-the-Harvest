/* =====================================================================
   v0.3.53 CAMERA STYLES (Phase 2, after GDM's camera/cameraRig.ts).
   The 3D view can be any of these; the 2D (top-down) view is unchanged.

     tactical   the angled battlefield camera (the default, as before)
     follow     behind and above your character, turned by dragging
     shoulder   close behind her right shoulder, looking where you look
     first      from her eyes (her head hidden from her own camera)
     orbit      the follow camera circling her slowly by itself
     top        high over her, looking down
     sideLeft   square to her left side, her whole profile
     sideRight  square to her right side
     drone      a free camera: two fingers fly it, a pinch sets its height
     cinematic  film shots of her, cut to the next every few seconds

   Angles are the game's: 0 = up the field, positive clockwise from above.
   Distances in the tuning are METRES (times UNITS_PER_METRE in the room).
   ===================================================================== */
import * as THREE from 'three';
import { UNITS_PER_METRE } from '../characters/humanMath';

export type CamStyle = 'tactical' | 'follow' | 'shoulder' | 'first' | 'orbit' | 'top' | 'sideLeft' | 'sideRight' | 'drone' | 'cinematic';
/** The order the CAM button goes through them. */
export const CAM_STYLES: readonly CamStyle[] = ['tactical', 'follow', 'shoulder', 'first', 'orbit', 'top', 'sideLeft', 'sideRight', 'drone', 'cinematic'];
/** Each style's name on the CAM button and in its menu. */
export const CAM_NAMES: Readonly<Record<CamStyle, string>> = Object.freeze({
  tactical: 'Tactical', follow: 'Follow', shoulder: 'Shoulder', first: '1st Person', orbit: 'Orbit', top: 'Top',
  sideLeft: 'Side L', sideRight: 'Side R', drone: 'Drone', cinematic: 'Cinematic'
});
export const isCamStyle = (v: unknown): v is CamStyle => typeof v === 'string' && (CAM_STYLES as readonly string[]).includes(v);

/**
 * TILT per style, degrees (the drag up / down): for follow, orbit and top how high the camera stands above what it
 * looks at; for shoulder, first person and drone how far it looks DOWN (negative looks up). [lowest, highest, start]
 */
export const STYLE_PITCH: Readonly<Record<Exclude<CamStyle, 'tactical'>, readonly [number, number, number]>> = Object.freeze({
  follow: [-5, 75, 16], orbit: [-5, 75, 20], top: [40, 89, 65],
  shoulder: [-45, 60, 6], first: [-70, 80, 4], drone: [-30, 89, 35],
  sideLeft: [0, 0, 0], sideRight: [0, 0, 0], cinematic: [0, 0, 0]
});
/** ZOOM per style at the start (0 = closest .. 1 = furthest). */
export const STYLE_ZOOM: Readonly<Record<Exclude<CamStyle, 'tactical'>, number>> = Object.freeze({
  follow: 0.25, orbit: 0.35, top: 0.3, shoulder: 0.45, first: 0, drone: 0.3, sideLeft: 0.3, sideRight: 0.3, cinematic: 0
});

/** GAME TUNING (metres, seconds, radians), mostly GDM's numbers. */
export const STYLE = Object.freeze({
  /** FOLLOW / ORBIT: distance behind what it looks at (closest, furthest), and that point's height over her feet. */
  followNear: 2.4, followFar: 16, lookNear: 1.45, lookFar: 2.6,
  /** ORBIT: how fast it circles her (about one turn in 40 s). */
  orbitSpeed: 0.16,
  /** SHOULDER: behind (closest, furthest), to her right, below her eyes; looking down lifts it and takes it back. */
  shoulderNear: 0.75, shoulderFar: 2.6, shoulderSide: 0.38, shoulderDown: -0.12, shoulderLiftPerDown: 0.32, shoulderBackPerDown: 0.35,
  /** FIRST PERSON: the eyes from the head bone (up, forward). */
  eyeUp: 0.085, eyeForward: 0.1,
  /** TOP: distance (closest, furthest). */
  topNear: 5, topFar: 30,
  /** SIDE: distance (closest, furthest), the height it stands and looks at, how quickly it follows her turning. */
  sideNear: 1.8, sideFar: 7, sideUp: 0.95, sideFollow: 4,
  /** DRONE: height over the floor (lowest, highest). */
  droneLow: 2.5, droneHigh: 25,
  /** CINEMATIC: seconds per shot, and how far it drifts during one. */
  shotSeconds: 6, shotDrift: 0.9,
  /** The lowest any camera goes over the floor. */
  floor: 0.3,
  /** How quickly it settles (bigger = snappier). */
  smoothing: 12
});

/**
 * THE CINEMATIC SHOTS (GDM), in her own frame (x her left, y up, z her front, metres): where the camera stands, what
 * it looks at, and which way it drifts during the shot.
 */
export const SHOTS: readonly { from: [number, number, number]; at: [number, number, number]; drift: [number, number, number] }[] = [
  { from: [0.6, 0.45, 2.6], at: [0, 1.25, 0], drift: [-1, 0.1, 0] },    // low in front, looking up at her
  { from: [-3.0, 1.4, 0.4], at: [0, 1.1, 0], drift: [0, 0, 1] },        // at her right side, tracking along
  { from: [5, 8.5, -9], at: [0, 1.0, 2], drift: [-1, 0, 0] },           // high and wide over her shoulder
  { from: [1.3, 1.05, 1.1], at: [0, 1.0, 0.1], drift: [0, 0.15, 0.3] }, // close, her belly and hands
  { from: [-1.2, 0.6, -2.4], at: [0, 1.5, 3], drift: [0, 0.2, 1] },     // low behind, looking past her
];

/** Who the camera is on, this frame (room units). */
export interface CamSubject {
  x: number; z: number;
  /** her feet's height (standing on a base floor) */
  ground: number;
  /** the way her body faces */
  facing: number;
  /** the way she aims (first person in Semi / Auto looks there) */
  aim: number;
  /** her head bone (world), or null (robots) */
  head: THREE.Vector3 | null;
}

const U = UNITS_PER_METRE;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const D = Math.PI / 180;

/** Places the 3D camera for every style but tactical. One per rig. */
export class StyleCamera {
  /** What it looks at (world) and the way it really looks (game angle), after `place`. */
  readonly at = new THREE.Vector3();
  lookYaw = 0;
  private placed = false;
  private yaw = 0; private pitch = 0; private zoom = 0;
  private readonly pivot = new THREE.Vector3();
  private sideYaw = 0; private sidePlaced = false;
  readonly drone = new THREE.Vector3(); private dronePlaced = false;
  private shot = 0; private shotTime = 0; private shotYaw = 0; private shotYawSet = false;
  private readonly look = new THREE.Vector3();

  /** A new style (or a new match): everything starts where it should, at once. */
  reset(): void { this.placed = false; this.sidePlaced = false; this.dronePlaced = false; this.shot = 0; this.shotTime = 0; this.shotYawSet = false; }
  /** CINEMATIC: which shot is on (for tests and the readout). */
  get shotIndex(): number { return this.shot; }

  /**
   * Put `cam` where `style` wants it. yaw (radians, game angle), pitch (degrees, STYLE_PITCH's meaning) and zoom (0..1)
   * are what the player set; the camera eases toward them (first person: at once).
   */
  place(dt: number, cam: THREE.PerspectiveCamera, style: Exclude<CamStyle, 'tactical'>, s: CamSubject, yaw: number, pitchDeg: number, zoom: number, bounds: { w: number; h: number }, smooth = 1): void {
    // (smooth: Settings → Cameras → smoothing; 2 = takes twice as long to settle)
    const k = this.placed ? 1 - Math.exp(-STYLE.smoothing / Math.max(0.1, smooth) * dt) : 1;
    this.yaw = wrap(this.yaw + wrap(yaw - this.yaw) * k);
    this.pitch += (pitchDeg - this.pitch) * k;
    this.zoom += (zoom - this.zoom) * k;
    const feet = _f.set(s.x, s.ground, s.z);
    if (!this.placed) { this.pivot.copy(feet); this.placed = true; }
    const pos = cam.position, at = this.at;
    const fwd = (a: number, out: THREE.Vector3) => out.set(Math.sin(a), 0, -Math.cos(a));
    const lookAlong = (a: number, downDeg: number) => {
      const p = downDeg * D;
      this.look.set(Math.sin(a) * Math.cos(p), -Math.sin(p), -Math.cos(a) * Math.cos(p));
    };
    switch (style) {
      case 'follow': case 'orbit': case 'top': {
        // a point over her feet, followed (eased); the camera behind it at its tilt, looking at it
        this.pivot.x += (feet.x - this.pivot.x) * k; this.pivot.z += (feet.z - this.pivot.z) * k;
        const top = style === 'top';
        const lookH = top ? 0.8 : lerp(STYLE.lookNear, STYLE.lookFar, this.zoom);
        this.pivot.y = feet.y + lookH * U;
        const dist = (top ? lerp(STYLE.topNear, STYLE.topFar, this.zoom) : lerp(STYLE.followNear, STYLE.followFar, this.zoom)) * U;
        const e = this.pitch * D, f = fwd(this.yaw, _a);
        pos.copy(this.pivot).addScaledVector(f, -dist * Math.cos(e)); pos.y += dist * Math.sin(e);
        at.copy(this.pivot);
        break;
      }
      case 'shoulder': {
        // GDM: from behind her right shoulder a little under her eyes, looking where YOU look (not where her head
        // looks: her head turns to your aim, so following it would chase itself)
        const head = s.head ? _h.copy(s.head) : _h.set(feet.x, feet.y + 1.55 * U, feet.z);
        this.pivot.lerp(head, this.pivot.distanceToSquared(head) > (0.5 * U) ** 2 ? 1 : 1 - Math.exp(-20 / Math.max(0.1, smooth) * dt));
        lookAlong(this.yaw, this.pitch);
        const down = Math.max(0, this.pitch * D);
        const back = (lerp(STYLE.shoulderNear, STYLE.shoulderFar, this.zoom) + down * STYLE.shoulderBackPerDown) * U;
        const right = _a.set(Math.cos(this.yaw), 0, Math.sin(this.yaw));
        pos.copy(this.pivot).addScaledVector(right, STYLE.shoulderSide * U);
        pos.y += (STYLE.shoulderDown + down * STYLE.shoulderLiftPerDown) * U;
        pos.addScaledVector(this.look, -back);
        at.copy(pos).addScaledVector(this.look, 10 * U);
        break;
      }
      case 'first': {
        // her eyes: on her head, no easing (the body's own motion is the only bob)
        const a = yaw;   // (no easing in first person)
        this.yaw = a; this.pitch = pitchDeg;
        const head = s.head ? _h.copy(s.head) : _h.set(feet.x, feet.y + 1.6 * U, feet.z);
        pos.copy(head).addScaledVector(fwd(a, _a), STYLE.eyeForward * U); pos.y += STYLE.eyeUp * U;
        lookAlong(a, pitchDeg);
        at.copy(pos).addScaledVector(this.look, 10 * U);
        break;
      }
      case 'sideLeft': case 'sideRight': {
        // square to her side, swinging round with her (eased)
        if (!this.sidePlaced) { this.sideYaw = s.facing; this.sidePlaced = true; }
        this.sideYaw = wrap(this.sideYaw + wrap(s.facing - this.sideYaw) * (1 - Math.exp(-STYLE.sideFollow * dt)));
        const out = style === 'sideLeft' ? -1 : 1;   // her right is (cos, sin) of her facing
        const dist = lerp(STYLE.sideNear, STYLE.sideFar, this.zoom) * U;
        at.set(feet.x, feet.y + STYLE.sideUp * U, feet.z);
        pos.set(at.x + Math.cos(this.sideYaw) * out * dist, at.y, at.z + Math.sin(this.sideYaw) * out * dist);
        break;
      }
      case 'drone': {
        // flown by `fly` (two fingers); its height by the zoom; looking along its own yaw and tilt
        if (!this.dronePlaced) { this.drone.copy(pos); this.dronePlaced = true; }
        const h = lerp(STYLE.droneLow, STYLE.droneHigh, this.zoom) * U;
        this.drone.y += (h - this.drone.y) * k;
        this.drone.x = THREE.MathUtils.clamp(this.drone.x, -4 * U, bounds.w + 4 * U);
        this.drone.z = THREE.MathUtils.clamp(this.drone.z, -4 * U, bounds.h + 4 * U);
        pos.copy(this.drone);
        lookAlong(this.yaw, this.pitch);
        at.copy(pos).addScaledVector(this.look, 10 * U);
        break;
      }
      case 'cinematic': {
        this.shotTime += dt;
        if (this.shotTime > STYLE.shotSeconds) { this.shotTime = 0; this.shot = (this.shot + 1) % SHOTS.length; this.shotYawSet = false; }
        // each shot keeps the way she faced when it began (turning with her spun the camera round her)
        if (!this.shotYawSet) { this.shotYaw = s.facing; this.shotYawSet = true; }
        const shot = SHOTS[this.shot], along = this.shotTime / STYLE.shotSeconds;
        const L = _a.set(-Math.cos(this.shotYaw), 0, -Math.sin(this.shotYaw)), F = _b.set(Math.sin(this.shotYaw), 0, -Math.cos(this.shotYaw));
        const toWorld = (p: readonly number[], drift: number, o: THREE.Vector3) => {
          const x = p[0] + shot.drift[0] * drift, y = p[1] + shot.drift[1] * drift, z = p[2] + shot.drift[2] * drift;
          return o.copy(feet).addScaledVector(L, x * U).addScaledVector(F, z * U).setY(feet.y + y * U);
        };
        toWorld(shot.from, (along - 0.5) * STYLE.shotDrift, pos);
        toWorld(shot.at, 0, at);
        break;
      }
    }
    pos.y = Math.max(pos.y, STYLE.floor * U);   // never under the floor
    cam.lookAt(at);
    this.lookYaw = Math.atan2(at.x - pos.x, -(at.z - pos.z));
  }
}
const _f = new THREE.Vector3(), _h = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
