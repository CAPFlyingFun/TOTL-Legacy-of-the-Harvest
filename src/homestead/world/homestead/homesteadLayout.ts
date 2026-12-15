// ============================================================================
// homesteadLayout.ts -- THE HOMESTEAD LAB, REVISION B, AS THE MINDS AND THE WALLS SEE IT: its rooms, walls, sliding doors
// and every thing in it, made from Joshua's and ChatGPT's blueprint (Joshua, 2026-12-09: "ChatGPT and I have finished
// designing the initial futuristic farmhouse for TOTL: Legacy of the Harvest... Please use the Revision B JSON and
// blueprints for the actual geometry, and the approved Concept B images for the visual appearance"; "Reuse our existing
// functional GDM furniture where possible"; "The original house dimensions and blueprint remain unchanged").
//
// PLAIN DATA: no three.js, no page. It is the same HomeLayout the Fishers' home is (world/home/homeLayout.ts), so
// everything that lives in that home lives here unchanged: the minds (src/mind/), the walk grid (homeNav.ts), the walls
// (homeBlocks.ts), the chairs that pull out (homeChairs.ts), the minds' bodies (homeMindBody.ts), home life
// (homeLife.ts), the prompt's interactions (mind/interact.ts) and the headless household simulation
// (scripts/sim_household.ts with SIM_HOME=homestead). The drawn house is homesteadScene.ts.
//
// THE BLUEPRINT (data/homestead-revB.json, the handoff's 03_Geometry/Homestead_RevB.json, copied as it came: never
// edited) is in metres with x EAST, z SOUTH, y up, its origin the north-west corner of the 16 x 10 m box. The game's
// world is three.js's: x east and y up make +z south too, so the house goes in AS IT IS, only moved: a point (x, z) of
// the blueprint is (HOMESTEAD_ORIGIN.x + x, HOMESTEAD_ORIGIN.z + z) in the world, the house's middle at the world's 0, 0.
// (The Fishers' home calls +z "north"; the compass words here are the blueprint's.) A compass yaw faces (sin, cos):
// 0 faces +z (blueprint SOUTH), PI faces -z (NORTH), PI/2 faces +x (EAST), -PI/2 faces -x (WEST).
//
// WHAT IS TAKEN FROM IT, AS IT IS:
//   rooms     its eight room zones (their bounds are zoning, not finished walls: room_zones)
//   walls     the shell's centre line (half way between its outer and inner outlines, 0.20 m thick, its chamfers and
//             fillets kept piece by piece) cut for the 2.40 m front entry; the partitions' centre lines, 0.15 m thick.
//             CHECKED against its own collision outline (collision_wall_polygons_open_doors): see the test report.
//   doors     its six sliding doors (D01-D06), 1.00 m inside and 2.40 m at the front; the living room, kitchen and hall
//             open to each other (a row of open doorways along each open side, as the Fishers' open plan has)
//   things    its 28 furniture footprints, each where it is drawn (but the stools and the dining set, NUDGED a few
//             centimetres to open the way into the kitchen), as the home's own kinds of thing (below)
//   spawns    test_scene's player and partner spawns (Mary is the one played first, John the partner)
//
// THE 28 PIECES OF FURNITURE AS GDM'S OWN THINGS (each keeps its blueprint footprint; where one piece does the work of
// several of GDM's, its footprint is cut into them along its length):
//   bed_primary        bed (double): SLEPT ON FROM ITS EAST SIDE ONLY. Its west side is where the nightstand stands,
//                      beside her hips (the nightstand is 0.7-1.3 m from the bed's head, not at it), and a body cannot
//                      sit on the bed's edge there. Mary's side (owner mary); John sleeps in the spare bed.
//   nightstand         nightstand (Mary's: her belt and guns go on it at night, home life)
//   wardrobe_primary, spare_storage, office_storage    wardrobe (tidied at)
//   shower             shower: ITS GLASS IS ITS WALLS (v0.2.202, `shapes`: showerGlass.ts), all round but its way in,
//                      which its curved sliding door closes (homesteadScene.ts);  toilet: toilet (GDM's own pop-up
//                      toilet model);  vanity: sink (wash up, drink)
//   bed_spare          bed (single, the guest's): from its east side
//   utility_1..3       counter: a washer, a dryer and a supply locker (tidied at: laundry)
//   desk               desk, the farm terminal;  office_chair: desk chair, pulled out as GDM's chairs are
//   sofa               ONE armchair-kind thing with FIVE SEATS to sit on (sit, read, watch the screen): GDM's sofa dozes
//                      lying along a straight sofa, which a curved sectional is not. Its blocks follow the curve
//                      (`shapes`), its seats and the coffee table LOW (v0.2.195: a body's legs kept 0.12 m off them, so
//                      it walks the 0.46-0.55 m between them to the three middle seats).
//   media              screen (the hologram over the media console: watched from the sectional)
//   kitchen_n          stove + sink + a corner piece (cut at x 13.85 and 14.65)
//   kitchen_e          a corner piece + FRIDGE + PANTRY + counter (cut at z 6.45, 7.25 and 8.0). The fridge keeps the
//                      counter's 0.9 m height (the blueprint's): a tall one would stand in front of the panoramic window
//                      W08 behind the counter. The art's tall fridge is an option for Joshua.
//   island             counter (the kitchen island: tidied from its hall side)
//   dining             dining table;  dining_chair_1, _2 (its ends): dining chairs, pulled out as GDM's are
//   PROPS (solid, never used; with the potted plants in the corners, PLANTS): coffee (the table in the sectional's
//                      curve: low), stool_1..3 (tucked under the island: NUDGED; GDM's sit is for a chair's
//                      height, 0.47 m: a bar stool's 0.7 needs a perching pose, later), dining_chair_3 and _4 (their
//                      backs are 0.15 m off the south glazing: 0.67 m between the table and the wall leaves no room to
//                      pull them out and sit), and the counters' two corner pieces.
//   Windows: five 'window' things to look out of, at the five windows with clear floor in front (office west and
//   south, the kitchen's south glazing at both ends, the utility room's east); the rest have a bed, a sofa, a counter
//   or a frosted pane in front of them.
//
// THE PLOT round it: 40 x 40 m (test_scene.suggested_plot_m), its fence solid but for its open south gate (out to the
// farm, world/farm/), a few raised beds and orange trees.
// ============================================================================
import type { ActorId, Motion, ObjectSlot, ObjectType, SmartObject, Vec2 } from '../../mind/types';
import { START_STOCK } from '../../mind/food';
import { CHAIR } from '../home/homeChairs';
import { SHOWER_GLASS, glassChords } from './showerGlass';
import { SEAT_BACK, type Doorway, type FloorBox, type HomeLayout, type Rect, type Room, type RoomKind, type WallPiece } from '../home/homeLayout';
import revB from './data/homestead-revB.json';

