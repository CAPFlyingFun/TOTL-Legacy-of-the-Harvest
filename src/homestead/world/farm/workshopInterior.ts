// ============================================================================
// workshopInterior.ts -- THE FARM WORKSHOP, WALKABLE: its outside as before (farmScene.ts `hall`: a rounded pearl hall, a
// champagne parapet, a solar roof, the wrench emblem, the side window bands, the big south door), and inside it the
// approved Layout B+ (Trello card 03.12, Joshua), in the workshop's own metres: x from its WEST wall (0 .. 24), z from its
// NORTH wall (0 .. 36), so its big south door is at z = 36, x 6.5 .. 17.5.
//
//   REAR   (z 0.3 .. 13.9)   the Mini Paint TRAINING HALL: its floor zones marked (the Precision Range's lane, the Coverage
//                            Pad and its plinth spot, the Timed Run, a spare bay); each station's kit shown once bought.
//   MIDDLE (z 14.4 .. 20.6)  EQUIPMENT & MAINTENANCE: a glass wall on its north side looking into the hall (a doorway at
//                            x 11.2 .. 13.2), the dark RACK WALL of ten berths on its west wall, the terminal's spot, six
//                            tall lockers (where an outfit will be changed).
//   FRONT  (z 20.9 .. 36)    a solid wall (a doorway at x 15.6 .. 18.0); the MACHINERY BAY west of x 15.3 (empty, a dashed
//                            yellow outline where a lift will go), the yellow-hatched PEDESTRIAN WALKWAY (x 15.3 .. 18.3)
//                            between low yellow rails from the door to the equipment room, the FARM SERVICE corner east.
//
// HOW IT IS DRAWN (for the phone, iPhone 15 Plus at 30 FPS): the shell's walls, the lining, the floor, the inner walls and
// every fixed thing inside are merged into the farm's own batch (farmScene.ts: one draw per material for the whole farm);
// the roof (the shell's top, the parapet, the solar panels, the ceiling) is its own few meshes, hidden while the one
// followed is inside and the camera is above the ceiling (as the house's roof: homesteadScene.ts `view`); the door shut
// and the door rolled up are two small meshes, one shown; each station's kit, the terminal and the course are small
// groups shown once bought; the berths' lights and the racked guns are instanced (their counts set, nothing per frame).
// No lights inside, no new pictures (a few plain colours: `ws_*`).
//
// THE SHELL: the rounded box as before, with the door's opening cut out of its south face (the face and the curve at its
// foot rebuilt round the opening) and its top taken off into the roof. Its faces face out only, and the inside is LINED
// (planes facing in, 0.25 m inside it), so from outside nothing of the inside shows and from inside nothing of the
// outside. The foot's cyan line, which was a slab under the whole hall, is a ring now (the same from outside).
//
// THE API (the career's lead code calls it): `setWorkshopFurnishing` any time (before the farm is built too); the
// interior's places in the world (`WORKSHOP_SPOTS`, the farm scene's metres: x east, z south, as WORKSHOP.x and .z) and in
// the workshop's own metres (`WORKSHOP_LOCAL`); `workshopBlocks` what stops a walker in and round it now.
// ============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HomesteadMaterials } from '../homestead/homesteadMaterials';
import { Batch } from './farmBatch';
import { WORKSHOP, type FarmBlock, type XZ } from './farmLayout';

// ---- THE API --------------------------------------------------------------------------------------------------------------

/** The kinds of gun a berth can hold (the equipment the career buys). */
export type RackedType = 'rapidGun' | 'rifle' | 'scatterGun' | 'miniGun' | 'paintLauncher';

/** What the workshop has: set by the career (`setWorkshopFurnishing`). */
export interface WorkshopFurnishing {
  /** the workshop's key handed over: the big door open, the inside walkable */
  open: boolean;
  /** the equipment terminal bought */
  terminal: boolean;
  /** berths bought (0 .. 10): bays 0 .. berths-1 lit and usable, the rest dark; bays 8 and 9 marked reserved until bought */
  berths: number;
  /** a gun in a berth (a silhouette, coloured by its kind), glowing cyan while it is being cleaned */
  racked: { berth: number; type: RackedType; cleaning: boolean }[];
  /** each station's kit, once bought: precision = target boards on rails and a red firing line; coverage = the raised
   *  6 x 6 plinth; timedRun = grey movable partitions and target posts */
  stations: { precision: boolean; coverage: boolean; timedRun: boolean };
  /** the timed course: cyan start/finish and split gates, a timing board over the hall */
  course: boolean;
}

/** Nothing bought, the door shut (as the workshop was before it had an inside). */
export const WORKSHOP_EMPTY: Readonly<WorkshopFurnishing> = Object.freeze({
  open: false, terminal: false, berths: 0, racked: [], stations: { precision: false, coverage: false, timedRun: false }, course: false,
});

/** The berths on the rack wall. */
export const BERTHS = 10;
/** Bays from this one on are marked reserved (dashed, dim) until bought. */
export const RESERVED_FROM = 8;

let current: WorkshopFurnishing = copyOf(WORKSHOP_EMPTY);
let built: Built | null = null;
let blocksNow: FarmBlock[] = [];

function copyOf(f: WorkshopFurnishing): WorkshopFurnishing {
  return {
    open: !!f.open, terminal: !!f.terminal,
    berths: Math.max(0, Math.min(BERTHS, Math.floor(Number(f.berths) || 0))),
    racked: (f.racked ?? []).filter((r) => r && Number.isInteger(r.berth) && r.berth >= 0 && r.berth < BERTHS).map((r) => ({ berth: r.berth, type: r.type, cleaning: !!r.cleaning })),
    stations: { precision: !!f.stations?.precision, coverage: !!f.stations?.coverage, timedRun: !!f.stations?.timedRun },
    course: !!f.course,
  };
}

/**
 * What the workshop has now (cheap: visibility and instance counts; any time, before the farm is built too, when it is
 * kept until the farm is built). The colliders change with it at once.
 */
export function setWorkshopFurnishing(f: WorkshopFurnishing): void {
  current = copyOf(f);
  blocksNow = blocksFor(current);
  if (built) apply(built, current);
}
/** What the workshop has now (a copy). */
export function getWorkshopFurnishing(): WorkshopFurnishing { return copyOf(current); }

// ---- ITS METRES -------------------------------------------------------------------------------------------------------------

/** The workshop's north-west corner in the world (its own metres start there). */
const X0 = WORKSHOP.x - WORKSHOP.w / 2, Z0 = WORKSHOP.z - WORKSHOP.d / 2;
/** A point in the workshop's own metres (x from its west wall, z from its north wall) in the world. */
export const workshopToWorld = (lx: number, lz: number): XZ => ({ x: X0 + lx, z: Z0 + lz });
/** A world point in the workshop's own metres. */
export const worldToWorkshop = (x: number, z: number): XZ => ({ x: x - X0, z: z - Z0 });

/** GAME TUNING: the shell and the rooms (metres, the workshop's own). */
export const WS = Object.freeze({
  /** the shell: as farmScene.ts `hall` (6.8 m tall, its edges rounded 1.4 m) */
  height: 6.8, round: 1.4,
  /** the lining, this far inside the shell; the ceiling's height */
  inset: 0.25, ceiling: 5.6,
  /** THE SHELL'S ROUNDED FOOT: below `foot` m the shell curves in (to 1.4 m in at the ground), so anything solid nearer
   *  the outer walls than `clear` there would show outside, under the curve; the floor stops at `floor` in (the cyan
   *  ring covers the rest, a kick plate under its inner edge) */
  foot: 0.6, clear: 1.0, floor: 0.86,
  /** the big south door: its opening (x), its height, its frame's width and header */
  door: { x0: 6.5, x1: 17.5, h: 4.8, frame: 0.4, header: 0.5 },
  /** the training hall's glass wall and its doorway */
  glass: { z0: 13.9, z1: 14.4, door: [11.2, 13.2] as const, h: 3.5, doorH: 2.4 },
  /** the solid wall between the equipment room and the front, and its doorway */
  wall: { z0: 20.6, z1: 20.9, door: [15.6, 18.0] as const, h: 3.6, doorH: 2.6 },
  /** the walkway (x) and its rails (z) */
  walk: { x0: 15.3, x1: 18.3, z0: 21.2, z1: 35.0, rail: 1.0 },
  /** the rack wall: its depth (x), its bays (z: the first's start, the pitch, each bay's width), their height, and how
   *  high their floor is (it hangs on the wall over a base: below `foot` the shell's rounded foot is outside it) */
  rack: { x0: 0.25, x1: 0.8, z0: 14.7, z1: 20.4, first: 14.8, pitch: 0.56, bay: 0.46, h: 1.9, base: 0.6 },
  /** the terminal's spot, the lockers' bank */
  terminal: { x0: 15.6, x1: 17.0, z0: 17.4, z1: 18.3 },
  lockers: { x0: 18.6, x1: 23.0, z0: 15.0, z1: 15.6, count: 6, w: 0.62, h: 2.05 },
  /** the hall's zones */
  lane: { x0: 0.7, x1: 19.9, z0: 0.7, z1: 4.3, firing: 19.4 },
  coverage: { x0: 0.7, x1: 6.9, z0: 5.0, z1: 12.4, spot: { x: 3.8, z: 8.0, size: 2.3 }, plinth: 6, plinthH: 0.12 },
  timed: { x0: 7.3, x1: 19.9, z0: 5.0, z1: 12.4 },
  spare: { x0: 20.3, x1: 23.3, z0: 0.7, z1: 12.4 },
  /** the machinery bay's future lift (floor marking only) */
  lift: { x0: 1.3, x1: 7.3, z0: 22.2, z1: 31.2 },
  /** the farm service corner */
  service: { x0: 18.3, x1: 23.7, z0: 21.2, z1: 35.7 },
});

