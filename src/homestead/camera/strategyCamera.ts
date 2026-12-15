// ============================================================================
// strategyCamera.ts -- THE STRATEGY VIEW: a high camera over the farm, as RollerCoaster Tycoon 3 and mobile strategy
// games look at their maps (Joshua, 2026-12-12, TOTL card 02.02: "Viewable from a high-altitude strategy camera, similar
// to RCT3 and mobile strategy games").
//
// It does not move the character: she stays where she was left, and the view flies over the map on its own.
//   ONE FINGER DRAGGED   pans the map (the ground follows the finger)
//   TWO FINGERS PINCHED  zoom: from 30 m up to 900 m (the wheel too)
//   THE MOVE STICK       pans the map, faster the higher the camera is
//   THE CAMERA STICK     left and right turns the view round; up and down tilts it (25 to 89 degrees down)
// It opens looking north (Team Orange) or south (Team Lettuce: its whole map is turned half round), down at the
// character, at 55 degrees, 180 m up. Closed, the game's own camera carries on as it was.
//
// How it is placed: a point on the ground it looks at (`focus`), how high over that point it is (`height`), the way its
// view faces across the map (`heading`, a compass angle: the view's "up" on the screen) and how far it looks down
// (`tilt`). The camera is kept over the ground and over the map's land.
// ============================================================================
import * as THREE from 'three';

/** GAME TUNING: the strategy view's limits and speeds. */
export const STRATEGY = {
  /** the closest the camera comes to the spot it looks at, and the highest it goes over it (metres) */
  lowest: 30,
  highest: 900,
  /** where it opens: 180 m up, looking 55 degrees down */
  startHeight: 180,
  startTilt: 55 * (Math.PI / 180),
  /** how far down it may look: 25 degrees (across the land) to 89 (straight down) */
  tiltLeast: 25 * (Math.PI / 180),
  tiltMost: 89 * (Math.PI / 180),
  /** the camera stick, pushed all the way: turns the view this fast (radians a second), tilts it this fast */
  turnSpeed: 1.6,
  tiltSpeed: 0.9,
  /** the move stick, pushed all the way: pans this many times the camera's height a second */
  panSpeed: 1.1,
  /** a pinch's or the wheel's step: the height times e^(this x the pinch) */
  zoomStep: 1.4,
  /** the focus is kept within this far of the map's middle (metres: the 1 km farm and 150 m round it) */
  reach: 650,
  /** how quickly the camera follows where it is asked to be (a share of the way each 1/60 s): smooth, never late */
  ease: 0.35,
  /** never into a hill: kept this far over the ground under the camera (metres) */
  clearance: 8,
};
export type CameraLimits = { [K in keyof typeof STRATEGY]: number };

/**
 * v0.3.112 THE FREE CAMERA (Joshua: "If you aren't controlling either character, we should make the available cameras
 * generic like pan, tilt, zoom"): the strategy view's camera at the house's own scale -- 1.5 to 60 m up, opening 9 m
 * up looking 45 degrees down; tilted from 10 degrees (near level) to straight down.
 */
export const FREE_CAMERA: CameraLimits = {
  ...STRATEGY, lowest: 1.5, highest: 60, startHeight: 9, startTilt: 45 * (Math.PI / 180), tiltLeast: 10 * (Math.PI / 180), clearance: 0.6,
};

export class StrategyCamera {
  /** v0.3.112 its limits and speeds: the strategy view's (STRATEGY), or the Free camera's (FREE_CAMERA) */
  constructor(private readonly cfg: CameraLimits = STRATEGY) { this.height = cfg.startHeight; this.tilt = cfg.startTilt; }
  /** Whether the strategy view is in use. */
  on = false;
  /** The ground point it looks at (metres). */
  readonly focus = new THREE.Vector2();
  /** How high over that point (metres). */
  height: number;
  /** The way the view faces across the map, a compass angle (radians; 0 looks toward +z, PI toward -z, north). */
  heading = Math.PI;
  /** How far it looks down from level (radians). */
  tilt: number;
  /** The ground's height under a point (the farm's: farmScene.ts `heightAt`). */
  groundAt: (x: number, z: number) => number = () => 0;

  /** where the camera is drawn from now, eased toward where it is asked to be */
  private readonly drawnAt = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();
  private fresh = true;

  /**
   * Opens it over (x, z), the view's "up" facing `heading` (north for Team Orange, PI; south for Team Lettuce, 0).
   */
  open(x: number, z: number, heading: number): void {
    this.on = true;
    this.focus.set(x, z);
    this.heading = heading;
    this.height = this.cfg.startHeight;
    this.tilt = this.cfg.startTilt;
    this.fresh = true;
  }

  close(): void { this.on = false; }

  /** Metres of ground under one pixel of the screen at the focus, for a camera with this field of view. */
  private metresPerPixel(camera: THREE.PerspectiveCamera, screenHeight: number): number {
    const distance = this.height / Math.sin(this.tilt);
    return (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, screenHeight);
  }