// ---- THE BLUEPRINT, TYPED -------------------------------------------------------------------------------------------------

type XZ = readonly [number, number];
/** The parts of Homestead_RevB.json this game reads (the file itself is copied as it came). */
export interface RevB {
  readonly revision: string;
  readonly outer_polygon_xz: readonly XZ[];
  readonly inner_polygon_xz: readonly XZ[];
  readonly outer_wall_thickness: number;
  readonly partition_thickness: number;
  readonly interior_partition_centerline_segments: readonly (readonly [XZ, XZ])[];
  readonly doors: readonly { readonly id: string; readonly room: string; readonly start_xz: XZ; readonly end_xz: XZ; readonly style: string; readonly clear_width_m: number; readonly clear_height_m: number }[];
  readonly windows: readonly { readonly id: string; readonly start_xz: XZ; readonly end_xz: XZ; readonly sill_y: number; readonly head_y: number; readonly privacy?: string }[];
  readonly porch_polygon_xz: readonly XZ[];
  readonly ceiling_height: { readonly standard: number; readonly living: number };
  readonly room_zones: readonly { readonly id: string; readonly label: string; readonly bounds_xz: readonly [number, number, number, number]; readonly ceiling_m: number }[];
  readonly furniture: readonly { readonly id: string; readonly kind: string; readonly footprint_xz: readonly XZ[]; readonly height_m: number }[];
  readonly collision_wall_polygons_open_doors: readonly { readonly outer_xz: readonly XZ[] }[];
  readonly ceiling_and_roof: {
    readonly standard_clear_y: number;
    readonly standard_roof_top_y: number;
    readonly living_raised_profile_xy: readonly XZ[];
    readonly living_raised_z_range: readonly [number, number];
    readonly roof_raised_profile_xy: readonly XZ[];
    readonly roof_raised_z_range: readonly [number, number];
    readonly max_roof_y: number;
    readonly trim: { readonly wall_ceiling_fillet_radius_m: number; readonly door_frame_corner_radius_m: number; readonly ceiling_recess_depth_m: number; readonly ring_light_center_xz: XZ; readonly ring_light_radii_m: readonly number[]; readonly emissive_colors: readonly string[] };
  };
  readonly test_scene: { readonly suggested_plot_m: readonly [number, number]; readonly player_spawn_xyz: readonly [number, number, number]; readonly partner_spawn_xyz: readonly [number, number, number] };
}
/** The blueprint (03_Geometry/Homestead_RevB.json, as it came). */
export const REV_B = revB as unknown as RevB;

/** Where the blueprint's 0, 0 (the house's north-west corner) is in the world: its 16 x 10 m middle at the world's 0, 0. */
export const HOMESTEAD_ORIGIN: Vec2 = { x: -8, z: -5 };
/** A blueprint point in the world. */
export const at = (x: number, z: number): Vec2 => ({ x: HOMESTEAD_ORIGIN.x + x, z: HOMESTEAD_ORIGIN.z + z });

/** Compass yaws (0 faces +z): the blueprint's SOUTH, NORTH, EAST, WEST. */
export const SOUTH = 0, NORTH = Math.PI, EAST = Math.PI / 2, WEST = -Math.PI / 2;

/** The blueprint's room ids as GDM's kinds of room. */
const ROOM_KIND: Readonly<Record<string, RoomKind>> = {
  primary: 'mainBedroom', bath: 'bathroom', spare: 'bedroom', utility: 'utility', hall: 'hall', office: 'office', living: 'living', kitchen: 'kitchen',
};