/** The middle of berth bay i (the workshop's metres). */
const bayZ = (i: number): number => WS.rack.first + i * WS.rack.pitch + WS.rack.bay / 2;
/** The middle of locker i. */
const lockerX = (i: number): number => WS.lockers.x0 + WS.lockers.w / 2 + i * (WS.lockers.x1 - WS.lockers.x0 - WS.lockers.w) / (WS.lockers.count - 1);

/** The timed run's partitions (each a run along z at one x: x, z0, z1) and target posts (x, z). */
const PARTITIONS: readonly (readonly [number, number, number])[] = [[16.6, 5.0, 9.6], [13.6, 7.8, 12.4], [10.6, 5.0, 9.6]];
const TARGET_POSTS: readonly (readonly [number, number])[] = [[15.1, 11.4], [12.1, 6.0], [9.1, 11.4], [8.1, 6.1]];
/** The course's gates: start/finish, then the splits (x; each spans the run's width). */
const GATES: readonly number[] = [18.7, 15.1, 12.1];
/** The precision range's target boards: on rails at these z, this far along (x). */
const BOARDS: readonly (readonly [number, number])[] = [[3.5, 1.6], [6.5, 2.5], [4.8, 3.4]];

/** THE INTERIOR'S PLACES in the workshop's own metres (x from the west wall, z from the north wall). */
export const WORKSHOP_LOCAL = Object.freeze({
  /** just outside the big door, and just inside it */
  doorOutside: { x: 12, z: 37.6 }, doorInside: { x: 12, z: 34.8 },
  /** the walkway: where it starts inside the door, its middle, and the equipment room's doorway at its end */
  walkwayStart: { x: 16.8, z: 34.8 }, walkway: { x: 16.8, z: 28.4 }, equipmentDoor: { x: 16.8, z: 20.75 },
  /** the terminal (its middle) and where one stands to use it (south of it, facing north) */
  terminal: { x: 16.3, z: 17.85 }, terminalStand: { x: 16.3, z: 18.95 },
  /** berth i: the bay's middle, and where one stands in front of it (facing west) */
  rack: Array.from({ length: BERTHS }, (_, i) => ({ x: 0.55, z: bayZ(i) })),
  rackStand: Array.from({ length: BERTHS }, (_, i) => ({ x: 1.45, z: bayZ(i) })),
  /** locker i: its middle, and where one stands in front of it (facing north) */
  lockers: Array.from({ length: WS.lockers.count }, (_, i) => ({ x: lockerX(i), z: (WS.lockers.z0 + WS.lockers.z1) / 2 })),
  lockerStand: Array.from({ length: WS.lockers.count }, (_, i) => ({ x: lockerX(i), z: WS.lockers.z1 + 0.7 })),
  /** the training hall's doorway in the glass wall */
  hallDoor: { x: 12.2, z: 14.15 },
  /** the precision range: the middle of its firing line (facing west, down the lane) */
  precisionFiringLine: { x: WS.lane.firing + 0.25, z: (WS.lane.z0 + WS.lane.z1) / 2 },
  /** the coverage pad's plinth spot */
  coveragePlinth: { x: WS.coverage.spot.x, z: WS.coverage.spot.z },
  /** the timed run's start (and finish), just east of its start gate */
  timedRunStart: { x: 19.3, z: 8.7 },
  /** the spare bay's middle */
  spareBay: { x: 21.8, z: 6.5 },
  /** the machinery bay's future lift's middle, and the farm service corner's */
  machineryLift: { x: 4.3, z: 26.7 }, serviceCorner: { x: 21.0, z: 28.4 },
});

const toW = (p: XZ): XZ => workshopToWorld(p.x, p.z);
/** THE INTERIOR'S PLACES in the world (the farm scene's metres, as WORKSHOP.x and .z and the walkers' feet). */
export const WORKSHOP_SPOTS = Object.freeze({
  doorOutside: toW(WORKSHOP_LOCAL.doorOutside), doorInside: toW(WORKSHOP_LOCAL.doorInside),
  walkwayStart: toW(WORKSHOP_LOCAL.walkwayStart), walkway: toW(WORKSHOP_LOCAL.walkway), equipmentDoor: toW(WORKSHOP_LOCAL.equipmentDoor),
  terminal: toW(WORKSHOP_LOCAL.terminal), terminalStand: toW(WORKSHOP_LOCAL.terminalStand),
  rack: WORKSHOP_LOCAL.rack.map(toW), rackStand: WORKSHOP_LOCAL.rackStand.map(toW),
  lockers: WORKSHOP_LOCAL.lockers.map(toW), lockerStand: WORKSHOP_LOCAL.lockerStand.map(toW),
  hallDoor: toW(WORKSHOP_LOCAL.hallDoor), precisionFiringLine: toW(WORKSHOP_LOCAL.precisionFiringLine),
  coveragePlinth: toW(WORKSHOP_LOCAL.coveragePlinth), timedRunStart: toW(WORKSHOP_LOCAL.timedRunStart),
  spareBay: toW(WORKSHOP_LOCAL.spareBay), machineryLift: toW(WORKSHOP_LOCAL.machineryLift), serviceCorner: toW(WORKSHOP_LOCAL.serviceCorner),
});

/** Is a world point inside the workshop's walls (its lining)? */
export function insideWorkshop(x: number, z: number): boolean {
  const l = worldToWorkshop(x, z);
  return l.x > WS.inset && l.x < WORKSHOP.w - WS.inset && l.z > WS.inset && l.z < WORKSHOP.d - WS.inset;
}

// ---- WHAT STOPS A WALKER ------------------------------------------------------------------------------------------------------

/** A solid box from the workshop's own metres. */
const blk = (name: string, x0: number, x1: number, z0: number, z1: number): FarmBlock => {
  const c = workshopToWorld((x0 + x1) / 2, (z0 + z1) / 2);
  return { x: c.x, z: c.z, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, yaw: 0, name };
};

