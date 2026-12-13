// ============================================================================
// farmLayout.ts -- THE STERLING HOMESTEAD'S 1 KM² FARM, LAYOUT A, AS DATA: its 10 x 10 sections, roads, paths, buildings,
// reservoir, gate, fields and orchards, its ground's height and what stops a walker. No three.js, no page.
//
// Joshua, 2026-12-12 (TOTL card 02.02; ChatGPT's and his Layout A, "Central Harvest Hub", approved): "expand the land
// around our existing farmhouse rather than rebuilding the house. The property should be 1,000 x 1,000 meters. Based on
// the approved 10 x 10 grid, with each section representing 100 x 100 meters. Fully explorable using our existing
// character and camera systems... Team Orange: orange orchards and orange/cyan architectural accents. Team Lettuce:
// lettuce fields and green/cyan accents, with the entire layout rotated 180°. Use the scaled blueprint and JSON for
// geography and dimensions... You have creative freedom with smaller environmental details."
//
// THE JSON (data/layout-A.json, his TOTL_Layout_A_draft.json AS IT CAME: never edited; also in
// docs/reference/farm-layout-A/ with the three blueprints) is in metres, x EAST, z SOUTH, y up, its origin the farm's
// north-west corner. The Homestead Lab's world (homesteadLayout.ts) is three.js's, also x east and +z south, with the
// house's middle at 0, 0. The JSON puts the house's middle at (500, 500), so a farm point (x, z) is the world's
// (x - 500, z - 500): the house, its 40 x 40 m plot and the 100 x 100 m starter area land exactly where they are.
//
// TEAM LETTUCE (the JSON: "rotation_deg 180, transform x=1000-x; z=1000-z; yaw=(yaw+180)%360"): every point turned half
// round the farm's middle, which is the house's middle, so the whole farm, house and all, is the same farm seen from the
// other side: NOTHING MOVES RELATIVE TO ANYTHING ELSE. Only the compass does: what was north is south. So both teams walk
// the same world here (the same coordinates, walls, walk grid, the minds' house), and Lettuce turns the SUN, the SKY and
// the strategy camera's north half round (main.ts `stepSky`, `toggleStrategy`), with lettuce fields where the orchards are and
// green where the orange accents are. `toTeam` gives a point as the team's own map has it, for TOTL and for labels.
//
// DEVIATIONS FROM THE JSON (recorded, as card 01.03 asks):
//   * the plot's fence keeps its south gate OPEN (the house's path out to the farm road), as the JSON's access path
//     from the porch south runs through it;
//   * trees and rows keep 6 m off every road's centre line and 4 m inside the boundary fence (the JSON gives zones, not
//     planting);
//   * two silos and a solar array in the service and starter areas, a north service gate where the JSON's farm-access
//     road meets the boundary, and the scenic land's gentle hills (the JSON's "terrain": null) are creative additions.
// ============================================================================
import raw from './data/layout-A.json';

/** Team Orange's or Team Lettuce's farm (the same land: farmLayout.ts above). */
export type Faction = 'orange' | 'lettuce';

/** The zone letters of the JSON (`zone_codes`). */
export type ZoneCode = 'O' | 'L' | 'W' | 'G' | 'H' | 'M' | 'E';

interface RawLayout {
  readonly bounds_m: readonly number[];
  readonly grid: { readonly columns: number; readonly rows: number; readonly cellSize_m: number };
  readonly zone_codes: Readonly<Record<ZoneCode, string>>;
  readonly canonical_rows: readonly string[];
  readonly roads: readonly { readonly centerline_xz: readonly (readonly number[])[]; readonly width_m: number }[];
  readonly access_paths: readonly { readonly centerline_xz: readonly (readonly number[])[]; readonly width_m: number }[];
  readonly features: readonly { readonly id: string; readonly name: string; readonly center: readonly number[]; readonly size: readonly number[]; readonly yaw: number }[];
  readonly water: { readonly id: string; readonly center: readonly number[]; readonly radii: readonly number[] };
  readonly gate: { readonly center: readonly number[]; readonly width_m: number };
}
/** The JSON as it came. */
export const LAYOUT_A = raw as unknown as RawLayout;

