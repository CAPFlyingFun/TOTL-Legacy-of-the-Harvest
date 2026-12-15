// ============================================================================
// homesteadScene.ts -- THE HOMESTEAD LAB, DRAWN: TOTL's Revision B farmhouse as a room of GDM to walk, live in and test
// (Joshua, 2026-12-09: "reuse our existing GDM house functions, character brains, interactions, first-person and
// third-person controls to create an isolated Homestead Lab that I can access and test as another room within GDM. Use
// the Revision B JSON and blueprints for the actual geometry, and the approved Concept B images for the visual
// appearance"; with ChatGPT's material pack: "Reuse our existing functional GDM furniture where possible, adapting its
// appearance and geometry to match approved Concept B. Please prioritize mobile performance by sharing materials, using
// emissive surfaces for decorative lighting and avoiding unnecessary high-resolution textures").
//
// IT IS A HOME, AS THE FISHERS' IS: this returns the same HomeScene (world/home/homeScene.ts), so main.ts runs it as it
// runs their home: the same minds, walk grid, walls, chairs, home life, prompt, doors and cameras. Only what is drawn,
// and where everything is, differ. WHERE EVERYTHING IS comes from homesteadLayout.ts (the blueprint, as the minds and
// the walls see it); WHAT IT LOOKS LIKE from homesteadMaterials.ts (the pack's materials, one of each, shared).
//
// WHAT IS DRAWN, all of it made in code from the blueprint's numbers (nothing downloaded but the pack's 20 small tiling
// pictures, 0.7 MB):
//   THE SHELL     its 40-point rounded outline (outer_polygon_xz / inner_polygon_xz), 0.20 m thick, 3.0 m tall, cut for
//                 its ten windows (their sills and heads as given; W10 frosted) and the 2.40 m front entry; each opening
//                 in a ROUNDED CHAMPAGNE FRAME (the trim's door_frame_corner_radius_m 0.18), the windows SEGMENTED by
//                 mullions; a champagne fascia under the roof's edge, an ORANGE neon line near the top outside and a CYAN
//                 one near the foot (Concept B's exterior).
//   THE ROOF      flat graphite at 3.15 m over everything but the living room, whose RAISED VOLUME follows
//                 roof_raised_profile_xy to 3.95 m, closed at its front by a gable over the entry (the orange-and-green
//                 heart of Concept B on it) and at its back by a header; solar panels over the bedrooms. ALL OF IT IN
//                 ITS OWN GROUP, hidden for a view from above (Settings -> WORLD -> Homestead view from above).
//   INSIDE        the partitions (0.15 m, to the 2.8 m ceiling, a lintel and a rounded frame over each 1.0 m door), the
//                 bathroom's walls tiled; stone floors, bath tile in the bathroom, a round rug in the living room; the
//                 2.8 m ceilings with a glowing diffuser in each room and an orange cove round the walls; the living
//                 room's VAULT along living_raised_profile_xy to 3.6 m, its ring light (ring_light_radii_m 1.0 and 1.22,
//                 orange and cyan) round a diffuser in a wooden recess.
//   THE DOORS     the six SLIDING doors, opening as anyone comes near and shutting a second after (as the Fishers'): the
//                 inside ones a pearl panel with a cyan leading edge sliding into its wall on the side with more wall,
//                 the front one two glass leaves sliding apart along the inside of the front wall.
//   THE THINGS    the 28 pieces at their footprints, in the pack's materials for each piece's parts (its
//                 furniture_by_geometry_id): beds with linen, an orange blanket and padded headboards over an orange
//                 underglow; wardrobes in pearl and wood; a rounded glass shower ringed in cyan; GDM's own toilet; a vanity
//                 under a glowing mirror; the washer, dryer and locker; the farm terminal's desk and screens; the CURVED
//                 SECTIONAL along its measured curve with orange and green cushions; the coffee table with a bowl of
//                 oranges; the media console and its screen; the kitchen runs, island and stools; the dining table; the
//                 chairs (five, two drawn instances: the three that pull out move as GDM's do). Potted plants in the
//                 corners. Their HEIGHTS where a body meets them are GDM's measured ones (mattress, duvet, pillows,
//                 seats, cushions, the table and desk at 0.76, the nightstand at 0.56), so lying, sitting and eating fit
//                 as they do in the Fishers' home; the taps and shower head are GDM's, where home life pours from.
//   OUTSIDE       the 40 x 40 m test plot: a lawn, a stone path from the porch to the open south gate with glowing
//                 bollards, a fence with orange post lights, three raised beds of lettuce and eleven orange trees, a
//                 meadow round it and low hills under the haze; GDM's procedural sky with the game clock's time of day.
//   LIGHT         the sky and sun as everywhere, a warm ambient fill and ONE point light under the ring (the only real
//                 lights); everything that glows is an emissive surface.
//
// WHAT STOPS A BODY, THE WALK GRID AND THE CAMERA: homeBlocks.ts `layoutBlocks` on the layout (the same boxes the headless
// simulation walks in), a shut door solid as in the Fishers' home. The decorative curves (the rounded frames, the
// sectional's cushions, the vault) are drawn only; their physics are the layout's boxes (the sectional's are slices of its
// curve). The camera keeps off every wall and shut door, turned walls too (the shell's chamfers), and under the ceiling
// over wherever it is (`ceilingAt`: 2.8 m, up to 3.6 m under the vault, none outside).
//
// COST, for the phone: each material's pieces MERGED into one mesh (about 30 draws for the whole house and plot), plus
// each sliding door (two or three draws each), the chairs (three instanced draws) and the toilet (GDM's model). About
// 55-60 thousand triangles. Measured: see the test report (docs/reference/homestead-revB/TEST_REPORT.md).
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ActorId, Vec2 } from '../../mind/types';
import { createProceduralSky, type Environment, type ProceduralSky } from '../island/proceduralSky';
import { PopUpToilet } from '../toilet';
import { NIGHTSTAND, type Doorway } from '../home/homeLayout';
import { HomeNav } from '../home/homeNav';
import { HomeChairs } from '../home/homeChairs';
import { BODY_RADIUS, DUVET_FROM_HEAD, DUVET_TOP, HomeWalls, MATTRESS_TOP, PILLOW_TOP, SEAT_TOP, block, layoutBlocks, type Block } from '../home/homeBlocks';
import { SHOWER_HEAD_OUT, SHOWER_HEAD_Y, type HomeScene, type HomeStart, type HomeViewLook } from '../home/homeScene';
import { SEE, makeSeeUniforms, placeSeeThrough, seeThroughMaterial } from './seeThrough';
import { HOMESTEAD_ANCHORS, HOMESTEAD_ORIGIN, PLANTS, PLOT, REV_B, SECTIONAL, at, extentOf, homesteadLayout, type Extent } from './homesteadLayout';
import { SHOWER_GLASS, doorSpan, doorwayChords, showerOutlines, wayInEdge, type Chord } from './showerGlass';
import { makeHomesteadMaterials, type HomesteadMaterials, type MaterialName } from './homesteadMaterials';

/** A blueprint point: x east, z south, metres from the house's north-west corner. */
type XZ = readonly [number, number];
/** A blueprint profile point: x east (or along a wall), and a height. */
type XY = readonly [number, number];

// ---- THE BLUEPRINT'S HEIGHTS ------------------------------------------------------------------------------------------

/** The ceilings everywhere but the living room (ceiling_and_roof.standard_clear_y). */
const CEILING = REV_B.ceiling_and_roof.standard_clear_y;
/** The flat roof's top (standard_roof_top_y): the shell's walls stand to WALL_TOP under its slab. */
const ROOF_TOP = REV_B.ceiling_and_roof.standard_roof_top_y;
const WALL_TOP = 3.0;
/** The living room's raised ceiling (living_raised_profile_xy, along x) and its z range (living_raised_z_range). */
const VAULT_PROFILE = REV_B.ceiling_and_roof.living_raised_profile_xy;
const VAULT = { x0: VAULT_PROFILE[0][0], x1: VAULT_PROFILE[VAULT_PROFILE.length - 1][0], z0: REV_B.ceiling_and_roof.living_raised_z_range[0], z1: REV_B.ceiling_and_roof.living_raised_z_range[1] };
/** The raised roof over it (roof_raised_profile_xy), its x range. */
const ROOF_PROFILE = REV_B.ceiling_and_roof.roof_raised_profile_xy;
const RAISED = { x0: ROOF_PROFILE[0][0], x1: ROOF_PROFILE[ROOF_PROFILE.length - 1][0] };
/** The interior doors' and the entry's heads. */
const DOOR_HEAD = 2.2;

/** GDM's heights where a body meets the furniture (homeScene.ts, homeLife.ts: measured with Mary and John seated). */
const CHAIR_TOP = 0.465, CUSHION_TOP = 0.48, TABLE_TOP = 0.76;

/** The sliding doors, as the Fishers' (homeScene.ts): open when anyone is this near, shut this long after. GAME TUNING. */
const DOOR_NEAR = 1.8, DOOR_SHUT_AFTER = 1.0, DOOR_SECONDS = 0.45, DOOR_BLOCKS_UNDER = 0.55;
/**
 * THE SHOWER'S DOOR, GAME TUNING (v0.2.202): it opens for anyone walking faster than `walking` m/s within `across` of its
 * middle sideways, from deep inside out to `ahead` in front of its way in, or standing from `inside` behind its line to
 * `outside` in front of it; it takes `seconds` to open or shut and shuts `after` seconds once nobody wants it (it stops a
 * body while more than half shut, DOOR_BLOCKS_UNDER).
 */
const SHOWER_DOOR = { walking: 0.25, across: 0.6, ahead: 0.85, inside: 0.36, outside: 0.5, seconds: 0.5, after: 0.6 } as const;
/** The camera keeps this far off a wall, metres. */
const CAMERA_OFF_WALL = 0.15;

/** How the roof shows for a view from above (Settings -> WORLD -> Homestead view from above). */
export type OverheadMode = 'auto' | 'roof' | 'cutaway';

/** The drawn Homestead Lab: a home (main.ts runs it as the Fishers'), and what only it has. */
export interface HomesteadScene extends HomeScene {
  ceilingAt(x: number, z: number): number | null;
  view(camera: THREE.Camera, focus: Vec2, look?: HomeViewLook): void;
  /** how the roof shows from above */
  setOverhead(mode: OverheadMode): void;
  /** its entry, return and spawn points (homesteadLayout.ts) */
  readonly anchors: typeof HOMESTEAD_ANCHORS;
  /** the roof, hidden or shown (for tests) */
  readonly roof: THREE.Group;
  /** the materials (their pictures, for the readout's count) */
  readonly materials: HomesteadMaterials;
}

// ---- POLYGONS (blueprint metres) ------------------------------------------------------------------------------------------

/** Twice a polygon's signed area (positive: counter-clockwise with x right and z up). */
function signedArea(poly: readonly XZ[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s;
}

/** A CONVEX polygon grown outward by `d` metres (shrunk for a negative `d`): each corner moved along its bisector. */
function offsetPoly(poly: readonly XZ[], d: number): XZ[] {
  const sign = signedArea(poly) > 0 ? 1 : -1;
  const outward = (a: XZ, b: XZ): XZ => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return sign > 0 ? [dz / l, -dx / l] : [-dz / l, dx / l];
  };
  return poly.map((p, i) => {
    const prev = poly[(i - 1 + poly.length) % poly.length], next = poly[(i + 1) % poly.length];
    const n1 = outward(prev, p), n2 = outward(p, next);
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const k = d / Math.max(0.2, mx * n1[0] + mz * n1[1]);
    return [p[0] + mx * k, p[1] + mz * k] as XZ;
  });
}

/** A polygon cut by a line across one axis (0 x, 1 z), keeping the part at or under `value` (`below`) or over it. */
function clipPoly(poly: readonly XZ[], axis: 0 | 1, value: number, below: boolean): XZ[] {
  const inside = (p: XZ): boolean => (below ? p[axis] <= value + 1e-9 : p[axis] >= value - 1e-9);
  const cross = (a: XZ, b: XZ): XZ => {
    const t = (value - a[axis]) / (b[axis] - a[axis]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const out: XZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i - 1 + poly.length) % poly.length];
    if (inside(cur)) {
      if (!inside(prev)) out.push(cross(prev, cur));
      out.push(cur);
    } else if (inside(prev)) out.push(cross(prev, cur));
  }
  return out;
}

/** Cut a polygon to a box: x from x0 to x1, z from z0 to z1 (any may be open, ±Infinity). */
function clipBox(poly: readonly XZ[], x0: number, x1: number, z0: number, z1: number): XZ[] {
  let p: XZ[] = [...poly];
  if (Number.isFinite(x0)) p = clipPoly(p, 0, x0, false);
  if (Number.isFinite(x1)) p = clipPoly(p, 0, x1, true);
  if (Number.isFinite(z0)) p = clipPoly(p, 1, z0, false);
  if (Number.isFinite(z1)) p = clipPoly(p, 1, z1, true);
  return p;
}

/** Is a blueprint point inside a polygon (even-odd)? */
function insidePoly(poly: readonly XZ[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** A rounded rectangle's outline: x0..x1 by y0..y1 (any 2D frame), its corners of radius r, `steps` a corner. */
function roundRect(x0: number, y0: number, x1: number, y1: number, r: number, steps = 4): [number, number][] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  const out: [number, number][] = [];
  const corner = (cx: number, cy: number, a0: number): void => {
    for (let k = 0; k <= steps; k++) { const a = a0 + (k / steps) * (Math.PI / 2); out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  };
  corner(x1 - rr, y0 + rr, -Math.PI / 2);
  corner(x1 - rr, y1 - rr, 0);
  corner(x0 + rr, y1 - rr, Math.PI / 2);
  corner(x0 + rr, y0 + rr, Math.PI);
  return out;
}

/** A blueprint polygon as a shape whose (x, y) is the world's (x, -z): extruded and turned up by `prismGeo`. */
function shapeUp(poly: readonly XZ[], holes: readonly (readonly XZ[])[] = []): THREE.Shape {
  const v = (p: XZ): THREE.Vector2 => { const w = at(p[0], p[1]); return new THREE.Vector2(w.x, -w.z); };
  const shape = new THREE.Shape(poly.map(v));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(v)));
  return shape;
}