function blocksFor(f: WorkshopFurnishing): FarmBlock[] {
  const W = WORKSHOP.w, D = WORKSHOP.d;
  // shut: the whole hall, solid (as it was)
  if (!f.open) return [{ x: WORKSHOP.x, z: WORKSHOP.z, hw: W / 2, hd: D / 2, yaw: 0, name: 'workshop' }];
  const out: FarmBlock[] = [
    // the shell's walls (the south one either side of the door, its frame too)
    blk('workshop wall', 0, 0.3, 0, D), blk('workshop wall', W - 0.3, W, 0, D), blk('workshop wall', 0, W, 0, 0.3),
    blk('workshop wall', 0, WS.door.x0, D - 0.3, D + 0.3), blk('workshop wall', WS.door.x1, W, D - 0.3, D + 0.3),
    // the glass wall and the solid wall, either side of their doorways
    blk('workshop glass', 0.3, WS.glass.door[0], WS.glass.z0, WS.glass.z1), blk('workshop glass', WS.glass.door[1], W - 0.3, WS.glass.z0, WS.glass.z1),
    blk('workshop wall', 0.3, WS.wall.door[0], WS.wall.z0, WS.wall.z1), blk('workshop wall', WS.wall.door[1], W - 0.3, WS.wall.z0, WS.wall.z1),
    // the walkway's rails (open at the door)
    blk('workshop rail', WS.walk.x0 - 0.05, WS.walk.x0 + 0.05, WS.walk.z0, WS.walk.z1), blk('workshop rail', WS.walk.x1 - 0.05, WS.walk.x1 + 0.05, WS.walk.z0, WS.walk.z1),
    // the rack wall, the lockers, the service corner's benches
    blk('workshop rack', 0.3, WS.rack.x1, WS.rack.z0, WS.rack.z1),
    blk('workshop lockers', WS.lockers.x0, WS.lockers.x1, WS.lockers.z0, WS.lockers.z1),
    ...BENCHES.map(([x0, x1, z0, z1]) => blk('workshop bench', x0, x1, z0, z1)),
  ];
  if (f.terminal) out.push(blk('workshop terminal', WS.terminal.x0, WS.terminal.x1, WS.terminal.z0, WS.terminal.z1));
  if (f.stations.precision) for (const [x, z] of BOARDS) out.push(blk('workshop target', x - 0.06, x + 0.06, z - 0.42, z + 0.42));
  if (f.stations.timedRun) {
    for (const [x, z0, z1] of PARTITIONS) out.push(blk('workshop partition', x - 0.08, x + 0.08, z0, z1));
    for (const [x, z] of TARGET_POSTS) out.push(blk('workshop post', x - 0.12, x + 0.12, z - 0.12, z + 0.12));
  }
  if (f.course) for (const x of GATES) for (const z of [WS.timed.z0 + 0.15, WS.timed.z1 - 0.15]) out.push(blk('workshop gate', x - 0.09, x + 0.09, z - 0.09, z + 0.09));
  return out;
}
/** The service corner's benches (x0, x1, z0, z1). */
const BENCHES: readonly (readonly [number, number, number, number])[] = [[21.9, 22.7, 23.6, 25.8], [21.9, 22.7, 29.2, 31.4]];

/** What stops a walker in and round the workshop now (shut: the whole hall; open: its walls and what stands inside). */
export function workshopBlocks(): readonly FarmBlock[] { return blocksNow; }
/** Is a world point anywhere near the workshop (its colliders need checking)? */
export function nearWorkshop(x: number, z: number, margin = 1): boolean {
  return Math.abs(x - WORKSHOP.x) < WORKSHOP.w / 2 + margin && Math.abs(z - WORKSHOP.z) < WORKSHOP.d / 2 + margin;
}
blocksNow = blocksFor(current);

// ---- DRAWING HELPERS ------------------------------------------------------------------------------------------------------------

/** A box by its extents in the workshop's own metres. */
function lbox(b: Batch, m: Parameters<Batch['box']>[0], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r = 0): void {
  const c = workshopToWorld((x0 + x1) / 2, (z0 + z1) / 2);
  b.box(m, x1 - x0, y1 - y0, z1 - z0, c.x, (y0 + y1) / 2, c.z, undefined, r);
}
/** A flat rectangle in the workshop's own metres, facing one way: 'up', 'down', '+x', '-x', '+z' or '-z'. */
function lplane(b: Batch, m: Parameters<Batch['box']>[0], facing: 'up' | 'down' | '+x' | '-x' | '+z' | '-z', a0: number, a1: number, b0: number, b1: number, at: number): void {
  // (a0..a1, b0..b1: x and z for a floor or ceiling, at its height; x and y for a +z/-z wall, at its z; z and y for a
  //  +x/-x wall, at its x)
  const g = new THREE.PlaneGeometry(a1 - a0, b1 - b0);
  const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
  if (facing === 'up' || facing === 'down') {
    g.rotateX(facing === 'up' ? -Math.PI / 2 : Math.PI / 2);
    const c = workshopToWorld(ca, cb);
    g.translate(c.x, at, c.z);
  } else if (facing === '+z' || facing === '-z') {
    if (facing === '-z') g.rotateY(Math.PI);
    const c = workshopToWorld(ca, at);
    g.translate(c.x, cb, c.z);
  } else {
    g.rotateY(facing === '+x' ? Math.PI / 2 : -Math.PI / 2);
    const c = workshopToWorld(at, ca);
    g.translate(c.x, cb, c.z);
  }
  b.add(m, g);
}
/** A dashed rectangle's outline on the floor (dash and gap metres), `t` wide. */
function dashedOutline(b: Batch, m: Parameters<Batch['box']>[0], x0: number, x1: number, z0: number, z1: number, t: number, dash: number, gap: number, y = 0.03): void {
  const run = (ax: number, az: number, bx: number, bz: number): void => {
    const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
    for (let s = 0; s < len - 1e-6; s += dash + gap) {
      const e = Math.min(len, s + dash);
      const p = workshopToWorld(ax + ux * s, az + uz * s), q = workshopToWorld(ax + ux * e, az + uz * e);
      b.along(m, p.x, p.z, q.x, q.z, y - 0.012, y, t);
    }
  };
  run(x0, z0, x1, z0); run(x1, z0, x1, z1); run(x1, z1, x0, z1); run(x0, z1, x0, z0);
}
/** A solid rectangle's outline on the floor, `t` wide. */
function outline(b: Batch, m: Parameters<Batch['box']>[0], x0: number, x1: number, z0: number, z1: number, t: number, y = 0.03): void {
  lbox(b, m, x0, x1, y - 0.012, y, z0, z0 + t); lbox(b, m, x0, x1, y - 0.012, y, z1 - t, z1);
  lbox(b, m, x0, x0 + t, y - 0.012, y, z0 + t, z1 - t); lbox(b, m, x1 - t, x1, y - 0.012, y, z0 + t, z1 - t);
}
/** Triangles from points (world) with their normals; each turned to face its normal. */
function surface(b: Batch, m: Parameters<Batch['box']>[0], tris: { p: THREE.Vector3[]; n: THREE.Vector3[] }[]): void {
  const pos: number[] = [], nor: number[] = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), avg = new THREE.Vector3();
  for (const t of tris) {
    e1.subVectors(t.p[1], t.p[0]); e2.subVectors(t.p[2], t.p[0]);
    avg.copy(t.n[0]).add(t.n[1]).add(t.n[2]);
    const order = e1.cross(e2).dot(avg) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const k of order) { pos.push(t.p[k].x, t.p[k].y, t.p[k].z); nor.push(t.n[k].x, t.n[k].y, t.n[k].z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  b.add(m, g);
}

// ---- THE OUTSIDE (the shell, as farmScene.ts `hall` drew it) ---------------------------------------------------------------

/**
 * The shell: the rounded box, its top into `roof`, the rest into `main` with the door's opening cut from its south face
 * (the flat face rebuilt round the opening, the rounded foot either side of it). Its faces face out.
 */
function shell(main: Batch, roof: Batch): void {
  const f = WORKSHOP, H = WS.height, R = WS.round;
  const g = new RoundedBoxGeometry(f.w, H, f.d, 2, R);
  g.translate(f.x, H / 2, f.z);
  const p = g.attributes.position, n = g.attributes.normal;
  const front = f.z + f.d / 2, flatX = f.w / 2 - R;
  const walls: number[][] = [[], []], cap: number[][] = [[], []];
  for (let i = 0; i < p.count; i += 3) {
    let cx = 0, cy = 0, cz = 0, minY = Infinity;
    for (let k = 0; k < 3; k++) { cx += p.getX(i + k) / 3; cy += p.getY(i + k) / 3; cz += p.getZ(i + k) / 3; minY = Math.min(minY, p.getY(i + k)); }
    // (the top: the roof's; the south face's flat middle and the curve at its foot: rebuilt below)
    const into = minY > H - R - 1e-3 ? cap : cz > front - R - 1e-3 && Math.abs(cx - f.x) < flatX + 1e-3 && cy < H - R ? null : walls;
    if (!into) continue;
    for (let k = 0; k < 3; k++) { into[0].push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); into[1].push(n.getX(i + k), n.getY(i + k), n.getZ(i + k)); }
  }
  g.dispose();
  const geo = (a: number[][]): THREE.BufferGeometry => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(a[0], 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(a[1], 3));
    return out;
  };
  main.add('pearl_panel', geo(walls));
  roof.add('pearl_panel', geo(cap));
  // the south face round the door (workshop metres: the flat face spans x R .. w - R, y R .. H - R)
  const d = WS.door, D = f.d;
  lplane(main, 'pearl_panel', '+z', R, d.x0, R, H - R, D);
  lplane(main, 'pearl_panel', '+z', d.x1, f.w - R, R, H - R, D);
  lplane(main, 'pearl_panel', '+z', d.x0, d.x1, d.h, H - R, D);
  // the curve at its foot either side of the door (the rounded box's own four steps round the quarter)
  const steps = [0, Math.atan2(0.2, 0.4), Math.PI / 4, Math.atan2(0.4, 0.2), Math.PI / 2];
  const tris: { p: THREE.Vector3[]; n: THREE.Vector3[] }[] = [];
  for (const [x0, x1] of [[R, d.x0], [d.x1, f.w - R]]) {
    for (let k = 0; k < 4; k++) {
      const at = (lx: number, a: number): { p: THREE.Vector3; n: THREE.Vector3 } => {
        const w = workshopToWorld(lx, D - R + R * Math.sin(a));
        return { p: new THREE.Vector3(w.x, R - R * Math.cos(a), w.z), n: new THREE.Vector3(0, -Math.cos(a), Math.sin(a)) };
      };
      const a = at(x0, steps[k]), bq = at(x1, steps[k]), c = at(x1, steps[k + 1]), e = at(x0, steps[k + 1]);
      tris.push({ p: [a.p, bq.p, c.p], n: [a.n, bq.n, c.n] }, { p: [a.p, c.p, e.p], n: [a.n, c.n, e.n] });
    }
  }
  surface(main, 'pearl_panel', tris);
}

