/* =====================================================================
   v0.3.92 THE HQ COMMAND TOWER (Joshua, Phase 2, 2026-12-12; Trello 03.05).

   Each HQ keeps its footprint and grows upward: a glass command room 5 m
   up (2.7 m to its ceiling), reached by a glass elevator in the HQ's REAR
   corner (away from the field, on the side nearer the room's wall), and
   a rooftop paint launcher the seated operator aims with a joystick.

   Here: the game rules (positions, the ride, the seat, the launcher). The
   look is render/towerModel.ts; both read TOWER_LOCAL so they agree.

   LOCAL FRAME: x across the HQ, z with −z toward the field (forward),
   origin the HQ's centre; Team Orange's tower as is, Team Lettuce's
   turned round (its HQ is the 180° mirror of Orange's).

   A TRIP is scripted (no free walking in a 1 m cab): going up, the doors
   open, she steps in, the doors close, it rides (eased, TOWER.rideSec),
   the doors open, she walks to the seat and sits. Coming down is the
   reverse. One rider at a time; a second waits at the call spot. The
   launcher fires the team's tower weapon (config.ts `towerLauncher`,
   editable in the Developer menu like any weapon): its own magazine,
   refilled by the HQ's automatic supply after its reload delay.

   GDM transfer kit (coming later: movement controller, vitals, seating /
   eating): the seat is a plain "seat point" (where, which way, height),
   so GDM's sit / rest / eat interactions can use it as it is.
   ===================================================================== */
import { CONFIG, TEAM, type TeamId } from './config';
import { U } from './bodies';
import type { Solid } from './bodies';
import { Weapon } from './weapon';
import type { WeaponStats } from './config';

/** GAME TUNING (seconds, metres, degrees). */
export const TOWER = {
  /** the command room's floor above the ground, and its ceiling height (m) */
  roomFloorM: 5.0, ceilingM: 2.7,
  /** v0.3.94 (Joshua): the rooftop launcher stands this much higher, on a mast (m) */
  launcherMastM: 1.0,
  /** the ride, the doors, stepping in / out, walking to the seat, sitting down / standing up (s) */
  rideSec: 3.0, doorSec: 0.8, boardSec: 1.0, toSeatSec: 1.6, sitSec: 1.0, exitSec: 1.0,
  /** the rooftop launcher: its weapon (config.ts), how fast the joystick turns it (°/s) and moves its aim (tiles/s) */
  launcherWeapon: 'towerLauncher',
  turnDegPerSec: 90, aimTilesPerSec: 18,
  /** Auto in the seat fires once the launcher points within this of its target (°), and turns it this fast (°/s) */
  aiFireWithinDeg: 3, aiTurnDegPerSec: 140,
  /** how near the call spot (room units) she must be to start the ride */
  callRadius: 8,
};

/** The tower's parts in the local frame (room units; 6-tile HQ = 84 square, its floor 5 units up). */
export const TOWER_LOCAL = {
  /** the elevator shaft (rear-left corner; door on its front, −z, side) */
  shaft: { x0: -42, x1: -9, z0: 9, z1: 42 },
  /** where she waits for it (in front of its door) and stands in the cab */
  call: { x: -25.5, z: -4 },
  cab: { x: -25.5, z: 25.5 },
  /** the seat (facing the field, −z) and the room's half size (it overhangs the HQ a little: 3.0 m square) */
  seat: { x: 6, z: 10 },
  /** the console's middle (in front of the seat: in her reach, her knees under its top) */
  console: { x: 6, z: -10 },
  roomHalf: 54.5,
  /** the rooftop launcher's turning centre, and its barrel's reach to the muzzle */
  launcher: { x: 0, z: 0, reach: 26 },
};
export const roomFloor = () => TOWER.roomFloorM * U;
export const launcherHeight = () => (TOWER.roomFloorM + TOWER.ceilingM + TOWER.launcherMastM) * U + 19;   // (its barrel's height)
/** v0.3.94 how far down the launcher's barrel tips to reach a spot `dist` away (radians, below level) */
export const launcherTilt = (dist: number) => Math.atan2(launcherHeight(), Math.max(1, dist));