// ---- GEOMETRY ----------------------------------------------------------------------------------------------------------

/**
 * TEXTURE PLACES IN METRES (the pack's tileSize_m): each point's texture place is its own position across the face it is
 * on (a box's: along its two other axes), so every piece's picture is laid at the same scale whatever its size.
 */
function boxUV(g: THREE.BufferGeometry): void {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); }
    else if (ay >= az) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
    else { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** A blueprint polygon raised from y0 to y1 (world). Its texture places are metres (three.js's extrusion gives them). */
function prismGeo(poly: readonly XZ[], y0: number, y1: number, holes: readonly (readonly XZ[])[] = []): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shapeUp(poly, holes), { depth: y1 - y0, bevelEnabled: false, steps: 1 });
  // (the shape's x, y is the world's x, -z: turned up, its depth is the height)
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

/** A flat blueprint polygon at height y, facing up (a floor) or down (a ceiling). */
function flatGeo(poly: readonly XZ[], y: number, up: boolean, holes: readonly (readonly XZ[])[] = []): THREE.BufferGeometry {
  if (up) {
    const g = new THREE.ShapeGeometry(shapeUp(poly, holes));
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    return g;
  }
  // (facing down: the shape in the world's x, z, turned the other way)
  const v = (p: XZ): THREE.Vector2 => { const w = at(p[0], p[1]); return new THREE.Vector2(w.x, w.z); };
  const shape = new THREE.Shape(poly.map(v));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(v)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/**
 * A SURFACE ALONG A PROFILE (the vault's ceiling, the raised roof's top): the profile's points (blueprint x, height)
 * swept from blueprint z0 to z1, facing up or down; its texture places metres along the profile and along z.
 */
function profileGeo(profile: readonly XY[], z0: number, z1: number, up: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const w0 = at(0, z0).z, w1 = at(0, z1).z;
  let s = 0;
  for (let i = 0; i + 1 < profile.length; i++) {
    const a = profile[i], b = profile[i + 1];
    const ax = at(a[0], 0).x, bx = at(b[0], 0).x, dx = bx - ax, dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    // (its facing: square to the segment, up or down)
    const nx = up ? -dy / len : dy / len, ny = up ? dx / len : -dx / len;
    const A0 = [ax, a[1], w0], B0 = [bx, b[1], w0], B1 = [bx, b[1], w1], A1 = [ax, a[1], w1];
    const uA0 = [s, w0], uB0 = [s + len, w0], uB1 = [s + len, w1], uA1 = [s, w1];
    // (wound so its front is the way it faces: (A0, B0, B1) faces down for a segment along +x)
    const tris = up ? [[A0, B1, B0, uA0, uB1, uB0], [A0, A1, B1, uA0, uA1, uB1]] : [[A0, B0, B1, uA0, uB0, uB1], [A0, B1, A1, uA0, uB1, uA1]];
    for (const t of tris) {
      for (let k = 0; k < 3; k++) { pos.push(...t[k]); nor.push(nx, ny, 0); uv.push(...t[k + 3]); }
    }
    s += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * A PLATE STANDING IN A WALL: a 2D shape (u along the wall from `origin`, v up) as thick as `thick`, centred on the wall's
 * line; `dir` is the wall's way (a unit vector in the world). Window and door frames, the gable and the header.
 */
function plateGeo(shape: THREE.Shape, origin: Vec2, dir: Vec2, thick: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -thick / 2);
  const X = new THREE.Vector3(dir.x, 0, dir.z), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3().crossVectors(X, Y);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(origin.x, 0, origin.z));
  return g;
}

/** A shape from a list of 2D points. */
const shapeOf = (pts: readonly (readonly [number, number])[], holes: readonly (readonly (readonly [number, number])[])[] = []): THREE.Shape => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
};

/**
 * A ROUNDED FRAME round a window: `w` wide from u 0, from the sill to the head, its border `f` round the opening and its
 * corners rounded (the blueprint trim's door_frame_corner_radius_m inside); it overlaps the glass by 3.5 cm.
 */
function windowFrame(w: number, sill: number, head: number, f = 0.09): THREE.Shape {
  const r = REV_B.ceiling_and_roof.trim.door_frame_corner_radius_m;
  return shapeOf(roundRect(-f, sill - f, w + f, head + f, r + f), [roundRect(0.035, sill + 0.035, w - 0.035, head - 0.035, r)]);
}

/**
 * A ROUNDED ARCH round a door: open at the floor (a U), its top corners rounded. It LINES the opening: its inside edges
 * stand `LINING` (1 cm) inside the wall's own ends and the lintel's underside, so the champagne covers them. (v0.2.194 put
 * them exactly on the wall's ends: two faces in one place facing the same way, which flickered pearl and champagne as the
 * camera moved: Joshua's "Z fighting at all the doors".)
 */
const LINING = 0.01;
function doorFrame(w0: number, head0: number, f = 0.08): THREE.Shape {
  // (the opening as the frame sees it: 1 cm narrower each side and 1 cm lower; the outside edge where it was)
  const i0 = LINING, i1 = w0 - LINING, top = head0 - LINING;
  const r = REV_B.ceiling_and_roof.trim.door_frame_corner_radius_m, R = r + f + LINING, base = -0.05, steps = 5;
  const pts: [number, number][] = [[-f, base], [i0, base]];
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number): void => {
    for (let k = 0; k <= steps; k++) { const a = a0 + ((a1 - a0) * k) / steps; pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]); }
  };
  // (inside: up the left jamb, round the top's two corners, down the right jamb)
  arc(i0 + r, top - r, r, Math.PI, Math.PI / 2);
  arc(i1 - r, top - r, r, Math.PI / 2, 0);
  pts.push([i1, base], [w0 + f, base]);
  // (outside: up the right, round, back to the left; f outside the wall's own opening, as before)
  arc(w0 + f - R, head0 + f - R, R, 0, Math.PI / 2);
  arc(-f + R, head0 + f - R, R, Math.PI / 2, Math.PI);
  return shapeOf(pts);
}

// ---- MERGING: every piece of one material becomes one mesh (one draw) -----------------------------------------------

class Batch {
  private readonly parts = new Map<MaterialName, THREE.BufferGeometry[]>();
  private readonly m = new THREE.Matrix4();

  /**
   * Add a piece: `frame` puts it in the world (none: it is there already); `uv` 'box' gives it texture places in metres
   * across its faces (before the frame: the picture is laid in the piece's own frame), 'keep' keeps its own.
   */
  add(material: MaterialName, g: THREE.BufferGeometry, frame?: THREE.Matrix4, uv: 'box' | 'keep' = 'box'): void {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    if (!n.attributes.normal) n.computeVertexNormals();
    if (uv === 'box') boxUV(n);
    if (frame) n.applyMatrix4(frame);
    // (only what every piece has, so they merge)
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') n.deleteAttribute(name);
    n.clearGroups();
    const list = this.parts.get(material) ?? [];
    list.push(n);
    this.parts.set(material, list);
  }

  /** A box w x h x d (rounded by r), its middle at (x, y, z) in `frame`. */
  box(material: MaterialName, w: number, h: number, d: number, x: number, y: number, z: number, frame?: THREE.Matrix4, r = 0): void {
    const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = rr > 0.004 ? new RoundedBoxGeometry(w, h, d, 1, rr) : new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    this.add(material, g, frame);
  }

  /** An upright cylinder (r0 at its foot, r1 at its top), h tall, its middle at (x, y, z) in `frame`. */
  cylinder(material: MaterialName, r0: number, r1: number, h: number, x: number, y: number, z: number, frame?: THREE.Matrix4, sides = 16): void {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides);
    g.translate(x, y, z);
    this.add(material, g, frame);
  }

  /** A box from a to b (2D, in `frame`'s x, z), t thick, from y0 to y1: a strip along a line. */
  along(material: MaterialName, a: Vec2, b: Vec2, y0: number, y1: number, t: number, frame?: THREE.Matrix4): void {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const g = new THREE.BoxGeometry(len, y1 - y0, t);
    boxUV(g);
    g.applyMatrix4(this.m.makeRotationY(Math.atan2(-dz, dx)).setPosition((a.x + b.x) / 2, (y0 + y1) / 2, (a.z + b.z) / 2));
    this.add(material, g, frame, 'keep');
  }

  /** The merged meshes, into `group`. `receive` names the materials whose meshes take shadows. */
  build(group: THREE.Group, M: HomesteadMaterials, receive: ReadonlySet<MaterialName>): void {
    for (const [name, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const material = M.get(name);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `homestead ${name}`;
      mesh.receiveShadow = receive.has(name);
      mesh.matrixAutoUpdate = false;
      // (see-through glass after everything solid)
      if (material.transparent) mesh.renderOrder = 10;
      group.add(mesh);
    }
    this.parts.clear();
  }
}