/** The outside's trim (farmScene.ts `hall`, the workshop's: the same pieces, the foot's slab a ring, the door's frame open). */
function exterior(main: Batch, roof: Batch, doorShut: Batch, doorOpen: Batch): void {
  const f = WORKSHOP, H = WS.height;
  shell(main, roof);
  roof.box('champagne_brushed', f.w + 0.4, 0.6, f.d + 0.4, f.x, H - 0.2, f.z, undefined, 0.3);
  // the accent lines: orange under the parapet (the roof's), cyan at the foot: a ring 0.9 m wide (it was a slab under the
  // whole hall; inside the shell its inner edge is hidden, and indoors it is a glowing kick strip along the walls)
  roof.box('neon_orange', f.w + 0.42, 0.07, f.d + 0.42, f.x, H - 0.62, f.z);
  const ow = f.w + 0.06, od = f.d + 0.06, band = 0.9;
  main.box('neon_cyan', ow, 0.05, band, f.x, 0.14, f.z - od / 2 + band / 2);
  main.box('neon_cyan', ow, 0.05, band, f.x, 0.14, f.z + od / 2 - band / 2);
  main.box('neon_cyan', band, 0.05, od - 2 * band, f.x - ow / 2 + band / 2, 0.14, f.z);
  main.box('neon_cyan', band, 0.05, od - 2 * band, f.x + ow / 2 - band / 2, 0.14, f.z);
  // the solar roof: rows of dark panels, tilted to the sun (south)
  for (let z = -f.d / 2 + 3; z <= f.d / 2 - 3; z += 4.2) {
    const panel = new THREE.BoxGeometry(f.w - 4, 0.08, 3.2);
    panel.rotateX(-0.28);
    panel.translate(f.x, H + 0.55, f.z + z);
    roof.add('solar', panel);
  }
  // the south front: the door's frame (two jambs and a header, deep enough to line the opening), the door, an emblem
  const front = f.z + f.d / 2, d = WS.door, dw = d.x1 - d.x0, dh = d.h;
  const fr = d.frame, hz0 = f.d - 0.3, hz1 = f.d + 0.25;
  lbox(main, 'champagne_brushed', d.x0 - fr, d.x0, 0, dh + d.header, hz0, hz1, 0.12);
  lbox(main, 'champagne_brushed', d.x1, d.x1 + fr, 0, dh + d.header, hz0, hz1, 0.12);
  lbox(main, 'champagne_brushed', d.x0 - fr, d.x1 + fr, dh, dh + d.header, hz0, hz1, 0.12);
  // (shut: the roller door in the opening, its slats)
  doorShut.box('graphite_brushed', dw, dh, 0.42, f.x, dh / 2, front + 0.06);
  for (let y = 0.6; y < dh - 0.2; y += 0.6) doorShut.box('rubber', dw - 0.1, 0.04, 0.44, f.x, y, front + 0.07);
  // (open: rolled up into the frame -- its bottom rail tucked under the header, the roll on brackets inside)
  doorOpen.box('graphite_brushed', dw, 0.14, 0.36, f.x, dh - 0.07, front + 0.02);
  doorOpen.box('rubber', dw - 0.1, 0.04, 0.38, f.x, dh - 0.16, front + 0.02);
  const roll = new THREE.CylinderGeometry(0.33, 0.33, dw, 18);
  roll.rotateZ(Math.PI / 2);
  roll.translate(f.x, dh + 0.3, front - 0.62);
  doorOpen.add('graphite_brushed', roll);
  for (const s of [-1, 1]) doorOpen.box('champagne_brushed', 0.08, 0.5, 0.5, f.x + s * (dw / 2 + 0.06), dh + 0.36, front - 0.5);
  main.box('neon_orange', dw + 0.6, 0.06, 0.44, f.x, dh + 0.3, front + 0.08);
  const ey = dh + 1.6;
  const disc = new THREE.CylinderGeometry(1.0, 1.0, 0.2, 28);
  disc.rotateX(Math.PI / 2);
  disc.translate(f.x, ey, front + 0.12);
  main.add('champagne_brushed', disc);
  const ring = new THREE.TorusGeometry(1.0, 0.07, 6, 28);
  ring.translate(f.x, ey, front + 0.22);
  main.add('neon_cyan', ring);
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const bar = new THREE.BoxGeometry(1.5, 0.22, 0.08);
    bar.rotateZ(a);
    bar.translate(f.x, ey, front + 0.25);
    main.add('neon_orange', bar);
  }
  // windows along the sides: a glass band with champagne mullions
  for (const s of [-1, 1]) {
    main.box('glass', 0.06, 1.4, f.d - 8, f.x + s * (f.w / 2 + 0.01), 3.6, f.z);
    for (let z = -f.d / 2 + 4; z <= f.d / 2 - 4 + 1e-6; z += 3.5) main.box('champagne_brushed', 0.1, 1.5, 0.12, f.x + s * (f.w / 2 + 0.02), 3.6, f.z + z);
  }
}

// ---- THE INSIDE --------------------------------------------------------------------------------------------------------------

