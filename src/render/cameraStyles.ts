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

   v0.3.58 (Joshua: "Do all of them"):
     drone      your usual stick flies it, the right half turns and tilts it,
                ▲ ▼ its height (game.ts); W A S D / U O on a keyboard
     cinematic  a DIRECTOR that follows the match: her, the opponent, both of
                them, the whole arena, and a cut to the action (a big hit,
                equipment destroyed, the lead changing hands); 3–8 s a shot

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
  /** v0.3.64 how quickly first person's eye height follows her head (a second: lower = steadier) */
  eyeSteady: 6,
  /** TOP: distance (closest, furthest). */
  topNear: 5, topFar: 30,
  /** SIDE: distance (closest, furthest), the height it stands and looks at, how quickly it follows her turning. */
  sideNear: 1.8, sideFar: 7, sideUp: 0.95, sideFollow: 4,
  /** DRONE: height over the floor (lowest, highest). */
  droneLow: 2.5, droneHigh: 25,
  /** DRONE (v0.3.58): flying speed (m/s, more when higher), climb (zoom a second), "Back to her" (behind, metres). */
  droneSpeed: 3.5, droneClimb: 0.45, droneHomeBack: 7,
  /** DRONE track her: the height on her it looks at. */
  droneTrackAt: 1.1,
  /** CINEMATIC: seconds per shot, and how far it drifts during one. */
  shotSeconds: 6, shotDrift: 0.9,
  /** CINEMATIC DIRECTOR (v0.3.58): a shot's length (shortest, longest), never cut sooner than this for the action, how
   *  long an action shot lasts, and its circle round the spot (metres away, high, radians a second). */
  shotMin: 4, shotMax: 8, cutAfter: 3, actionSeconds: 4, actionDist: 5.5, actionUp: 3.2, actionTurn: 0.3,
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
  /** v0.3.97 her eyes on her skull (world), for first person (GDM's `eyeView`); unset: from her head bone */
  eye?: THREE.Vector3 | null;
}