/** How big the farm is and where its corner is in the world (metres): the JSON's (0, 0) is the world's (-500, -500). */
export const FARM = Object.freeze({
  size: LAYOUT_A.bounds_m[2] - LAYOUT_A.bounds_m[0],
  cell: LAYOUT_A.grid.cellSize_m,
  columns: LAYOUT_A.grid.columns,
  rows: LAYOUT_A.grid.rows,
  /** the world's x and z of the JSON's (0, 0) */
  x0: -500, z0: -500,
});
/** A point as the world has it. */
export interface XZ { readonly x: number; readonly z: number }
/** A JSON point (metres from the farm's north-west corner) in the world. */
export const toWorld = (x: number, z: number): XZ => ({ x: x + FARM.x0, z: z + FARM.z0 });
/** A world point as a team's own map has it (JSON metres): Lettuce's turned half round the middle, as its JSON transform says. */
export function toTeam(w: XZ, faction: Faction): XZ {
  const x = w.x - FARM.x0, z = w.z - FARM.z0;
  return faction === 'lettuce' ? { x: FARM.size - x, z: FARM.size - z } : { x, z };
}

// ---- THE SECTIONS ------------------------------------------------------------------------------------------------------

/** A section's label on a team's map: its column letter and row number ('A1' north-west .. 'J10'), as the blueprints name it. */
export function sectionLabel(column: number, row: number): string {
  return `${'ABCDEFGHIJ'[column]}${row + 1}`;
}
/** The section a world point is in (column, row from the north-west, as Orange's map has it), or null off the farm. */
export function sectionAt(wx: number, wz: number): { column: number; row: number } | null {
  const c = Math.floor((wx - FARM.x0) / FARM.cell), r = Math.floor((wz - FARM.z0) / FARM.cell);
  return c >= 0 && c < FARM.columns && r >= 0 && r < FARM.rows ? { column: c, row: r } : null;
}
/** A section's zone (the JSON's canonical rows). */
export const zoneOf = (column: number, row: number): ZoneCode => LAYOUT_A.canonical_rows[row][column] as ZoneCode;
/** The zone under a world point, or null off the farm. */
export function zoneAt(wx: number, wz: number): ZoneCode | null {
  const s = sectionAt(wx, wz);
  return s ? zoneOf(s.column, s.row) : null;
}
/** A section's corners in the world. */
export function sectionBox(column: number, row: number): { x0: number; z0: number; x1: number; z1: number } {
  const x0 = FARM.x0 + column * FARM.cell, z0 = FARM.z0 + row * FARM.cell;
  return { x0, z0, x1: x0 + FARM.cell, z1: z0 + FARM.cell };
}

// ---- ROADS AND PATHS ------------------------------------------------------------------------------------------------------

/** A road or a path: its centre line's points (world) and its width. */
export interface Way { readonly points: readonly XZ[]; readonly width: number; readonly kind: 'road' | 'path' }
export const ROADS: readonly Way[] = LAYOUT_A.roads.map((r) => ({ points: r.centerline_xz.map(([x, z]) => toWorld(x, z)), width: r.width_m, kind: 'road' as const }));
export const PATHS: readonly Way[] = LAYOUT_A.access_paths.map((r) => ({ points: r.centerline_xz.map(([x, z]) => toWorld(x, z)), width: r.width_m, kind: 'path' as const }));
export const WAYS: readonly Way[] = [...ROADS, ...PATHS];

