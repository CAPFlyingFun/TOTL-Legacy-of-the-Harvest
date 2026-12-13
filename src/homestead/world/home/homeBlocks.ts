// ============================================================================
// homeBlocks.ts -- WHAT STOPS ANYONE IN THE FISHERS' HOME: the walls, the shut doors and the furniture, as plain
// boxes, made from the layout (homeLayout.ts) alone.
//
// PURE: no three.js, no page. The drawn home (homeScene.ts) builds its walls from here, and so does the headless
// household simulation (scripts/sim_household.ts), so the simulation walks into the very same chairs and tables the
// game does. (Joshua, 2026-11-26: Mary and John "didn't fill up with food or water and it kept saying they were": the
// dining chairs' seats were 12 cm from the table's edge, a body is kept 30 cm off anything solid, so nobody could ever
// reach one; the simulation's stand-in walked through furniture and never saw it.)
//
//   Block           one box on the floor: its middle, half sizes across and along its own frame, the way it faces;
//                   a door's box is solid only while the door is shut.
//   layoutBlocks    every box of a layout: each wall piece (windows and all), each sliding door (if a door's state is
//                   given; the simulation leaves them open), each solid thing (all but the floor's open spots and the
//                   windows, which stand in their walls); a chair that pulls out is its own box that moves with it
//                   (homeChairs.ts: the walls hold that very object, v0.2.182).
//   HomeWalls       a walker's walls: a body (a circle of BODY_RADIUS) pushed out of every solid box; while it uses a
//                   thing, that thing's box -- and the thing it belongs with (`partOf`: a dining chair's table, the
//                   desk chair's desk) -- lets it through, but ONLY WITHIN LET_IN OF ITS SPOT (v0.2.181: let through
//                   all the way, Joshua saw them walk through the sofa to its seat); and the OTHER PEOPLE standing in
//                   the house are solid too (`people`): kept their `apart` off.
//   spotPush        how far a body standing on a spot is pushed off it (that thing let in near its spot): the test
//                   every spot passes.
// ============================================================================
import type { GroundPoint } from '../collision';
import type { Walls } from '../../input/playerMotion';
import type { SmartObject, Vec2 } from '../../mind/types';
import type { Doorway, FloorBox, HomeLayout, WallPiece } from './homeLayout';
import type { HomeChairs } from './homeChairs';

/** A bed's mattress top over the floor, metres (its frame 0.3 high, the mattress 0.2 on it): where she lies. */
export const MATTRESS_TOP = 0.5;
/** A bed's duvet and pillows: their tops, metres over the floor (where a body lies on them). */
export const DUVET_TOP = 0.555, PILLOW_TOP = 0.62;
/** The duvet reaches from a bed's foot to this far from its head end, metres (to the pillows' front: a body lies on it). */
export const DUVET_FROM_HEAD = 0.5;
/**
 * THE TOILETS' SEAT over the floor, metres: where a body's hips come to rest when it sits, its own `seatFor().top`
 * (Mary 0.50-0.52 m, John 0.51). The toilets were 0.43 (the body sat 7 cm over them). (The chairs and cushions, where
 * the seat and thighs rest on a flat top, are lower: homeScene.ts CHAIR_TOP, CUSHION_TOP.)
 */
export const SEAT_TOP = 0.505;

/** A body is a circle this wide, metres (a doorway is 0.9 m wide). */
export const BODY_RADIUS = 0.3;
/**
 * HER BELLY, when it stands out past her body's circle (v0.2.182; Joshua: "make sure with Mary's large belly, her belly
 * doesn't clip the table or even like standing at the sink"): a second circle this wide, metres, its front at her
 * belly's front (`HomeWalls.belly`), kept off the walls and furniture as her body is.
 */