/** One piece of furniture's footprint, as a box in blueprint metres. */
export interface Extent { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
/**
 * FURNITURE NUDGED FROM ITS BLUEPRINT PLACE, blueprint metres (x, z). The blueprint says its footprints are proposed
 * ("check navigation with actual GDM colliders and interactions"), and with GDM's own walls these were the one way from
 * the rest of the house into the kitchen: 0.74 m between the stools and the dining table, one body wide. Two meeting in
 * it stood face to face and gave up ("no way to the fridge", "no way to the sectional sofa": Joshua's v0.2.194 test,
 * and the household simulation). So (v0.2.195):
 *   - the three STOOLS are tucked under the island's overhanging top, 0.22 m north, 3 cm off its body;
 *   - the DINING TABLE and its four chairs are 0.12 m south (the south pair's backs 3 cm off the glazing);
 * which makes that way 1.08 m: two can pass. And
 *   - the COFFEE TABLE 0.15 m north, toward the screen: with its seats and the table LOW (`low`: a body's legs kept
 *     0.12 m off them), a body walks between the sectional and the table to all five seats; where the sectional's east
 *     arm (a tall box) comes nearest the table, there was no way at all.
 * Nothing else of the blueprint moves; the house's own walls never do.
 */
const NUDGED: Readonly<Record<string, XZ>> = {
  stool_1: [0, -0.22], stool_2: [0, -0.22], stool_3: [0, -0.22],
  dining: [0, 0.12], dining_chair_1: [0, 0.12], dining_chair_2: [0, 0.12], dining_chair_3: [0, 0.12], dining_chair_4: [0, 0.12],
  coffee: [0, -0.15],
};

/** A piece of furniture's footprint's bounds (blueprint metres), from the blueprint (and NUDGED, if it is). */
export function extentOf(id: string): Extent {
  const f = REV_B.furniture.find((p) => p.id === id);
  if (!f) throw new Error(`Homestead blueprint: no furniture '${id}'`);
  const xs = f.footprint_xz.map((p) => p[0]), zs = f.footprint_xz.map((p) => p[1]);
  const [dx, dz] = NUDGED[id] ?? [0, 0];
  return { x0: Math.min(...xs) + dx, x1: Math.max(...xs) + dx, z0: Math.min(...zs) + dz, z1: Math.max(...zs) + dz };
}

/**
 * A box in the world for a footprint (blueprint metres), its front facing `facing`: across its front (`w`) and front to
 * back (`d`), as GDM's things are sized.
 */
function boxOf(e: Extent, facing: number, name?: string): FloorBox {
  const sideways = Math.abs(Math.sin(facing)) > 0.5;
  const ex = e.x1 - e.x0, ez = e.z1 - e.z0;
  const c = at((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2);
  return { cx: c.x, cz: c.z, w: sideways ? ez : ex, d: sideways ? ex : ez, facing, ...(name ? { name } : {}) };
}

// ---- THE CURVED SECTIONAL ------------------------------------------------------------------------------------------------

/**
 * THE SECTIONAL'S CURVE, measured from its blueprint footprint (54 points): a least-squares circle through its outer arc
 * has its middle at (5.726, 7.748) and a radius of 1.795 m, through its inner arc (5.747, 7.730) and 0.953 m. So it is a
 * band from 0.95 to 1.79 m round (5.73, 7.74), its seats running from 112 degrees west of south round to 30 degrees east
 * of south (compass yaws as seen from that middle), with a rounded arm at each end out to 128 and 46. The coffee table
 * stands near its middle.
 */
export const SECTIONAL = { centre: [5.73, 7.74] as XZ, inner: 0.95, outer: 1.79, from: -112, to: 30, seats: 5, armFrom: -128, armTo: 46 } as const;
/**
 * Where a body stands to sit on one of its seats, metres from the curve's middle: 0.12 m in front of the seat's front, so
 * that sitting back (SEAT_BACK, 0.37) puts the hips 0.25 m in on the cushion (as on GDM's straight sofa: homeLayout.ts
 * SOFA_HIPS).
 */
const SECTIONAL_STAND = 0.83;

/** The sectional's five seats: where each is round the curve (radians), and its box. */
export function sectionalSeats(): { readonly yaw: number; readonly box: FloorBox }[] {
  const s = SECTIONAL, c = at(s.centre[0], s.centre[1]);
  const span = ((s.to - s.from) / s.seats) * (Math.PI / 180), mid = (s.inner + s.outer) / 2;
  const out: { yaw: number; box: FloorBox }[] = [];
  for (let k = 0; k < s.seats; k++) {
    const yaw = (s.from * Math.PI) / 180 + span * (k + 0.5);
    // (its box: across the seat a chord of the curve at its middle radius, front to back the band's depth; its front
    //  faces the curve's middle)
    out.push({ yaw, box: { cx: c.x + Math.sin(yaw) * mid, cz: c.z + Math.cos(yaw) * mid, w: 2 * mid * Math.sin(span / 2), d: s.outer - s.inner, facing: yaw + Math.PI, name: `sectional seat ${k + 1}` } });
  }
  return out;
}

/**
 * THE SECTIONAL'S SHAPE, as the walls see it: thin slices round its curve, about 8 degrees each from its west arm to its
 * east arm (cut where its arms meet its seats), each a box from where a ray from the curve's middle enters its footprint
 * to where it leaves it (so the rounded arms are followed, not squared off: a square arm stood 20 cm into the way from
 * the office door).
 */
function sectionalShape(): FloorBox[] {
  const s = SECTIONAL, poly = REV_B.furniture.find((f) => f.id === 'sofa')!.footprint_xz;
  const cx = s.centre[0], cz = s.centre[1];
  const out: FloorBox[] = [];
  // (the slices' edges: each of its three stretches, arm, seats, arm, cut into pieces no wider than 8 degrees)
  const edges: number[] = [s.armFrom];
  for (const [from, to] of [[s.armFrom, s.from], [s.from, s.to], [s.to, s.armTo]] as const) {
    const n = Math.ceil((to - from) / 8 - 1e-9);
    for (let k = 1; k <= n; k++) edges.push(from + ((to - from) * k) / n);
  }
  for (let i = 0; i + 1 < edges.length; i++) {
    const a = edges[i], b = edges[i + 1], yaw = (((a + b) / 2) * Math.PI) / 180, span = ((b - a) * Math.PI) / 180;
    // (where the ray at this angle crosses the footprint: its nearest and furthest crossings)
    const hits = rayHits(cx, cz, Math.sin(yaw), Math.cos(yaw), poly);
    if (hits.length < 2) continue;
    const r0 = Math.min(...hits), r1 = Math.max(...hits);
    // (across: the slice's chord at its middle radius, a little more so the slices meet)
    const across = (r: number): number => 2 * r * Math.sin(span / 2) + 0.04;
    // (each slice is TWO boxes: its FRONT, the seat or the arm (0.48 and 0.62 m), LOW: a body's legs kept off it,
    //  nothing more; so a body walks the 0.46-0.55 m between it and the coffee table from either end, and stands at any
    //  of its five seats; and its BACK behind, as tall as it is. With its arms tall, the west arm closed the way in at
    //  that end, and two people in front of the sofa, one coming in and one going out at the east end, had no way past
    //  each other: the household simulation found them stuck there)
    // (a back of less than 5 cm, where a rounded arm ends just past the back's line, is left out: the slice is all low.
    //  Its box, square to the curve and as wide as the slice there, stood 3 cm into the only way out of the office door,
    //  between the media console and the sofa's west arm)
    const split = r0 < SECTIONAL_BACK && r1 > SECTIONAL_BACK + 0.05;
    const parts: (readonly [number, number, boolean])[] = split ? [[r0, SECTIONAL_BACK, true], [SECTIONAL_BACK, r1, false]] : [[r0, r1, r1 <= SECTIONAL_BACK + 0.05]];
    for (const [ra, rb, low] of parts) {
      const m = (ra + rb) / 2, cc = at(cx + Math.sin(yaw) * m, cz + Math.cos(yaw) * m);
      const seat = a >= s.from - 1e-6 && b <= s.to + 1e-6;
      out.push({ cx: cc.x, cz: cc.z, w: across(m), d: rb - ra, facing: yaw + Math.PI, name: `sectional ${low ? (seat ? 'seat' : 'arm') : 'back'}`, ...(low ? { low: true } : {}) });
    }
  }
  return out;
}

/** Where the sectional's back begins, metres from its curve's middle: its seat cushions run in front of it (homesteadScene.ts draws them so). */
export const SECTIONAL_BACK = SECTIONAL.outer - 0.24;

/**
 * THE COFFEE TABLE AS THE WALLS SEE IT: LOW (0.45 m: a body's legs kept off it, its body and belly may be over it), its
 * rounded ends (homesteadScene.ts draws it with 0.26 m corners) as three boxes: its middle, and each end a little
 * shallower.
 */
function coffeeShape(): FloorBox[] {
  const e = extentOf('coffee'), r = 0.26, inset = 0.08;
  const box = (x0: number, x1: number, z0: number, z1: number, name: string): FloorBox => ({ ...boxOf({ x0, x1, z0, z1 }, SOUTH, name), low: true });
  return [
    box(e.x0 + r, e.x1 - r, e.z0, e.z1, 'coffee table'),
    box(e.x0, e.x0 + r, e.z0 + inset, e.z1 - inset, 'coffee table (west end)'),
    box(e.x1 - r, e.x1, e.z0 + inset, e.z1 - inset, 'coffee table (east end)'),
  ];
}

/** Every distance along a ray (from x, z along the unit dx, dz) at which it crosses the polygon's edges. */
function rayHits(x: number, z: number, dx: number, dz: number, poly: readonly XZ[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - x) * ez - (a[1] - z) * ex) / den, u = ((a[0] - x) * dz - (a[1] - z) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) out.push(t);
  }
  return out;
}

