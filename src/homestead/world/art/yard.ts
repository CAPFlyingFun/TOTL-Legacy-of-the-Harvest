// ============================================================================
// yard.ts -- THE HOMESTEAD'S 40 x 40 m PLOT, SOLARPUNK (v0.3.119, TOTL card C1.4 "Environment & Art", PREVIEW).
//
// Joshua's brief: "Solarpunk mixed with TOTL's existing HD Retro Sci-Fi style (the Rev B farmhouse: cream/pearl rounded
// walls, champagne/brushed metals, graphite, neon orange and cyan accent lines, glass)... abundant greenery integrated
// with clean technology -- solar canopies and pergolas, living planters, vertical gardens, rainwater channels and drip
// irrigation lines, soft glowing pathway edges, smart sensor posts, pollinator flower strips, wind/solar elements --
// bright, optimistic, tidy."
//
// WHAT STAYS EXACTLY AS IT WAS: the plot's size, its fence and open south gate, the path's line (PLOT.path) and the
// gate's (PLOT.gate), every orange tree's place (PLOT.trees), and the three beds' footprints (PLOT.beds) and soil height
// (SOIL_TOP, 0.39 m: the Farm agent grows the crops on it). Nothing here is solid: the collisions and the walk grid are
// homesteadLayout.ts's, untouched (the pergola's posts, the hedges and the rain garden are NOT in them yet: see the
// card's report).
//
// WHAT IS NEW (blueprint metres, `at` puts them in the world):
//   SMART PLANTERS   the beds' look: a pearl body on a graphite plinth over a glowing water band (the built-in
//                    reservoir: self-watering planters), a graphite cap with a lit cyan rim strip, two drip lines with
//                    cyan emitters on the flat soil, and a sensor post with a little screen at each one's east end. The
//                    decorative lettuce is gone (real crops come from the Farm agent).
//   LIT PATHS        the path from the porch to the gate as one tidy run of pavers between graphite kerbs with cyan
//                    light strips, orange light dots set in the ground beside it (the bollards' place); two walks off it
//                    to the beds and on to the pergola, edged the same.
//   THE PERGOLA      a solar-roofed pergola over a seating corner (south-east), a green wall on its east side, a little
//                    vertical-axis wind turbine beside it.
//   RAIN GARDEN      a rill from the house's south-west corner to a round rain garden of water, stones and reeds.
//   GREENERY         sculpted low hedges with pollinator flower strips in front along the south fence, flowers round
//                    the rain garden and the pergola; every orange tree in a pearl ring planter with a cyan ring light
//                    and a soft pool of light round it.
//   IRRIGATION       pop-up sprinkler heads in the lawn, four of them misting; smart sensor posts by the beds.
// COST: everything in the house's materials joins the house's own merged meshes (no new draw); the yard's own six
// materials (artMaterials.ts) are six more draws. Low-poly throughout (blossoms 8 triangles, posts 6-8 sides).
// ============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { MaterialName } from '../homestead/homesteadMaterials';
import { PLOT, at } from '../homestead/homesteadLayout';
import { FLOWER_COLOURS, type ArtName } from './artMaterials';

/** The beds' soil top (metres): the Farm agent's crops stand on it (v0.3.119: as before, 0.37 + 0.02). */
export const SOIL_TOP = 0.39;
/** The planters' rim top (metres): the old beds' frame height. */
export const PLANTER_TOP = 0.45;

/** Where a piece goes: the house's material (merged into the house's batch) or one of the yard's own (artMaterials.ts). */
export interface YardSink {
  add(name: MaterialName | ArtName, g: THREE.BufferGeometry, colour?: number): void;
}