/** How far a point is from a way's centre line (metres). */
export function distanceToWay(w: Way, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i], b = w.points[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
    best = Math.min(best, Math.hypot(x - (a.x + t * dx), z - (a.z + t * dz)));
  }
  return best;
}
/** How far a point is from the nearest road's centre line, and from the nearest way's EDGE (negative: on it). */
export function nearestRoad(x: number, z: number): number {
  let best = Infinity;
  for (const w of ROADS) best = Math.min(best, distanceToWay(w, x, z));
  return best;
}
export function wayEdge(x: number, z: number): number {
  let best = Infinity;
  for (const w of WAYS) best = Math.min(best, distanceToWay(w, x, z) - w.width / 2);
  return best;
}

// ---- THE BUILDINGS AND THE WATER --------------------------------------------------------------------------------------------

/** A feature of the JSON in the world: its middle, its size (x across, z deep) and which way it faces. */
export interface Feature { readonly id: string; readonly name: string; readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly yaw: number }
export const FEATURES: readonly Feature[] = LAYOUT_A.features.map((f) => ({ id: f.id, name: f.name, ...toWorld(f.center[0], f.center[1]), w: f.size[0], d: f.size[1], yaw: f.yaw }));
export const feature = (id: string): Feature => FEATURES.find((f) => f.id === id)!;
/** The greenhouses (three, 12 x 40 m), the workshop and the tractor garage (24 x 36 m). */
export const GREENHOUSES: readonly Feature[] = FEATURES.filter((f) => f.id.startsWith('greenhouse'));
export const WORKSHOP = feature('workshop');
export const GARAGE = feature('garage');
/** The reservoir: its middle and half its width (x) and depth (z). */
export const RESERVOIR = Object.freeze({ ...toWorld(LAYOUT_A.water.center[0], LAYOUT_A.water.center[1]), rx: LAYOUT_A.water.radii[0], rz: LAYOUT_A.water.radii[1] });
/** The main gate: its middle and its opening's width. */
export const GATE = Object.freeze({ ...toWorld(LAYOUT_A.gate.center[0], LAYOUT_A.gate.center[1]), width: LAYOUT_A.gate.width_m });
/** The service gate (creative: where the farm-access road meets the north boundary). */
export const SERVICE_GATE = Object.freeze({ ...ROADS[0].points[0], width: 8 });
/** How far into the reservoir a point is: 0 at its shore, 1 at its middle (negative outside). */
export function reservoirDepth(x: number, z: number): number {
  const ex = (x - RESERVOIR.x) / RESERVOIR.rx, ez = (z - RESERVOIR.z) / RESERVOIR.rz;
  return 1 - Math.hypot(ex, ez);
}
/** The water's surface, and how deep the bowl is at its middle (metres). */
export const WATER = Object.freeze({ level: -0.35, deepest: 3.2 });

/** CREATIVE ADDITIONS (not in the JSON): two silos beside the workshop and a solar array in the starter area. */
export const SILOS: readonly (XZ & { readonly r: number; readonly h: number })[] = [
  { x: WORKSHOP.x - 24, z: WORKSHOP.z - 6, r: 4, h: 14 },
  { x: WORKSHOP.x - 24, z: WORKSHOP.z + 6, r: 4, h: 14 },
];
export const SOLAR = Object.freeze({ x: 34, z: -36, rows: 4, panels: 10 });

// ---- PLANTING ---------------------------------------------------------------------------------------------------------------

/** Trees and rows keep this far off a road's centre line and inside the boundary fence (metres). */
export const KEEP_OFF = Object.freeze({ road: 6, path: 4, boundary: 4 });
/** THE ORCHARD'S LATTICE (GAME TUNING): an orange tree every 6 m along a row, rows 7 m apart, running east-west. */
export const ORCHARD = Object.freeze({ along: 6, between: 7, xFrom: 4, zFrom: 5 });
/** THE LETTUCE ROWS (GAME TUNING): a row every 0.9 m, east-west, a head every 0.42 m along it. */
export const LETTUCE = Object.freeze({ between: 0.9, along: 0.42 });