/** The lining, floor and ceiling, the inner walls and everything fixed inside (into the farm's batch; the ceiling the roof's). */
function interior(main: Batch, roof: Batch): void {
  const W = WORKSHOP.w, D = WORKSHOP.d, I = WS.inset, C = WS.ceiling, d = WS.door;
  // THE LINING: planes facing in (from outside they are not drawn)
  lplane(main, 'pearl_panel', '+z', I, W - I, 0, C, I);
  lplane(main, 'pearl_panel', '+x', I, D - I, 0, C, I);
  lplane(main, 'pearl_panel', '-x', I, D - I, 0, C, W - I);
  lplane(main, 'pearl_panel', '-z', I, d.x0 - d.frame, 0, C, D - I);
  lplane(main, 'pearl_panel', '-z', d.x1 + d.frame, W - I, 0, C, D - I);
  lplane(main, 'pearl_panel', '-z', d.x0 - d.frame, d.x1 + d.frame, d.h + d.header, C, D - I);
  // (a graphite kick plate under the foot's cyan ring's inner edge, all round inside, so the ring reads as a step, not a
  //  shelf: planes facing in, so from outside, under the shell's curve, nothing shows)
  const F = WS.floor;
  lplane(main, 'graphite_brushed', '+z', F, W - F, 0, 0.115, F);
  lplane(main, 'graphite_brushed', '-z', F, W - F, 0, 0.115, D - F);
  lplane(main, 'graphite_brushed', '+x', F, D - F, 0, 0.115, F);
  lplane(main, 'graphite_brushed', '-x', F, D - F, 0, 0.115, W - F);
  // THE FLOOR, and the ceiling with its light panels (the roof's: hidden with it from above)
  lplane(main, 'stone_tile', 'up', F, W - F, F, D - F, 0.02);
  lplane(roof, 'ceiling', 'down', I, W - I, I, D - I, C);
  for (const [z0, z1] of [[1.5, 12.8], [15.6, 19.6], [22.5, 34.5]]) for (const x of [4.5, 12, 19.5]) lbox(roof, 'ceiling_diffuser', x - 0.35, x + 0.35, C - 0.03, C - 0.005, z0, z1);
  // the lining's top edge and corners: a champagne cove line where walls meet the ceiling
  lbox(roof, 'champagne_brushed', I, W - I, C - 0.12, C, I, I + 0.08);
  lbox(roof, 'champagne_brushed', I, W - I, C - 0.12, C, D - I - 0.08, D - I);
  lbox(roof, 'champagne_brushed', I, I + 0.08, C - 0.12, C, I, D - I);
  lbox(roof, 'champagne_brushed', W - I - 0.08, W - I, C - 0.12, C, I, D - I);

  // THE GLASS WALL (the hall's south side): a champagne sill and head, mullions, glass, its doorway
  // (the inner walls meet the lining above the shell's rounded foot; below it they stop WS.clear from the outer walls,
  //  a shadow gap the cyan ring runs through)
  const G = WS.glass, gz = (G.z0 + G.z1) / 2, [gd0, gd1] = G.door, Cl = WS.clear, Ft = WS.foot;
  for (const [x0, x1] of [[I, gd0], [gd1, W - I]]) {
    const lo0 = x0 === I ? Cl : x0, lo1 = x1 === W - I ? W - Cl : x1;
    lbox(main, 'champagne_brushed', lo0, lo1, 0, 0.28, G.z0 + 0.12, G.z1 - 0.12);
    lbox(main, 'glass', lo0, lo1, 0.28, Ft, gz - 0.02, gz + 0.02);
    lbox(main, 'glass', x0, x1, Ft, G.h - 0.12, gz - 0.02, gz + 0.02);
    if (x0 === I) lbox(main, 'champagne_brushed', I, Cl, Ft - 0.08, Ft, G.z0 + 0.12, G.z1 - 0.12);
    if (x1 === W - I) lbox(main, 'champagne_brushed', W - Cl, W - I, Ft - 0.08, Ft, G.z0 + 0.12, G.z1 - 0.12);
    const n = Math.max(1, Math.round((x1 - x0) / 2.3));
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, m0 = Math.max(x0, x - 0.05), m1 = Math.min(x1, x + 0.05);
      // (a mullion against an outer wall starts over the shell's foot; the next one in stands on the floor)
      if (x0 === I && k === 0) { lbox(main, 'champagne_brushed', m0, m1, Ft, G.h, G.z0 + 0.14, G.z1 - 0.14); lbox(main, 'champagne_brushed', Cl, Cl + 0.1, 0, Ft, G.z0 + 0.14, G.z1 - 0.14); }
      else if (x1 === W - I && k === n) { lbox(main, 'champagne_brushed', m0, m1, Ft, G.h, G.z0 + 0.14, G.z1 - 0.14); lbox(main, 'champagne_brushed', W - Cl - 0.1, W - Cl, 0, Ft, G.z0 + 0.14, G.z1 - 0.14); }
      else lbox(main, 'champagne_brushed', m0, m1, 0, G.h, G.z0 + 0.14, G.z1 - 0.14);
    }
  }
  lbox(main, 'champagne_brushed', I, W - I, G.h - 0.12, G.h + 0.1, G.z0 + 0.1, G.z1 - 0.1);
  lbox(main, 'neon_cyan', I, W - I, G.h + 0.1, G.h + 0.14, gz - 0.03, gz + 0.03);
  // (the doorway: champagne posts and lintel, glass over it)
  lbox(main, 'champagne_brushed', gd0, gd1, G.doorH, G.doorH + 0.12, G.z0 + 0.12, G.z1 - 0.12);
  lbox(main, 'glass', gd0, gd1, G.doorH + 0.12, G.h - 0.12, gz - 0.02, gz + 0.02);
  lbox(main, 'neon_cyan', gd0 + 0.1, gd1 - 0.1, G.doorH - 0.04, G.doorH, G.z0 + 0.13, G.z1 - 0.13);

  // THE SOLID WALL (the equipment room's south side), its doorway onto the walkway
  const S = WS.wall, [sd0, sd1] = S.door;
  lbox(main, 'pearl_panel', Cl, sd0, 0, Ft, S.z0, S.z1);
  lbox(main, 'pearl_panel', I, sd0, Ft, S.h, S.z0, S.z1);
  lbox(main, 'pearl_panel', sd1, W - Cl, 0, Ft, S.z0, S.z1);
  lbox(main, 'pearl_panel', sd1, W - I, Ft, S.h, S.z0, S.z1);
  lbox(main, 'pearl_panel', sd0, sd1, S.doorH, S.h, S.z0, S.z1);
  lbox(main, 'champagne_brushed', I, W - I, S.h, S.h + 0.08, S.z0 - 0.03, S.z1 + 0.03);
  for (const x of [sd0, sd1]) lbox(main, 'champagne_brushed', x - 0.06, x + 0.06, 0, S.doorH + 0.06, S.z0 - 0.04, S.z1 + 0.04);
  lbox(main, 'champagne_brushed', sd0 - 0.06, sd1 + 0.06, S.doorH, S.doorH + 0.1, S.z0 - 0.04, S.z1 + 0.04);
  lbox(main, 'neon_orange', sd0, sd1, S.doorH + 0.22, S.doorH + 0.27, S.z1 + 0.04, S.z1 + 0.06);
  lbox(main, 'neon_cyan', Cl, W - Cl, 0.1, 0.14, S.z1, S.z1 + 0.02);
  lbox(main, 'neon_cyan', Cl, W - Cl, 0.1, 0.14, S.z0 - 0.02, S.z0);

  // THE RACK WALL: a dark back panel, fins between the bays, a cap, each bay's floor plate and its unlit strip
  // (it hangs on the wall over a base: the base's face is a plane facing into the room, so from outside, under the
  //  shell's rounded foot, nothing of it shows; the bays start at the base's top)
  const K = WS.rack, B0 = K.base, top = B0 + K.h;
  lplane(main, 'graphite_brushed', '+x', K.z0, K.z1, 0, B0, K.x1);
  lbox(main, 'neon_cyan', K.x1 - 0.02, K.x1 + 0.01, B0 - 0.05, B0 - 0.02, K.z0 + 0.05, K.z1 - 0.05);
  lbox(main, 'graphite_brushed', K.x0, 0.42, B0, top + 0.4, K.z0, K.z1);
  lbox(main, 'graphite_brushed', K.x0, K.x1 + 0.04, top + 0.3, top + 0.42, K.z0, K.z1, 0.03);
  lbox(main, 'neon_cyan', K.x1 + 0.02, K.x1 + 0.05, top + 0.32, top + 0.36, K.z0 + 0.05, K.z1 - 0.05);
  const fins = [K.z0, ...Array.from({ length: BERTHS - 1 }, (_, i) => K.first + i * K.pitch + K.bay), K.first + (BERTHS - 1) * K.pitch + K.bay];
  fins.forEach((z0, i) => { const z1 = i === 0 ? K.first : Math.min(K.z1, z0 + (K.pitch - K.bay)); lbox(main, 'graphite_brushed', 0.42, K.x1, B0, top + 0.3, z0, z1); });
  for (let i = 0; i < BERTHS; i++) {
    const z = bayZ(i);
    lbox(main, 'rubber', 0.42, K.x1, B0, B0 + 0.1, z - K.bay / 2, z + K.bay / 2);
    lbox(main, 'rubber', K.x1 - 0.08, K.x1 - 0.02, top - 0.04, top, z - K.bay / 2 + 0.03, z + K.bay / 2 - 0.03);
    // (a hook for the gun: a small champagne bracket at shoulder height)
    lbox(main, 'champagne_brushed', 0.42, 0.62, B0 + 1.05, B0 + 1.11, z - 0.04, z + 0.04);
  }
  // a number plate over the rack (an orange line: the equipment room's mark)
  lbox(main, 'neon_orange', K.x1 + 0.01, K.x1 + 0.03, top + 0.44, top + 0.48, K.z0 + 0.3, K.z1 - 0.3);

  // THE LOCKERS: six tall pearl lockers against the glass wall, doors to the south
  const L = WS.lockers;
  for (let i = 0; i < L.count; i++) {
    const x = lockerX(i);
    lbox(main, 'pearl_panel', x - L.w / 2, x + L.w / 2, 0.06, L.h, L.z0, L.z1, 0.04);
    lbox(main, 'champagne_brushed', x + L.w / 2 - 0.12, x + L.w / 2 - 0.08, 0.95, 1.25, L.z1, L.z1 + 0.03);
    for (const y of [1.7, 1.78, 1.86]) lbox(main, 'rubber', x - L.w / 2 + 0.12, x + L.w / 2 - 0.12, y, y + 0.03, L.z1, L.z1 + 0.01);
    lbox(main, 'neon_orange', x - L.w / 2 + 0.08, x - L.w / 2 + 0.2, L.h - 0.18, L.h - 0.14, L.z1, L.z1 + 0.02);
  }
  lbox(main, 'graphite_brushed', L.x0 - 0.04, L.x1 + 0.04, 0, 0.06, L.z0, L.z1 + 0.02);
  lbox(main, 'champagne_brushed', L.x0 - 0.04, L.x1 + 0.04, L.h, L.h + 0.06, L.z0 - 0.02, L.z1 + 0.04);

  // THE TERMINAL'S SPOT (until it is bought: an outline on the floor)
  const T = WS.terminal;
  outline(main, 'ws_mark', T.x0, T.x1, T.z0, T.z1, 0.05);

  // THE WALKWAY: yellow edge lines, hatching between them, low yellow rails either side (open at the door)
  const P = WS.walk;
  lbox(main, 'ws_yellow', P.x0 + 0.06, P.x0 + 0.16, 0.02, 0.032, S.z1, D - F);
  lbox(main, 'ws_yellow', P.x1 - 0.16, P.x1 - 0.06, 0.02, 0.032, S.z1, D - F);
  for (let z = S.z1 + 0.5; z < D - F - 0.2; z += 1.1) {
    const a = workshopToWorld(P.x0 + 0.24, Math.min(D - F - 0.05, z + 0.75)), b = workshopToWorld(P.x1 - 0.24, z);
    main.along('ws_yellow', a.x, a.z, b.x, b.z, 0.02, 0.031, 0.14);
  }
  for (const x of [P.x0, P.x1]) {
    const n = Math.round((P.z1 - P.z0) / 1.45);
    for (let k = 0; k <= n; k++) {
      const z = P.z0 + ((P.z1 - P.z0) * k) / n, c = workshopToWorld(x, z);
      main.cylinder('ws_yellow', 0.045, 0.045, P.rail, c.x, P.rail / 2, c.z, 8);
    }
    lbox(main, 'ws_yellow', x - 0.035, x + 0.035, P.rail - 0.04, P.rail + 0.03, P.z0, P.z1);
    lbox(main, 'ws_yellow', x - 0.03, x + 0.03, 0.48, 0.54, P.z0, P.z1);
    lbox(main, 'rubber', x - 0.06, x + 0.06, 0, 0.06, P.z0, P.z1);
  }
  // THE MACHINERY BAY: the future lift's dashed yellow outline (floor marking only)
  const Q = WS.lift;
  dashedOutline(main, 'ws_yellow', Q.x0, Q.x1, Q.z0, Q.z1, 0.12, 0.6, 0.4);
  // THE FARM SERVICE CORNER: two low benches and a tool board on the east wall
  for (const [x0, x1, z0, z1] of BENCHES) {
    lbox(main, 'graphite_brushed', x0, x1, 0.78, 0.9, z0, z1, 0.03);
    lbox(main, 'graphite_brushed', x0 + 0.06, x1 - 0.06, 0, 0.78, z0 + 0.08, z0 + 0.16);
    lbox(main, 'graphite_brushed', x0 + 0.06, x1 - 0.06, 0, 0.78, z1 - 0.16, z1 - 0.08);
    lbox(main, 'rubber', x0 + 0.08, x1 - 0.08, 0.3, 0.34, z0 + 0.1, z1 - 0.1);
  }
  // (a wall cabinet over the bench gap: pearl doors, champagne trim, graphite handles)
  lbox(main, 'pearl_panel', W - I - 0.4, W - I, 1.35, 2.25, 26.2, 28.8, 0.03);
  lbox(main, 'champagne_brushed', W - I - 0.42, W - I, 1.33, 1.37, 26.2, 28.8);
  lbox(main, 'graphite_brushed', W - I - 0.41, W - I - 0.4, 1.38, 2.22, 27.49, 27.51);
  for (const z of [27.3, 27.7]) lbox(main, 'graphite_brushed', W - I - 0.43, W - I - 0.4, 1.7, 1.9, z - 0.02, z + 0.02);

  // THE HALL'S ZONES (subtle floor marks: the stations' places until their kit is bought)
  // (drawn no nearer the outer walls than the floor's edge: the cyan ring covers the rest)
  const A = WS.lane, V = WS.coverage, R2 = WS.timed, X = WS.spare, m = F + 0.04;
  outline(main, 'ws_mark', Math.max(m, A.x0), A.x1, Math.max(m, A.z0), A.z1, 0.06);
  outline(main, 'ws_mark', Math.max(m, V.x0), V.x1, V.z0, V.z1, 0.06);
  outline(main, 'ws_mark', V.spot.x - V.spot.size / 2, V.spot.x + V.spot.size / 2, V.spot.z - V.spot.size / 2, V.spot.z + V.spot.size / 2, 0.05);
  outline(main, 'ws_mark', R2.x0, R2.x1, R2.z0, R2.z1, 0.06);
  dashedOutline(main, 'ws_mark', X.x0, Math.min(W - m, X.x1), Math.max(m, X.z0), X.z1, 0.06, 0.4, 0.3);
  lbox(main, 'ws_mark', A.firing - 0.03, A.firing + 0.03, 0.02, 0.03, A.z0 + 0.06, A.z1 - 0.06);
}