/** a base's centre and its mirror (1 Orange, −1 Lettuce: turned round) */
export function towerFrame(b: { team: TeamId; col: number; row: number; w: number; h: number }): { x: number; y: number; m: 1 | -1 } {
  const g = CONFIG.grid;
  return { x: g.originX + (b.col + b.w / 2) * g.tile, y: g.originY + (b.row + b.h / 2) * g.tile, m: b.team === TEAM.ORANGE ? 1 : -1 };
}
/** local (x, z) → room (x, y) */
export function toWorld(f: { x: number; y: number; m: number }, lx: number, lz: number): { x: number; y: number } {
  return { x: f.x + f.m * lx, y: f.y + f.m * lz };
}
/** the solid shaft (at ground level everyone walks round it) */
export function shaftSolid(f: { x: number; y: number; m: number }): Solid {
  const s = TOWER_LOCAL.shaft, a = toWorld(f, s.x0, s.z0), b = toWorld(f, s.x1, s.z1);
  return { l: Math.min(a.x, b.x), r: Math.max(a.x, b.x), t: Math.min(a.y, b.y), b: Math.max(a.y, b.y), kind: 'pillar' };
}

export type TripStep = 'open' | 'board' | 'close' | 'up' | 'openTop' | 'toSeat' | 'sit'
  | 'stand' | 'toCab' | 'closeTop' | 'down' | 'openBottom' | 'exit';
const UP: [TripStep, keyof typeof TOWER][] = [['open', 'doorSec'], ['board', 'boardSec'], ['close', 'doorSec'], ['up', 'rideSec'], ['openTop', 'doorSec'], ['toSeat', 'toSeatSec'], ['sit', 'sitSec']];
const DOWN: [TripStep, keyof typeof TOWER][] = [['stand', 'sitSec'], ['toCab', 'toSeatSec'], ['closeTop', 'doorSec'], ['down', 'rideSec'], ['openBottom', 'doorSec'], ['exit', 'exitSec']];
export const tripLength = (dir: 'up' | 'down') => (dir === 'up' ? UP : DOWN).reduce((n, [, k]) => n + (TOWER[k] as number), 0);

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * One competitor's place in the tower: 'ground' (not in it), on a TRIP up or down (`t` seconds in), or 'seated'.
 * `want`: where they are headed ('tower' / 'ground'), set by their role, the tower button or the AI.
 */
/** v0.3.93 a competitor's ROLE (Phase 3): on the ground (Ground Commander) or up in the HQ tower (Tower Operator) */
export type Role = 'ground' | 'tower';

export interface TowerState { at: 'ground' | 'trip' | 'seated'; dir: 'up' | 'down'; t: number; want: 'tower' | 'ground' }
export const freshTowerState = (): TowerState => ({ at: 'ground', dir: 'up', t: 0, want: 'ground' });