/** Is this world point a field (Team Orange's orchard or Team Lettuce's lettuce): the primary and secondary blocks. */
export const isField = (z: ZoneCode | null): boolean => z === 'O' || z === 'L';
/** Clear of every road and path by KEEP_OFF and inside the boundary by its margin. */
export function clearForPlanting(x: number, z: number, margin = 0): boolean {
  if (Math.abs(x) > -FARM.x0 - KEEP_OFF.boundary - margin || Math.abs(z) > -FARM.z0 - KEEP_OFF.boundary - margin) return false;
  for (const w of WAYS) if (distanceToWay(w, x, z) < (w.kind === 'road' ? KEEP_OFF.road : KEEP_OFF.path) + margin) return false;
  return true;
}

/** Every orchard tree's place (world), in the field sections, row by row. Steady: the same trees every time. */
export function orchardTrees(): XZ[] {
  const out: XZ[] = [];
  for (let z = FARM.z0 + ORCHARD.zFrom; z < FARM.z0 + FARM.size; z += ORCHARD.between) {
    for (let x = FARM.x0 + ORCHARD.xFrom; x < FARM.x0 + FARM.size; x += ORCHARD.along) {
      if (!isField(zoneAt(x, z)) || !clearForPlanting(x, z, 1)) continue;
      out.push({ x, z });
    }
  }
  return out;
}
/** The nearest orchard tree to a point (the lattice's own: no search), for a walker's trunk. */
export function nearestOrchardTree(x: number, z: number): XZ | null {
  const i = Math.round((x - FARM.x0 - ORCHARD.xFrom) / ORCHARD.along), j = Math.round((z - FARM.z0 - ORCHARD.zFrom) / ORCHARD.between);
  const t = { x: FARM.x0 + ORCHARD.xFrom + i * ORCHARD.along, z: FARM.z0 + ORCHARD.zFrom + j * ORCHARD.between };
  return isField(zoneAt(t.x, t.z)) && clearForPlanting(t.x, t.z, 1) ? t : null;
}
/** The lettuce rows of one field section: each row's z and where it starts and ends along x (world). */
export function lettuceRows(column: number, row: number): { z: number; x0: number; x1: number }[] {
  const b = sectionBox(column, row), out: { z: number; x0: number; x1: number }[] = [];
  if (!isField(zoneOf(column, row))) return out;
  for (let z = b.z0 + 2; z <= b.z1 - 2; z += LETTUCE.between) {
    // (each row cut where it would come near a road or the boundary: scanned in 1 m steps)
    let start: number | null = null;
    for (let x = b.x0 + 1; x <= b.x1 - 1; x += 1) {
      const ok = clearForPlanting(x, z);
      if (ok && start === null) start = x;
      if ((!ok || x + 1 > b.x1 - 1) && start !== null) { const end = ok ? x : x - 1; if (end - start > 2) out.push({ z, x0: start, x1: end }); start = null; }
    }
  }
  return out;
}

// ---- THE GROUND'S HEIGHT ---------------------------------------------------------------------------------------------------

/** A smooth noise from the place (the same hills every time). */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Rolling hills, 0..1 (two octaves). */
const hills = (x: number, z: number): number => 0.65 * smoothNoise(x / 90, z / 90) + 0.35 * smoothNoise(x / 37 + 11, z / 37 + 7);