/** v0.3.58: what else the cinematic director can film this frame (room units). */
export interface CamScene {
  /** the other competitors (the opponent first) */
  others: CamSubject[];
}
/** v0.3.58: something worth a cut (room units): a big hit, equipment destroyed, the lead changing hands. */
export interface CineEvent { kind: 'impact' | 'down' | 'lead'; x: number; z: number }
/** The director's kinds of shot. */
export type ShotKind = 'hero' | 'rival' | 'duel' | 'wide' | 'action';
/** The order it goes through them (rival and duel skipped with nobody else). */
const PLAN: readonly ShotKind[] = ['hero', 'duel', 'rival', 'hero', 'wide', 'duel'];
const EVENT_RANK: Record<CineEvent['kind'], number> = { impact: 1, lead: 2, down: 3 };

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
  /** v0.3.64 first person's eased eye height */
  private eyeY: number | null = null;
  readonly drone = new THREE.Vector3(); private dronePlaced = false;
  private shot = 0; private shotTime = 0; private shotYaw = 0; private shotYawSet = false;
  private readonly look = new THREE.Vector3();
  /** v0.3.58 DRONE: the fly stick this frame (x right, y forward, -1..1, game.ts), and whether it keeps looking at her. */
  readonly droneInput = { x: 0, y: 0 };
  /** (v0.3.58: kept simple, Joshua: it looks where you turn it) */
  droneTrack = false;
  private homeNext = false;
  /** v0.3.58 CINEMATIC DIRECTOR: the kind of shot on, how long it lasts, where it is in its plan, the event waiting. */
  shotKind: ShotKind = 'hero';
  private shotLen: number = STYLE.shotSeconds;
  private planAt = 0; private heroShot = 0; private rivalShot = 0; private wideEnd = 0;
  private pending: CineEvent | null = null;
  private readonly spot = new THREE.Vector3();
  private readonly droneLook = new THREE.Vector3();
  private seed = 1;
  private duelFromHer = false;

  /** A new style (or a new match): everything starts where it should, at once. */
  reset(): void {
    this.placed = false; this.sidePlaced = false; this.eyeY = null; this.dronePlaced = false; this.shot = 0; this.shotTime = 0; this.shotYawSet = false;
    this.shotKind = 'hero'; this.shotLen = STYLE.shotSeconds; this.planAt = 0; this.heroShot = 0; this.rivalShot = 0; this.pending = null; this.seed = 1;
  }
  /** CINEMATIC: which shot is on (for tests and the readout). */
  get shotIndex(): number { return this.shot; }
  /** v0.3.58 DRONE: put it back behind her, at the height it has. */
  droneHome(): void { this.homeNext = true; }
  /** v0.3.58 CINEMATIC: something happened (kept until the shot on has run `cutAfter`; the bigger kind wins). */
  note(ev: CineEvent): void {
    if (!this.pending || EVENT_RANK[ev.kind] >= EVENT_RANK[this.pending.kind]) this.pending = { ...ev };
  }
  /** a steady pseudo-random 0..1 (the same match films the same way) */
  private rand(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  /**
   * Put `cam` where `style` wants it. yaw (radians, game angle), pitch (degrees, STYLE_PITCH's meaning) and zoom (0..1)
   * are what the player set; the camera eases toward them (first person: at once).
   */
  place(dt: number, cam: THREE.PerspectiveCamera, style: Exclude<CamStyle, 'tactical'>, s: CamSubject, yaw: number, pitchDeg: number, zoom: number, bounds: { w: number; h: number }, smooth = 1, scene: CamScene | null = null): void {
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
        // v0.3.97 GDM's first person: AT HER EYES on her skull, which her head carries as it bows to where you look
        //   (humanCharacter.ts `tipHead`, `eyeWorld`): fixed to it, no easing (Joshua: "the eye position is too high")
        //   (its height still eased, v0.3.64: her steps bob her skull; her head's turn is held steady, `steadyHead`)
        if (s.eye) pos.copy(s.eye);
        else {
          const head = s.head ? _h.copy(s.head) : _h.set(feet.x, feet.y + 1.6 * U, feet.z);
          pos.copy(head).addScaledVector(fwd(a, _a), STYLE.eyeForward * U); pos.y += STYLE.eyeUp * U;
        }
        // v0.3.64 (Joshua: "a head bob up and down"): the eyes' height follows her head smoothly (her steps and the
        //   recoil bobbed the whole view); across, it stays exactly on her head
        if (this.eyeY === null || Math.abs(pos.y - this.eyeY) > 0.5 * U) this.eyeY = pos.y;
        else this.eyeY += (pos.y - this.eyeY) * (1 - Math.exp(-STYLE.eyeSteady * dt));
        pos.y = this.eyeY;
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
        // flown by two fingers and (v0.3.58) its fly stick / keys; its height by the zoom (▲ ▼, pinch)
        if (!this.dronePlaced) { this.drone.copy(pos); this.dronePlaced = true; }
        if (this.homeNext) {
          // back behind her, the way she faces
          this.homeNext = false;
          this.drone.set(feet.x - Math.sin(s.facing) * STYLE.droneHomeBack * U, this.drone.y, feet.z + Math.cos(s.facing) * STYLE.droneHomeBack * U);
        }
        const h = lerp(STYLE.droneLow, STYLE.droneHigh, this.zoom) * U;
        this.drone.y += (h - this.drone.y) * k;
        const ix = this.droneInput.x, iy = this.droneInput.y;
        if (ix || iy) {
          // forward is the way the picture looks; a little faster the higher it is
          const v = STYLE.droneSpeed * U * dt * (0.7 + this.zoom * 1.3), a = this.lookYaw;
          this.drone.x += (Math.cos(a) * ix + Math.sin(a) * iy) * v;
          this.drone.z += (Math.sin(a) * ix - Math.cos(a) * iy) * v;
        }
        this.drone.x = THREE.MathUtils.clamp(this.drone.x, -4 * U, bounds.w + 4 * U);
        this.drone.z = THREE.MathUtils.clamp(this.drone.z, -4 * U, bounds.h + 4 * U);
        pos.copy(this.drone);
        if (this.droneTrack) {
          // track her: it looks at her wherever it flies (eased, like a real drone's follow-me)
          const target = _h.set(feet.x, feet.y + STYLE.droneTrackAt * U, feet.z);
          this.droneLook.lerp(target, this.droneLook.lengthSq() === 0 ? 1 : 1 - Math.exp(-6 / Math.max(0.1, smooth) * dt));
          at.copy(this.droneLook);
          if (at.distanceToSquared(pos) < (0.5 * U) ** 2) at.z -= U;
        } else {
          lookAlong(this.yaw, this.pitch);
          at.copy(pos).addScaledVector(this.look, 10 * U);
        }
        break;
      }
      case 'cinematic': {
        if (scene) { this.direct(dt, s, scene, bounds, pos, at); break; }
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
    if (style !== 'drone') this.droneLook.set(0, 0, 0);
    cam.lookAt(at);
    this.lookYaw = Math.atan2(at.x - pos.x, -(at.z - pos.z));
  }

  /**
   * v0.3.58 THE CINEMATIC DIRECTOR. Goes through PLAN (her, both of them, the opponent, her, the whole arena, …), each
   * shot 4–8 s; something worth seeing (note) cuts to it once the shot on has run 3 s: equipment destroyed or a big
   * hit → a slow circle round the spot, the lead changing hands → the whole arena.
   */
  private direct(dt: number, s: CamSubject, scene: CamScene, bounds: { w: number; h: number }, pos: THREE.Vector3, at: THREE.Vector3): void {
    const rival = scene.others[0] ?? null;
    this.shotTime += dt;
    const cut = (kind: ShotKind, len: number) => { this.shotKind = kind; this.shotLen = len; this.shotTime = 0; this.shotYawSet = false; };
    if (this.pending && this.shotTime >= STYLE.cutAfter && this.shotKind !== 'action') {
      const ev = this.pending; this.pending = null;
      this.spot.set(ev.x, 0, ev.z);
      this.shot = Math.floor(this.rand() * 4);   // (where round the spot it starts)
      cut(ev.kind === 'lead' ? 'wide' : 'action', ev.kind === 'lead' ? STYLE.shotMin + 1 : STYLE.actionSeconds);
    } else if (this.shotTime >= this.shotLen) {
      let next: ShotKind;
      do { next = PLAN[this.planAt++ % PLAN.length]; } while (!rival && (next === 'rival' || next === 'duel'));
      if (next === 'hero') this.heroShot = (this.heroShot + 1) % SHOTS.length;
      if (next === 'rival') this.rivalShot = (this.rivalShot + 2) % SHOTS.length;
      if (next === 'wide') this.wideEnd ^= 1;
      if (this.pending && this.pending.kind === 'impact') this.pending = null;   // (an old small hit is no longer news)
      cut(next, STYLE.shotMin + this.rand() * (STYLE.shotMax - STYLE.shotMin));
    }
    const along = this.shotTime / this.shotLen;
    const kind = (this.shotKind === 'rival' || this.shotKind === 'duel') && !rival ? 'hero' : this.shotKind;
    switch (kind) {
      case 'hero': case 'rival': {
        // GDM's film shots, on her or on the opponent (each keeps the way its subject faced when it began)
        const who = kind === 'rival' && rival ? rival : s, shot = SHOTS[kind === 'rival' ? this.rivalShot : this.heroShot];
        this.shot = kind === 'rival' ? this.rivalShot : this.heroShot;
        if (!this.shotYawSet) { this.shotYaw = who.facing; this.shotYawSet = true; }
        const feet = _f.set(who.x, who.ground, who.z);
        const L = _a.set(-Math.cos(this.shotYaw), 0, -Math.sin(this.shotYaw)), F = _b.set(Math.sin(this.shotYaw), 0, -Math.cos(this.shotYaw));
        const toWorld = (p: readonly number[], drift: number, o: THREE.Vector3) => {
          const x = p[0] + shot.drift[0] * drift, y = p[1] + shot.drift[1] * drift, z = p[2] + shot.drift[2] * drift;
          return o.copy(feet).addScaledVector(L, x * U).addScaledVector(F, z * U).setY(feet.y + y * U);
        };
        toWorld(shot.from, (along - 0.5) * STYLE.shotDrift, pos);
        toWorld(shot.at, 0, at);
        break;
      }
      case 'duel': {
        // both of them: from behind one, a little to the side, looking past them at the other (a tall phone's picture
        // is narrow, so the two are lined up along it rather than side by side); each duel shot swaps whose back it is
        if (!this.shotYawSet) { this.shotYaw = this.rand() < 0.5 ? -1 : 1; this.shotYawSet = true; this.duelFromHer = !this.duelFromHer; }
        const near = this.duelFromHer ? s : rival!, far = this.duelFromHer ? rival! : s;
        const a = _a.set(near.x, near.ground, near.z), b = _b.set(far.x, far.ground, far.z);
        const gap = Math.max(0.5 * U, Math.hypot(b.x - a.x, b.z - a.z));
        const dx = (b.x - a.x) / gap, dz = (b.z - a.z) / gap, side = this.shotYaw;
        const back = (3.2 + along * 0.8) * U, out = 1.3 * U;
        pos.set(a.x - dx * back - dz * side * out, a.y + (2.1 + Math.min(4, gap / U * 0.12)) * U, a.z - dz * back + dx * side * out);
        at.set(a.x + dx * Math.min(gap * 0.6, 8 * U), a.y + 1.1 * U, a.z + dz * Math.min(gap * 0.6, 8 * U));
        break;
      }
      case 'wide': {
        // the whole arena, from high over one end, drifting across: who holds how much
        const end = this.wideEnd ? -1 : 1;
        pos.set(bounds.w * (0.5 + (along - 0.5) * 0.5), Math.max(bounds.w, bounds.h) * 0.42, bounds.h * 0.5 + end * bounds.h * 0.62);
        at.set(bounds.w * 0.5, 0, bounds.h * 0.5 - end * bounds.h * 0.05);
        break;
      }
      case 'action': {
        // a slow circle round where it happened, looking at the spot
        const a0 = this.shot * Math.PI / 2 + this.shotTime * STYLE.actionTurn;
        pos.set(this.spot.x + Math.sin(a0) * STYLE.actionDist * U, STYLE.actionUp * U, this.spot.z + Math.cos(a0) * STYLE.actionDist * U);
        at.set(this.spot.x, 0.6 * U, this.spot.z);
        break;
      }
    }
  }
}
const _f = new THREE.Vector3(), _h = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