/** Where a trip has her `t` seconds in: position (local), height above the ground, sit weight, the lift's height and doors. */
export function tripPose(dir: 'up' | 'down', t: number): { lx: number; lz: number; z: number; sit: number; lift: number; doors: number; step: TripStep; done: boolean } {
  const L = TOWER_LOCAL, H = roomFloor();
  const steps = dir === 'up' ? UP : DOWN;
  let from = 0;
  for (const [step, key] of steps) {
    const len = TOWER[key] as number;
    if (t < from + len) {
      const k = len > 0 ? (t - from) / len : 1, e = ease(k);
      switch (step) {
        case 'open': return { lx: L.call.x, lz: L.call.z, z: 0, sit: 0, lift: 0, doors: e, step, done: false };
        case 'board': return { lx: L.call.x, lz: L.call.z + (L.cab.z - L.call.z) * e, z: 0, sit: 0, lift: 0, doors: 1, step, done: false };
        case 'close': return { lx: L.cab.x, lz: L.cab.z, z: 0, sit: 0, lift: 0, doors: 1 - e, step, done: false };
        case 'up': return { lx: L.cab.x, lz: L.cab.z, z: H * e, sit: 0, lift: H * e, doors: 0, step, done: false };
        case 'openTop': return { lx: L.cab.x, lz: L.cab.z, z: H, sit: 0, lift: H, doors: e, step, done: false };
        case 'toSeat': return { lx: L.cab.x + (L.seat.x - L.cab.x) * e, lz: L.cab.z + (L.seat.z - L.cab.z) * e, z: H, sit: 0, lift: H, doors: 1 - e, step, done: false };
        case 'sit': return { lx: L.seat.x, lz: L.seat.z, z: H, sit: e, lift: H, doors: 0, step, done: false };
        case 'stand': return { lx: L.seat.x, lz: L.seat.z, z: H, sit: 1 - e, lift: H, doors: e, step, done: false };
        case 'toCab': return { lx: L.seat.x + (L.cab.x - L.seat.x) * e, lz: L.seat.z + (L.cab.z - L.seat.z) * e, z: H, sit: 0, lift: H, doors: 1, step, done: false };
        case 'closeTop': return { lx: L.cab.x, lz: L.cab.z, z: H, sit: 0, lift: H, doors: 1 - e, step, done: false };
        case 'down': return { lx: L.cab.x, lz: L.cab.z, z: H * (1 - e), sit: 0, lift: H * (1 - e), doors: 0, step, done: false };
        case 'openBottom': return { lx: L.cab.x, lz: L.cab.z, z: 0, sit: 0, lift: 0, doors: e, step, done: false };
        case 'exit': return { lx: L.cab.x, lz: L.cab.z + (L.call.z - L.cab.z) * e, z: 0, sit: 0, lift: 0, doors: 1 - e, step, done: false };
      }
    }
    from += len;
  }
  return dir === 'up'
    ? { lx: L.seat.x, lz: L.seat.z, z: H, sit: 1, lift: H, doors: 0, step: 'sit', done: true }
    : { lx: L.call.x, lz: L.call.z, z: 0, sit: 0, lift: 0, doors: 0, step: 'exit', done: true };
}

/**
 * A team's tower: its lift (height, doors, who rides it) and its rooftop launcher (where it points: a TOTL angle and
 * a distance from the launcher, room units). Saved with the match.
 */
export class Tower {
  /** the lift's height above the ground and its doors (0 shut .. 1 open); the competitor (index) using it, −1 none */
  lift = { y: 0, doors: 0, rider: -1 };
  /** the launcher's aim (TOTL angle, distance from its centre), its operator (index, −1 none) */
  launcher = { yaw: 0, dist: 10 * CONFIG.grid.tile, operator: -1 };
  /** the empty lift going to fetch someone: its target height (or null) */
  private going: number | null = null;
  /** the launcher's weapon (its magazine; the HQ's automatic supply refills it after its reload delay) */
  readonly weapon: Weapon;
  constructor(readonly team: TeamId, readonly frame: { x: number; y: number; m: 1 | -1 }, defs: Record<string, WeaponStats>) {
    this.launcher.yaw = frame.m > 0 ? 0 : Math.PI;   // (facing the field)
    this.weapon = new Weapon(TOWER.launcherWeapon, defs);
  }
  world(lx: number, lz: number): { x: number; y: number } { return toWorld(this.frame, lx, lz); }
  /** the way the seat faces (the field) */
  get seatFacing(): number { return this.frame.m > 0 ? 0 : Math.PI; }
  /** where the launcher's barrel ends (room units, seen from above) */
  muzzle(): { x: number; y: number } {
    const c = this.world(TOWER_LOCAL.launcher.x, TOWER_LOCAL.launcher.z), r = TOWER_LOCAL.launcher.reach, a = this.launcher.yaw;
    return { x: c.x + Math.sin(a) * r, y: c.y - Math.cos(a) * r };
  }
  /** the lift is free and waiting at `y` with nobody in it (it is sent there when not) */
  liftReadyAt(y: number): boolean {
    if (this.lift.rider >= 0) return false;
    if (Math.abs(this.lift.y - y) < 0.01) return true;
    this.going = y;
    return false;
  }
  /** the empty lift travelling to whoever called it (doors shut) */
  step(dt: number): void {
    if (this.lift.rider >= 0 || this.going === null) return;
    this.lift.doors = Math.max(0, this.lift.doors - dt / TOWER.doorSec);
    if (this.lift.doors > 0) return;
    const H = roomFloor(), v = H / TOWER.rideSec, d = this.going - this.lift.y;
    if (Math.abs(d) <= v * dt) { this.lift.y = this.going; this.going = null; } else this.lift.y += Math.sign(d) * v * dt;
  }
  afterRestore(): void { if (this.going === undefined) this.going = null; }
}