/** How much a point may rise (0 flat, 1 free): scenic land away from its edges and the roads; beyond the fence, rising. */
function freedom(x: number, z: number): number {
  const out = Math.max(Math.abs(x) + FARM.x0, Math.abs(z) + FARM.z0);   // (metres past the boundary: negative inside)
  if (out > 0) { const t = Math.min(1, out / 220); return t * t * (3 - 2 * t); }
  const zone = zoneAt(x, z);
  if (zone !== 'W') return 0;
  // (eased in from the scenic land's own edges, and kept flat by the roads)
  const s = sectionAt(x, z)!;
  let edge = Infinity;
  for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const c = s.column + dc, r = s.row + dr;
    // (the boundary is an edge too: the land beyond starts flat at the fence and rises from there)
    const off = c < 0 || c >= FARM.columns || r < 0 || r >= FARM.rows;
    if (!off && zoneOf(c, r) === 'W') continue;
    const b = sectionBox(s.column, s.row);
    edge = Math.min(edge, dc === -1 ? x - b.x0 : dc === 1 ? b.x1 - x : dr === -1 ? z - b.z0 : b.z1 - z);
  }
  const road = wayEdge(x, z);
  const ease = (d: number, span: number): number => { const t = Math.max(0, Math.min(1, d / span)); return t * t * (3 - 2 * t); };
  return ease(edge, 35) * ease(road - 2, 20) * ease(-reservoirDepth(x, z) * 60 - 4, 14) * ease(Math.abs(x) + Math.abs(z) - 140, 60);
}

/** THE SCENIC HILLS' HEIGHT at most (metres, GAME TUNING), and beyond the fence. */
export const HILLS = Object.freeze({ scenic: 5, beyond: 42 });

/** The ground's height at a world point (metres): flat over fields, roads, buildings and the homestead; gentle hills in
 * the scenic land; the reservoir's bowl; hills rising beyond the boundary. */
export function heightAt(x: number, z: number): number {
  const d = reservoirDepth(x, z);
  if (d > -0.08) {
    // (the reservoir's bowl: its shore slopes down from 8 % outside the water's edge to its deepest at the middle)
    const t = Math.min(1, (d + 0.08) / 0.5);
    return -t * t * (3 - 2 * t) * WATER.deepest;
  }
  const f = freedom(x, z);
  if (f <= 0) return 0;
  const beyond = Math.max(Math.abs(x) + FARM.x0, Math.abs(z) + FARM.z0) > 0;
  return f * hills(x, z) * (beyond ? HILLS.beyond * Math.min(1, f) : HILLS.scenic);
}

// ---- WHAT STOPS A WALKER ---------------------------------------------------------------------------------------------------

/** A solid box in the world: its middle, half its width and depth, turned by yaw (0: x across, z deep). */
export interface FarmBlock { readonly x: number; readonly z: number; readonly hw: number; readonly hd: number; readonly yaw: number; readonly name: string }

/** The buildings' footprints, solid (a greenhouse's door end is its door: opened later; for now its walls stop you). */
export function farmBlocks(): FarmBlock[] {
  const out: FarmBlock[] = [];
  for (const g of GREENHOUSES) out.push({ x: g.x, z: g.z, hw: g.w / 2, hd: g.d / 2, yaw: 0, name: g.id });
  for (const b of [WORKSHOP, GARAGE]) out.push({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, yaw: 0, name: b.id });
  for (const s of SILOS) out.push({ x: s.x, z: s.z, hw: s.r, hd: s.r, yaw: 0, name: 'silo' });
  // (the solar array's frames)
  out.push({ x: SOLAR.x + 9, z: SOLAR.z + 6, hw: 10, hd: 7, yaw: 0, name: 'solar' });
  // (the gate's two pylons)
  for (const s of [-1, 1]) out.push({ x: GATE.x + s * (GATE.width / 2 + 1), z: GATE.z, hw: 0.9, hd: 0.9, yaw: 0, name: 'gate' });
  return out;
}

/** A walker's body is kept this far off a trunk, a building or the fence (metres; homeBlocks.ts BODY_RADIUS). */
export const WALKER_RADIUS = 0.3;
/** An orchard tree's trunk, solid (metres round its middle). */
export const TRUNK_RADIUS = 0.22;
/** How far into the reservoir a walker may wade before the water stops them (0..1 of the way to its middle). */
export const WADE = 0.06;