// ---- THE PLOT ------------------------------------------------------------------------------------------------------------

/**
 * THE TEST PLOT (test_scene.suggested_plot_m, 40 x 40 m): its middle the house's middle, its fence along its edge, a path
 * from the porch to the fence's south gate (shut), three raised beds and a ring of orange trees. Blueprint metres.
 * ("The house prototype can use a simple proposed 40 x 40 m test plot with lightweight background scenery and
 * return/spawn anchors": START_HERE.md.)
 */
export const PLOT = {
  x0: -12, x1: 28, z0: -15, z1: 25,
  /** the raised garden beds, solid: x0, z0, x1, z1 */
  beds: [[1, 15.5, 5, 16.7], [1, 18.5, 5, 19.7], [11, 15.5, 15, 16.7]] as readonly (readonly [number, number, number, number])[],
  /** the orange trees, their trunks solid: x, z, how tall */
  trees: [[-8, -11, 4.2], [-3, -12.5, 3.8], [6, -12, 4.4], [15, -12.5, 4], [24, -11, 4.3], [-9.5, 2, 4], [25.5, 3, 4.1], [-9, 12, 3.9], [25, 13, 4.2], [-6, 21.5, 4.4], [22, 21.5, 3.9]] as readonly (readonly [number, number, number])[],
  /** the stone path from the porch south to the gate: x from, x to */
  path: [7.2, 8.8] as const,
  /**
   * THE SOUTH GATE, OPEN (2026-12-12, TOTL card 02.02: the 1 km² farm round the house, world/farm/): its opening from x to
   * x, 4 m, the width of Layout A's access path from the porch south to the farm road.
   */
  gate: [6, 10] as const,
} as const;

/**
 * THE POTTED PLANTS (Concept B's greenery), blueprint metres: each in a corner out of every way (no slot, door, bed side
 * or walk between them is within its reach), and SOLID, a prop of 0.4 x 0.4 m, so nobody walks through a pot: the
 * hall's two ends, the office's corner by its door, and a corner of the primary bedroom, the bathroom, the spare room,
 * the utility room and the kitchen.
 */
export const PLANTS: readonly XZ[] = [[0.5, 4.7], [15.5, 4.7], [3.3, 5.8], [4.9, 3.6], [5.45, 3.6], [12.2, 3.6], [15.5, 3.6], [15.45, 9.45]];

/**
 * THE HOMESTEAD'S ANCHORS (Joshua: "its own entry, return and spawn points"), world metres and compass yaws: where each
 * resident starts (the blueprint's spawns, facing into the house); the ENTRY, on the porch outside the front door,
 * facing in; the RETURN, by the plot's south gate at the end of the path, facing the house (where a farm trip or another
 * scene would bring them back to).
 */
export const HOMESTEAD_ANCHORS = {
  spawn: {
    mary: { ...at(REV_B.test_scene.player_spawn_xyz[0], REV_B.test_scene.player_spawn_xyz[2]), yaw: NORTH },
    john: { ...at(REV_B.test_scene.partner_spawn_xyz[0], REV_B.test_scene.partner_spawn_xyz[2]), yaw: NORTH },
  } as Readonly<Record<ActorId, Vec2 & { yaw: number }>>,
  entry: { ...at(8, 10.95), yaw: NORTH },
  return: { ...at(8, 23.6), yaw: NORTH },
} as const;

// ---- BUILDING THE LAYOUT -------------------------------------------------------------------------------------------------