/** A small steady random number from a seed (the same flowers every time). */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** THE YARD, drawn into `sink`. */
export function buildYard(sink: YardSink): void {
  const box = (m: MaterialName | ArtName, w: number, h: number, d: number, x: number, y: number, z: number, r = 0, turn = 0, colour?: number): void => {
    const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = rr > 0.004 ? new RoundedBoxGeometry(w, h, d, 1, rr) : new THREE.BoxGeometry(w, h, d);
    if (turn) g.rotateY(turn);
    g.translate(x, y, z);
    sink.add(m, g, colour);
  };
  const cyl = (m: MaterialName | ArtName, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 8): void => {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides);
    g.translate(x, y, z);
    sink.add(m, g);
  };
  /** a strip from a to b (world), t thick, from y0 to y1 */
  const along = (m: MaterialName | ArtName, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, t: number): void => {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const g = new THREE.BoxGeometry(len, y1 - y0, t);
    g.rotateY(Math.atan2(-dz, dx));
    g.translate((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2);
    sink.add(m, g);
  };
  const blob = (m: MaterialName | ArtName, r: number, x: number, y: number, z: number, sy = 1, detail = 0, colour?: number): void => {
    // (a blossom is an octahedron, 8 triangles: there are about a thousand of them; leaves and stones an icosahedron)
    const g = m === 'flower' ? new THREE.OctahedronGeometry(r * 1.15, 0) : new THREE.IcosahedronGeometry(r, detail);
    g.scale(1, sy, 1);
    g.translate(x, y, z);
    sink.add(m, g, colour);
  };
  const P = PLOT;

  // ---- LIT PATHS ------------------------------------------------------------------------------------------------------
  /**
   * A lit walk from blueprint a to b (straight, along x or z), w wide: pavers 0.9 m long with 5 cm joints between
   * graphite kerbs carrying cyan light strips, and orange light dots set in the lawn beside it every `dots` metres.
   */
  const walk = (ax: number, az: number, bx: number, bz: number, w: number, dots: number): void => {
    const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
    const n = Math.max(1, Math.round(len / 0.95)), step = len / n;
    for (let k = 0; k < n; k++) {
      const c = at(ax + ux * (k + 0.5) * step, az + uz * (k + 0.5) * step);
      const across = Math.abs(ux) > 0.5;
      box('porch_paver', across ? step - 0.05 : w - 0.04, 0.03, across ? w - 0.04 : step - 0.05, c.x, -0.022, c.z);
    }
    for (const s of [-1, 1]) {
      const a = at(ax + nx * s * (w / 2 + 0.05), az + nz * s * (w / 2 + 0.05)), b = at(bx + nx * s * (w / 2 + 0.05), bz + nz * s * (w / 2 + 0.05));
      along('graphite_brushed', a.x, a.z, b.x, b.z, -0.03, -0.004, 0.1);
      const la = at(ax + nx * s * (w / 2 + 0.035), az + nz * s * (w / 2 + 0.035)), lb = at(bx + nx * s * (w / 2 + 0.035), bz + nz * s * (w / 2 + 0.035));
      along('neon_cyan', la.x, la.z, lb.x, lb.z, -0.01, 0.0, 0.025);
      for (let t = dots / 2; t < len; t += dots) {
        const d = at(ax + ux * t + nx * s * (w / 2 + 0.32), az + uz * t + nz * s * (w / 2 + 0.32));
        cyl('champagne_brushed', 0.07, 0.07, 0.02, d.x, -0.02, d.z, 8);
        cyl('neon_orange', 0.045, 0.045, 0.02, d.x, -0.008, d.z, 8);
      }
    }
  };
  // the main path, porch to gate (its line as before: PLOT.path)
  walk((P.path[0] + P.path[1]) / 2, 11.75, (P.path[0] + P.path[1]) / 2, P.z1 - 0.1, P.path[1] - P.path[0], 1.6);
  // the walks to the beds (north of the first row, and between the two west beds) and on east to the pergola
  walk(0.5, 14.85, P.path[0] - 0.1, 14.85, 0.8, 2.0);
  walk(P.path[1] + 0.1, 14.85, 19.4, 14.85, 0.8, 2.0);
  walk(0.5, 17.6, P.path[0] - 0.1, 17.6, 0.8, 2.0);

  // ---- SMART PLANTERS (the beds' footprints and soil height, exactly) --------------------------------------------------
  for (const [x0, z0, x1, z1] of P.beds) {
    const c = at((x0 + x1) / 2, (z0 + z1) / 2), w = x1 - x0, d = z1 - z0, t = 0.08;
    // the graphite plinth, set back; over it the water band (the self-watering reservoir, seen through its glass)
    box('graphite_brushed', w - 0.08, 0.1, d - 0.08, c.x, 0.05, c.z, 0.03);
    box('water', w - 0.05, 0.1, d - 0.05, c.x, 0.15, c.z, 0.02);
    // the pearl body: four rounded walls round the soil
    box('pearl_panel', w, 0.23, t, c.x, 0.315, c.z - d / 2 + t / 2, 0.03);
    box('pearl_panel', w, 0.23, t, c.x, 0.315, c.z + d / 2 - t / 2, 0.03);
    box('pearl_panel', t, 0.23, d - 2 * t + 0.02, c.x - w / 2 + t / 2, 0.315, c.z, 0.03);
    box('pearl_panel', t, 0.23, d - 2 * t + 0.02, c.x + w / 2 - t / 2, 0.315, c.z, 0.03);
    // the soil, flat, its top at SOIL_TOP (the Farm agent's crops stand on it)
    box('soil', w - 2 * t, SOIL_TOP - 0.2, d - 2 * t, c.x, (SOIL_TOP + 0.2) / 2, c.z);
    // the graphite cap round the rim (its top the old frame's, PLANTER_TOP) and the lit cyan rim strip under it
    for (const s of [-1, 1]) {
      box('graphite_brushed', w + 0.01, 0.025, 0.1, c.x, PLANTER_TOP - 0.0125, c.z + s * (d / 2 - 0.045), 0.008);
      box('graphite_brushed', 0.1, 0.025, d - 0.18, c.x + s * (w / 2 - 0.045), PLANTER_TOP - 0.0125, c.z, 0.008);
      box('neon_cyan', w - 0.12, 0.014, 0.006, c.x, PLANTER_TOP - 0.04, c.z + s * (d / 2 + 0.003));
      box('neon_cyan', 0.006, 0.014, d - 0.12, c.x + s * (w / 2 + 0.003), PLANTER_TOP - 0.04, c.z);
      // (a fine orange line at the water band's top: the reservoir's level)
      box('neon_orange', w - 0.3, 0.008, 0.004, c.x, 0.205, c.z + s * (d / 2 - 0.022));
    }
    // DRIP IRRIGATION: two lines along it on the soil, cyan emitters every 30 cm, a manifold across its east end
    for (const s of [-1, 1]) {
      const z = c.z + s * d / 4;
      along('rubber', c.x - w / 2 + 0.14, z, c.x + w / 2 - 0.14, z, SOIL_TOP, SOIL_TOP + 0.022, 0.022);
      for (let x = c.x - w / 2 + 0.3; x < c.x + w / 2 - 0.2; x += 0.3) box('neon_cyan', 0.03, 0.012, 0.03, x, SOIL_TOP + 0.026, z);
    }
    along('rubber', c.x + w / 2 - 0.14, c.z - d / 4, c.x + w / 2 - 0.14, c.z + d / 4, SOIL_TOP, SOIL_TOP + 0.024, 0.026);
    // THE SENSOR POST on the east end's rim: a champagne stem, a tilted graphite head with its screen, a green status dot
    const px = c.x + w / 2 - 0.045, pz = c.z;
    cyl('champagne_brushed', 0.022, 0.018, 0.5, px, PLANTER_TOP + 0.25, pz, 8);
    const head = new RoundedBoxGeometry(0.05, 0.12, 0.2, 1, 0.015);
    head.rotateZ(-0.5);
    head.translate(px, PLANTER_TOP + 0.53, pz);
    sink.add('graphite_brushed', head);
    const screen = new THREE.BoxGeometry(0.006, 0.09, 0.16);
    screen.rotateZ(-0.5);
    screen.translate(px - 0.025, PLANTER_TOP + 0.52, pz);
    sink.add('screen', screen);
    box('neon_cyan', 0.008, 0.01, 0.14, px - 0.03, PLANTER_TOP + 0.475, pz);
    blob('neon_green', 0.014, px, PLANTER_TOP + 0.605, pz);
  }
  // smart sensor posts in the lawn round the beds: a slim pearl post, a cyan ring, a little solar cap
  for (const [x, z] of [[0.3, 16.1], [5.7, 19.1], [15.7, 16.1]] as const) {
    const c = at(x, z);
    cyl('pearl_panel', 0.04, 0.035, 0.7, c.x, 0.35, c.z, 8);
    cyl('neon_cyan', 0.042, 0.042, 0.03, c.x, 0.55, c.z, 8);
    box('solar', 0.16, 0.015, 0.12, c.x, 0.72, c.z, 0, 0);
  }

  // ---- THE ORANGE TREES: each in a pearl ring planter, a cyan ring light, a soft pool of light round it -------------
  const ring = new THREE.LatheGeometry([new THREE.Vector2(0.52, 0), new THREE.Vector2(0.74, 0), new THREE.Vector2(0.75, 0.13), new THREE.Vector2(0.71, 0.17), new THREE.Vector2(0.55, 0.17), new THREE.Vector2(0.52, 0.14)], 20);
  for (const [x, z] of P.trees) {
    const c = at(x, z);
    sink.add('pearl_panel', ring.clone().translate(c.x, -0.03, c.z));
    const light = new THREE.TorusGeometry(0.73, 0.012, 3, 24);
    light.rotateX(Math.PI / 2);
    light.translate(c.x, 0.135, c.z);
    sink.add('neon_cyan', light);
    const mulch = new THREE.CircleGeometry(0.53, 16);
    mulch.rotateX(-Math.PI / 2);
    mulch.translate(c.x, 0.1, c.z);
    sink.add('soil', mulch);
    const pool = new THREE.CircleGeometry(1.9, 20);
    pool.rotateX(-Math.PI / 2);
    pool.translate(c.x, -0.025, c.z);
    sink.add('pool', pool);
  }
  ring.dispose();

  // ---- POLLINATOR STRIPS AND SCULPTED HEDGES along the south fence, either side of the gate -----------------------
  const bloom = seeded(41);
  const flowers = (x0: number, z0: number, x1: number, z1: number, perSquareMetre: number): void => {
    const n = Math.round((x1 - x0) * (z1 - z0) * perSquareMetre);
    for (let k = 0; k < n; k++) {
      const c = at(x0 + bloom() * (x1 - x0), z0 + bloom() * (z1 - z0));
      const colour = FLOWER_COLOURS[Math.floor(bloom() * FLOWER_COLOURS.length)];
      blob('flower', 0.05 + bloom() * 0.035, c.x, 0.2 + bloom() * 0.2, c.z, 0.7, 0, colour);
    }
    // (their leafy bed under them: a low rounded mound)
    const m = at((x0 + x1) / 2, (z0 + z1) / 2);
    box('hedge', x1 - x0, 0.22, z1 - z0, m.x, 0.08, m.z, 0.1);
  };
  for (const [x0, x1] of [[P.x0 + 0.6, P.gate[0] - 0.7], [P.gate[1] + 0.7, P.x1 - 0.6]] as const) {
    // the hedge: rounded segments with small gaps, 0.6 m tall, against the fence
    for (let x = x0; x < x1 - 0.5; x += 2.2) {
      const len = Math.min(2.0, x1 - x), c = at(x + len / 2, P.z1 - 0.55);
      box('hedge', len, 0.6, 0.55, c.x, 0.27, c.z, 0.22);
    }
    flowers(x0, P.z1 - 1.5, x1, P.z1 - 0.85, 48);
  }

  // ---- THE RAIN GARDEN AND ITS RILL (south-west lawn) ----------------------------------------------------------------
  {
    const rc = at(-5, 14.2);
    // the basin: a low graphite rim ring, the water inside it, a cyan glow line round the water's edge
    const rim = new THREE.LatheGeometry([new THREE.Vector2(1.45, 0), new THREE.Vector2(1.7, 0), new THREE.Vector2(1.68, 0.1), new THREE.Vector2(1.5, 0.11)], 24);
    rim.scale(1.15, 1, 0.85);
    rim.translate(rc.x, -0.03, rc.z);
    sink.add('graphite_brushed', rim);
    const water = new THREE.CircleGeometry(1.48, 24);
    water.rotateX(-Math.PI / 2);
    water.scale(1.15, 1, 0.85);
    water.translate(rc.x, 0.05, rc.z);
    sink.add('water', water);
    const edge = new THREE.TorusGeometry(1.47, 0.012, 3, 32);
    edge.rotateX(Math.PI / 2);
    edge.scale(1.15, 1, 0.85);
    edge.translate(rc.x, 0.085, rc.z);
    sink.add('neon_cyan', edge);
    // stones and reeds in it, and a ring of flowers round its rim
    const rr = seeded(53);
    for (let k = 0; k < 7; k++) {
      const a = rr() * Math.PI * 2, d = 0.4 + rr() * 0.7;
      blob(k % 2 ? 'graphite_brushed' : 'porch_paver', 0.12 + rr() * 0.1, rc.x + Math.cos(a) * d * 1.15, 0.05, rc.z + Math.sin(a) * d * 0.85, 0.5);
    }
    for (let k = 0; k < 14; k++) {
      const a = rr() * Math.PI * 2, d = 0.6 + rr() * 0.6, h = 0.5 + rr() * 0.5;
      const reed = new THREE.ConeGeometry(0.025, h, 4);
      reed.translate(rc.x + Math.cos(a) * d * 1.15, 0.05 + h / 2, rc.z + Math.sin(a) * d * 0.85);
      sink.add('hedge', reed);
    }
    for (let k = 0; k < 40; k++) {
      const a = rr() * Math.PI * 2, d = 1.85 + rr() * 0.4;
      blob('flower', 0.05 + rr() * 0.025, rc.x + Math.cos(a) * d * 1.15, 0.12 + rr() * 0.18, rc.z + Math.sin(a) * d * 0.85, 0.7, 0, FLOWER_COLOURS[Math.floor(rr() * FLOWER_COLOURS.length)]);
    }
    // the rill: from the house's south-west corner, a narrow water channel between graphite edges with cyan lines
    const a = at(0.6, 12.6), b = at(-3.05, 13.55);
    along('graphite_brushed', a.x, a.z, b.x, b.z, -0.03, 0.02, 0.42);
    along('water', a.x, a.z, b.x, b.z, 0.02, 0.035, 0.26);
    const nx = -(b.z - a.z), nz = b.x - a.x, nl = Math.hypot(nx, nz);
    for (const s of [-1, 1]) along('neon_cyan', a.x + (nx / nl) * s * 0.2, a.z + (nz / nl) * s * 0.2, b.x + (nx / nl) * s * 0.2, b.z + (nz / nl) * s * 0.2, 0.02, 0.03, 0.02);
    // its source: a champagne rain-chain collector at the house's corner
    cyl('champagne_brushed', 0.13, 0.16, 0.22, a.x, 0.11, a.z, 12);
    cyl('neon_cyan', 0.162, 0.162, 0.02, a.x, 0.2, a.z, 12);
    // a curve of sculpted hedge behind it (west)
    // (its south-west side: clear of the orange tree to its west)
    for (let k = 0; k < 4; k++) {
      const ang = Math.PI * (0.45 + k * 0.17), c = at(-5 + Math.cos(ang) * 2.9, 14.2 + Math.sin(ang) * 2.4);
      box('hedge', 1.1, 0.55, 0.55, c.x, 0.25, c.z, 0.22, -ang + Math.PI / 2);
    }
  }

  // ---- THE SOLAR PERGOLA AND ITS SEATING CORNER (south-east lawn) -----------------------------------------------------
  {
    const c = at(20.6, 17.2), W = 4.0, D = 3.0, H = 2.45;
    // the deck
    box('porch_paver', W + 0.3, 0.035, D + 0.3, c.x, -0.018, c.z, 0.02);
    for (const s of [-1, 1]) box('neon_cyan', W + 0.3, 0.012, 0.02, c.x, -0.004, c.z + s * (D / 2 + 0.16));
    // four champagne posts, graphite beams with a cyan line under each, the solar roof as tilted louvres
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('champagne_brushed', 0.1, H, 0.1, c.x + sx * W / 2, H / 2, c.z + sz * D / 2, 0.02);
    for (const sz of [-1, 1]) {
      box('graphite_brushed', W + 0.3, 0.14, 0.12, c.x, H + 0.07, c.z + sz * D / 2, 0.03);
      box('neon_cyan', W + 0.1, 0.012, 0.02, c.x, H - 0.006, c.z + sz * D / 2 + sz * 0.05);
    }
    for (const sx of [-1, 1]) box('graphite_brushed', 0.1, 0.1, D + 0.3, c.x + sx * W / 2, H + 0.05, c.z, 0.02);
    for (let k = 0; k < 4; k++) {
      const panel = new THREE.BoxGeometry(0.95, 0.035, D + 0.2);
      panel.rotateZ(-0.22);
      panel.translate(c.x - W / 2 + 0.55 + k * 0.98, H + 0.2, c.z);
      sink.add('solar', panel);
    }
    // the bench along its north side (pearl, cream cushions, an orange underglow) and a round table
    box('neon_orange', 2.6, 0.02, 0.36, c.x - 0.3, 0.02, c.z - D / 2 + 0.45);
    box('pearl_panel', 2.8, 0.38, 0.5, c.x - 0.3, 0.21, c.z - D / 2 + 0.45, 0.08);
    box('cream_weave', 2.7, 0.07, 0.44, c.x - 0.3, 0.43, c.z - D / 2 + 0.45, 0.03);
    box('pearl_panel', 2.8, 0.45, 0.1, c.x - 0.3, 0.62, c.z - D / 2 + 0.2, 0.04);
    cyl('champagne_brushed', 0.06, 0.06, 0.66, c.x - 0.3, 0.33, c.z - 0.1, 10);
    cyl('pearl_panel', 0.45, 0.45, 0.05, c.x - 0.3, 0.69, c.z - 0.1, 20);
    cyl('neon_cyan', 0.455, 0.455, 0.012, c.x - 0.3, 0.665, c.z - 0.1, 20);
    // THE GREEN WALL on its east side: a graphite frame, a trough at its foot, clumps of planting with flowers
    const gx = c.x + W / 2 - 0.08;
    box('graphite_brushed', 0.08, 2.0, D - 0.3, gx, 1.15, c.z, 0.02);
    box('pearl_panel', 0.4, 0.4, D - 0.3, gx - 0.2, 0.2, c.z, 0.06);
    box('neon_cyan', 0.006, 0.014, D - 0.5, gx - 0.405, 0.34, c.z);
    const gw = seeded(67);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) {
      const z = c.z - (D - 0.6) / 2 + k * ((D - 0.6) / 6), y = 0.55 + r * 0.37;
      blob('hedge', 0.17 + gw() * 0.06, gx - 0.1, y, z + (gw() - 0.5) * 0.08, 1, 0);
      if (gw() < 0.45) blob('flower', 0.045, gx - 0.24, y + (gw() - 0.5) * 0.1, z + (gw() - 0.5) * 0.15, 0.8, 0, FLOWER_COLOURS[Math.floor(gw() * FLOWER_COLOURS.length)]);
    }
    // planters with flowers at its two open corners
    for (const sz of [-1, 1]) {
      const pc = { x: c.x - W / 2 - 0.45, z: c.z + sz * (D / 2 - 0.1) };
      cyl('pearl_panel', 0.24, 0.3, 0.42, pc.x, 0.21, pc.z, 14);
      cyl('neon_cyan', 0.305, 0.305, 0.015, pc.x, 0.36, pc.z, 14);
      for (let k = 0; k < 9; k++) blob(k < 4 ? 'hedge' : 'flower', k < 4 ? 0.16 : 0.05, pc.x + (gw() - 0.5) * 0.3, 0.5 + gw() * 0.2, pc.z + (gw() - 0.5) * 0.3, 0.9, 0, FLOWER_COLOURS[k % FLOWER_COLOURS.length]);
    }
    // THE WIND TURBINE beside it: a champagne mast, a vertical-axis rotor of three pearl blades between graphite discs
    const t = at(26.3, 20.8);
    cyl('graphite_brushed', 0.22, 0.22, 0.12, t.x, 0.06, t.z, 12);
    cyl('neon_cyan', 0.225, 0.225, 0.02, t.x, 0.11, t.z, 12);
    cyl('champagne_brushed', 0.05, 0.04, 2.0, t.x, 1.0, t.z, 8);
    for (const y of [2.0, 3.25]) cyl('graphite_brushed', 0.42, 0.42, 0.04, t.x, y, t.z, 16);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2, blade = new RoundedBoxGeometry(0.05, 1.25, 0.3, 1, 0.02);
      blade.rotateY(a + 0.5);
      blade.translate(t.x + Math.cos(a) * 0.36, 2.62, t.z + Math.sin(a) * 0.36);
      sink.add('pearl_panel', blade);
    }
    cyl('neon_orange', 0.06, 0.06, 0.06, t.x, 3.3, t.z, 8);
    // flowers round the deck's west and south edges
    flowers(17.9, 19.0, 23.2, 19.5, 26);
  }

  // ---- IRRIGATION IN THE LAWN: pop-up sprinkler heads, four of them misting ------------------------------------------
  const heads: readonly (readonly [number, number, boolean])[] = [[-6, -2, true], [-6, 6, false], [3, -9, false], [12, -9, true], [23, -6, false], [23, 3, true], [-8.5, 18.5, false], [13, 21.5, false], [18, 10, true]];
  for (const [x, z, misting] of heads) {
    const c = at(x, z);
    cyl('champagne_brushed', 0.06, 0.05, 0.07, c.x, 0.0, c.z, 10);
    // (the misting ones a little higher, on a pop-up riser)
    if (misting) cyl('champagne_brushed', 0.02, 0.02, 0.3, c.x, 0.15, c.z, 6);
    cyl('neon_cyan', 0.03, 0.03, 0.02, c.x, 0.045, c.z, 8);
    if (misting) {
      const spray = new THREE.CylinderGeometry(0.9, 0.03, 0.7, 14, 1, true);
      spray.translate(c.x, 0.3 + 0.35, c.z);
      sink.add('mist', spray);
      const dome = new THREE.SphereGeometry(0.9, 14, 3, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.scale(1, 0.25, 1);
      dome.translate(c.x, 1.0, c.z);
      sink.add('mist', dome);
    }
  }
}