/** A piece's frame in the world: its footprint's middle, turned to face `facing` (+Z its front, x across, y up). */
function frameOf(e: Extent, facing: number): { frame: THREE.Matrix4; w: number; d: number } {
  const sideways = Math.abs(Math.sin(facing)) > 0.5;
  const c = at((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2);
  return { frame: new THREE.Matrix4().makeRotationY(facing).setPosition(c.x, 0, c.z), w: sideways ? e.z1 - e.z0 : e.x1 - e.x0, d: sideways ? e.x1 - e.x0 : e.z1 - e.z0 };
}

/** A small steady random number from a seed (the same trees, plants and cushions every time). */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// ---- BUILDING IT -------------------------------------------------------------------------------------------------------

/**
 * Makes the Homestead Lab: its materials (their pictures loaded one at a time), the house, its furniture and plot.
 * `base` is the game's base address; `step` tells the splash what is loading.
 */
export async function createHomesteadScene(renderer: THREE.WebGLRenderer, base: string, step?: (what: string) => void): Promise<HomesteadScene> {
  const layout = homesteadLayout();
  const M = await makeHomesteadMaterials(base, renderer, (what) => step?.(`The Homestead Lab: ${what}…`));
  step?.('The Homestead Lab: building the house…');
  const chairs = new HomeChairs(layout.objects);
  const group = new THREE.Group();
  group.name = 'homestead';
  const roof = new THREE.Group();
  roof.name = 'homestead roof';
  group.add(roof);
  const house = new Batch(), top = new Batch();
  const B = REV_B;
  const OUT = B.outer_polygon_xz, IN = B.inner_polygon_xz;

  // ---- 1. THE SHELL: its outline piece by piece, cut for the windows and the entry; their rounded frames -------------
  interface Opening { readonly axis: 0 | 1; readonly line: number; readonly from: number; readonly to: number; readonly sill: number; readonly head: number; readonly frosted: boolean; readonly door: boolean }
  const openings: Opening[] = B.windows.map((w) => {
    const axis: 0 | 1 = Math.abs(w.start_xz[1] - w.end_xz[1]) < 1e-6 ? 0 : 1;
    const line = axis === 0 ? w.start_xz[1] : w.start_xz[0];
    return { axis, line, from: Math.min(w.start_xz[axis], w.end_xz[axis]), to: Math.max(w.start_xz[axis], w.end_xz[axis]), sill: w.sill_y, head: w.head_y, frosted: w.privacy === 'frosted', door: false };
  });
  const entry = B.doors.find((d) => d.id === 'D06')!;
  openings.push({ axis: 0, line: entry.start_xz[1], from: Math.min(entry.start_xz[0], entry.end_xz[0]), to: Math.max(entry.start_xz[0], entry.end_xz[0]), sill: 0, head: entry.clear_height_m, frosted: false, door: true });
  for (let i = 0; i < OUT.length; i++) {
    const oa = OUT[i], ob = OUT[(i + 1) % OUT.length], ia = IN[i], ib = IN[(i + 1) % IN.length];
    const axis: 0 | 1 | null = Math.abs(oa[1] - ob[1]) < 1e-6 ? 0 : Math.abs(oa[0] - ob[0]) < 1e-6 ? 1 : null;
    const len = Math.hypot(ob[0] - oa[0], ob[1] - oa[1]);
    if (axis === null || len < 1) { house.add('pearl_panel', prismGeo([oa, ob, ib, ia], 0, WALL_TOP), undefined, 'keep'); continue; }
    const other = axis === 0 ? 1 : 0;
    const lineO = oa[other], lineI = ia[other], lineC = (lineO + lineI) / 2, thick = Math.abs(lineO - lineI);
    const ends = [{ s: oa[axis], o: oa, i: ia }, { s: ob[axis], o: ob, i: ib }].sort((p, q) => p.s - q.s);
    // (a point on the outer or inner face at s along the wall; its own corner at either end)
    const pt = (s: number, line: number): XZ => (axis === 0 ? [s, line] : [line, s]);
    const onO = (s: number): XZ => (s <= ends[0].s + 1e-9 ? ends[0].o : s >= ends[1].s - 1e-9 ? ends[1].o : pt(s, lineO));
    const onI = (s: number): XZ => (s <= ends[0].s + 1e-9 ? ends[0].i : s >= ends[1].s - 1e-9 ? ends[1].i : pt(s, lineI));
    const piece = (s0: number, s1: number, y0: number, y1: number): void => {
      if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
      house.add('pearl_panel', prismGeo([onO(s0), onO(s1), onI(s1), onI(s0)], y0, y1), undefined, 'keep');
    };
    const mine = openings.filter((o) => o.axis === axis && Math.abs(o.line - lineO) < 0.05).sort((p, q) => p.from - q.from);
    let from = ends[0].s;
    // (the wall's own way, along +axis, and its middle line, for the frames)
    const dir: Vec2 = axis === 0 ? { x: 1, z: 0 } : { x: 0, z: 1 };
    for (const o of mine) {
      piece(from, o.from, 0, WALL_TOP);
      piece(o.from, o.to, 0, o.sill);
      piece(o.from, o.to, o.head, WALL_TOP);
      const w = o.to - o.from, origin = at(...pt(o.from, lineC));
      if (o.door) {
        house.add('champagne_brushed', plateGeo(doorFrame(w, o.head), origin, dir, thick + 0.04), undefined, 'keep');
      } else {
        house.add('champagne_brushed', plateGeo(windowFrame(w, o.sill, o.head), origin, dir, thick + 0.04), undefined, 'keep');
        // (the glass, in the wall's middle; SEGMENTED by mullions about every 1.1 m: Concept B's glazing)
        const mid = at(...pt((o.from + o.to) / 2, lineC));
        // (2 mm short of the sill and the head, so its edges never share a plane with the mullions' ends)
        if (axis === 0) house.box(o.frosted ? 'frosted' : 'glass', w, o.head - o.sill - 0.004, 0.02, mid.x, (o.sill + o.head) / 2, mid.z);
        else house.box(o.frosted ? 'frosted' : 'glass', 0.02, o.head - o.sill - 0.004, w, mid.x, (o.sill + o.head) / 2, mid.z);
        const panes = Math.max(1, Math.round(w / 1.1));
        for (let k = 1; k < panes; k++) {
          const m = at(...pt(o.from + (w * k) / panes, lineC));
          if (axis === 0) house.box('champagne_brushed', 0.045, o.head - o.sill, 0.07, m.x, (o.sill + o.head) / 2, m.z);
          else house.box('champagne_brushed', 0.07, o.head - o.sill, 0.045, m.x, (o.sill + o.head) / 2, m.z);
        }
      }
      from = o.to;
    }
    piece(from, ends[1].s, 0, WALL_TOP);
  }
  // (outside: the champagne fascia under the roof's edge; an orange line near the top and a cyan one near the foot,
  //  the cyan broken for the entry)
  const outerRing = OUT.map((p) => p as XZ);
  house.add('champagne_brushed', prismGeo(offsetPoly(outerRing, 0.1), 2.94, WALL_TOP, [outerRing]), undefined, 'keep');
  const lineOut = offsetPoly(outerRing, 0.008);
  for (let i = 0; i < lineOut.length; i++) {
    const a = lineOut[i], b = lineOut[(i + 1) % lineOut.length];
    const wa = at(a[0], a[1]), wb = at(b[0], b[1]);
    house.along('neon_orange', wa, wb, 2.84, 2.875, 0.012);
    const mz = (a[1] + b[1]) / 2;
    const byEntry = mz > 9.9 && b[0] !== a[0] && Math.min(a[0], b[0]) < 9.2 && Math.max(a[0], b[0]) > 6.8;
    if (!byEntry) house.along('neon_cyan', wa, wb, 0.08, 0.105, 0.012);
    else {
      // (a long front edge: the cyan line either side of the entry only)
      const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
      house.along('neon_cyan', at(lo, mz), at(6.75, mz), 0.08, 0.105, 0.012);
      house.along('neon_cyan', at(9.25, mz), at(hi, mz), 0.08, 0.105, 0.012);
    }
  }

  // ---- 2. THE ROOF: flat over everything but the living room; its raised volume; the gable and the header ------------
  const eaves = offsetPoly(outerRing, 0.1);
  // (the flat slab in three pieces round the raised volume: north of it, and either side of it to the south)
  for (const p of [clipBox(eaves, -Infinity, Infinity, -Infinity, VAULT.z0), clipBox(eaves, -Infinity, RAISED.x0, VAULT.z0, Infinity), clipBox(eaves, RAISED.x1, Infinity, VAULT.z0, Infinity)]) {
    if (p.length >= 3) top.add('graphite_brushed', prismGeo(p, WALL_TOP, ROOF_TOP), undefined, 'keep');
  }
  // (the raised roof's top, along its profile from the header to the gable: it STOPS at their inside faces, whose own
  //  tops are the roof over them, under the caps below. v0.2.194 ran it over both: two tops in one place, which flickered)
  const HEADER_T = 0.14, GABLE_T = 0.2;
  top.add('graphite_brushed', profileGeo(ROOF_PROFILE, VAULT.z0 + HEADER_T / 2, 9.9 - GABLE_T / 2, true), undefined, 'keep');
  // (a cap along each edge of it: champagne over the gable at the front, graphite over the header at the back; each as
  //  deep as the wall under it and a little more, so it covers that wall's top)
  for (const [z, deep, material] of [[9.92, 0.28, 'champagne_brushed'], [VAULT.z0, HEADER_T + 0.04, 'graphite_brushed']] as const) {
    for (let i = 0; i + 1 < ROOF_PROFILE.length; i++) {
      const a = ROOF_PROFILE[i], b = ROOF_PROFILE[i + 1];
      const g = new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.02, 0.06, deep);
      boxUV(g);
      const w = at((a[0] + b[0]) / 2, z);
      g.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(b[1] - a[1], b[0] - a[0])).setPosition(w.x, (a[1] + b[1]) / 2 + 0.03, w.z));
      top.add(material, g, undefined, 'keep');
    }
  }
  // THE GABLE over the entry (the front wall carried up to the raised roof) and THE HEADER at the vault's back (from the
  // ceiling up to the roof): both pearl, standing in their walls. PART OF THE ROOF (v0.2.207): above the ceilings, they
  // fade with it for a camera above the house (seeThrough.ts); in the house's walls, seen from above at a slant they
  // hid most of the living room.
  const gableShape = (foot: number): THREE.Shape => shapeOf([[0, foot], ...ROOF_PROFILE.map(([x, y]) => [x - RAISED.x0, y] as [number, number]), [RAISED.x1 - RAISED.x0, foot]]);
  top.add('pearl_panel', plateGeo(gableShape(WALL_TOP), at(RAISED.x0, 9.9), { x: 1, z: 0 }, GABLE_T), undefined, 'keep');
  top.add('pearl_panel', plateGeo(gableShape(CEILING), at(RAISED.x0, VAULT.z0), { x: 1, z: 0 }, HEADER_T), undefined, 'keep');
  // (an orange line following the gable's edge, outside)
  for (let i = 0; i + 1 < ROOF_PROFILE.length; i++) {
    const a = ROOF_PROFILE[i], b = ROOF_PROFILE[i + 1];
    const g = new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.01, 0.035, 0.012);
    const w = at((a[0] + b[0]) / 2, 10.007);
    g.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.atan2(b[1] - a[1], b[0] - a[0])).setPosition(w.x, (a[1] + b[1]) / 2 - 0.14, w.z));
    top.add('neon_orange', g);
  }
  // (Concept B's harvest heart over the entry: half an orange, half a leaf, drawn in code)
  const heart = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.7), new THREE.MeshBasicMaterial({ map: heartPicture(), transparent: true, alphaTest: 0.05, toneMapped: false }));
  const heartAt = at(8.0, 10.012);
  heart.position.set(heartAt.x, 3.42, heartAt.z);
  heart.name = 'homestead heart';
  roof.add(heart);
  // (solar panels over the bedrooms, tilted to the sun's side, the south)
  const tilt = new THREE.Matrix4();
  for (const [x0, x1] of [[1.2, 4.6], [8.6, 14.6]] as const) {
    const n = Math.round((x1 - x0) / 1.1);
    for (let k = 0; k < n; k++) {
      const c = at(x0 + ((x1 - x0) * (k + 0.5)) / n, 2.3);
      tilt.makeRotationX(0.22).setPosition(c.x, ROOF_TOP + 0.2, c.z);
      top.box('screen', 1.0, 0.025, 1.6, 0, 0.015, 0, tilt);
      top.box('champagne_brushed', 1.05, 0.03, 1.65, 0, -0.012, 0, tilt);
      top.box('graphite_brushed', 0.06, 0.2, 0.06, 0, -0.12, 0.6, tilt);
    }
  }

  // ---- 3. INSIDE: the partitions, their lintels and frames; the bathroom's tiles; the orange coves ---------------------
  const PT = B.partition_thickness;
  const partitions = B.interior_partition_centerline_segments;
  // (an end on the house's outline is brought back to 1 cm inside the shell's inner face, `into` 0.19 of its 0.20: the
  //  blueprint's centre lines run on to its OUTER face, where each partition's end face lay on the outside of the shell,
  //  a 15 cm strip the height of the wall flickering between the two: v0.2.195)
  const W_ = B.outer_wall_thickness, BOX = { x1: Math.max(...OUT.map((p) => p[0])), z1: Math.max(...OUT.map((p) => p[1])) };
  const inShell = (p: XZ, into: number): XZ => [p[0] <= 1e-6 ? into : p[0] >= BOX.x1 - 1e-6 ? BOX.x1 - into : p[0], p[1] <= 1e-6 ? into : p[1] >= BOX.z1 - 1e-6 ? BOX.z1 - into : p[1]];
  for (const [a0, b0] of partitions) {
    const a = inShell(a0 as XZ, W_ - 0.01), b = inShell(b0 as XZ, W_ - 0.01);
    const alongX = Math.abs(a[1] - b[1]) < 1e-6;
    const h = PT / 2;
    const quad: XZ[] = alongX ? [[a[0], a[1] - h], [b[0], b[1] - h], [b[0], b[1] + h], [a[0], a[1] + h]] : [[a[0] - h, a[1]], [b[0] - h, b[1]], [b[0] + h, b[1]], [a[0] + h, a[1]]];
    house.add('pearl_panel', prismGeo(quad, 0, CEILING), undefined, 'keep');
    // (the orange cove both sides of it, under the ceiling: from the shell's inner face, not inside it)
    const ca = inShell(a0 as XZ, W_), cb = inShell(b0 as XZ, W_);
    for (const s of [-1, 1]) {
      const off = s * (h + 0.02);
      const pa = alongX ? at(ca[0], ca[1] + off) : at(ca[0] + off, ca[1]), pb = alongX ? at(cb[0], cb[1] + off) : at(cb[0] + off, cb[1]);
      house.along('neon_orange', pa, pb, 2.71, 2.735, 0.012);
    }
  }
  const sliders = B.doors.filter((d) => d.id !== 'D06');
  for (const d of sliders) {
    const alongX = Math.abs(d.start_xz[1] - d.end_xz[1]) < 1e-6;
    const lo = alongX ? Math.min(d.start_xz[0], d.end_xz[0]) : Math.min(d.start_xz[1], d.end_xz[1]);
    const w = d.clear_width_m, line = alongX ? d.start_xz[1] : d.start_xz[0];
    const mid = alongX ? at(lo + w / 2, line) : at(line, lo + w / 2);
    // (the lintel over it, the cove carried across it, its rounded champagne frame, a green status light each side)
    if (alongX) house.box('pearl_panel', w, CEILING - DOOR_HEAD, PT, mid.x, (DOOR_HEAD + CEILING) / 2, mid.z);
    else house.box('pearl_panel', PT, CEILING - DOOR_HEAD, w, mid.x, (DOOR_HEAD + CEILING) / 2, mid.z);
    for (const s of [-1, 1]) {
      const off = s * (PT / 2 + 0.02);
      const pa = alongX ? at(lo, line + off) : at(line + off, lo), pb = alongX ? at(lo + w, line + off) : at(line + off, lo + w);
      house.along('neon_orange', pa, pb, 2.71, 2.735, 0.012);
      // (on the bathroom's side of its door the wall is tiled, 1.2 cm proud: the light stands off the tiles, not in them)
      const tiles = d.id === 'D02' && s < 0 ? 0.018 : 0;
      const light = alongX ? at(lo + w + 0.17, line + s * (PT / 2 + 0.008 + tiles)) : at(line + s * (PT / 2 + 0.008 + tiles), lo + w + 0.17);
      house.box('neon_green', alongX ? 0.035 : 0.016, 0.12, alongX ? 0.016 : 0.035, light.x, 1.2, light.z, undefined, 0.006);
    }
    house.add('champagne_brushed', plateGeo(doorFrame(w, DOOR_HEAD), alongX ? at(lo, line) : at(line, lo), alongX ? { x: 1, z: 0 } : { x: 0, z: 1 }, PT + 0.04), undefined, 'keep');
  }
  // (the orange cove round the shell's inside, and a cyan line along the vault's foot)
  const lineIn = offsetPoly(IN.map((p) => p as XZ), -0.02);
  for (let i = 0; i < lineIn.length; i++) house.along('neon_orange', at(...lineIn[i]), at(...lineIn[(i + 1) % lineIn.length]), 2.71, 2.735, 0.012);
  // THE BATHROOM'S TILED WALLS (bathroom_wall: bath_tile), 6 mm off its walls: west, east, south (round its door) and
  // north (round the frosted window W10)
  {
    const bath = B.room_zones.find((z) => z.id === 'bath')!.bounds_xz;
    const xW = bath[0] + PT / 2 + 0.006, xE = bath[2] - PT / 2 - 0.006, zN = 0.2 + 0.006, zS = bath[3] - PT / 2 - 0.006, t = 0.012;
    const tileZ = (x: number, z0: number, z1: number, y0 = 0, y1 = CEILING): void => { const c = at(x, (z0 + z1) / 2); house.box('bath_tile', t, y1 - y0, z1 - z0, c.x, (y0 + y1) / 2, c.z); };
    const tileX = (z: number, x0: number, x1: number, y0 = 0, y1 = CEILING): void => { const c = at((x0 + x1) / 2, z); house.box('bath_tile', x1 - x0, y1 - y0, t, c.x, (y0 + y1) / 2, c.z); };
    tileZ(xW, zN, zS);
    tileZ(xE, zN, zS);
    const door = B.doors.find((d) => d.id === 'D02')!;
    const dx0 = Math.min(door.start_xz[0], door.end_xz[0]), dx1 = Math.max(door.start_xz[0], door.end_xz[0]);
    tileX(zS, xW, dx0); tileX(zS, dx1, xE); tileX(zS, dx0, dx1, DOOR_HEAD, CEILING);
    const w10 = openings.find((o) => o.frosted)!;
    tileX(zN, xW, w10.from - 0.1); tileX(zN, w10.to + 0.1, xE);
    tileX(zN, w10.from - 0.1, w10.to + 0.1, 0, w10.sill - 0.1); tileX(zN, w10.from - 0.1, w10.to + 0.1, w10.head + 0.1, CEILING);
  }

  // ---- 4. FLOORS AND CEILINGS ---------------------------------------------------------------------------------------
  const inner = IN.map((p) => p as XZ);
  const bathZone = B.room_zones.find((z) => z.id === 'bath')!.bounds_xz;
  for (const p of [clipBox(inner, -Infinity, bathZone[0], -Infinity, Infinity), clipBox(inner, bathZone[2], Infinity, -Infinity, Infinity), clipBox(inner, bathZone[0], bathZone[2], bathZone[3], Infinity)]) {
    if (p.length >= 3) house.add('stone_tile', flatGeo(p, 0, true), undefined, 'keep');
  }
  house.add('bath_tile', flatGeo(clipBox(inner, bathZone[0], bathZone[2], -Infinity, bathZone[3]), 0, true), undefined, 'keep');
  // (the entry's threshold, under the front door, champagne)
  { const c = at(8, 9.9); house.box('champagne_brushed', entry.clear_width_m, 0.012, 0.2, c.x, -0.004, c.z); }
  // (the living room's round rug, under the coffee table)
  {
    const g = new THREE.CircleGeometry(1.25, 56);
    g.rotateX(-Math.PI / 2);
    const c = at(5.85, 7.78);
    g.translate(c.x, 0.006, c.z);
    house.add('rug', g, undefined, 'box');
  }
  // THE CEILINGS (2.8 m) everywhere but under the vault, seen from below; THE VAULT along its profile; the header's foot
  // stands on the ceiling's edge, so the ceiling stops at its north face
  // (the pieces either side of the vault begin at the header's south face: begun at its north face, 15 cm of them lay
  //  in the header's own underside, both facing down, at each end of it)
  for (const p of [clipBox(inner, -Infinity, Infinity, -Infinity, VAULT.z0 - 0.07), clipBox(inner, -Infinity, VAULT.x0, VAULT.z0 + 0.07, Infinity), clipBox(inner, VAULT.x1, Infinity, VAULT.z0 + 0.07, Infinity)]) {
    if (p.length >= 3) house.add('ceiling', flatGeo(p, CEILING, false), undefined, 'keep');
  }
  // (the vault from the header's south face: from its north face, the first 7 cm lay in the header's own underside)
  house.add('ceiling', profileGeo(VAULT_PROFILE, VAULT.z0 + 0.07, VAULT.z1, false), undefined, 'keep');
  // (the vault's coves: orange along its long sides, cyan along its foot at the header)
  for (const x of [VAULT.x0 + 0.02, VAULT.x1 - 0.02]) { const c = at(x, (VAULT.z0 + VAULT.z1) / 2); house.box('neon_orange', 0.03, 0.02, VAULT.z1 - VAULT.z0 - 0.1, c.x, CEILING - 0.012, c.z); }
  // (a little thinner than the orange coves, so where they cross no two faces share a plane)
  { const c = at((VAULT.x0 + VAULT.x1) / 2, VAULT.z0 + 0.075); house.box('neon_cyan', VAULT.x1 - VAULT.x0, 0.016, 0.02, c.x, CEILING - 0.012, c.z); }
  // THE RING LIGHT (trim.ring_light_center_xz, ring_light_radii_m, emissive_colors): orange and cyan rings round a
  // diffuser in a wooden recess, at the vault's top
  {
    const trim = B.ceiling_and_roof.trim, c = at(trim.ring_light_center_xz[0], trim.ring_light_center_xz[1]);
    const vaultTop = Math.max(...VAULT_PROFILE.map((p) => p[1]));
    trim.ring_light_radii_m.forEach((r, k) => {
      const g = new THREE.TorusGeometry(r, 0.024, 6, 72);
      g.rotateX(Math.PI / 2);
      g.translate(c.x, vaultTop - 0.035, c.z);
      house.add(k === 0 ? 'neon_orange' : 'neon_cyan', g);
    });
    const recess = new THREE.RingGeometry(0.62, 0.97, 56);
    recess.rotateX(Math.PI / 2);
    recess.translate(c.x, vaultTop - 0.004, c.z);
    house.add('wood', recess);
    const disc = new THREE.CircleGeometry(0.6, 48);
    disc.rotateX(Math.PI / 2);
    disc.translate(c.x, vaultTop - 0.006, c.z);
    house.add('ceiling_diffuser', disc);
  }
  // (a glowing diffuser in each room's ceiling: centre x, z, size, in blueprint metres)
  for (const [x, z, w, d] of [[2.8, 2.0, 1.6, 1.0], [6.65, 2.4, 1.0, 0.7], [10.3, 2.2, 1.4, 0.9], [14.25, 2.3, 1.2, 0.8], [1.9, 7.7, 1.3, 0.9], [11.8, 6.8, 1.8, 0.45], [12.2, 8.8, 1.6, 0.45], [8.0, 4.7, 13.4, 0.22], [13.0, 9.3, 0.9, 0.5]] as const) {
    house.add('ceiling_diffuser', flatGeo(roundRect(x - w / 2, z - d / 2, x + w / 2, z + d / 2, Math.min(0.2, d / 2), 4) as XZ[], CEILING - 0.004, false), undefined, 'keep');
  }

  // ---- 5. OUTSIDE: the plinth, the porch, the plot ------------------------------------------------------------------
  // (the plinth's top 1.4 cm under the floor and 1 cm under the porch's: at -0.006 against the porch's -0.004 the two
  //  flickered where they meet)
  house.add('graphite_brushed', prismGeo(offsetPoly(outerRing, 0.12), -0.14, -0.014), undefined, 'keep');
  house.add('porch_paver', prismGeo(B.porch_polygon_xz.map((p) => p as XZ), -0.16, -0.004), undefined, 'keep');
  { const c = at(8, 11.55); house.box('neon_cyan', 3.6, 0.006, 0.04, c.x, -0.003, c.z); }
  buildPlot(house);

  // ---- 6. THE FURNITURE -------------------------------------------------------------------------------------------
  buildFurniture(house);

  // ---- 6b. THE CHAIRS: one model, an instance each (the three that pull out are moved as they are) -------------------
  const pulling = layout.objects.filter((o) => o.type === 'diningChair' || o.type === 'deskChair');
  const still = ['dining_chair_3', 'dining_chair_4'].map((id) => extentOf(id));
  const CHAIR_MODEL = 0.45;
  const chairParts: Record<'pearl_panel' | 'cream_weave' | 'champagne_brushed', THREE.BufferGeometry[]> = { pearl_panel: [], cream_weave: [], champagne_brushed: [] };
  {
    const s = CHAIR_MODEL;
    const add = (m: keyof typeof chairParts, g: THREE.BufferGeometry): void => { const n = g.index ? g.toNonIndexed() : g; boxUV(n); chairParts[m].push(n); };
    const rb = (w: number, h: number, d: number, x: number, y: number, z: number, r: number): THREE.BufferGeometry => { const g = new RoundedBoxGeometry(w, h, d, 1, r); g.translate(x, y, z); return g; };
    add('pearl_panel', rb(s, 0.04, s, 0, CHAIR_TOP - 0.06, 0, 0.015));
    add('cream_weave', rb(s - 0.03, 0.045, s - 0.04, 0, CHAIR_TOP - 0.0225, 0.01, 0.018));
    add('pearl_panel', rb(s, 0.44, 0.04, 0, CHAIR_TOP + 0.22, -s / 2 + 0.02, 0.015));
    add('cream_weave', rb(s - 0.07, 0.34, 0.03, 0, CHAIR_TOP + 0.23, -s / 2 + 0.05, 0.012));
    for (const [x, z] of [[-s / 2 + 0.05, -s / 2 + 0.05], [s / 2 - 0.05, -s / 2 + 0.05], [-s / 2 + 0.05, s / 2 - 0.05], [s / 2 - 0.05, s / 2 - 0.05]] as const) {
      const g = new THREE.CylinderGeometry(0.014, 0.012, CHAIR_TOP - 0.08, 8);
      g.translate(x, (CHAIR_TOP - 0.08) / 2, z);
      add('champagne_brushed', g);
    }
  }
  const count = pulling.length + still.length;
  const chairMeshes = (Object.keys(chairParts) as (keyof typeof chairParts)[]).map((m) => {
    const merged = mergeGeometries(chairParts[m], false)!;
    for (const g of chairParts[m]) g.dispose();
    const mesh = new THREE.InstancedMesh(merged, M.get(m), count);
    mesh.name = `homestead chairs ${m}`;
    mesh.receiveShadow = m === 'cream_weave';
    group.add(mesh);
    return mesh;
  });
  const chairMatrix = new THREE.Matrix4(), chairTurn = new THREE.Quaternion(), chairScale = new THREE.Vector3(), chairAt = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let chairsDrawn = -1;
  const drawChairs = (): void => {
    if (chairsDrawn === chairs.version) return;
    chairsDrawn = chairs.version;
    const put = (i: number, m: Vec2, facing: number, size: number): void => {
      const wide = size / CHAIR_MODEL;
      chairMatrix.compose(chairAt.set(m.x, 0, m.z), chairTurn.setFromAxisAngle(UP, facing), chairScale.set(wide, 1, wide));
      for (const mesh of chairMeshes) mesh.setMatrixAt(i, chairMatrix);
    };
    pulling.forEach((o, i) => { const c = chairs.get(o.id); put(i, c ? chairs.middle(c) : o.at, o.facing, Math.min(o.size.w, o.size.d)); });
    // (the two by the south glazing: where they stand, facing the table; nobody pulls them out)
    still.forEach((e, k) => put(pulling.length + k, at((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2), Math.PI, Math.min(e.x1 - e.x0, e.z1 - e.z0)));
    for (const mesh of chairMeshes) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
  };
  drawChairs();

  // ---- 6c. GDM'S OWN TOILET (the pop-up toilet's model, standing: its frame's middle under the sitter's hips) ---------
  const toilets: PopUpToilet[] = [];
  for (const o of layout.objects.filter((t) => t.type === 'toilet')) {
    const t = new PopUpToilet();
    t.show(o.at.x + Math.sin(o.facing) * 0.06, 0, o.at.z + Math.cos(o.facing) * 0.06, o.facing, SEAT_TOP);
    for (let k = 0; k < 4; k++) t.update(0.2);
    t.inUse = false;
    group.add(t.root);
    toilets.push(t);
  }

  // ---- 7. THE SLIDING DOORS ---------------------------------------------------------------------------------------
  interface Leaf { readonly obj: THREE.Object3D; readonly x: number; readonly z: number; readonly dx: number; readonly dz: number; readonly travel: number }
  interface Slider { readonly doorway: Doorway; readonly leaves: Leaf[]; open: number; lonely: number }
  const doors: Slider[] = [];
  const doorOf = new Map<string, Slider>();
  for (const dw of layout.doors.filter((d) => d.kind === 'sliding')) {
    const alongX = dw.along === 'x';
    const leaves: Leaf[] = [];
    if (dw.rooms.includes('outside')) {
      // THE ENTRY: two glass leaves in champagne frames, along the inside of the front wall, sliding apart
      const leafW = dw.width / 2, h = entry.clear_height_m - 0.01, inside = at(0, 9.8 - 0.06).z;
      for (const s of [-1, 1]) {
        const leaf = new THREE.Group();
        const frameParts: THREE.BufferGeometry[] = [];
        const piece = (w: number, hh: number, x: number, y: number): void => { const g = new THREE.BoxGeometry(w, hh, 0.04); g.translate(x, y, 0); boxUV(g); frameParts.push(g); };
        piece(0.05, h, -leafW / 2 + 0.025, h / 2); piece(0.05, h, leafW / 2 - 0.025, h / 2);
        piece(leafW, 0.06, 0, 0.03); piece(leafW, 0.06, 0, h - 0.03); piece(leafW, 0.03, 0, 1.05);
        const frame = new THREE.Mesh(mergeGeometries(frameParts, false)!, M.get('champagne_brushed'));
        const glass = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.06, h - 0.1, 0.012), M.get('glass'));
        glass.position.y = h / 2;
        glass.renderOrder = 10;
        // (a glowing orange edge where the two leaves meet)
        const edge = new THREE.Mesh(new THREE.BoxGeometry(0.02, h - 0.3, 0.05), M.get('neon_orange'));
        edge.position.set(-s * (leafW / 2 - 0.01), h / 2, 0);
        leaf.add(frame, glass, edge);
        const x = dw.at.x + s * (leafW / 2);
        leaf.position.set(x, 0, inside);
        group.add(leaf);
        leaves.push({ obj: leaf, x, z: inside, dx: s, dz: 0, travel: leafW - 0.04 });
      }
    } else {
      // AN INSIDE DOOR: a pearl panel in its wall, a cyan leading edge, sliding into the side with more wall
      const id = dw.id;
      const d = B.doors.find((q) => q.id === id)!;
      const line = alongX ? d.start_xz[1] : d.start_xz[0];
      const lo = alongX ? Math.min(d.start_xz[0], d.end_xz[0]) : Math.min(d.start_xz[1], d.end_xz[1]), hi = lo + d.clear_width_m;
      // (how much partition runs on from each side of the door, on its own line)
      const run = (end: number, before: boolean): number => {
        let best = 0;
        for (const [a, b] of partitions) {
          const segX = Math.abs(a[1] - b[1]) < 1e-6;
          if (segX !== alongX || Math.abs((segX ? a[1] : a[0]) - line) > 1e-6) continue;
          const s0 = Math.min(segX ? a[0] : a[1], segX ? b[0] : b[1]), s1 = Math.max(segX ? a[0] : a[1], segX ? b[0] : b[1]);
          if (before && Math.abs(s1 - end) < 1e-3) best = s1 - s0;
          if (!before && Math.abs(s0 - end) < 1e-3) best = s1 - s0;
        }
        return best;
      };
      const side = run(hi, false) >= run(lo, true) ? 1 : -1;
      const w = d.clear_width_m, h = DOOR_HEAD - 0.01;
      const panel = new THREE.Group();
      const slabG = new THREE.BoxGeometry(alongX ? w : 0.045, h, alongX ? 0.045 : w);
      boxUV(slabG);
      const slab = new THREE.Mesh(slabG, M.get('pearl_panel'));
      slab.position.y = h / 2;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 0.02 : 0.05, h - 0.25, alongX ? 0.05 : 0.02), M.get('neon_cyan'));
      edge.position.set(alongX ? -side * (w / 2 - 0.03) : 0, h / 2, alongX ? 0 : -side * (w / 2 - 0.03));
      panel.add(slab, edge);
      panel.position.set(dw.at.x, 0, dw.at.z);
      group.add(panel);
      leaves.push({ obj: panel, x: dw.at.x, z: dw.at.z, dx: alongX ? side : 0, dz: alongX ? 0 : side, travel: w - 0.06 });
    }
    const slider: Slider = { doorway: dw, leaves, open: 0, lonely: 99 };
    doors.push(slider);
    doorOf.set(dw.id, slider);
  }

  // ---- 7b. THE SHOWER'S DOOR (v0.2.202) ------------------------------------------------------------------------------
  // A curved glass door, 2 cm outside the glass, that SLIDES ALONG THE SHOWER'S OWN ROUNDED OUTLINE (showerGlass.ts): shut
  // it closes the 0.80 m way in, open it has slid round the east corner onto the shower's east side. Its glass is one
  // bent sheet, made again (its 36 columns of points moved) only while it moves; its handle's edge, a champagne bar with a
  // cyan light down it and a pull on the outside, rides its west end. It opens by itself (`update`) for anyone walking up
  // to it outside or walking toward it inside, or standing in the way in; standing still under the water, it shuts.
  const showerDoor = (() => {
    const ext = extentOf('shower'), { w, d } = frameOf(ext, 0), c = at((ext.x0 + ext.x1) / 2, (ext.z0 + ext.z1) / 2);
    const G = SHOWER_GLASS, { glass, door } = showerOutlines(w, d), span = doorSpan(glass, door);
    const COLUMNS = 36;
    // (a bent band of the door from y0 to y1: a column of two points every 1/COLUMNS of its length, moved as it slides)
    const band = (y0: number, y1: number, material: THREE.Material): { mesh: THREE.Mesh; y0: number; y1: number } => {
      const sheet = new THREE.BufferGeometry();
      sheet.setAttribute('position', new THREE.BufferAttribute(new Float32Array((COLUMNS + 1) * 2 * 3), 3));
      const index: number[] = [];
      for (let k = 0; k < COLUMNS; k++) { const a = k * 2, b2 = a + 2; index.push(a, a + 1, b2, a + 1, b2 + 1, b2); }
      sheet.setIndex(index);
      const mesh = new THREE.Mesh(sheet, material);
      mesh.frustumCulled = false;
      return { mesh, y0, y1 };
    };
    // (each seen from both sides: one bent sheet each)
    const twoSided = (name: MaterialName): THREE.Material => { const m = (M.get(name) as THREE.MeshStandardMaterial).clone(); m.side = THREE.DoubleSide; return m; };
    const pane = band(G.doorFrom, G.doorTo, twoSided('glass'));
    pane.mesh.name = 'homestead shower door';
    pane.mesh.renderOrder = 10;
    // (a slim champagne rail along its foot and its top, so it reads as a door over the glass behind it)
    const metal = twoSided('champagne_brushed');
    const bands = [pane, band(G.doorFrom, G.doorFrom + 0.025, metal), band(G.doorTo - 0.025, G.doorTo, metal)];
    const edge = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.024, G.doorTo - G.doorFrom, 0.03), M.get('champagne_brushed'));
    bar.position.y = (G.doorFrom + G.doorTo) / 2;
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.008, G.doorTo - G.doorFrom - 0.3, 0.034), M.get('neon_cyan'));
    light.position.y = (G.doorFrom + G.doorTo) / 2;
    // (the pull: on the outside, a hand's width in from the edge)
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.42, 0.022), M.get('champagne_brushed'));
    pull.position.set(0.07, 1.05, 0.05);
    edge.add(bar, light, pull);
    const root = new THREE.Group();
    root.position.set(c.x, 0, c.z);
    root.add(...bands.map((b) => b.mesh), edge);
    group.add(root);
    const pt = { x: 0, z: 0, tx: 1, tz: 0 };
    /** Lay the door where `open` (0 shut .. 1 open, eased) has slid it. */
    const lay = (open: number): void => {
      const from = -span.half + open * span.travel, len = 2 * span.half;
      for (const { mesh, y0, y1 } of bands) {
        const g = mesh.geometry, position = g.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k <= COLUMNS; k++) {
          // (the rails a hair outside the glass, so they never fight it for the same pixels)
          door.at(from + (k / COLUMNS) * len, pt);
          const out = mesh === pane.mesh ? 0 : 0.002;
          const x = pt.x - pt.tz * out, z = pt.z + pt.tx * out;
          position.setXYZ(k * 2, x, y0, z);
          position.setXYZ(k * 2 + 1, x, y1, z);
        }
        position.needsUpdate = true;
        g.computeVertexNormals();
        g.computeBoundingSphere();
      }
      // (its handle's edge at its west end, turned along the door there: its own x along the way the door slides)
      door.at(from, pt);
      edge.position.set(pt.x, 0, pt.z);
      edge.rotation.y = Math.atan2(-pt.tz, pt.tx);
    };
    lay(0);
    return { open: 0, lonely: 99, lay, hz: glass.hz, mid: c, chords: doorwayChords(w, d) };
  })();
  /** Where everyone was last frame (to tell who is walking: the shower's door opens for them). */
  const lastPlaces: Vec2[] = [];

  // ---- 8. MERGE, LIGHT, SKY --------------------------------------------------------------------------------------
  const receive = new Set<MaterialName>(['stone_tile', 'bath_tile', 'rug', 'porch_paver', 'grass', 'meadow', 'linen', 'orange_weave', 'cream_weave', 'green_weave', 'wood', 'counterTop', 'soil']);
  house.build(group, M, receive);
  top.build(roof, M, new Set());
  // SEE-THROUGH (v0.2.207, seeThrough.ts): THE ROOF wears its OWN copies of its materials (the walls share them, and only
  // the roof fades whole), always drawn see-through-capable at full strength, so fading it never makes the phone build a
  // new shader; and every material but the floors' is given the CONE (what stands between the camera and the one played
  // drawn at 22 %). The floors' materials are left plain: nothing under her feet is cut, and a shader that may leave
  // pixels out costs the iPhone's graphics chip its quickest way of drawing, which the biggest surfaces keep.
  const roofMaterials: THREE.Material[] = [];
  roof.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const own = (mesh.material as THREE.Material).clone();
    own.transparent = true;
    own.opacity = 1;
    own.depthWrite = true;
    mesh.material = own;
    mesh.renderOrder = 0;
    roofMaterials.push(own);
  });
  const see = makeSeeUniforms();
  const floors = new Set<THREE.Material>((['stone_tile', 'rug', 'grass', 'meadow', 'porch_paver'] as MaterialName[]).map((n) => M.get(n)));
  for (const m of M.all) if (!floors.has(m)) seeThroughMaterial(m, see);
  for (const m of roofMaterials) seeThroughMaterial(m, see);
  /** how much of the roof is drawn now (TOTL's `op`: 1 solid, SEE.keep faded) */
  let roofShown = 1;
  const seeMiddle = new THREE.Vector3(), seeCamera = new THREE.Vector3();
  const sky: ProceduralSky = createProceduralSky();
  group.add(sky.mesh);
  // (a warm fill everywhere, stronger at night; and ONE real light, warm, under the ring: the house's only lamp)
  const houseLight = new THREE.AmbientLight(0xfff1e0, 0.45);
  group.add(houseLight);
  const ringCentre = at(B.ceiling_and_roof.trim.ring_light_center_xz[0], B.ceiling_and_roof.trim.ring_light_center_xz[1]);
  const lamp = new THREE.PointLight(0xffd9a6, 3, 11, 2);
  lamp.position.set(ringCentre.x, 3.2, ringCentre.z);
  group.add(lamp);

  // ---- 9. WHAT STOPS A BODY AND THE CAMERA; THE WALK GRID ---------------------------------------------------------
  const blocks: Block[] = layoutBlocks(layout, (dw) => () => (doorOf.get(dw.id)?.open ?? 0) < DOOR_BLOCKS_UNDER, chairs);
  // (the shower's door, across its way in: solid only while it is more than half shut; the shower's own boxes, so whoever
  //  uses it is let through near its middle as before; a door, so the walk grid counts it open, as the house's doors)
  {
    const shut = (): boolean => showerDoor.open < DOOR_BLOCKS_UNDER;
    for (const [x0, z0, x1, z1] of showerDoor.chords) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      blocks.push(block(showerDoor.mid.x + (x0 + x1) / 2, showerDoor.mid.z + (z0 + z1) / 2, len, SHOWER_GLASS.collide, Math.atan2(-(z1 - z0) / len, (x1 - x0) / len), false, shut, 'shower'));
    }
  }
  const middle: Vec2 = at(8, 5);
  const walls = new HomeWalls(blocks, middle, layout.objects);
  const viewBlocks = blocks.filter((b) => b.view);
  const O = HOMESTEAD_ORIGIN;
  // (v0.3.122 the grid out over the yard too, to the raised beds: they and the fence are in it as props)
  const yard = layout.yard;
  const nav = new HomeNav(blocks, { x0: Math.min(O.x - 0.5, yard?.x0 ?? Infinity), z0: O.z - 0.5, x1: Math.max(O.x + layout.size.w + 0.5, yard?.x1 ?? -Infinity), z1: Math.max(O.z + layout.size.d + 0.5, yard?.z1 ?? -Infinity) }, BODY_RADIUS, layout.objects,
    { boxes: chairs.list.map((c) => c.navBlock), version: () => chairs.version });
  const starts: Record<ActorId, HomeStart> = {};
  for (const [who, p] of Object.entries(HOMESTEAD_ANCHORS.spawn)) starts[who] = { x: p.x, z: p.z, yaw: p.yaw };

  let overhead: OverheadMode = 'auto';
  const foot = OUT.map((p) => p as XZ);
  /** The clear height over a spot (world metres): inside the shell, the 2.8 m ceiling or the vault's along its profile;
   *  null outside. */
  const ceilingOver = (x: number, z: number): number | null => {
    // (in blueprint metres)
    const bx = x - O.x, bz = z - O.z;
    if (!insidePoly(IN, bx, bz)) return null;
    if (bx < VAULT.x0 || bx > VAULT.x1 || bz < VAULT.z0 || bz > VAULT.z1) return CEILING;
    for (let i = 0; i + 1 < VAULT_PROFILE.length; i++) {
      const a = VAULT_PROFILE[i], b = VAULT_PROFILE[i + 1];
      if (bx >= a[0] && bx <= b[0]) return a[1] + ((b[1] - a[1]) * (bx - a[0])) / (b[0] - a[0] || 1);
    }
    return CEILING;
  };

  return {
    group,
    layout,
    walls,
    nav,
    chairs,
    walkerWalls: () => { const w = new HomeWalls(blocks, middle, layout.objects); w.chairs = chairs; return w; },
    starts,
    anchors: HOMESTEAD_ANCHORS,
    roof,
    materials: M,
    keepClear(from, to) {
      // (a ray from where the camera looks from to the camera, against each wall's and shut door's box grown by
      //  CAMERA_OFF_WALL and tall without end (as the Fishers' home: homeScene.ts), each box in its own frame, as the
      //  shell's chamfers are turned; the nearest hit brings the camera in to it; a box the ray starts in is passed by)
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      let near = 1;
      for (const b of viewBlocks) {
        if (b.solid && !b.solid()) continue;
        const ox = from.x - b.cx, oz = from.z - b.cz;
        const lx = ox * b.cos - oz * b.sin, lz = ox * b.sin + oz * b.cos;
        const ux = dx * b.cos - dz * b.sin, uz = dx * b.sin + dz * b.cos;
        const hx = b.hx + CAMERA_OFF_WALL, hz = b.hz + CAMERA_OFF_WALL;
        if (Math.abs(lx) < hx && Math.abs(lz) < hz) continue;
        let t0 = 0, t1 = near;
        const slab = (o: number, u: number, h: number): boolean => {
          if (Math.abs(u) < 1e-9) return Math.abs(o) <= h;
          let a = (-h - o) / u, c = (h - o) / u;
          if (a > c) { const s = a; a = c; c = s; }
          t0 = Math.max(t0, a); t1 = Math.min(t1, c);
          return t0 <= t1;
        };
        if (slab(lx, ux, hx) && slab(lz, uz, hz) && t0 < near) near = t0;
      }
      if (near < 1) to.set(from.x + dx * near, from.y + dy * near, from.z + dz * near);
    },
    update(dt, people) {
      for (const door of doors) {
        const near = people.some((p) => Math.hypot(p.x - door.doorway.at.x, p.z - door.doorway.at.z) < DOOR_NEAR);
        door.lonely = near ? 0 : door.lonely + dt;
        const want = near || door.lonely < DOOR_SHUT_AFTER ? 1 : 0;
        if (door.open !== want) {
          door.open = want > door.open ? Math.min(1, door.open + dt / DOOR_SECONDS) : Math.max(0, door.open - dt / DOOR_SECONDS);
          // (eased: quick at first, settling into the wall)
          const e = 1 - Math.pow(1 - door.open, 2);
          for (const l of door.leaves) l.obj.position.set(l.x + l.dx * e * l.travel, 0, l.z + l.dz * e * l.travel);
        }
      }
      // THE SHOWER'S DOOR (v0.2.202): wanted open by anyone WALKING within reach of it (outside, up to SHOWER_DOOR.ahead
      // in front of its way in; inside, anywhere), or STANDING in the way in (SHOWER_DOOR.inside behind its line to
      // SHOWER_DOOR.outside in front); shut SHOWER_DOOR.after once nobody wants it. So it opens as she walks up, stays
      // open while she stands in the doorway, and shuts behind her while she stands still under the water (her middle is
      // 0.5 m behind its line there), opening again as she walks out.
      {
        const D = SHOWER_DOOR, front = showerDoor.hz;
        let want = false;
        for (let i = 0; i < people.length; i++) {
          const p = people[i], was = lastPlaces[i];
          const walking = !!was && dt > 0 && Math.hypot(p.x - was.x, p.z - was.z) / dt > D.walking;
          const lx = p.x - showerDoor.mid.x, lz = p.z - showerDoor.mid.z - front;
          if (Math.abs(lx) > D.across) continue;
          if ((lz > -D.inside && lz < D.outside) || (walking && lz < D.ahead && lz > -2 * front)) want = true;
        }
        lastPlaces.length = people.length;
        for (let i = 0; i < people.length; i++) lastPlaces[i] = { x: people[i].x, z: people[i].z };
        showerDoor.lonely = want ? 0 : showerDoor.lonely + dt;
        const target = want || showerDoor.lonely < D.after ? 1 : 0;
        if (showerDoor.open !== target) {
          showerDoor.open = target > showerDoor.open ? Math.min(1, showerDoor.open + dt / D.seconds) : Math.max(0, showerDoor.open - dt / D.seconds);
          showerDoor.lay(1 - Math.pow(1 - showerDoor.open, 2));
        }
      }
      for (const t of toilets) t.update(dt);
      drawChairs();
    },
    setEnvironment(env: Environment, seconds: number) {
      sky.update(env, seconds);
      houseLight.intensity = 0.45 + 0.7 * env.night;
      lamp.intensity = 3 + 9 * env.night;
    },
    doorStates() {
      const out: Record<string, number> = {};
      for (const d of doors) out[d.doorway.id] = +d.open.toFixed(2);
      out.shower = +showerDoor.open.toFixed(2);
      return out;
    },
    ceilingAt(x, z) { return ceilingOver(x, z); },
    view(camera, focus, look) {
      // AUTO: the roof goes while the top or drone camera is above it looking at someone inside, and comes back
      // otherwise; ROOF: always there; CUTAWAY: never
      camera.getWorldPosition(seeCamera);
      const above = seeCamera.y > ROOF_TOP + 0.1;
      const inside = insidePoly(foot, focus.x - O.x, focus.z - O.z);
      const fromAbove = look ? look.fromAbove : true;
      roof.visible = overhead === 'roof' || (overhead === 'auto' && !(fromAbove && above && inside));
      if (!look) return;
      // SEE-THROUGH (v0.2.207, seeThrough.ts): the cone from the camera to their middle (halfway from their feet to their
      // eyes); and the roof faded as TOTL's (`fadeRoofs`): while they are inside and the camera is above the ceilings
      // (the ceiling over the camera itself: under the living room's 3.6 m vault the camera may be at 3.2 m and still
      // in the room, the roof over it; outside the house, above the 2.8 m ceilings)
      seeMiddle.set((focus.x + look.eye.x) / 2, (look.feetY + look.eye.y) / 2, (focus.z + look.eye.z) / 2);
      placeSeeThrough(see, seeCamera, seeMiddle, look.feetY, look.on, look.dt);
      const overCamera = ceilingOver(seeCamera.x, seeCamera.z) ?? CEILING;
      const want = look.on && inside && seeCamera.y > overCamera - 0.05 ? SEE.keep : 1;
      roofShown += (want - roofShown) * Math.min(1, look.dt * SEE.speed);
      if (want === 1 && roofShown > 0.995) roofShown = 1;
      for (const m of roofMaterials) { m.opacity = roofShown; m.depthWrite = roofShown > 0.99; }
    },
    setOverhead(mode) { overhead = mode; },
  };

  // ==== THE PLOT ======================================================================================================

  /** The lawn, the meadow and hills round it, the path, the fence, the raised beds, the orange trees and the plants. */
  function buildPlot(b: Batch): void {
    const P = PLOT;
    const plot: XZ[] = [[P.x0, P.z0], [P.x1, P.z0], [P.x1, P.z1], [P.x0, P.z1]];
    b.add('grass', flatGeo(plot, -0.03, true), undefined, 'keep');
    // (the meadow and the low hills round it are gone: the 1 km² farm is all round the plot now, its own ground and
    //  hills beyond its fence: world/farm/farmScene.ts, TOTL card 02.02)
    // THE PATH from the porch to the south gate: paving stones, glowing bollards each side
    // (the first stone starts just past the porch's edge, 11.7: it overlapped the porch by 3 cm, 3 mm under its top)
    for (let z = 12.03, k = 0; z < P.z1 - 0.4; z += 0.68, k++) {
      const c = at((P.path[0] + P.path[1]) / 2 + (k % 2 ? 0.1 : -0.1), z);
      b.box('porch_paver', 0.8 + (k % 3) * 0.06, 0.03, 0.56, c.x, -0.022, c.z, undefined, 0.02);
    }
    for (let z = 13; z < P.z1 - 1; z += 3.5) {
      for (const x of [P.path[0] - 0.35, P.path[1] + 0.35]) {
        const c = at(x, z);
        b.cylinder('champagne_brushed', 0.05, 0.045, 0.55, c.x, 0.245, c.z);
        b.cylinder('neon_orange', 0.05, 0.05, 0.08, c.x, 0.56, c.z);
      }
    }
    // THE FENCE: graphite posts with orange lights, a champagne rail and a cyan line, all round; the gate shut
    const fence = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / 2.5);
      for (let k = 0; k <= n; k++) {
        const c = at(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n);
        b.box('graphite_brushed', 0.1, 1.0, 0.1, c.x, 0.48, c.z, undefined, 0.02);
        b.box('neon_orange', 0.11, 0.05, 0.11, c.x, 1.0, c.z);
      }
      for (const [y0, y1, m] of [[0.82, 0.88, 'champagne_brushed'], [0.4, 0.45, 'champagne_brushed'], [0.88, 0.9, 'neon_cyan']] as const) b.along(m, at(x0, z0), at(x1, z1), y0, y1, 0.05);
    };
    // (the south side either side of its open gate: the house's path out to the farm road)
    fence(P.x0, P.z0, P.x1, P.z0); fence(P.x1, P.z0, P.x1, P.z1); fence(P.x1, P.z1, P.gate[1], P.z1); fence(P.gate[0], P.z1, P.x0, P.z1); fence(P.x0, P.z1, P.x0, P.z0);
    for (const x of [P.gate[0], P.gate[1]]) { const c = at(x, P.z1); b.box('champagne_brushed', 0.18, 1.6, 0.18, c.x, 0.8, c.z, undefined, 0.04); b.box('neon_orange', 0.19, 0.07, 0.19, c.x, 1.62, c.z); }
    // THE RAISED BEDS: graphite frames with an orange line, soil, rows of lettuce
    const leafy = seeded(11);
    for (const [x0, z0, x1, z1] of P.beds) {
      const c = at((x0 + x1) / 2, (z0 + z1) / 2), w = x1 - x0, d = z1 - z0;
      b.box('graphite_brushed', w, 0.45, 0.06, c.x, 0.225, c.z - d / 2 + 0.03); b.box('graphite_brushed', w, 0.45, 0.06, c.x, 0.225, c.z + d / 2 - 0.03);
      b.box('graphite_brushed', 0.06, 0.45, d, c.x - w / 2 + 0.03, 0.225, c.z); b.box('graphite_brushed', 0.06, 0.45, d, c.x + w / 2 - 0.03, 0.225, c.z);
      for (const s of [-1, 1]) b.box('neon_orange', w - 0.1, 0.025, 0.008, c.x, 0.33, c.z + s * (d / 2 + 0.004));
      b.box('soil', w - 0.1, 0.04, d - 0.1, c.x, 0.37, c.z);
      for (let row = 0; row < 2; row++) {
        for (let k = 0; k < Math.round(w / 0.5); k++) {
          const g = new THREE.IcosahedronGeometry(0.15 + leafy() * 0.05, 0);
          g.scale(1, 0.6, 1);
          g.translate(c.x - w / 2 + 0.3 + k * 0.5 + (leafy() - 0.5) * 0.06, 0.46, c.z - d / 4 + row * (d / 2));
          b.add('leaf', g, undefined, 'box');
        }
      }
    }
    // THE ORANGE TREES: trunks, round canopies, oranges
    const fruit = seeded(23);
    for (const [x, z, h] of P.trees) {
      const c = at(x, z), trunk = h * 0.42, r = h * 0.3;
      b.cylinder('bark', 0.17, 0.11, trunk, c.x, trunk / 2, c.z, undefined, 8);
      const g = new THREE.IcosahedronGeometry(r, 1);
      g.scale(1, 0.85, 1);
      g.translate(c.x, trunk + r * 0.7, c.z);
      b.add('leaf', g, undefined, 'box');
      for (let k = 0; k < 10; k++) {
        const a = fruit() * Math.PI * 2, up = -0.25 + fruit() * 0.9, ring = Math.sqrt(1 - up * up);
        const o = new THREE.IcosahedronGeometry(0.09, 0);
        o.translate(c.x + Math.cos(a) * ring * r * 0.98, trunk + r * 0.7 + up * r * 0.85, c.z + Math.sin(a) * ring * r * 0.98);
        b.add('orange', o, undefined, 'box');
      }
    }
    // POTTED PLANTS in the house's corners (solid props in the layout)
    const plant = seeded(31);
    for (const [x, z] of PLANTS) {
      const c = at(x, z);
      b.cylinder('pearl_panel', 0.14, 0.17, 0.36, c.x, 0.18, c.z, undefined, 14);
      b.cylinder('champagne_brushed', 0.172, 0.172, 0.03, c.x, 0.35, c.z, undefined, 14);
      for (let k = 0; k < 3; k++) {
        const g = new THREE.IcosahedronGeometry(0.17 + plant() * 0.08, 0);
        g.scale(1, 1.3, 1);
        g.translate(c.x + (plant() - 0.5) * 0.12, 0.55 + k * 0.17, c.z + (plant() - 0.5) * 0.12);
        b.add('leaf', g, undefined, 'box');
      }
    }
  }

  // ==== THE FURNITURE (Concept B's look, at the blueprint's footprints, in the pack's materials for each part) =======

  function buildFurniture(b: Batch): void {
    // BEDS: an orange underglow under a pearl base; linen mattress and pillows; the orange blanket (the bed's duvet, from
    // DUVET_FROM_HEAD to its foot, draped over its sides and foot); a padded cream headboard in a champagne frame, an
    // orange line along its top; under the windows behind them, so no higher than their sills
    for (const id of ['bed_primary', 'bed_spare']) {
      const e = extentOf(id), { frame, w, d } = frameOf(e, 0);
      const double = id === 'bed_primary';
      b.box('neon_orange', w - 0.14, 0.05, d - 0.14, 0, 0.035, 0, frame);
      b.box('pearl_panel', w, 0.2, d, 0, 0.16, 0, frame, 0.06);
      b.box('champagne_brushed', w + 0.01, 0.025, d + 0.01, 0, 0.27, 0, frame, 0.01);
      b.box('linen', w - 0.08, MATTRESS_TOP - 0.27, d - 0.1, 0, (MATTRESS_TOP + 0.27) / 2, 0.02, frame, 0.05);
      const len = d - DUVET_FROM_HEAD + 0.02, mid = -d / 2 + DUVET_FROM_HEAD + len / 2;
      b.box('orange_weave', w + 0.02, 0.07, len, 0, DUVET_TOP - 0.035, mid, frame, 0.03);
      for (const s of [-1, 1]) b.box('orange_weave', 0.025, 0.24, len, s * (w / 2 + 0.012), DUVET_TOP - 0.14, mid, frame, 0.01);
      b.box('orange_weave', w + 0.04, 0.24, 0.025, 0, DUVET_TOP - 0.14, d / 2 + 0.012, frame, 0.01);
      for (const x of double ? [-w / 4, w / 4] : [0]) b.box('linen', double ? w / 2 - 0.16 : w - 0.3, 0.13, 0.36, x, PILLOW_TOP - 0.065, -d / 2 + 0.3, frame, 0.05);
      if (double) for (const x of [-w / 4 + 0.05, w / 4 - 0.05]) b.box(x < 0 ? 'orange_weave' : 'green_weave', 0.34, 0.24, 0.1, x, PILLOW_TOP + 0.04, -d / 2 + 0.52, frame, 0.04);
      b.box('champagne_brushed', w + 0.14, 0.6, 0.06, 0, 0.53, -d / 2 - 0.08, frame, 0.03);
      b.box('cream_weave', w + 0.04, 0.52, 0.1, 0, 0.53, -d / 2 - 0.03, frame, 0.04);
      b.box('neon_orange', w, 0.015, 0.02, 0, 0.815, -d / 2 - 0.05, frame);
    }
    // THE NIGHTSTAND: pearl on a champagne foot, a wooden top at NIGHTSTAND.top (where the belt is laid), a drawer line,
    // a globe lamp at its back corner (home life keeps the belt clear of it)
    {
      const { frame, w, d } = frameOf(extentOf('nightstand'), 0), top = NIGHTSTAND.top;
      b.box('champagne_brushed', w - 0.08, 0.05, d - 0.08, 0, 0.025, 0, frame, 0.015);
      b.box('pearl_panel', w, top - 0.08, d, 0, 0.05 + (top - 0.08) / 2, 0, frame, 0.04);
      b.box('wood', w + 0.02, 0.03, d + 0.02, 0, top - 0.015, 0, frame, 0.012);
      b.box('champagne_brushed', w * 0.7, 0.012, 0.01, 0, top - 0.17, d / 2 + 0.003, frame);
      b.cylinder('champagne_brushed', 0.06, 0.05, 0.03, -w / 4, top + 0.015, -d / 4, frame, 14);
      b.cylinder('champagne_brushed', 0.012, 0.012, 0.16, -w / 4, top + 0.1, -d / 4, frame, 8);
      const globe = new THREE.SphereGeometry(0.095, 16, 12);
      globe.translate(-w / 4, top + 0.27, -d / 4);
      b.add('ceiling_diffuser', globe, frame);
    }
    // WARDROBES AND STORAGE: a pearl case, two wooden doors, champagne handles, an orange line between the doors
    for (const [id, facing] of [['wardrobe_primary', 0], ['spare_storage', 0], ['office_storage', Math.PI / 2]] as const) {
      const f = REV_B.furniture.find((p) => p.id === id)!;
      const { frame, w, d } = frameOf(extentOf(id), facing), h = f.height_m;
      b.box('pearl_panel', w, h, d, 0, h / 2, 0, frame, 0.04);
      for (const s of [-1, 1]) {
        b.box('wood', w / 2 - 0.06, h - 0.22, 0.02, s * (w / 4), h / 2 + 0.02, d / 2 + 0.008, frame, 0.008);
        b.box('champagne_brushed', 0.02, 0.32, 0.025, s * 0.06, h * 0.52, d / 2 + 0.025, frame, 0.008);
      }
      b.box('neon_orange', 0.016, h - 0.5, 0.01, 0, h / 2, d / 2 + 0.02, frame);
    }
    // THE SHOWER (rounded, its corners 0.35 m round): a sanitary tray, glass round it but for its way in at its front
    // (v0.2.202: 0.80 m, out onto its front corners; showerGlass.ts), a slim post at each side of the way in, a champagne
    // rail and cyan rings at its top and foot (all the way round: the door hangs from the rail), GDM's head, where home
    // life's water falls from. Its DOOR is drawn and moved below (`showerDoor`).
    {
      const ext = extentOf('shower');
      const { frame, w, d } = frameOf(ext, 0);
      const G = SHOWER_GLASS, { glass } = showerOutlines(w, d), edge = wayInEdge(glass);
      b.box('sanitary', w, 0.06, d, 0, 0.03, 0, frame, 0.03);
      const p = (c: Chord): [Vec2, Vec2] => [{ x: c[0], z: c[1] }, { x: c[2], z: c[3] }];
      for (const c of glass.chords(0, glass.perimeter, G.drawStep)) {
        const [pa, pc] = p(c);
        b.along('champagne_brushed', pa, pc, 2.08, 2.11, 0.035, frame);
        b.along('neon_cyan', pa, pc, 2.11, 2.125, 0.02, frame);
        b.along('neon_cyan', pa, pc, 0.06, 0.08, 0.02, frame);
      }
      for (const c of glass.chords(edge, glass.perimeter - edge, G.drawStep)) {
        const [pa, pc] = p(c);
        b.along('glass', pa, pc, G.glassFrom, G.glassTo, G.thick, frame);
      }
      // (the posts the glass ends on at the way in)
      for (const s of [edge, -edge]) {
        const q = glass.at(s);
        b.box('champagne_brushed', 0.022, G.glassTo - G.glassFrom, 0.022, q.x, (G.glassFrom + G.glassTo) / 2, q.z, frame);
      }
      b.box('champagne_brushed', 0.03, 0.03, SHOWER_HEAD_OUT, 0, SHOWER_HEAD_Y + 0.03, -d / 2 + SHOWER_HEAD_OUT / 2, frame);
      b.cylinder('champagne_brushed', 0.1, 0.1, 0.03, 0, SHOWER_HEAD_Y, -d / 2 + SHOWER_HEAD_OUT, frame, 20);
      b.cylinder('neon_cyan', 0.085, 0.085, 0.004, 0, SHOWER_HEAD_Y - 0.016, -d / 2 + SHOWER_HEAD_OUT, frame, 20);
    }
    // THE VANITY (facing west): a sanitary cabinet with wooden drawers, its basin and GDM's tap and spout (home life fills
    // a glass under it), a rounded mirror on the wall behind in a glowing orange ring
    {
      const { frame, w, d } = frameOf(extentOf('vanity'), -Math.PI / 2);
      b.box('sanitary', w, 0.8, d, 0, 0.4, 0, frame, 0.04);
      b.box('wood', w - 0.08, 0.5, 0.02, 0, 0.42, d / 2 + 0.008, frame, 0.008);
      b.box('champagne_brushed', 0.3, 0.015, 0.02, 0, 0.6, d / 2 + 0.02, frame);
      b.box('sanitary', w + 0.02, 0.05, d + 0.02, 0, 0.835, 0, frame, 0.015);
      b.cylinder('sanitary', 0.17, 0.2, 0.06, 0, 0.885, 0.04, frame, 24);
      b.box('champagne_brushed', 0.03, 0.2, 0.03, 0, 0.96, -d / 2 + 0.08, frame);
      b.box('champagne_brushed', 0.025, 0.025, 0.17, 0, 1.045, -d / 2 + 0.165, frame);
      const back = -d / 2 - (8.1 - REV_B.partition_thickness / 2 - extentOf('vanity').x1) + 0.02;
      const mirror = new THREE.ShapeGeometry(shapeOf(roundRect(-0.32, 1.15, 0.32, 1.95, 0.3, 6)));
      mirror.translate(0, 0, back + 0.012);
      b.add('mirror', mirror, frame);
      b.add('neon_orange', new THREE.ShapeGeometry(shapeOf(roundRect(-0.36, 1.11, 0.36, 1.99, 0.34, 6), [roundRect(-0.32, 1.15, 0.32, 1.95, 0.3, 6)])).translate(0, 0, back + 0.006), frame);
    }
    // THE WASHER, DRYER AND SUPPLY LOCKER: pearl cases, graphite fronts, round dark doors (the washer and dryer) or a
    // wooden door (the locker), a small screen and a cyan line along each top
    ['utility_1', 'utility_2', 'utility_3'].forEach((id, k) => {
      const { frame, w, d } = frameOf(extentOf(id), 0);
      b.box('pearl_panel', w - 0.02, 0.98, d, 0, 0.49, 0, frame, 0.04);
      b.box('graphite_brushed', w - 0.1, 0.82, 0.02, 0, 0.47, d / 2 + 0.005, frame, 0.01);
      if (k < 2) {
        const door = new THREE.CylinderGeometry(0.19, 0.19, 0.03, 28);
        door.rotateX(Math.PI / 2);
        door.translate(0, 0.45, d / 2 + 0.02);
        b.add('screen', door, frame);
        const rim = new THREE.TorusGeometry(0.2, 0.018, 6, 28);
        rim.translate(0, 0.45, d / 2 + 0.032);
        b.add('champagne_brushed', rim, frame);
      } else b.box('wood', w - 0.16, 0.6, 0.02, 0, 0.43, d / 2 + 0.02, frame, 0.008);
      b.box('screen', 0.18, 0.07, 0.01, 0, 0.86, d / 2 + 0.018, frame);
      b.box('neon_cyan', w - 0.12, 0.012, 0.01, 0, 0.93, d / 2 + 0.018, frame);
    });
    // THE FARM TERMINAL: two pearl pedestals with wooden drawers and cyan pills, a wooden top at TABLE_TOP with a
    // champagne edge, the big screen of the farm and two small ones, on champagne stands
    {
      const { frame, w, d } = frameOf(extentOf('desk'), 0);
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - 0.23);
        b.box('pearl_panel', 0.44, TABLE_TOP - 0.06, d - 0.04, x, (TABLE_TOP - 0.06) / 2, 0, frame, 0.04);
        b.box('wood', 0.36, 0.2, 0.02, x, 0.5, d / 2 - 0.012, frame, 0.006);
        b.box('wood', 0.36, 0.2, 0.02, x, 0.25, d / 2 - 0.012, frame, 0.006);
        b.box('neon_cyan', 0.02, 0.5, 0.012, x + s * 0.2, 0.36, d / 2 - 0.01, frame);
      }
      b.box('wood', w, 0.04, d, 0, TABLE_TOP - 0.02, 0, frame, 0.015);
      b.box('champagne_brushed', w + 0.005, 0.02, d + 0.005, 0, TABLE_TOP - 0.05, 0, frame, 0.006);
      b.box('neon_cyan', w - 0.1, 0.008, 0.01, 0, TABLE_TOP - 0.065, d / 2 + 0.002, frame);
      const screen = (sw: number, sh: number, x: number, y: number, z: number, turn: number): void => {
        const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z).premultiply(frame);
        b.box('champagne_brushed', sw + 0.05, sh + 0.05, 0.03, 0, 0, -0.018, m, 0.015);
        const p = new THREE.PlaneGeometry(sw, sh);
        b.add('display', p, m, 'keep');
        b.cylinder('champagne_brushed', 0.018, 0.018, y - TABLE_TOP - sh / 2, 0, -(y - TABLE_TOP) / 2 - sh / 4, -0.05, m, 8);
      };
      screen(1.1, 0.62, 0, TABLE_TOP + 0.55, -d / 2 + 0.12, 0);
      screen(0.42, 0.27, -0.8, TABLE_TOP + 0.32, -d / 2 + 0.2, 0.35);
      screen(0.42, 0.27, 0.8, TABLE_TOP + 0.32, -d / 2 + 0.2, -0.35);
      b.box('graphite_brushed', 0.5, 0.015, 0.16, 0, TABLE_TOP + 0.008, 0.05, frame, 0.005);
    }
    // THE CURVED SECTIONAL along its measured curve (SECTIONAL): a champagne foot, a pearl base with a cyan line along
    // its front, five cream seat cushions to CUSHION_TOP (where a body sits, as GDM's armchairs), a cream back and
    // rounded arms, orange and green cushions against its back
    {
      const s = SECTIONAL;
      const sector = (r0: number, r1: number, a0: number, a1: number): XZ[] => {
        const pts: XZ[] = [], step = 3;
        const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / step));
        for (let k = 0; k <= n; k++) { const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180; pts.push([s.centre[0] + Math.sin(a) * r1, s.centre[1] + Math.cos(a) * r1]); }
        for (let k = n; k >= 0; k--) { const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180; pts.push([s.centre[0] + Math.sin(a) * r0, s.centre[1] + Math.cos(a) * r0]); }
        return pts;
      };
      const back = s.outer - 0.24;
      b.add('champagne_brushed', prismGeo(sector(s.inner + 0.06, s.outer - 0.06, s.armFrom + 1, s.armTo - 1), 0, 0.08), undefined, 'keep');
      b.add('pearl_panel', prismGeo(sector(s.inner, s.outer, s.armFrom, s.armTo), 0.08, 0.3), undefined, 'keep');
      b.add('neon_cyan', prismGeo(sector(s.inner - 0.006, s.inner + 0.01, s.armFrom + 2, s.armTo - 2), 0.12, 0.14), undefined, 'keep');
      const span = (s.to - s.from) / s.seats;
      for (let k = 0; k < s.seats; k++) b.add('cream_weave', prismGeo(sector(s.inner + 0.02, back, s.from + span * k + 0.5, s.from + span * (k + 1) - 0.5), 0.3, CUSHION_TOP), undefined, 'keep');
      b.add('cream_weave', prismGeo(sector(back, s.outer, s.armFrom, s.armTo), 0.3, 0.9), undefined, 'keep');
      b.add('cream_weave', prismGeo(sector(s.inner, back, s.armFrom, s.from), 0.3, 0.62), undefined, 'keep');
      b.add('cream_weave', prismGeo(sector(s.inner, back, s.to, s.armTo), 0.3, 0.62), undefined, 'keep');
      for (let k = 0; k < 7; k++) {
        const a = ((s.from + ((s.to - s.from) * (k + 0.5)) / 7) * Math.PI) / 180, r = back - 0.07;
        const c = at(s.centre[0] + Math.sin(a) * r, s.centre[1] + Math.cos(a) * r);
        const m = new THREE.Matrix4().makeRotationY(a + Math.PI).multiply(new THREE.Matrix4().makeRotationX(-0.25)).setPosition(c.x, 0.64, c.z);
        b.box(k % 2 ? 'green_weave' : 'orange_weave', 0.4, 0.36, 0.13, 0, 0, 0, m, 0.05);
      }
    }
    // THE COFFEE TABLE: a champagne foot, a pearl body ringed in cyan, a wooden top; a bowl of oranges on it
    {
      const e = extentOf('coffee'), r = 0.26;
      const rr = (grow: number): XZ[] => roundRect(e.x0 - grow, e.z0 - grow, e.x1 + grow, e.z1 + grow, r + grow, 6) as XZ[];
      b.add('champagne_brushed', prismGeo(rr(-0.12), 0, 0.06), undefined, 'keep');
      b.add('pearl_panel', prismGeo(rr(-0.06), 0.06, 0.38), undefined, 'keep');
      b.add('neon_cyan', prismGeo(rr(-0.055), 0.2, 0.225), undefined, 'keep');
      b.add('champagne_brushed', prismGeo(rr(0.004), 0.38, 0.4), undefined, 'keep');
      b.add('wood', prismGeo(rr(0), 0.4, 0.45), undefined, 'keep');
      const c = at((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2);
      b.cylinder('champagne_brushed', 0.1, 0.17, 0.06, c.x, 0.48, c.z, undefined, 20);
      const f = seeded(5);
      for (let k = 0; k < 6; k++) {
        const g = new THREE.IcosahedronGeometry(0.048, 1);
        const a = (k / 6) * Math.PI * 2, rad = k === 5 ? 0 : 0.075;
        g.translate(c.x + Math.cos(a) * rad + (f() - 0.5) * 0.01, k === 5 ? 0.585 : 0.53, c.z + Math.sin(a) * rad);
        b.add('orange', g, undefined, 'box');
      }
    }
    // THE MEDIA CONSOLE: pearl on a champagne foot, wooden fronts, an orange line; its screen standing over its back,
    // facing the sectional
    {
      const { frame, w, d } = frameOf(extentOf('media'), 0);
      b.box('champagne_brushed', w - 0.12, 0.05, d - 0.1, 0, 0.025, 0, frame, 0.015);
      b.box('pearl_panel', w, 0.5, d, 0, 0.3, 0, frame, 0.05);
      for (let k = 0; k < 3; k++) b.box('wood', w / 3 - 0.06, 0.36, 0.02, -w / 3 + (k * w) / 3, 0.3, d / 2 + 0.008, frame, 0.008);
      b.box('neon_orange', w - 0.12, 0.012, 0.012, 0, 0.53, d / 2 + 0.006, frame);
      const m = new THREE.Matrix4().makeTranslation(0, 1.32, -d / 2 + 0.12).premultiply(frame);
      b.box('champagne_brushed', 1.68, 0.98, 0.04, 0, 0, -0.022, m, 0.03);
      b.add('display', new THREE.PlaneGeometry(1.6, 0.9), m, 'keep');
      b.box('neon_orange', 1.6, 0.012, 0.012, 0, -0.5, 0, m);
      b.box('champagne_brushed', 0.08, 0.6, 0.04, 0, -0.75, -0.03, m, 0.015);
    }
    // THE KITCHEN RUNS: a recessed orange glow at their feet, pearl carcasses with wooden doors, a smooth stone top at
    // 0.9 m with an orange line under its lip; the cooktop (dark glass and glowing rings), the sink (a champagne basin and
    // GDM's tap and spout, where home life fills a glass), the FRIDGE (brushed champagne, a little screen) and the PANTRY
    const run = (id: string, facing: number, parts: readonly (readonly [string, number, number])[]): void => {
      const e = extentOf(id), { frame, w, d } = frameOf(e, facing);
      const top = 0.9;
      b.box('neon_orange', w - 0.08, 0.06, d - 0.1, 0, 0.03, -0.03, frame);
      b.box('pearl_panel', w, top - 0.1, d, 0, 0.06 + (top - 0.1) / 2 - 0.02, 0, frame, 0.03);
      b.box('counterTop', w + 0.03, 0.04, d + 0.03, 0, top - 0.02, 0.01, frame, 0.012);
      b.box('neon_orange', w - 0.04, 0.012, 0.01, 0, top - 0.055, d / 2 + 0.012, frame);
      // (along the run: parts in blueprint order, each from its own start to its end, its kind; the frame's x runs
      //  along world +x for a run facing south and along world +z for one facing west)
      for (const [kind, s0, s1] of parts) {
        const pw = s1 - s0;
        const x = facing === 0 ? s0 + pw / 2 - (e.x0 + e.x1) / 2 : s0 + pw / 2 - (e.z0 + e.z1) / 2;
        if (kind === 'fridge') {
          b.box('champagne_brushed', pw - 0.03, top - 0.16, 0.025, x, 0.08 + (top - 0.16) / 2, d / 2 + 0.01, frame, 0.008);
          b.box('screen', 0.2, 0.1, 0.01, x - pw / 4, 0.68, d / 2 + 0.025, frame);
          b.box('neon_cyan', 0.2, 0.01, 0.012, x - pw / 4, 0.62, d / 2 + 0.026, frame);
          b.box('graphite_brushed', 0.025, 0.5, 0.03, x + pw / 2 - 0.08, 0.48, d / 2 + 0.035, frame, 0.008);
        } else {
          for (const half of pw > 0.6 ? [-1, 1] : [0]) {
            const dw = pw > 0.6 ? pw / 2 - 0.04 : pw - 0.05;
            b.box('wood', dw, top - 0.2, 0.02, x + half * (pw / 4), 0.07 + (top - 0.2) / 2, d / 2 + 0.008, frame, 0.008);
          }
          b.box('champagne_brushed', Math.min(0.3, pw - 0.15), 0.015, 0.02, x, top - 0.12, d / 2 + 0.022, frame);
        }
        if (kind === 'stove') {
          b.box('screen', Math.min(0.62, pw - 0.1), 0.006, d - 0.15, x, top + 0.003, 0.01, frame);
          for (const [bx, bz] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.12], [0.14, 0.12]] as const) {
            const g = new THREE.TorusGeometry(0.07, 0.006, 4, 24);
            g.rotateX(Math.PI / 2);
            g.translate(x + bx, top + 0.008, bz);
            b.add('neon_orange', g, frame);
          }
        }
        if (kind === 'sink') {
          b.cylinder('champagne_brushed', 0.2, 0.2, 0.012, x, top + 0.001, 0.04, frame, 24);
          b.cylinder('graphite_brushed', 0.16, 0.16, 0.008, x, top + 0.006, 0.04, frame, 24);
          b.box('champagne_brushed', 0.03, 0.2, 0.03, x, 0.96 + (top - 0.86), -d / 2 + 0.08, frame);
          b.box('champagne_brushed', 0.025, 0.025, 0.17, x, 1.045, -d / 2 + 0.165, frame);
        }
      }
    };
    run('kitchen_n', 0, [['stove', 13.05, 13.85], ['sink', 13.85, 14.65], ['counter', 14.65, 15.65]]);
    run('kitchen_e', -Math.PI / 2, [['counter', 6.15, 6.45], ['fridge', 6.45, 7.25], ['pantry', 7.25, 8.0], ['counter', 8.0, 8.5]]);
    // THE ISLAND (rounded): an orange glow at its foot, a pearl body with a wooden panel on the hall side and cyan pills
    // at its ends, a smooth stone top overhanging the stools; a bowl of oranges on it
    {
      const e = extentOf('island'), r = 0.3;
      const rr = (gx: number, gz0: number, gz1: number): XZ[] => roundRect(e.x0 - gx, e.z0 - gz0, e.x1 + gx, e.z1 + gz1, r, 6) as XZ[];
      b.add('neon_orange', prismGeo(rr(-0.1, -0.1, -0.1), 0, 0.05), undefined, 'keep');
      b.add('pearl_panel', prismGeo(rr(-0.03, -0.03, -0.12), 0.05, 0.91), undefined, 'keep');
      const w = at((e.x0 + e.x1) / 2, e.z0 - 0.0);
      b.box('wood', e.x1 - e.x0 - 0.7, 0.6, 0.02, w.x, 0.47, w.z + 0.035, undefined, 0.008);
      for (const s of [-1, 1]) { const c = at(s < 0 ? e.x0 + 0.03 : e.x1 - 0.03, (e.z0 + e.z1) / 2 - 0.04); b.box('neon_cyan', 0.012, 0.5, 0.12, c.x - s * 0.002, 0.5, c.z, undefined, 0.005); }
      b.add('counterTop', prismGeo(rr(0, 0, 0.06), 0.91, 0.95), undefined, 'keep');
      const c = at(11.0, 6.7);
      b.cylinder('champagne_brushed', 0.1, 0.16, 0.06, c.x, 0.98, c.z, undefined, 20);
      for (let k = 0; k < 5; k++) { const g = new THREE.IcosahedronGeometry(0.046, 1); const a = (k / 5) * Math.PI * 2; g.translate(c.x + Math.cos(a) * 0.07, 1.04 + (k === 4 ? 0.04 : 0), c.z + Math.sin(a) * 0.07); b.add('orange', g, undefined, 'box'); }
    }
    // THE STOOLS: champagne bases and stems, a footrest ring, orange seats
    for (const id of ['stool_1', 'stool_2', 'stool_3']) {
      const e = extentOf(id), c = at((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2);
      b.cylinder('champagne_brushed', 0.18, 0.17, 0.02, c.x, 0.01, c.z, undefined, 20);
      b.cylinder('champagne_brushed', 0.025, 0.025, 0.62, c.x, 0.32, c.z, undefined, 10);
      const ring = new THREE.TorusGeometry(0.15, 0.012, 6, 24);
      ring.rotateX(Math.PI / 2);
      ring.translate(c.x, 0.26, c.z);
      b.add('champagne_brushed', ring);
      b.cylinder('orange_weave', 0.19, 0.2, 0.07, c.x, 0.665, c.z, undefined, 20);
      const backrest = at((e.x0 + e.x1) / 2, e.z1 - 0.02);
      b.box('orange_weave', 0.3, 0.18, 0.04, backrest.x, 0.8, backrest.z, undefined, 0.02);
    }
    // THE DINING TABLE: a rounded wooden top at TABLE_TOP (where home life sets a plate), a champagne edge, two
    // champagne pedestals; a little vase of flowers
    {
      const e = extentOf('dining'), r = 0.28;
      b.add('wood', prismGeo(roundRect(e.x0, e.z0, e.x1, e.z1, r, 6) as XZ[], TABLE_TOP - 0.04, TABLE_TOP), undefined, 'keep');
      b.add('champagne_brushed', prismGeo(roundRect(e.x0 + 0.01, e.z0 + 0.01, e.x1 - 0.01, e.z1 - 0.01, r - 0.01, 6) as XZ[], TABLE_TOP - 0.06, TABLE_TOP - 0.04), undefined, 'keep');
      for (const s of [-1, 1]) {
        const c = at((e.x0 + e.x1) / 2 + s * ((e.x1 - e.x0) / 2 - 0.45), (e.z0 + e.z1) / 2);
        b.cylinder('champagne_brushed', 0.24, 0.22, 0.03, c.x, 0.015, c.z, undefined, 24);
        b.cylinder('champagne_brushed', 0.05, 0.05, TABLE_TOP - 0.09, c.x, (TABLE_TOP - 0.09) / 2 + 0.03, c.z, undefined, 12);
      }
      const v = at((e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2);
      b.cylinder('sanitary', 0.04, 0.05, 0.16, v.x, TABLE_TOP + 0.08, v.z, undefined, 14);
      for (let k = 0; k < 4; k++) { const g = new THREE.IcosahedronGeometry(0.05, 0); g.translate(v.x + (k - 1.5) * 0.04, TABLE_TOP + 0.22 + (k % 2) * 0.04, v.z); b.add(k % 2 ? 'leaf' : 'orange', g, undefined, 'box'); }
    }
  }
}