/** The precision range's kit: the red firing line, overhead rails, target boards hanging from them. */
function precisionKit(b: Batch): void {
  const A = WS.lane, C = WS.ceiling;
  lbox(b, 'ws_red', A.firing - 0.07, A.firing + 0.07, 0.02, 0.036, A.z0 + 0.05, A.z1 - 0.05);
  // (a firing counter just behind the line)
  lbox(b, 'champagne_brushed', A.firing + 0.25, A.firing + 0.5, 1.0, 1.06, A.z0 + 0.3, A.z1 - 0.3, 0.02);
  for (const z of [A.z0 + 0.4, A.z1 - 0.4]) lbox(b, 'graphite_brushed', A.firing + 0.33, A.firing + 0.42, 0, 1.0, z - 0.04, z + 0.04);
  for (const [, z] of BOARDS) {
    lbox(b, 'graphite_brushed', A.x0 + 0.3, A.firing, 2.62, 2.7, z - 0.04, z + 0.04);
    for (const x of [A.x0 + 0.5, (A.x0 + A.firing) / 2, A.firing - 0.3]) lbox(b, 'graphite_brushed', x - 0.015, x + 0.015, 2.7, C, z - 0.015, z + 0.015);
  }
  for (const [x, z] of BOARDS) {
    lbox(b, 'graphite_brushed', x - 0.03, x + 0.03, 1.95, 2.62, z - 0.03, z + 0.03);
    lbox(b, 'graphite_brushed', x - 0.05, x + 0.05, 2.56, 2.74, z - 0.08, z + 0.08);
    lbox(b, 'pearl_panel', x - 0.03, x + 0.03, 1.05, 1.95, z - 0.4, z + 0.4);
    // (the target's rings, facing the firing line: red, white, red)
    for (const [r, m, dx] of [[0.32, 'ws_red', 0.035], [0.22, 'pearl_panel', 0.045], [0.1, 'ws_red', 0.055]] as const) {
      const disc = new THREE.CylinderGeometry(r, r, 0.012, 24);
      disc.rotateZ(Math.PI / 2);
      const c = workshopToWorld(x + dx, z);
      disc.translate(c.x, 1.5, c.z);
      b.add(m, disc);
    }
  }
}
/** The coverage pad's kit: the raised 6 x 6 plinth, its spot outlined in cyan. */
function coverageKit(b: Batch): void {
  // (6 m deep; across, from the floor's edge (WS.floor: the shell's rounded foot is beyond it) to the zone's east edge)
  const V = WS.coverage, s = V.plinth / 2, h = V.plinthH, cx = V.spot.x, cz = V.spot.z, q = V.spot.size / 2;
  const px0 = Math.max(WS.clear - 0.1, cx - s), px1 = Math.min(V.x1 - 0.1, cx + s);
  lbox(b, 'pearl_panel', px0, px1, 0, h, cz - s, cz + s, 0.04);
  outline(b, 'neon_cyan', px0 + 0.08, px1 - 0.08, cz - s + 0.08, cz + s - 0.08, 0.05, h + 0.006);
  lbox(b, 'graphite_brushed', cx - q, cx + q, h, h + 0.008, cz - q, cz + q);
  outline(b, 'neon_cyan', cx - q, cx + q, cz - q, cz + q, 0.06, h + 0.014);
  lbox(b, 'neon_orange', px0, px1, 0.04, 0.07, cz + s - 0.01, cz + s + 0.005);
}
/** The timed run's kit: grey movable partitions (on rubber feet) and target posts. */
function timedRunKit(b: Batch): void {
  for (const [x, z0, z1] of PARTITIONS) {
    const n = Math.max(1, Math.round((z1 - z0) / 2.3));
    for (let k = 0; k < n; k++) {
      const a = z0 + ((z1 - z0) * k) / n, e = z0 + ((z1 - z0) * (k + 1)) / n;
      lbox(b, 'graphite_brushed', x - 0.05, x + 0.05, 0.12, 1.7, a + 0.03, e - 0.03, 0.03);
      lbox(b, 'champagne_brushed', x - 0.06, x + 0.06, 1.66, 1.72, a + 0.03, e - 0.03);
      for (const z of [a + 0.25, e - 0.25]) lbox(b, 'rubber', x - 0.3, x + 0.3, 0, 0.12, z - 0.06, z + 0.06);
    }
  }
  for (const [x, z] of TARGET_POSTS) {
    const c = workshopToWorld(x, z);
    b.cylinder('graphite_brushed', 0.2, 0.2, 0.06, c.x, 0.03, c.z, 16);
    b.cylinder('graphite_brushed', 0.04, 0.04, 1.4, c.x, 0.7, c.z, 8);
    const disc = new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20);
    disc.rotateZ(Math.PI / 2);
    disc.translate(c.x, 1.45, c.z);
    b.add('ws_red', disc);
    b.cylinder('neon_orange', 0.05, 0.05, 0.05, c.x, 1.72, c.z, 10);
  }
}
/** The course: cyan start/finish and split gates over the run, a start line, a timing board facing the glass wall. */
function courseKit(b: Batch): void {
  const R2 = WS.timed;
  GATES.forEach((x, i) => {
    const z0 = R2.z0 + 0.15, z1 = R2.z1 - 0.15, top = i === 0 ? 2.9 : 2.6;
    for (const z of [z0, z1]) { const c = workshopToWorld(x, z); b.cylinder('neon_cyan', 0.07, 0.07, top, c.x, top / 2, c.z, 10); }
    lbox(b, 'neon_cyan', x - 0.06, x + 0.06, top - 0.12, top, z0, z1);
    if (i === 0) {
      // (start/finish: a chequered band under the beam and a cyan line on the floor)
      for (let k = 0; k < 14; k++) { const z = z0 + 0.3 + k * ((z1 - z0 - 0.6) / 14); lbox(b, k % 2 ? 'pearl_panel' : 'graphite_brushed', x - 0.04, x + 0.04, top - 0.42, top - 0.12, z, z + (z1 - z0 - 0.6) / 14); }
      lbox(b, 'neon_cyan', x - 0.08, x + 0.08, 0.02, 0.034, z0, z1);
    } else lbox(b, 'neon_cyan', x - 0.04, x + 0.04, 0.02, 0.03, z0, z1);
  });
  // the timing board, hung over the hall near the glass wall, facing it (seen from the equipment room)
  const bx = 12.2, bz = WS.glass.z0 - 1.2, y = 4.2;
  lbox(b, 'graphite_brushed', bx - 1.7, bx + 1.7, y - 0.55, y + 0.55, bz - 0.08, bz + 0.04, 0.04);
  lbox(b, 'screen', bx - 1.6, bx + 1.6, y - 0.47, y + 0.47, bz + 0.04, bz + 0.05);
  lbox(b, 'neon_cyan', bx - 1.7, bx + 1.7, y - 0.6, y - 0.55, bz - 0.06, bz + 0.05);
  for (const s of [-1, 1]) lbox(b, 'graphite_brushed', bx + s * 1.4 - 0.015, bx + s * 1.4 + 0.015, y + 0.55, WS.ceiling, bz - 0.02, bz + 0.01);
  // (its digits: orange bars on the screen, a time's shape)
  for (let k = 0; k < 5; k++) lbox(b, 'neon_orange', bx - 1.25 + k * 0.55, bx - 0.95 + k * 0.55, y - 0.2, y + 0.2, bz + 0.05, bz + 0.06);
}
/** The terminal (once bought): a graphite console on its spot, its screen tilted toward whoever stands south of it. */
function terminalKit(b: Batch): void {
  const T = WS.terminal, cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2;
  lbox(b, 'graphite_brushed', T.x0 + 0.1, T.x1 - 0.1, 0, 0.92, T.z0 + 0.15, T.z1 - 0.1, 0.06);
  lbox(b, 'champagne_brushed', T.x0, T.x1, 0.92, 0.98, T.z0, T.z1, 0.03);
  lbox(b, 'neon_cyan', T.x0 + 0.1, T.x1 - 0.1, 0.06, 0.1, T.z1 - 0.11, T.z1 - 0.09);
  const c = workshopToWorld(cx, cz - 0.05);
  const frame = new THREE.Matrix4().makeRotationX(-0.55).setPosition(c.x, 1.32, c.z);
  b.box('graphite_brushed', 1.2, 0.72, 0.06, 0, 0, 0, frame, 0.02);
  b.box('screen', 1.1, 0.62, 0.01, 0, 0, 0.035, frame);
  b.box('neon_cyan', 1.2, 0.03, 0.065, 0, -0.37, 0, frame);
  lbox(b, 'graphite_brushed', cx - 0.06, cx + 0.06, 0.98, 1.2, cz - 0.15, cz - 0.05);
}