/** A slot in blueprint metres, before it is put in the world. */
interface SlotSpec {
  readonly id: string;
  readonly use: XZ;
  readonly facing: number;
  readonly approach: XZ;
  readonly motion: Motion;
  readonly owner?: ActorId;
}
/** A slot standing in front of a thing: `out` from its middle along its front's facing, facing back at it, come at from 0.5 m further. */
function front(id: string, cx: number, cz: number, facing: number, out: number, owner?: ActorId): SlotSpec {
  const s = Math.sin(facing), c = Math.cos(facing);
  return { id, use: [cx + s * out, cz + c * out], facing: facing + Math.PI, approach: [cx + s * (out + 0.5), cz + c * (out + 0.5)], motion: 'stand', ...(owner ? { owner } : {}) };
}
/** The middle of an extent (blueprint metres). */
const mid = (e: Extent): XZ => [(e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2];

/**
 * THE HOMESTEAD LAB AS A HOME (Revision B): its rooms, walls, doors, things, props, spawns and spots, in the world.
 * Made fresh each time (plain objects); the game makes it once.
 */
export function homesteadLayout(): HomeLayout {
  const B = REV_B;
  const W = 16, D = 10;
  const rect = (x0: number, z0: number, x1: number, z1: number): Rect => { const a = at(x0, z0), b = at(x1, z1); return { x0: a.x, z0: a.z, x1: b.x, z1: b.z }; };

  // ---- 1. ROOMS: the blueprint's zones -------------------------------------------------------------------------------
  const rooms: Room[] = B.room_zones.map((z) => ({ id: z.id, kind: ROOM_KIND[z.id] ?? 'hall', name: z.label, rect: rect(z.bounds_xz[0], z.bounds_xz[1], z.bounds_xz[2], z.bounds_xz[3]) }));

  // ---- 2. DOORWAYS: its six sliding doors, and the open sides of the open plan -----------------------------------------
  const DOOR_ROOMS: Readonly<Record<string, readonly [string, string]>> = {
    D01: ['hall', 'primary'], D02: ['hall', 'bath'], D03: ['hall', 'spare'], D04: ['hall', 'utility'], D05: ['living', 'office'], D06: ['living', 'outside'],
  };
  const doors: Doorway[] = B.doors.map((d) => ({
    id: d.id, rooms: DOOR_ROOMS[d.id] ?? ['hall', 'outside'], at: at((d.start_xz[0] + d.end_xz[0]) / 2, (d.start_xz[1] + d.end_xz[1]) / 2),
    width: d.clear_width_m, along: Math.abs(d.start_xz[1] - d.end_xz[1]) < 1e-6 ? 'x' : 'z', kind: 'sliding',
  }));
  // (an open doorway every 0.75 m along each open side, as the Fishers' open plan has: the hall's south side to the
  //  living room (from the office's corner, x 3.775) and to the kitchen, and the living room's east side to the kitchen)
  const openSide = (a: string, b: string, along: 'x' | 'z', line: number, from: number, to: number): void => {
    const steps = Math.max(1, Math.floor((to - from - 0.6) / 0.75));
    for (let k = 0; k <= steps; k++) {
      const s = from + 0.3 + ((to - from - 0.6) * k) / steps;
      doors.push({ id: `open-${b}-${a}-${k}`, rooms: [a, b], at: along === 'x' ? at(s, line) : at(line, s), width: 0.75, along, kind: 'open' });
    }
  };
  openSide('hall', 'living', 'x', 5.4, 3.775, 10);
  openSide('hall', 'kitchen', 'x', 5.4, 10, 15.8);
  openSide('living', 'kitchen', 'z', 10, 5.4, 9.8);

  // ---- 3. WALLS: the shell's centre line, piece by piece, cut for the front entry; the partitions ---------------------
  const walls: WallPiece[] = [];
  const outer = B.outer_polygon_xz, inner = B.inner_polygon_xz;
  const shell: XZ[] = outer.map((p, i) => [(p[0] + inner[i][0]) / 2, (p[1] + inner[i][1]) / 2]);
  const entry = B.doors.find((d) => d.id === 'D06')!;
  const entryFrom = Math.min(entry.start_xz[0], entry.end_xz[0]), entryTo = Math.max(entry.start_xz[0], entry.end_xz[0]);
  for (let i = 0; i < shell.length; i++) {
    const a = shell[i], b = shell[(i + 1) % shell.length];
    // (the front wall: cut where the 2.40 m entry is)
    const front = Math.abs(a[1] - b[1]) < 1e-6 && a[1] > D - 0.5;
    if (front) {
      const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
      if (entryFrom > lo) walls.push({ a: at(lo, a[1]), b: at(entryFrom, a[1]), outer: true, thick: B.outer_wall_thickness });
      if (entryTo < hi) walls.push({ a: at(entryTo, a[1]), b: at(hi, a[1]), outer: true, thick: B.outer_wall_thickness });
      continue;
    }
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-4) continue;
    walls.push({ a: at(a[0], a[1]), b: at(b[0], b[1]), outer: true, thick: B.outer_wall_thickness });
  }
  for (const [a, b] of B.interior_partition_centerline_segments) walls.push({ a: at(a[0], a[1]), b: at(b[0], b[1]), outer: false, thick: B.partition_thickness });

  // ---- 4. THE THINGS ----------------------------------------------------------------------------------------------------
  const objects: SmartObject[] = [];
  const props: FloorBox[] = [];
  const shapes: Record<string, FloorBox[]> = {};
  /** A thing, from a footprint box (world) and its slots (blueprint metres). */
  const put = (id: string, type: ObjectType, name: string, room: string, box: FloorBox, slots: SlotSpec[], extra: { items?: SmartObject['items']; tags?: string[]; partOf?: string; pullSide?: XZ } = {}): void => {
    objects.push({
      id, type, name, room, at: { x: box.cx, z: box.cz }, facing: box.facing, size: { w: box.w, d: box.d },
      slots: slots.map((s): ObjectSlot => ({ id: s.id, use: at(s.use[0], s.use[1]), facing: s.facing, approach: at(s.approach[0], s.approach[1]), motion: s.motion, ...(s.owner ? { owner: s.owner } : {}) })),
      ...(extra.items ? { items: extra.items } : {}),
      ...(extra.tags ? { tags: extra.tags } : {}),
      ...(extra.partOf ? { partOf: extra.partOf } : {}),
      ...(extra.pullSide ? { pullsOut: { side: { x: extra.pullSide[0], z: extra.pullSide[1] } } } : {}),
    });
  };
  /** A cut of a footprint (blueprint metres). */
  const cut = (e: Extent, part: Partial<Extent>): Extent => ({ ...e, ...part });

  // PRIMARY BEDROOM. The double bed, its head to the north wall, its foot facing south: slept on from its EAST side
  // (Mary's; its west side has the nightstand beside the hips). Its duvet is the blueprint's harvest-orange blanket.
  {
    const e = extentOf('bed_primary'), [cx, cz] = mid(e);
    put('bed_primary', 'bed', 'Double bed', 'primary', boxOf(e, SOUTH), [
      // (her spot by the pillow, 0.45 m east of the bed's middle, 0.55 m from its head; come at beside it, toward its foot)
      { id: 'east', use: [cx + 0.45, e.z0 + 0.55], facing: SOUTH, approach: [e.x1 + 0.3, cz + 0.1], motion: 'lie', owner: 'mary' },
    ], { tags: ['double', 'duvet:#e8892f'] });
    const n = extentOf('nightstand'), [nx, nz] = mid(n);
    // (stood at from the south, between the west wall and the bed: Mary's, her belt goes on it)
    put('nightstand', 'nightstand', 'Nightstand', 'primary', boxOf(n, SOUTH), [front('front', nx, nz, SOUTH, (n.z1 - n.z0) / 2 + 0.36, 'mary')]);
    const w = extentOf('wardrobe_primary'), [wx, wz] = mid(w);
    put('wardrobe_primary', 'wardrobe', 'Wardrobe', 'primary', boxOf(w, SOUTH), [front('front', wx, wz, SOUTH, (w.z1 - w.z0) / 2 + 0.35)]);
  }

  // BATHROOM. The rounded shower in its north-west corner (stepped into from the south), the toilet against the east
  // partition facing west (GDM's pop-up toilet's own model), the vanity below it facing west.
  {
    const s = extentOf('shower'), [sx, sz] = mid(s);
    // (stood in 5 cm in front of its middle, come at from just inside its front: the walk grid lets a body into it only
    //  within LET_IN of where it stands, and its 1.2 m depth is 0.1 m deeper than the Fishers' showers)
    put('shower', 'shower', 'Shower', 'bath', boxOf(s, SOUTH), [{ id: 'in', use: [sx, sz + 0.05], facing: SOUTH, approach: [sx, s.z1 + 0.25], motion: 'stand' }]);
    // ITS GLASS IS ITS WALLS (v0.2.202; Joshua: "I can't walk into the shower... maybe we could add a curved or flat door
    // in the front so it's 3 solid sides with a door that can open and close?"): it was one solid box, its whole
    // footprint, so walked up to with the stick it stopped her 30 cm short of its front. Now a thin box along each
    // stretch of its glass (its corners in chords), all round but its 0.80 m way in; the door across the way in is the
    // scene's, solid only while shut (homesteadScene.ts). WALLS (`wall`): nobody is let through the glass, not even the
    // one showering, so the walk grid takes them in by the way in (let through near its middle, as its one box was, a
    // way from the toilet cut across the shower's corner and the household simulation found John 3.8 cm into the glass).
    shapes.shower = glassChords(s.x1 - s.x0, s.z1 - s.z0).map(([x0, z0, x1, z1]) => {
      const len = Math.hypot(x1 - x0, z1 - z0), c = at(sx + (x0 + x1) / 2, sz + (z0 + z1) / 2);
      // (a box's own x along the chord: its facing turned so (cos, -sin) is the chord's way, as homeBlocks.ts wallBlock)
      return { cx: c.x, cz: c.z, w: len, d: SHOWER_GLASS.collide, facing: Math.atan2(-(z1 - z0) / len, (x1 - x0) / len), name: 'shower glass', wall: true };
    });
    const t = extentOf('toilet'), [tx, tz] = mid(t);
    // (the seat: the hips 6 cm in front of its middle (the pop-up toilet's own model), the body SEAT_BACK in front of
    //  them; come at from the south-west, clear of the shower and the vanity (straight in front is the shower))
    const hipsX = tx - 0.06, useX = hipsX - SEAT_BACK;
    put('toilet', 'toilet', 'Toilet', 'bath', boxOf(t, WEST), [{ id: 'seat', use: [useX, tz], facing: WEST, approach: [6.85, 2.0], motion: 'sit' }]);
    const v = extentOf('vanity'), [vx, vz] = mid(v);
    put('vanity', 'sink', 'Vanity sink', 'bath', boxOf(v, WEST), [front('front', vx, vz, WEST, (v.x1 - v.x0) / 2 + 0.28)]);
  }

  // SPARE ROOM. The single bed, its head to the north wall, slept on from its east side; the storage wall.
  {
    const e = extentOf('bed_spare'), [cx, cz] = mid(e);
    put('bed_spare', 'bed', 'Spare bed', 'spare', boxOf(e, SOUTH), [{ id: 'side', use: [cx, e.z0 + 0.5], facing: SOUTH, approach: [e.x1 + 0.55, cz], motion: 'lie' }], { tags: ['single', 'guest', 'duvet:#e8892f'] });
    const s = extentOf('spare_storage'), [sx, sz] = mid(s);
    put('spare_storage', 'wardrobe', 'Storage', 'spare', boxOf(s, SOUTH), [front('front', sx, sz, SOUTH, (s.z1 - s.z0) / 2 + 0.35)]);
  }

  // UTILITY. Three appliances along the north wall: a washer, a dryer and a supply locker (counters to tidy: laundry).
  for (const [id, name] of [['utility_1', 'Washer'], ['utility_2', 'Dryer'], ['utility_3', 'Supply locker']] as const) {
    const e = extentOf(id), [x, z] = mid(e);
    put(id, 'counter', name, 'utility', boxOf(e, SOUTH), [front('front', x, z, SOUTH, (e.z1 - e.z0) / 2 + 0.35)], { tags: ['laundry'] });
  }

  // OFFICE / FARM TERMINAL. The desk against the north wall; its chair (tucked where the blueprint draws it, pulled out
  // toward the office's door side, east); the storage on the west wall.
  {
    const d = extentOf('desk');
    // (the desk's own standing spot, at its west end, clear of its chair)
    put('desk', 'desk', 'Farm terminal', 'office', boxOf(d, SOUTH), [{ id: 'front', use: [0.85, d.z1 + 0.35], facing: NORTH, approach: [0.85, d.z1 + 0.85], motion: 'stand' }], { tags: ['terminal'] });
    const c = extentOf('office_chair'), [cx, cz] = mid(c);
    put('office_chair', 'deskChair', 'Desk chair', 'office', boxOf(c, NORTH), [tableSeat(cx, cz, NORTH, [1, 0])], { tags: ['read'], partOf: 'desk', pullSide: [1, 0] });
    const s = extentOf('office_storage'), [sx, sz] = mid(s);
    put('office_storage', 'wardrobe', 'Office storage', 'office', boxOf(s, EAST), [front('front', sx, sz, EAST, (s.x1 - s.x0) / 2 + 0.35)]);
  }

  // LIVING ROOM. The curved sectional: five seats round its curve, each facing its middle (and the screen, more or less);
  // its shape the seats' boxes and its two arms. The media console's screen. The coffee table: a prop.
  {
    const seats = sectionalSeats(), c = SECTIONAL.centre;
    // (ALL FIVE SEATS, v0.2.195; Joshua: "make sure everywhere is reachable... sit on the couch". Its seats and the
    //  coffee table are LOW (`low`: a body's legs are kept 0.12 m off them, not 0.3 m), so a body walks the 0.46-0.55 m
    //  between them, as people do, and stands in front of any seat. v0.2.194 offered only its two end seats: for a body
    //  kept 0.3 m off everything there was no way to the middle three.)
    // (the end seats come at from the open floor beyond each end of the coffee table; the middle three from just in
    //  front of their own spot, between the seat and the table)
    const WAY_IN: Readonly<Record<number, XZ>> = { 0: [5.25, 7.0], [seats.length - 1]: [6.75, 8.25] };
    const slots: SlotSpec[] = seats.map((s, k) => {
      const use: XZ = [c[0] + Math.sin(s.yaw) * SECTIONAL_STAND, c[1] + Math.cos(s.yaw) * SECTIONAL_STAND];
      const inFront: XZ = [c[0] + Math.sin(s.yaw) * (SECTIONAL_STAND - 0.08), c[1] + Math.cos(s.yaw) * (SECTIONAL_STAND - 0.08)];
      return { id: `seat-${k + 1}`, use, facing: s.yaw + Math.PI, approach: WAY_IN[k] ?? inFront, motion: 'sit' as Motion };
    });
    const e = extentOf('sofa');
    // (its outline as its size: the boxes that stop a body are its shape's)
    put('sofa', 'armchair', 'Sectional sofa', 'living', boxOf(e, NORTH), slots, { tags: ['faces-screen', 'soft', 'sectional'] });
    shapes.sofa = sectionalShape();
    props.push(...coffeeShape());
    const m = extentOf('media'), [mx] = mid(m);
    put('media', 'screen', 'Media screen', 'living', boxOf(m, SOUTH), [{ id: 'front', use: [mx + 0.15, m.z1 + 0.5], facing: NORTH, approach: [mx + 0.15, m.z1 + 0.95], motion: 'stand' }], { tags: ['screen'] });
    // (open floor to exercise on, east of the sectional, under the ring light's east side)
    put('open_floor', 'floorSpot', 'Open floor', 'living', { cx: at(8.5, 6.9).x, cz: at(8.5, 6.9).z, w: 1.6, d: 1.6, facing: SOUTH }, [{ id: 'mat', use: [8.5, 6.9], facing: WEST, approach: [8.5, 6.9], motion: 'stand' }], { tags: ['exercise'] });
  }

  // KITCHEN / DINING. kitchen_n (its front to the south): the stove, the sink, and its corner piece. kitchen_e (its front to
  // the west, the panoramic window W08 behind it): its corner piece, the FRIDGE, the PANTRY and a counter. The island,
  // tidied from its hall side. The dining table and its two end chairs, pulled out from their north sides.
  {
    const n = extentOf('kitchen_n');
    const stove = cut(n, { x1: 13.85 }), sink = cut(n, { x0: 13.85, x1: 14.65 }), corner = cut(n, { x0: 14.65 });
    put('kitchen_n.stove', 'stove', 'Stove', 'kitchen', boxOf(stove, SOUTH), [front('front', mid(stove)[0], mid(stove)[1], SOUTH, (n.z1 - n.z0) / 2 + 0.35)]);
    put('kitchen_n.sink', 'sink', 'Kitchen sink', 'kitchen', boxOf(sink, SOUTH), [front('front', mid(sink)[0] - 0.05, mid(sink)[1], SOUTH, (n.z1 - n.z0) / 2 + 0.35)]);
    props.push(boxOf(corner, SOUTH, 'kitchen counter corner (north)'));
    const e = extentOf('kitchen_e');
    const corner2 = cut(e, { z1: 6.45 }), fridge = cut(e, { z0: 6.45, z1: 7.25 }), pantry = cut(e, { z0: 7.25, z1: 8.0 }), counter = cut(e, { z0: 8.0 });
    props.push(boxOf(corner2, WEST, 'kitchen counter corner (east)'));
    const out = (e.x1 - e.x0) / 2 + 0.35;
    put('kitchen_e.fridge', 'fridge', 'Fridge', 'kitchen', boxOf(fridge, WEST), [front('front', mid(fridge)[0], mid(fridge)[1], WEST, out)], { items: START_STOCK.fridge });
    put('kitchen_e.pantry', 'cabinet', 'Pantry', 'kitchen', boxOf(pantry, WEST), [front('front', mid(pantry)[0], mid(pantry)[1], WEST, out)], { items: START_STOCK.cabinet });
    put('kitchen_e.counter', 'counter', 'Counter', 'kitchen', boxOf(counter, WEST), [front('front', mid(counter)[0], mid(counter)[1], WEST, out)]);
    const i = extentOf('island'), [ix, iz] = mid(i);
    put('island', 'counter', 'Kitchen island', 'kitchen', boxOf(i, NORTH), [front('front', ix, iz, NORTH, (i.z1 - i.z0) / 2 + 0.35)]);
    for (const s of ['stool_1', 'stool_2', 'stool_3']) props.push(boxOf(extentOf(s), NORTH, s.replace('_', ' ')));
    const t = extentOf('dining');
    // (tidied from its north side at its EAST end, where the way between it and the stools opens into the kitchen:
    //  tidied from the middle of that way, the one tidying stood in the only way into the kitchen, and whoever went to
    //  the fridge waited behind them and gave up; come at from the east: between the stools there is no way through)
    put('dining', 'diningTable', 'Dining table', 'kitchen', boxOf(t, SOUTH), [{ id: 'side', use: [t.x1 - 0.15, t.z0 - 0.4], facing: SOUTH, approach: [13.3, t.z0 - 0.45], motion: 'stand' }]);
    for (const [id, facing] of [['dining_chair_1', EAST], ['dining_chair_2', WEST]] as const) {
      const ch = extentOf(id), [x, z] = mid(ch);
      put(id, 'diningChair', 'Dining chair', 'kitchen', boxOf(ch, facing), [tableSeat(x, z, facing, [0, -1])], { tags: ['table'], partOf: 'dining', pullSide: [0, -1] });
    }
    for (const id of ['dining_chair_3', 'dining_chair_4']) props.push(boxOf(extentOf(id), NORTH, id.replace(/_/g, ' ')));
  }

  // WINDOWS to look out of: the five with clear floor in front of them (blueprint metres: the window's middle on the
  // wall's inner face, the way into the room, its width).
  for (const [id, name, room, x, z, into, w] of [
    ['W04', 'Office window', 'office', 0.2, 7.6, EAST, 2.4],
    ['W05', 'Office front window', 'office', 2.15, 9.8, NORTH, 1.9],
    // (W07's east end, clear of dining chair 2 pulled out: at 14.3, someone looking out stood where it comes out to, and
    //  whoever went to sit at it waited and gave up, "no way to the dining chair")
    ['W07', 'Dining window', 'kitchen', 14.75, 9.8, NORTH, 0.5],
    ['W07b', 'Front window', 'living', 9.95, 9.8, NORTH, 0.8],
    ['W09', 'Utility window', 'utility', 15.8, 2.15, WEST, 2.1],
  ] as const) {
    const p = at(x, z);
    put(`window_${id}`, 'window', name, room, { cx: p.x, cz: p.z, w, d: 0.1, facing: into }, [front('look', x, z, into, 0.5)]);
  }

  // ---- 5. THE PLOT: its fence, raised beds and the trees' trunks (props) -----------------------------------------------
  const P = PLOT;
  // (the south side in two, either side of its OPEN gate: the house's path out to the farm, TOTL card 02.02)
  for (const [x0, z0, x1, z1] of [[P.x0, P.z0, P.x1, P.z0], [P.x0, P.z1, P.gate[0], P.z1], [P.gate[1], P.z1, P.x1, P.z1], [P.x0, P.z0, P.x0, P.z1], [P.x1, P.z0, P.x1, P.z1]] as const) {
    const c = at((x0 + x1) / 2, (z0 + z1) / 2);
    props.push({ cx: c.x, cz: c.z, w: Math.max(0.12, Math.abs(x1 - x0)), d: Math.max(0.12, Math.abs(z1 - z0)), facing: SOUTH, name: 'fence' });
  }
  // (v0.3.124 no raised beds: the career's planters are placed by the player and are in the way as the farm sets them:
  //  planterObstacles.ts; PLOT.beds stays only as where an older career's three beds stood)
  for (const [x, z] of P.trees) { const c = at(x, z); props.push({ cx: c.x, cz: c.z, w: 0.36, d: 0.36, facing: SOUTH, name: 'orange tree' }); }
  for (const [x, z] of PLANTS) { const c = at(x, z); props.push({ cx: c.x, cz: c.z, w: 0.4, d: 0.4, facing: SOUTH, name: 'potted plant' }); }

  // ---- 6. SPOTS TO STAND ABOUT IN, AND THE SPAWNS -----------------------------------------------------------------------
  const standSpots: Record<string, Vec2[]> = {};
  const spots = (room: string, ...pts: XZ[]): void => { standSpots[room] = pts.map(([x, z]) => at(x, z)); };
  spots('primary', [3.6, 2.6]);
  spots('bath', [6.4, 3.2]);
  spots('spare', [11.0, 2.6]);
  spots('utility', [14.0, 2.7]);
  spots('hall', [2.0, 4.7], [8.0, 4.7], [13.0, 4.7]);
  spots('office', [2.6, 8.4]);
  spots('living', [8.2, 8.1], [7.4, 6.4]);
  spots('kitchen', [12.4, 5.85], [10.35, 7.9]);
  const spawns: Record<ActorId, Vec2> = {};
  for (const [who, p] of Object.entries(HOMESTEAD_ANCHORS.spawn)) spawns[who] = { x: p.x, z: p.z };

  return {
    id: 'homestead-revB', name: 'Homestead Lab (Revision B)', origin: HOMESTEAD_ORIGIN, size: { w: W, d: D },
    rooms, doors, walls, objects, spawns, standSpots, props, shapes,
    // (v0.3.122 the lawn in front of the house out past the three raised beds: the farm's jobs are walked to;
    //  v0.3.124 the whole residential plot inside its fence: planters can stand anywhere in it)
    yard: rect(P.x0 + 0.4, P.z0 + 0.4, P.x1 - 0.4, P.z1 - 0.4),
  };
}

/**
 * A CHAIR AT A TABLE, as the Fishers' home's (homeLayout.ts `tableSeat`), in blueprint metres: its slot used from in
 * front of its seat once pulled out the least, come at from beside its back on its free side `side` (a unit way).
 */
function tableSeat(cx: number, cz: number, facing: number, side: XZ): SlotSpec {
  const s = Math.sin(facing), c = Math.cos(facing);
  const u = -CHAIR.pullLeast + CHAIR.hipsAt + CHAIR.seatBack;
  return {
    id: 'seat', use: [cx + s * u, cz + c * u], facing, motion: 'sit',
    approach: [cx + side[0] * CHAIR.grabSide - s * CHAIR.grabBack, cz + side[1] * CHAIR.grabSide - c * CHAIR.grabBack],
  };
}

/** A blueprint-metre point list as world points. */
export function worldRing(points: readonly XZ[]): Vec2[] {
  return points.map((p) => at(p[0], p[1]));
}