/** Concept B's harvest heart, drawn in code: its left half an orange slice, its right a green leaf, edged in cyan. */
function heartPicture(): THREE.Texture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = s; canvas.height = s;
  const g = canvas.getContext('2d')!;
  const heart = (): void => {
    g.beginPath();
    g.moveTo(s / 2, s * 0.9);
    g.bezierCurveTo(s * 0.12, s * 0.62, s * 0.02, s * 0.36, s * 0.2, s * 0.18);
    g.bezierCurveTo(s * 0.34, s * 0.05, s * 0.48, s * 0.12, s / 2, s * 0.26);
    g.bezierCurveTo(s * 0.52, s * 0.12, s * 0.66, s * 0.05, s * 0.8, s * 0.18);
    g.bezierCurveTo(s * 0.98, s * 0.36, s * 0.88, s * 0.62, s / 2, s * 0.9);
    g.closePath();
  };
  g.save();
  heart();
  g.clip();
  g.fillStyle = '#ff8a1c'; g.fillRect(0, 0, s / 2, s);
  g.fillStyle = '#7cc443'; g.fillRect(s / 2, 0, s / 2, s);
  // (the orange's segments, the leaf's veins)
  g.strokeStyle = '#ffd08a'; g.lineWidth = 5;
  for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k / 4) * Math.PI; g.beginPath(); g.moveTo(s * 0.47, s * 0.5); g.lineTo(s * 0.47 + Math.cos(a) * s * 0.5, s * 0.5 + Math.sin(a) * s * 0.5); g.stroke(); }
  g.strokeStyle = '#d8f5a8'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(s * 0.53, s * 0.82); g.quadraticCurveTo(s * 0.62, s * 0.5, s * 0.78, s * 0.22); g.stroke();
  for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(s * (0.56 + k * 0.06), s * (0.66 - k * 0.14)); g.lineTo(s * (0.74 + k * 0.05), s * (0.62 - k * 0.14)); g.stroke(); }
  g.restore();
  g.lineWidth = 9; g.strokeStyle = '#3fe0ff';
  heart();
  g.stroke();
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