// ---- BUILT --------------------------------------------------------------------------------------------------------------------

interface Built {
  readonly roof: THREE.Group;
  readonly doorShut: THREE.Group;
  readonly doorOpen: THREE.Group;
  readonly terminal: THREE.Group;
  readonly precision: THREE.Group;
  readonly coverage: THREE.Group;
  readonly timedRun: THREE.Group;
  readonly course: THREE.Group;
  readonly reserved: readonly THREE.Group[];
  readonly lights: THREE.InstancedMesh;
  readonly guns: THREE.InstancedMesh;
  readonly glow: THREE.InstancedMesh;
}

/** The workshop drawn: add `group`; `update` once a frame (cheap); the farm's batch built with `materials` as its extra. */
export interface WorkshopScene {
  readonly group: THREE.Group;
  /** its own plain colours, for the farm batch's `build` */
  readonly materials: ReadonlyMap<string, THREE.Material>;
  /** the roof hidden while `focus` (the one followed) is inside and the camera is above the ceiling */
  update(camera: THREE.Camera, focus?: XZ | null): void;
  /** the interior's roof hidden now? (for a probe) */
  readonly roofHidden: boolean;
  dispose(): void;
}

/** The inside's kits, rack lights and guns are drawn only with the camera this near the workshop's middle (metres). */
const WS_NEAR = 90;

/** The gun kinds' colours (a hint of each), and their silhouettes' sizes (across, tall). */
const GUN: Readonly<Record<RackedType, { colour: number; w: number; h: number }>> = {
  rapidGun: { colour: 0xff8a1e, w: 1.0, h: 0.8 },
  rifle: { colour: 0x3d8bff, w: 0.9, h: 1.3 },
  scatterGun: { colour: 0xf2c230, w: 1.35, h: 0.95 },
  miniGun: { colour: 0xe8453c, w: 1.6, h: 1.05 },
  paintLauncher: { colour: 0xb05cff, w: 1.9, h: 0.9 },
};

/**
 * Draws the workshop: its outside and its inside's fixed parts into `main` (the farm's batch: built with the farm), its
 * roof, door and kits into its own group (built here), and applies what it has now (`setWorkshopFurnishing`).
 */