  /**
   * One frame of the player's input: `dragX`, `dragY` the pixels the view was dragged; `pinch` the zoom asked for (as
   * Controls.takeZoom gives it: pinched apart is less than 0); `moveX`, `moveY` the move stick (-1..1, up is +);
   * `lookX`, `lookY` the camera stick (-1..1).
   */
  steer(dt: number, camera: THREE.PerspectiveCamera, screenHeight: number, input: {
    dragX: number; dragY: number; pinch: number; moveX: number; moveY: number; lookX: number; lookY: number;
    /** v0.3.113 turned round and tilted by touch (radians) */
    turn?: number; tiltBy?: number;
  }): void {
    // (the view's own across and ahead on the ground)
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = -fz, rz = fx;   // its right: a quarter turn clockwise from ahead, seen from above
    // DRAGGED: the ground follows the finger (dragging right moves the map right: the view goes left)
    const mpp = this.metresPerPixel(camera, screenHeight);
    // (dragging up the screen moves the ground away: the view comes nearer; a tilted view's ground is foreshortened
    //  ahead by 1 / sin(tilt))
    const ahead = input.dragY * mpp / Math.sin(this.tilt);
    this.focus.x += -input.dragX * mpp * rx + ahead * fx;
    this.focus.y += -input.dragX * mpp * rz + ahead * fz;
    // THE MOVE STICK: pans, faster the higher it is
    const pan = this.cfg.panSpeed * this.height * dt;
    this.focus.x += (input.moveX * rx + input.moveY * fx) * pan;
    this.focus.y += (input.moveX * rz + input.moveY * fz) * pan;
    // PINCHED: its distance from the spot it looks at, as a share of itself (each pinch the same feel near and far);
    // (v0.3.117 `lowest` is the CLOSEST it comes to that spot, not the lowest over it: held at a height, tilting toward
    //  level when zoomed right in could not go lower and backed it away -- Joshua, "when zoomed in Free and I tilt down,
    //  the camera keeps shifting backwards")
    const near = THREE.MathUtils.clamp((this.height / Math.sin(this.tilt)) * Math.exp(input.pinch * this.cfg.zoomStep), this.cfg.lowest, this.cfg.highest / Math.sin(this.tilt));
    this.height = near * Math.sin(this.tilt);
    // (TILTING ORBITS: the camera keeps its distance from the spot it looks at and swings round it -- its height is
    //  distance x sin(tilt), how far back it stands distance x cos(tilt). Kept at a fixed height, a lower tilt flew it
    //  away along the ground: 9 m up at 45 degrees stood 9 m back, at 10 degrees 51 m back -- "zooming backwards".)
    const orbit = this.height / Math.sin(this.tilt);
    // THE CAMERA STICK: turns round, tilts
    this.heading -= input.lookX * Math.abs(input.lookX) * this.cfg.turnSpeed * dt;
    this.tilt = THREE.MathUtils.clamp(this.tilt - input.lookY * Math.abs(input.lookY) * this.cfg.tiltSpeed * dt, this.cfg.tiltLeast, this.cfg.tiltMost);
    // v0.3.113 TURNED AND TILTED BY TOUCH (one finger, or two twisted)
    if (input.turn) this.heading += input.turn;
    if (input.tiltBy) this.tilt = THREE.MathUtils.clamp(this.tilt + input.tiltBy, this.cfg.tiltLeast, this.cfg.tiltMost);
    // (v0.3.117 no floor on its height here: near level and zoomed in it swings down round the spot, the ground's
    //  clearance (`place`) keeping it out of the floor; only its ceiling, and never nearer than `lowest`)
    this.height = Math.min(this.cfg.highest, Math.max(orbit, this.cfg.lowest) * Math.sin(this.tilt));
    // (kept over the map)
    const far = Math.hypot(this.focus.x, this.focus.y);
    if (far > this.cfg.reach) this.focus.multiplyScalar(this.cfg.reach / far);
  }

  /** Puts `camera` where the view is (after the game's own camera has placed it: this one wins while it is on). */
  place(dt: number, camera: THREE.PerspectiveCamera): void {
    const ground = this.groundAt(this.focus.x, this.focus.y);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const back = this.height / Math.tan(this.tilt);
    const want = new THREE.Vector3(this.focus.x - fx * back, ground + this.height, this.focus.y - fz * back);
    // (never into a hill: kept `clearance` over the ground under the camera)
    want.y = Math.max(want.y, this.groundAt(want.x, want.z) + this.cfg.clearance);
    const look = new THREE.Vector3(this.focus.x, ground, this.focus.y);
    if (this.fresh) { this.drawnAt.copy(want); this.lookAt.copy(look); this.fresh = false; }
    const k = 1 - Math.pow(1 - this.cfg.ease, dt * 60);
    this.drawnAt.lerp(want, k);
    this.lookAt.lerp(look, k);
    camera.position.copy(this.drawnAt);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.lookAt);
    camera.updateMatrixWorld();
  }
}