export const BELLY_RADIUS = 0.16;
/** The walls' thickness: outer and inner, metres. */
export const OUTER_THICK = 0.2, INNER_THICK = 0.12;
/** Out on the lawn, no further than this from the house's middle, metres. */
export const WALK_OUT = 30;
/** A body this near a spot has arrived there (homeMindBody.ts `ARRIVE_WITHIN`), metres: a spot it is pushed further off can never be reached. */
export const SPOT_REACH = 0.12;
/**
 * HOW FAR A BODY IS KEPT OFF A LOW THING (FloorBox `low`: a coffee table, a sofa's seat), metres: only its legs must
 * clear it (its feet are about 0.1 m either side of its middle walking), its body and belly may be over it. GAME
 * TUNING (v0.2.195).
 */
export const LOW_CLEAR = 0.12;
/**
 * THE THING BEING USED LETS A BODY IN ONLY THIS NEAR ITS SPOT, metres (its middle from the spot): a body steps into a
 * seat from in front of it, the last stretch, and walks round it the rest of the way (v0.2.181; Joshua, 2026-11-27: "I
 * saw them walk through the couch").
 */
export const LET_IN = 0.7;
/**
 * HOW FAR APART TWO PEOPLE ARE KEPT, their middles, metres (Joshua: "set collisions with each other"): a body standing
 * by the AI keeps the one PLAYED this far off, and so makes way for them (it is pushed); the one played is stopped a
 * little nearer (PLAYER_APART), so they shoulder past the AI rather than stop dead in front of it.
 */
export const PEOPLE_APART = 0.6, PLAYER_APART = 0.45;
/**
 * SQUEEZED PAST EACH OTHER (v0.2.182): a wall or a thing may push someone nearer another than their `apart`, down to
 * this (two passing in the hall, turned a little sideways); nearer than this, the step is not taken (`move`). At their
 * full 0.6 the two of them met in the hall by the second bathroom and stood pressed together until both gave up.
 */
export const SQUEEZE_LEAST = 0.47;

/** Another person in the way: where they stand and how far off them a body is kept. */
export interface Person {
  readonly x: number;
  readonly z: number;
  readonly apart: number;
  /** a walker GIVES WAY to them (stops a moment) when they are just ahead: the one played, to the AI */
  readonly yieldTo?: boolean;
  /**
   * on their way somewhere (walking a way, or the one played moving): standing on a spot they are only passing it, and
   * nobody waits their turn for them (homeMindBody.ts `walk`; v0.2.182: in the 1 m between the desk chair and the bed,
   * John waited for Mary to leave the chair's spot while she waited for him to let her by)
   */
  readonly passing?: boolean;
}

/** A box on the floor: its middle, its half sizes across (x) and along (z) its own frame, and the way it faces. */
export interface Block {
  readonly cx: number;
  readonly cz: number;
  readonly hx: number;
  readonly hz: number;
  readonly cos: number;
  readonly sin: number;
  /** solid only while this says so (a door: while it is shut) */
  readonly solid?: () => boolean;
  /** the camera keeps off it too (walls and doors, not furniture) */
  readonly view: boolean;
  /** the thing it is (furniture), or null (a wall, a door) */
  readonly objectId: string | null;
  /** a sliding door */
  readonly door: boolean;
  /** how far from its middle any of it reaches (a quick first test) */
  readonly reach: number;
  /** a LOW thing (FloorBox `low`): a body is kept only LOW_CLEAR off it, and her belly passes over it */
  readonly low?: boolean;
}

/** How far a body's middle is kept off a box: BODY_RADIUS, or LOW_CLEAR for a low one. */
export const clearOf = (b: { readonly low?: boolean }): number => (b.low ? LOW_CLEAR : BODY_RADIUS);

export function block(cx: number, cz: number, w: number, d: number, facing: number, view: boolean, solid?: () => boolean, objectId: string | null = null): Block {
  return { cx, cz, hx: w / 2, hz: d / 2, cos: Math.cos(facing), sin: Math.sin(facing), view, solid, reach: Math.hypot(w, d) / 2, objectId, door: !!solid };
}

/** Is this thing solid (it stops a body)? Everything but an open spot on the floor (the mat) and a window (it stands in its wall). */
export function isSolid(o: SmartObject): boolean {
  return o.type !== 'floorSpot' && o.type !== 'window';
}