export function createWorkshop(main: Batch, M: HomesteadMaterials, solar?: THREE.Material): WorkshopScene {
  const group = new THREE.Group();
  group.name = 'farm workshop';
  const plain = (colour: number, p: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6, metalness: 0.05, ...p });
  const materials = new Map<string, THREE.Material>([
    ['ws_yellow', plain(0xf2c230, { emissive: new THREE.Color(0x3a2a00) })],
    ['ws_red', plain(0xd63a2f, { emissive: new THREE.Color(0x3a0800) })],
    ['ws_mark', plain(0x8c949c, { roughness: 0.8 })],
    ['ws_reserved', plain(0x9a8f62, { roughness: 0.8 })],
  ]);
  const roofB = new Batch(), shutB = new Batch(), openB = new Batch();
  exterior(main, roofB, shutB, openB);
  interior(main, roofB);
  // (what only shows inside -- the kits, the terminal, the rack's lights and guns -- in one group, drawn only while the
  //  door is open and the camera is near: WS_NEAR)
  const inner = new THREE.Group();
  inner.name = 'farm workshop inside';
  const sub = (name: string, fill: (b: Batch) => void, into: THREE.Group = inner): THREE.Group => {
    const g = new THREE.Group();
    g.name = `farm workshop ${name}`;
    const b = new Batch();
    fill(b);
    b.build(g, M, `workshop ${name}`, solar, materials);
    into.add(g);
    return g;
  };
  const roof = sub('roof', () => undefined, group);
  roofB.build(roof, M, 'workshop roof', solar, materials);
  const doorShut = sub('door shut', () => undefined, group);
  shutB.build(doorShut, M, 'workshop door', solar, materials);
  const doorOpen = sub('door open', () => undefined, group);
  openB.build(doorOpen, M, 'workshop door open', solar, materials);
  const terminal = sub('terminal', terminalKit);
  const precision = sub('precision', precisionKit);
  const coverage = sub('coverage', coverageKit);
  const timedRun = sub('timed run', timedRunKit);
  const course = sub('course', courseKit);
  // the reserved bays: a dashed outline on their face
  const reserved = Array.from({ length: BERTHS - RESERVED_FROM }, (_, k) => sub(`reserved ${RESERVED_FROM + k}`, (b) => {
    const z = bayZ(RESERVED_FROM + k), K = WS.rack, x = K.x1 + 0.012, h0 = K.base + 0.15, h1 = K.base + K.h - 0.08, half = K.bay / 2 - 0.04;
    for (let y = h0; y < h1; y += 0.22) { lbox(b, 'ws_reserved', x - 0.008, x + 0.008, y, Math.min(h1, y + 0.12), z - half, z - half + 0.03); lbox(b, 'ws_reserved', x - 0.008, x + 0.008, y, Math.min(h1, y + 0.12), z + half - 0.03, z + half); }
    for (const y of [h0, h1 - 0.03]) for (let zz = z - half; zz < z + half - 0.02; zz += 0.16) lbox(b, 'ws_reserved', x - 0.008, x + 0.008, y, y + 0.03, zz, Math.min(z + half, zz + 0.09));
  }));
  // the berths' lights: a cyan frame round each bay's mouth (a strip over it, one at its foot, one up each side;
  //  instanced: the first `berths` shown)
  const lightGeo = (() => {
    const K = WS.rack, x = K.x1 - 0.03, half = K.bay / 2 - 0.02, y0 = K.base;
    const parts = [new THREE.BoxGeometry(0.04, 0.035, K.bay - 0.04).translate(x, y0 + K.h - 0.02, 0), new THREE.BoxGeometry(0.04, 0.03, K.bay - 0.04).translate(x, y0 + 0.12, 0),
      new THREE.BoxGeometry(0.04, K.h - 0.16, 0.025).translate(x, y0 + K.h / 2 + 0.05, -half), new THREE.BoxGeometry(0.04, K.h - 0.16, 0.025).translate(x, y0 + K.h / 2 + 0.05, half)];
    const pos: number[] = [];
    for (const p of parts) { pos.push(...(p.toNonIndexed().attributes.position.array as Float32Array)); p.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  })();
  const lights = new THREE.InstancedMesh(lightGeo, M.get('neon_cyan'), BERTHS);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < BERTHS; i++) { const c = workshopToWorld(0, bayZ(i)); lights.setMatrixAt(i, m4.makeTranslation(c.x, 0, c.z)); }
  lights.count = 0;
  // the racked guns: one upright silhouette (a stock, a body, a grip, a barrel; its foot at 0), sized and tinted by
  //  kind, stood on its bay's floor
  const gunGeo = (() => {
    const parts = [new THREE.BoxGeometry(0.08, 0.32, 0.06).translate(0, 0.16, 0), new THREE.BoxGeometry(0.1, 0.5, 0.09).translate(0, 0.56, 0),
      new THREE.CylinderGeometry(0.028, 0.028, 0.55, 8).translate(0, 1.08, 0), new THREE.BoxGeometry(0.05, 0.14, 0.12).translate(0.04, 0.5, 0)];
    const pos: number[] = [];
    for (const p of parts) { pos.push(...(p.toNonIndexed().attributes.position.array as Float32Array)); p.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  })();
  const gunMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.25 });
  materials.set('ws_gun', gunMat);
  const guns = new THREE.InstancedMesh(gunGeo, gunMat, BERTHS);
  // (its colours made now, so setting them later never needs a new shader)
  for (let i = 0; i < BERTHS; i++) guns.setColorAt(i, new THREE.Color(0xffffff));
  guns.count = 0;
  // their cleaning glow: a cyan panel behind the gun
  const glowGeo = new THREE.BoxGeometry(0.03, WS.rack.h - 0.3, WS.rack.bay - 0.1);
  glowGeo.translate(0.445, WS.rack.base + WS.rack.h / 2, 0);
  const glow = new THREE.InstancedMesh(glowGeo, M.get('neon_cyan'), BERTHS);
  glow.count = 0;
  for (const im of [lights, guns, glow]) { im.frustumCulled = false; im.name = `farm workshop ${im === lights ? 'berth lights' : im === guns ? 'racked guns' : 'cleaning glow'}`; inner.add(im); }
  group.add(inner);

  const handle: Built = { roof, doorShut, doorOpen, terminal, precision, coverage, timedRun, course, reserved, lights, guns, glow };
  built = handle;
  // (for the test pages and probes, as window.totlHomestead: the API on the page)
  if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>).totlWorkshop = { set: setWorkshopFurnishing, get: getWorkshopFurnishing, spots: WORKSHOP_SPOTS, blocks: workshopBlocks, group, built: () => built === handle };
  apply(handle, current);
  const camAt = new THREE.Vector3();
  let roofHidden = false;
  return {
    group,
    materials,
    get roofHidden() { return roofHidden; },
    update(camera, focus) {
      camera.getWorldPosition(camAt);
      roofHidden = !!focus && insideWorkshop(focus.x, focus.z) && camAt.y > WS.ceiling - 0.05;
      roof.visible = !roofHidden;
      inner.visible = current.open && Math.hypot(camAt.x - WORKSHOP.x, camAt.z - WORKSHOP.z) < WS_NEAR;
    },
    dispose() {
      if (built === handle) built = null;
      group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      for (const m of materials.values()) m.dispose();
    },
  };
}

/** What the workshop has, shown (visibility and instance counts only). */
function apply(h: Built, f: WorkshopFurnishing): void {
  h.doorShut.visible = !f.open;
  h.doorOpen.visible = f.open;
  h.terminal.visible = f.terminal;
  h.precision.visible = f.stations.precision;
  h.coverage.visible = f.stations.coverage;
  h.timedRun.visible = f.stations.timedRun;
  h.course.visible = f.course;
  h.reserved.forEach((g, k) => { g.visible = RESERVED_FROM + k >= f.berths; });
  h.lights.count = f.berths;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), colour = new THREE.Color();
  let n = 0, g = 0;
  const seen = new Set<number>();
  for (const r of f.racked) {
    if (seen.has(r.berth)) continue;
    seen.add(r.berth);
    const kind = GUN[r.type] ?? GUN.rifle, c = workshopToWorld(0.55, bayZ(r.berth));
    // (its height from the bay's floor: a taller gun stands its full length, its barrel up)
    h.guns.setMatrixAt(n, m4.compose(p.set(c.x, WS.rack.base + 0.12, c.z), q.identity(), s.set(kind.w, kind.h, kind.w)));
    h.guns.setColorAt(n, colour.setHex(kind.colour));
    n++;
    if (r.cleaning) { h.glow.setMatrixAt(g, m4.makeTranslation(c.x - 0.55, 0, c.z)); g++; }
  }
  h.guns.count = n;
  h.glow.count = g;
  h.guns.instanceMatrix.needsUpdate = true;
  if (h.guns.instanceColor) h.guns.instanceColor.needsUpdate = true;
  h.glow.instanceMatrix.needsUpdate = true;
}