/** Where a ray from `p` along the unit `dir` first meets the box `b` (metres along it), or Infinity if it misses. */
export function rayToBlock(p: Vec2, dir: Vec2, b: Block): number {
  // (into the box's own frame, as homeBlocks.ts turns a body into it)
  const dx = p.x - b.cx, dz = p.z - b.cz;
  const lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos;
  const ux = dir.x * b.cos - dir.z * b.sin, uz = dir.x * b.sin + dir.z * b.cos;
  let t0 = -Infinity, t1 = Infinity;
  for (const [o, u, h] of [[lx, ux, b.hx], [lz, uz, b.hz]] as const) {
    if (Math.abs(u) < 1e-9) { if (Math.abs(o) > h) return Infinity; continue; }
    let a = (-h - o) / u, c = (h - o) / u;
    if (a > c) { const s = a; a = c; c = s; }
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  return t0 <= t1 && t1 >= 0 ? t0 : Infinity;
}

/** The box of one wall piece (the whole piece, windows and all). */
export function wallBlock(p: WallPiece): Block {
  const thick = p.thick ?? (p.outer ? OUTER_THICK : INNER_THICK);
  const alongX = Math.abs(p.a.z - p.b.z) < 1e-6, alongZ = Math.abs(p.a.x - p.b.x) < 1e-6;
  if (alongX || alongZ) {
    const lo = alongX ? Math.min(p.a.x, p.b.x) : Math.min(p.a.z, p.b.z), hi = alongX ? Math.max(p.a.x, p.b.x) : Math.max(p.a.z, p.b.z);
    const line = alongX ? p.a.z : p.a.x;
    const len = hi - lo, mid = (lo + hi) / 2;
    return alongX ? block(mid, line, len, thick, 0, true) : block(line, mid, thick, len, 0, true);
  }
  // (A PIECE AT AN ANGLE, the Homestead Lab's chamfered corners: its box turned so its own x runs from a to b. A box's
  //  frame (Block): lx = dx cos - dz sin, so cos = ux and sin = -uz puts its x along the unit way (ux, uz).)
  const dx = p.b.x - p.a.x, dz = p.b.z - p.a.z, len = Math.hypot(dx, dz);
  return block((p.a.x + p.b.x) / 2, (p.a.z + p.b.z) / 2, len, thick, Math.atan2(-dz / len, dx / len), true);
}

/** The box of a plain floor box (homeLayout.ts FloorBox): a static prop's (objectId null) or one piece of a thing's shape. */
export function floorBlock(b: FloorBox, objectId: string | null = null): Block {
  const out = block(b.cx, b.cz, b.w, b.d, b.facing, false, undefined, objectId);
  return b.low ? { ...out, low: true } : out;
}

/** The box of a sliding door, solid while `shut()` says so. */
export function doorBlock(dw: Doorway, shut: () => boolean): Block {
  const thick = dw.rooms.includes('outside') ? OUTER_THICK : INNER_THICK;
  return dw.along === 'x' ? block(dw.at.x, dw.at.z, dw.width, thick, 0, true, shut) : block(dw.at.x, dw.at.z, thick, dw.width, 0, true, shut);
}

/** The box of one thing (only a solid one has one). */
export function objectBlock(o: SmartObject): Block {
  return block(o.at.x, o.at.z, o.size.w, o.size.d, o.facing, false, undefined, o.id);
}

/**
 * Every box of a layout: its walls, its sliding doors (each solid while `doorShut(door)` says so; with no `doorShut`,
 * the doors are left out: always open, as the simulation has them), and its solid things (a chair that pulls out: its
 * own moving box from `chairs`).
 */
export function layoutBlocks(layout: HomeLayout, doorShut?: (dw: Doorway) => () => boolean, chairs?: HomeChairs): Block[] {
  const blocks = layout.walls.map(wallBlock);
  if (doorShut) for (const dw of layout.doors.filter((d) => d.kind === 'sliding')) blocks.push(doorBlock(dw, doorShut(dw)));
  for (const o of layout.objects) {
    if (!isSolid(o)) continue;
    // (a thing of several boxes, the Homestead's curved sectional: each of them, all its own; the Homestead's shower: its
    //  glass, walls of it that nobody is let through, `wall`)
    const shape = layout.shapes?.[o.id];
    if (shape) for (const b of shape) blocks.push(floorBlock(b, b.wall ? null : o.id));
    else blocks.push(chairs?.get(o.id)?.block ?? objectBlock(o));
  }
  // (the props nobody uses: stopped by, never let through, as a wall is in the walk grid)
  for (const b of layout.props ?? []) blocks.push(floorBlock(b));
  return blocks;
}

/**
 * A WALKER'S WALLS: its circle pushed out of every solid box, three times over so a corner between two lets it go.
 * While it uses a thing (`ignore`), that thing lets it through, and so do the things that belong with it (`with`:
 * filled from each thing's `partOf`, both ways: a dining chair lets you through its table, and the table its chairs).
 */
export class HomeWalls implements Walls {
  /** the thing this walker is using now: its box, and its kin's, let them through (within LET_IN of `ignoreAt`) */
  ignore: string | null = null;
  /** the spot of the thing being used: only this near it is the thing let through (null: anywhere) */
  ignoreAt: Vec2 | null = null;
  /** the other people standing in the house (asked each step): a body is kept off each by their `apart` */
  people: () => readonly Person[] = () => [];
  /** their belly now: how far it stands out in front of their middle and the way they face (null: none past their body) */
  belly: () => { readonly ahead: number; readonly yaw: number } | null = () => null;
  /**
   * THE THING HER BELLY MAY MEET (v0.2.195): the chair she is going to take hold of (homeMindBody.ts sets it). Walking
   * up beside a chair's back with a big belly, it met the chair's side 12 cm before she was there, and she stood there
   * (the household simulation, now with her belly as the game has it, at the Fishers' dining chair 2).
   */
  bellyPast: () => string | null = () => null;
  /**
   * A THING THEY ARE STILL STANDING IN, let go of (v0.2.182): a chair left pulled out with them still in the gap between
   * it and its table (someone stood where they were to step out: homeMindBody.ts `abandonSeat`). It and its kin let them
   * through, anywhere, until they have walked out of both; then it is null again (`move`). In a gap of 35 cm between a
   * desk and its chair, a body's 30 cm circle cannot be out of both, and the walls had wedged her between them.
   */
  escape: string | null = null;
  /**
   * THE CHAIRS THAT PULL OUT (v0.2.182): one left out, nobody using it, walked into from behind is bumped back in
   * (homeChairs.ts `bump`) rather than stopping them. Null: none (and while probing a spot, `spotPush`).
   */
  chairs: HomeChairs | null = null;
  /**
   * How far from the house's middle a walker may go (metres): the lawn's WALK_OUT, or further where the home stands in
   * more land (the Homestead's 1 km² farm, world/farm/: Infinity, the farm's own fence keeps them in).
   */
  walkOut = WALK_OUT;
  /**
   * v0.3.103 THIS WALKER'S BODY'S RADIUS (metres): BODY_RADIUS as made, more or less as their build is wider or slimmer
   * (characters/appearance/appearance.ts `buildSize`; the owner: "if the body is bigger or smaller ... collisions need
   * to adapt"). Low things keep their own LOW_CLEAR.
   */
  radius = BODY_RADIUS;
  private clearOf(b: { readonly low?: boolean }): number { return b.low ? LOW_CLEAR : this.radius; }
  /** each thing's kin (a chair's table; a table's chairs) */
  private readonly kin = new Map<string, Set<string>>();

  constructor(private readonly blocks: readonly Block[], private readonly middle: Vec2, objects: readonly SmartObject[] = []) {
    for (const o of objects) {
      if (!o.partOf) continue;
      const a = this.kin.get(o.id) ?? new Set<string>(), b = this.kin.get(o.partOf) ?? new Set<string>();
      a.add(o.partOf);
      b.add(o.id);
      this.kin.set(o.id, a);
      this.kin.set(o.partOf, b);
    }
  }

  /** Does the thing being used let a body at (x, z) through `objectId`'s box? Only near its spot. */
  private letsThrough(objectId: string | null, x: number, z: number): boolean {
    if (objectId === null) return false;
    if (this.escape !== null && (objectId === this.escape || (this.kin.get(this.escape)?.has(objectId) ?? false))) return true;
    if (this.ignore === null) return false;
    if (objectId !== this.ignore && !(this.kin.get(this.ignore)?.has(objectId) ?? false)) return false;
    return this.ignoreAt === null || Math.hypot(x - this.ignoreAt.x, z - this.ignoreAt.z) <= LET_IN;
  }

  /**
   * How far a circle of radius `r` at (cx, cz) must go to be out of box `b`, world metres, written to `push`; false if
   * it is not in it.
   */
  private pushOut(b: Block, cx: number, cz: number, r: number, push: { x: number; z: number }): boolean {
    const dx = cx - b.cx, dz = cz - b.cz;
    if (Math.abs(dx) > b.reach + r || Math.abs(dz) > b.reach + r) return false;
    // (into the box's own frame: its x across, its z the way it faces)
    const lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos;
    const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
    let px = lx - qx, pz = lz - qz;
    const dist = Math.hypot(px, pz);
    if (dist >= r) return false;
    if (dist > 1e-6) {
      const k = (r - dist) / dist;
      px *= k; pz *= k;
    } else {
      // (its middle inside the box: out by the nearest side)
      const toX = b.hx - Math.abs(lx), toZ = b.hz - Math.abs(lz);
      if (toX < toZ) { px = Math.sign(lx || 1) * (toX + r); pz = 0; } else { px = 0; pz = Math.sign(lz || 1) * (toZ + r); }
    }
    // (back to the world: the inverse of the turn above)
    push.x = px * b.cos + pz * b.sin;
    push.z = -px * b.sin + pz * b.cos;
    return true;
  }

  /** Whether a body standing at (x, z) is inside any box that stops it (the thing used let in near its spot). */
  /** A chair left out bumped in by a body at (x, z) (not into anyone else standing); true if it moved. */
  private bumpChair(objectId: string | null, x: number, z: number, people: readonly Person[]): boolean {
    const c = this.chairs?.get(objectId);
    if (!c) return false;
    const chairs = this.chairs!;
    return chairs.bump(c, x, z, this.radius, (out) => people.some((p) => chairs.hits(c, out, p.x, p.z, BODY_RADIUS) && !chairs.hits(c, c.out, p.x, p.z, BODY_RADIUS)));
  }

  /** Whether a body at (x, z) overlaps `objectId`'s box or any of its kin's (by more than a centimetre). */
  private inThing(objectId: string, x: number, z: number): boolean {
    const push = { x: 0, z: 0 }, kin = this.kin.get(objectId);
    for (const b of this.blocks) {
      if (b.objectId !== objectId && !(b.objectId !== null && kin?.has(b.objectId))) continue;
      if (this.pushOut(b, x, z, this.clearOf(b), push) && Math.hypot(push.x, push.z) > 0.01) return true;
    }
    return false;
  }

  private inside(x: number, z: number): boolean {
    const push = { x: 0, z: 0 };
    for (const b of this.blocks) {
      if (b.solid && !b.solid()) continue;
      if (this.letsThrough(b.objectId, x, z)) continue;
      if (this.pushOut(b, x, z, this.clearOf(b), push) && Math.hypot(push.x, push.z) > 0.01) return true;
    }
    return false;
  }

  move(x: number, z: number, stepX: number, stepZ: number, out: GroundPoint): GroundPoint {
    let nx = x + stepX, nz = z + stepZ;
    const people = this.people();
    // (her belly's circle, if it stands out past her body's: its middle `off` in front of hers, the way she faces)
    const belly = this.belly();
    const off = belly && belly.ahead > this.radius ? belly.ahead - BELLY_RADIUS : -1;
    const fx = belly ? Math.sin(belly.yaw) : 0, fz = belly ? Math.cos(belly.yaw) : 0;
    const push = { x: 0, z: 0 };
    for (let pass = 0; pass < (people.length ? 5 : 3); pass++) {
      let moved = false;
      // (the other people first: pushed off them, then the furniture and walls have the last word)
      for (const p of people) {
        let dx = nx - p.x, dz = nz - p.z;
        const d = Math.hypot(dx, dz);
        if (d >= p.apart) continue;
        // (right on top of them: out the way the step came from, or any way)
        if (d < 1e-4) { dx = -stepX || 1; dz = -stepZ; }
        const len = Math.hypot(dx, dz);
        nx = p.x + (dx / len) * p.apart;
        nz = p.z + (dz / len) * p.apart;
        moved = true;
      }
      for (const b of this.blocks) {
        if (b.solid && !b.solid()) continue;
        if (this.letsThrough(b.objectId, nx, nz)) continue;
        const r = this.clearOf(b);
        let into = this.pushOut(b, nx, nz, r, push);
        // (a chair left out, walked into from behind: bumped in toward its table, and only what is left of it stops them)
        if (into && this.bumpChair(b.objectId, nx, nz, people)) { moved = true; into = this.pushOut(b, nx, nz, r, push); }
        if (into) { nx += push.x; nz += push.z; moved = true; }
        // (and her belly: where it would go into the thing, she is held back by as much; a low thing it passes over, and
        //  the thing she is using lets it in near its spot as it lets her in: v0.2.195, at 200 % her belly met the
        //  shower's front while she was still 0.93 m from its middle, outside its LET_IN, and she stood at its door)
        const bx = nx + fx * off, bz = nz + fz * off;
        if (off >= 0 && !b.low && !this.letsThrough(b.objectId, bx, bz) && (b.objectId === null || b.objectId !== this.bellyPast())
          && this.pushOut(b, bx, bz, BELLY_RADIUS, push)) { nx += push.x; nz += push.z; moved = true; }
      }
      if (!moved) break;
    }
    // (SQUEEZED: a wall or a thing pushed them back nearer someone than they are kept (two passing in a narrow way, a
    //  metre between a desk chair and a bed): they may pass as near as SQUEEZE_LEAST; nearer, the step is not taken,
    //  unless it takes them further from that person, or they stood inside something (just up from the sofa: then out
    //  of it comes first)
    for (const p of people) {
      const now = Math.hypot(nx - p.x, nz - p.z);
      if (now < Math.min(p.apart, SQUEEZE_LEAST) - 0.005 && now < Math.hypot(x - p.x, z - p.z) && !this.inside(x, z)) { nx = x; nz = z; break; }
    }
    // (out of the thing they were left standing in, and its kin: it holds them again from now on)
    if (this.escape !== null && !this.inThing(this.escape, nx, nz)) this.escape = null;
    // (out on the lawn, no further than WALK_OUT from the house: `walkOut`)
    const ox = nx - this.middle.x, oz = nz - this.middle.z, far = Math.hypot(ox, oz);
    if (far > this.walkOut) { nx = this.middle.x + (ox / far) * this.walkOut; nz = this.middle.z + (oz / far) * this.walkOut; }
    out.x = nx; out.z = nz;
    return out;
  }
}

/**
 * HOW FAR OFF ITS SPOT A BODY IS PUSHED standing on `spot` while using `objectId` (that thing, and its kin, let through
 * within LET_IN of `letInAt`, the thing's own spot to use it from), metres. Over SPOT_REACH, nobody can ever arrive there.
 */
export function spotPush(walls: HomeWalls, objectId: string | null, spot: Vec2, letInAt: Vec2 | null = spot): number {
  const was = walls.ignore, wasAt = walls.ignoreAt, wasPeople = walls.people, wasChairs = walls.chairs;
  // (only asking: no chair is bumped, nobody else counts)
  walls.ignore = objectId; walls.ignoreAt = letInAt; walls.people = () => []; walls.chairs = null;
  const out: GroundPoint = { x: 0, z: 0 };
  walls.move(spot.x, spot.z, 0, 0, out);
  walls.ignore = was; walls.ignoreAt = wasAt; walls.people = wasPeople; walls.chairs = wasChairs;
  return Math.hypot(out.x - spot.x, out.z - spot.z);
}
