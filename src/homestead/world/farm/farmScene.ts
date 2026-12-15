// ============================================================================
// farmScene.ts -- THE STERLING HOMESTEAD'S 1 KM² FARM, DRAWN: round the Homestead Lab's house (homesteadScene.ts), from
// Layout A (farmLayout.ts) in the look of the approved Rev B concept art (docs/reference/homestead-revB/art/: cream and
// champagne curves, graphite, glass, orange and cyan neon, orange trees, raised lettuce, arched glass greenhouses, a
// workshop with a wrench on its face, silos and solar panels, stone paths and glowing bollards).
//
// Joshua, 2026-12-12 (TOTL card 02.02): "Fully explorable using our existing character and camera systems. Viewable from
// a high-altitude strategy camera... Team Orange: orange orchards and orange/cyan architectural accents. Team Lettuce:
// lettuce fields and green/cyan accents, with the entire layout rotated 180°... Keep mobile performance in mind,
// particularly vegetation instancing, terrain detail, shadows, LOD and character rendering."
//
// WHAT IS DRAWN, AND WHAT IT COSTS (for the phone):
//   GROUND     one mesh for the farm (a flat section is two triangles; a scenic or reservoir section a grid that follows
//              its hills) and one for the land beyond the fence out to 1.5 km; ONE shader colours it all from where each
//              pixel is: the section's zone (a 10 x 10 picture), the roads and paths (a 1024 picture, 1 m a texel), noise,
//              the orchard's mulch strips or the lettuce rows (drawn by the shader, smoothed to their average far off so
//              they never shimmer), flowers in the scenic land, the reservoir's shore, and the 100 m grid lines in the
//              strategy view. No ground pictures are downloaded.
//   ORCHARD    IN RINGS ROUND THE CAMERA (Joshua, 2026-12-12: "keep mobile performance in mind, especially when viewing the
//              full property from the strategy camera. Distant crops don't need detailed individual geometry"): the trees
//              within NEAR drawn in full (a rounder crown, a trunk); then a simple crown (20 triangles) to MID_RING; then
//              a plainer one (8 triangles) to FAR_RING, flattening into the ground over its last RING_FADE; past that NO
//              TREES AT ALL: the ground's shader draws their canopy on the orchard's lattice (a dark round crown where
//              each tree stands, from a small picture of which lattice places have one), and far off its average, the
//              more the flatter the view (the crowns' sides hide the ground between them). Only trees in or near the
//              camera's view are chosen, again as it moves or turns. Oranges are dots the crown's shader draws.
//   LETTUCE    the rows are the ground's; within LETTUCE_NEAR of the camera, a head in 3D at every place (instanced,
//              re-laid as the camera moves).
//   SCENERY    a few hundred trees in the scenic land and some 900 beyond the fence (two kinds), in full within
//              SCENERY_NEAR of the camera and a plain shape (8 or 5 triangles) further off, only those in or near the
//              camera's view; rocks.
//   BUILDINGS  the three greenhouses, the workshop, the tractor garage, two silos, a solar array, the main gate and its
//              sign, the north service gate, the boundary fence (instanced posts and lights): each material merged into
//              one mesh, in the Homestead's own materials (homesteadMaterials.ts: the same textures, nothing new loaded).
//   WATER      the reservoir: one ellipse.
//   LABELS     the sections' names (A1 .. J10, as each team's own map names them), shown only in the strategy view.
// No shadows from any of it (her shadow is drawn round her as before: main.ts).
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HomesteadMaterials, MaterialName } from '../homestead/homesteadMaterials';
import {
  FARM, GARAGE, GATE, GREENHOUSES, LETTUCE, ORCHARD, PATHS, RESERVOIR, ROADS, SERVICE_GATE, SILOS, SOLAR, TRUNK_RADIUS, WADE, WALKER_RADIUS, WATER, WORKSHOP,
  KEEP_OFF, clearForPlanting, farmBlocks, heightAt, isField, lettuceRows, nearestOrchardTree, orchardTrees, reservoirDepth, sectionBox, sectionLabel,
  zoneOf, type Faction, type FarmBlock, type Feature, type XZ,
} from './farmLayout';

/** The trees drawn in full within this distance of the camera's ground point (metres, GAME TUNING). */
const NEAR = 70;
/** The orchard's simple crown (20 triangles) within this distance of the camera; the plainer one (8) further off (metres, 3D). */
const MID_RING = 200;
/** No orchard tree in 3D past this distance of the camera: the ground draws their canopy (metres, 3D, GAME TUNING). */
const FAR_RING = 420;
/** Over this last stretch of FAR_RING the crowns flatten into the ground's canopy, so none pops out of sight (metres). */
const RING_FADE = 70;
/** The scenery's trees in full within this distance of the camera; a plain shape further off (metres, 3D). */
const SCENERY_NEAR = 350;
/** The camera must move this far (metres), or turn this much (radians), before the trees round it are chosen again. */
const RECHOOSE_RING = 12;
const RETURN_RING = 0.17;
/** Trees this far outside the camera's view are chosen too (radians), so a turn of the view shows no gap before the
 *  next choice; and every tree this near the camera (metres), whatever the way it looks. */
const VIEW_MARGIN = 0.3;
const ALWAYS_WITHIN = 14;
/** The lettuce heads drawn in 3D within this square round the camera's ground point (half its side, metres). */
const LETTUCE_NEAR = 16;
/** The camera's ground point must move this far before the near trees or heads are chosen again (metres). */
const RECHOOSE = 8;
/** The section labels and grid lines show from this height of the camera over the ground (metres). */
const OVERHEAD_FROM = 45;

/** THE TEAMS' ACCENTS (the concept art's neon): Team Orange's orange, Team Lettuce's green; both keep the cyan. */
export const TEAM_ACCENT: Readonly<Record<Faction, string>> = { orange: '#ff8a1e', lettuce: '#5cff4a' };

/** The farm, drawn. Add `group` to the scene; `update` once a frame. */
export interface FarmScene {
  readonly group: THREE.Group;
  readonly faction: Faction;
  /** The ground's height at a world point (metres): farmLayout.ts `heightAt`. */
  heightAt(x: number, z: number): number;
  /** Team Orange or Team Lettuce: the fields, the greenhouses' crops, the accents and the sign (the compass is main's). */
  setFaction(faction: Faction): void;
  /** (TOTL Homestead) the gate sign's words: the career's farm name */
  setName(name: string): void;
  /**
   * Once a frame: the trees and heads near the camera chosen again if it has moved far enough, and the labels and grid
   * shown when it is high. `overhead` forces the strategy view's labels and grid on.
   */
  update(camera: THREE.Camera, overhead: boolean, seconds: number): void;
  /**
   * A walker's step, already stopped by the house and the plot (homeBlocks.ts): kept out of the orchard's trunks, the
   * buildings, the deep water, and inside the boundary fence. `out` is changed in place.
   */
  constrain(fromX: number, fromZ: number, out: { x: number; z: number }): void;
  /**
   * THE CAMERA KEPT OUT OF THE ORANGE TREES' CROWNS (as cameraRig.ts `keepClear` asks: from the point it looks from to
   * the camera, `to` brought in to the first crown on the way). Following her down a row, the camera had stood inside
   * the tree behind her, and the view was leaves.
   */
  keepClear(from: THREE.Vector3, to: THREE.Vector3): void;
  /** What it draws, for the readout and the test report. */
  stats(): { trees: number; nearTrees: number; heads: number; draws: number; triangles: number };
  dispose(): void;
}

// ---- A FEW HELPERS -----------------------------------------------------------------------------------------------------

/** A small steady random number from a seed (the same farm every time). */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Texture places in METRES across each face (as the Homestead's pieces have them: its textures repeat by the metre). */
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

/** Every piece of one material merged into one mesh (one draw), as the Homestead's Batch does. */
/** The farm's own materials beside the Homestead's: the solar panels' (`solarMaterial`). */
type FarmMaterialName = MaterialName | 'solar';

class Batch {
  private readonly parts = new Map<FarmMaterialName, THREE.BufferGeometry[]>();
  add(material: FarmMaterialName, g: THREE.BufferGeometry, frame?: THREE.Matrix4): void {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    if (!n.attributes.normal) n.computeVertexNormals();
    boxUV(n);
    if (frame) n.applyMatrix4(frame);
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') n.deleteAttribute(name);
    n.clearGroups();
    const list = this.parts.get(material) ?? [];
    list.push(n);
    this.parts.set(material, list);
  }
  box(material: FarmMaterialName, w: number, h: number, d: number, x: number, y: number, z: number, frame?: THREE.Matrix4, r = 0): void {
    const rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = rr > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    this.add(material, g, frame);
  }
  cylinder(material: FarmMaterialName, r0: number, r1: number, h: number, x: number, y: number, z: number, sides = 16, frame?: THREE.Matrix4): void {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides);
    g.translate(x, y, z);
    this.add(material, g, frame);
  }
  /** A strip from a to b (world x, z), t thick, from y0 to y1. */
  along(material: FarmMaterialName, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, t: number): void {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const g = new THREE.BoxGeometry(len, y1 - y0, t);
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2));
    this.add(material, g);
  }
  build(group: THREE.Group, M: HomesteadMaterials, name: string, solar?: THREE.Material): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [m, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const material = m === 'solar' ? (solar ?? M.get('graphite_brushed')) : M.get(m);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `${name} ${m}`;
      mesh.matrixAutoUpdate = false;
      if (material.transparent) mesh.renderOrder = 10;
      group.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

// ---- THE GROUND --------------------------------------------------------------------------------------------------------

/** The Homestead's plot reaches this far each way from the house's middle (homesteadLayout.ts PLOT: 40 x 40 m). */
const PLOT_EDGE = 20;
/** The zones' numbers in the ground's zone picture (0: beyond the fence). */
const ZONE_INDEX: Readonly<Record<string, number>> = { O: 1, L: 2, W: 3, G: 4, H: 5, M: 6, E: 7 };

/** THE GROUND'S COLOURS (sRGB; GAME TUNING, the concept art's warm greens), in the order the shader reads them. */
const GROUND_COLOURS = [
  '#5f8f3c', '#7fa94c',   // 0-1  grass, dark and light
  '#5b8a3a', '#46703a',   // 2-3  beyond the fence: meadow and forest floor
  '#4f6a32',              // 4    the orchard's mulch under its rows
  '#6e4b31', '#4f3524',   // 5-6  the lettuce fields' soil, light and dark
  '#58b03a', '#8fd04f',   // 7-8  lettuce, its outer leaves and its heart
  '#86b356', '#b9ad6a',   // 9-10 the scenic meadow; the expansion land's fallow straw-coloured grass
  '#8a8478', '#6f6a60',   // 11-12 the road, its surface and its darker wheel lines
  '#cdbfa8', '#b8a990',   // 13-14 the paths' and yards' pavers, and their joints
  '#d8c79c',              // 15   the reservoir's sandy shore
];

/** The roads, paths and yards painted into one picture (red: a road; green: paved; blue: kept clear of planting). */
function waysPicture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, size, size);
  const px = (m: number): number => (m / FARM.size) * size;
  const at = (p: XZ): [number, number] => [px(p.x - FARM.x0), px(p.z - FARM.z0)];
  const stroke = (points: readonly XZ[], width: number, colour: string): void => {
    c.strokeStyle = colour; c.lineWidth = px(width); c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    points.forEach((p, i) => { const [x, y] = at(p); if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); });
    c.stroke();
  };
  // (each channel drawn on its own, lightening only: 'lighter' adds)
  c.globalCompositeOperation = 'lighter';
  for (const r of ROADS) stroke(r.points, KEEP_OFF.road * 2, '#0000ff');
  for (const p of PATHS) stroke(p.points, KEEP_OFF.path * 2, '#0000ff');
  for (const r of ROADS) stroke(r.points, r.width, '#ff0000');
  for (const p of PATHS) stroke(p.points, p.width, '#00ff00');
  // the yards: paved round the greenhouses, before the workshop and garage, round the silos and the gate
  const yard = (x: number, z: number, w: number, d: number): void => {
    c.fillStyle = '#00ff00';
    const [x0, y0] = at({ x: x - w / 2, z: z - d / 2 });
    c.fillRect(x0, y0, px(w), px(d));
  };
  for (const g of GREENHOUSES) yard(g.x, g.z, g.w + 5, g.d + 5);
  yard(WORKSHOP.x, WORKSHOP.z + 4, WORKSHOP.w + 10, WORKSHOP.d + 18);
  yard(GARAGE.x, GARAGE.z + 4, GARAGE.w + 10, GARAGE.d + 18);
  yard((WORKSHOP.x + GARAGE.x) / 2, WORKSHOP.z + WORKSHOP.d / 2 + 8, GARAGE.x - WORKSHOP.x + 34, 10);
  for (const s of SILOS) yard(s.x, s.z, s.r * 2 + 5, s.r * 2 + 5);
  yard(GATE.x, GATE.z - 6, 18, 14);
  yard(SERVICE_GATE.x, SERVICE_GATE.z + 5, 14, 10);
  c.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  return t;
}

/**
 * HOW FAR ALONG EACH SECTION'S LETTUCE IS (0 just planted .. 1 ready), the same every time: each field section planted
 * at its own time, so from the strategy view the fields are a patchwork, as real ones are (GAME TUNING; the farming to
 * come will set it).
 */
const GROWTH: readonly number[] = (() => {
  const r = seeded(77), out: number[] = [];
  for (let i = 0; i < FARM.columns * FARM.rows; i++) out.push(0.25 + 0.75 * r());
  return out;
})();
export const growthOf = (column: number, row: number): number => GROWTH[row * FARM.columns + column] ?? 1;

/** The sections' zones as a 10 x 10 picture (red: the zone's number; green: its lettuce's growth). */
function zonesPicture(): THREE.DataTexture {
  const data = new Uint8Array(FARM.columns * FARM.rows * 4);
  for (let r = 0; r < FARM.rows; r++) for (let c = 0; c < FARM.columns; c++) {
    const o = (r * FARM.columns + c) * 4;
    data[o] = ZONE_INDEX[zoneOf(c, r)] ?? 0; data[o + 1] = Math.round(growthOf(c, r) * 255); data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, FARM.columns, FARM.rows, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** The ground's material: its colour worked out per pixel from where it is (see the header). */
/** The orchard's lattice as a picture's size: one texel a place (a tree every ORCHARD.along along a row, rows ORCHARD.between apart). */
const LATTICE = Object.freeze({
  across: Math.floor((FARM.size - ORCHARD.xFrom) / ORCHARD.along) + 1,
  down: Math.floor((FARM.size - ORCHARD.zFrom) / ORCHARD.between) + 1,
});
/** Each orchard tree's size (0.85 .. 1.15), from where it stands: the same tree the same size every time. */
const scaleAt = (t: XZ): number => 0.85 + 0.3 * (((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1 + 1) % 1);
/**
 * WHICH OF THE ORCHARD'S LATTICE PLACES HAVE A TREE, as a small picture (167 x 143, a texel a place, about 50 KB): red 1
 * where one stands, green its size. The ground's shader reads it to draw the canopy of the trees past FAR_RING, exactly
 * where the 3D ones would be (orchardTrees: none on the roads, paths or the boundary's margin).
 */
function treesPicture(trees: readonly XZ[]): THREE.DataTexture {
  const data = new Uint8Array(LATTICE.across * LATTICE.down * 4);
  for (const t of trees) {
    const i = Math.round((t.x - FARM.x0 - ORCHARD.xFrom) / ORCHARD.along), j = Math.round((t.z - FARM.z0 - ORCHARD.zFrom) / ORCHARD.between);
    if (i < 0 || j < 0 || i >= LATTICE.across || j >= LATTICE.down) continue;
    const o = (j * LATTICE.across + i) * 4;
    data[o] = 255;
    data[o + 1] = Math.round(((scaleAt(t) - 0.85) / 0.3) * 255);
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, LATTICE.across, LATTICE.down, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function groundMaterial(ways: THREE.Texture, zones: THREE.Texture, trees: THREE.Texture): { material: THREE.MeshStandardMaterial; uniforms: Record<string, THREE.IUniform> } {
  const uniforms: Record<string, THREE.IUniform> = {
    farmWays: { value: ways },
    farmZones: { value: zones },
    farmTrees: { value: trees },
    farmOrigin: { value: new THREE.Vector2(FARM.x0, FARM.z0) },
    farmLettuce: { value: 0 },
    farmGrid: { value: 0 },
    farmWater: { value: new THREE.Vector4(RESERVOIR.x, RESERVOIR.z, RESERVOIR.rx, RESERVOIR.rz) },
    farmColours: { value: GROUND_COLOURS.map((h) => new THREE.Color(h)) },
    farmAccent: { value: new THREE.Color(TEAM_ACCENT.orange) },
  };
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFarmWorld;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvFarmWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vFarmWorld;
uniform sampler2D farmWays, farmZones, farmTrees;
uniform vec2 farmOrigin;
uniform float farmLettuce, farmGrid;
uniform vec4 farmWater;
uniform vec3 farmColours[${GROUND_COLOURS.length}];
uniform vec3 farmAccent;
float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x), u.y); }
// a stripe of width w (a share of its period) at t (periods), smoothed over a pixel; far off, its average (never shimmers)
float fStripe(float t, float w) { float fw = fwidth(t); float d = abs(fract(t) - 0.5) * 2.0;
  float s = 1.0 - smoothstep(w - fw, w + fw, d); return mix(s, w, smoothstep(0.25, 0.7, fw)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec2 fw = vFarmWorld.xz, fp = fw - farmOrigin;
    vec2 cell = floor(fp / 100.0);
    float zone = 0.0, growth = 1.0;
    if (cell.x >= 0.0 && cell.y >= 0.0 && cell.x < 10.0 && cell.y < 10.0) {
      vec4 z4 = texture2D(farmZones, (cell + 0.5) / 10.0);
      zone = floor(z4.r * 255.0 + 0.5); growth = z4.g;
    }
    float n1 = fNoise(fw * 0.045), n2 = fNoise(fw * 0.27 + 3.1), n3 = fNoise(fw * 2.1);
    float far = smoothstep(0.08, 0.5, fwidth(fw.x));
    vec3 grass = mix(farmColours[0], farmColours[1], n1) * (0.93 + 0.14 * mix(n2, 0.5, far));
    vec3 col = grass;
    vec4 ways = vec4(0.0);
    if (zone > 0.5) ways = texture2D(farmWays, fp / 1000.0);
    float free = 1.0 - ways.b;
    if (zone < 0.5) {
      // beyond the fence: meadow, darker toward the forest
      col = mix(farmColours[2], farmColours[3], smoothstep(0.4, 0.7, fNoise(fw * 0.012)) * 0.7) * (0.95 + 0.08 * n1 + 0.06 * n2);
    } else if (zone < 2.5) {
      if (farmLettuce > 0.5) {
        // TEAM LETTUCE: brown soil, a row every 0.9 m from 2 m into each section, heads every 0.42 m along it
        vec3 soil = mix(farmColours[5], farmColours[6], n2 * 0.6 + n3 * 0.4);
        float t = (mod(fp.y, 100.0) - 2.0) / ${LETTUCE.between.toFixed(3)};
        float inside = step(2.0 - 0.45, mod(fp.y, 100.0)) * step(mod(fp.y, 100.0), 98.0 + 0.45);
        // (the rows as wide as the section's lettuce has grown: young, mostly soil and a lighter green; ready, the rows
        //  closing up, darker)
        float row = fStripe(t + 0.5, mix(0.22, 0.72, growth)) * inside * free;
        float head = fStripe(fp.x / ${LETTUCE.along.toFixed(3)}, 0.8);
        vec3 leaf = mix(farmColours[7], farmColours[8], head * (1.0 - far)) * (0.9 + 0.2 * n3) * mix(1.12, 0.88, growth);
        col = mix(soil, leaf, row);
      } else {
        // TEAM ORANGE: mown grass, a mulch strip under every row of trees (rows 7 m apart, 5 m from the north fence),
        // THE TREES' CANOPY, DRAWN ON THE GROUND: past FAR_RING there are no trees in 3D, so the ground draws each one's
        // crown seen from above, a dark round patch on the lattice where the trees picture says one stands (and, nearer,
        // a shade under each 3D tree). Far off, where a crown is smaller than a pixel or two, its average instead: the
        // share of the field the crowns cover seen from here, more the flatter the view (their sides hide the ground
        // between them), so the orchard reads the same as the 3D trees did.
        vec2 lattice = vec2(${ORCHARD.along.toFixed(1)}, ${ORCHARD.between.toFixed(1)}), first = vec2(${ORCHARD.xFrom.toFixed(1)}, ${ORCHARD.zFrom.toFixed(1)});
        vec2 li = floor((fp - first) / lattice + 0.5);
        vec4 tree = texture2D(farmTrees, (li + 0.5) / vec2(${LATTICE.across.toFixed(1)}, ${LATTICE.down.toFixed(1)}));
        float r = 1.75 * (0.85 + 0.3 * tree.g);
        float fwm = max(fwidth(fp.x), fwidth(fp.y));
        float dd = length(fp - first - li * lattice), aa = fwidth(dd), rr = dd / r;
        float disc = tree.r * (1.0 - smoothstep(r - aa, r + aa, dd));
        vec3 toCam = cameraPosition - vFarmWorld;
        float camD = length(toCam), sinE = clamp(abs(toCam.y) / max(camD, 1e-3), 0.05, 1.0);
        float cotE = sqrt(1.0 - sinE * sinE) / sinE;
        float cover = 1.0 - exp(-1.3 * (9.6 + 9.1 * cotE) / ${(ORCHARD.along * ORCHARD.between).toFixed(1)});
        float pastRings = smoothstep(${(FAR_RING - RING_FADE).toFixed(1)}, ${FAR_RING.toFixed(1)}, camD);
        // (the mulch strips, seen near: from further off the crowns hide their rows' strips, and the strips only joined
        //  the crowns into stripes)
        float t = (fp.y - 5.0) / 7.0;
        float mulch = fStripe(t + 0.5, 0.34) * free * (1.0 - 0.85 * max(pastRings, smoothstep(0.3, 1.1, fwm)));
        col = mix(grass, farmColours[4] * (0.9 + 0.2 * n3), mulch);
        // (within the rings the 3D trees are there: only a soft shade under each; past them, the crowns themselves,
        //  lighter at their tops, then far off their average)
        float crisp = 1.0 - smoothstep(1.3, 3.2, fwm);
        col *= 1.0 - 0.3 * disc * crisp * (1.0 - pastRings) * (1.0 - rr * 0.5);
        vec3 leafTop = mix(vec3(0.05, 0.18, 0.04), vec3(0.85, 0.42, 0.05), 0.08) * (0.9 + 0.2 * n2);
        vec3 crownTop = mix(leafTop * (0.6 + 0.75 * (1.0 - min(rr * rr, 1.0))), leafTop, 1.0 - crisp);
        float canopy = mix(disc, cover * free * 0.95, 1.0 - crisp) * pastRings;
        col = mix(col, crownTop, canopy);
      }
    } else if (zone < 3.5) {
      // the scenic meadow, with flowers far apart (gone far off, where a flower is smaller than a pixel)
      col = mix(farmColours[9], farmColours[0], n1 * 0.6) * (0.92 + 0.16 * n2);
      vec2 fc = floor(fw * 2.0);
      float f = fHash(fc);
      if (f > 0.972) {
        float k = fHash(fc + 7.0);
        vec3 flower = k < 0.3 ? vec3(0.95, 0.42, 0.65) : k < 0.55 ? vec3(0.98, 0.85, 0.3) : k < 0.8 ? vec3(0.95, 0.95, 0.92) : vec3(0.55, 0.42, 0.85);
        float d = length(fract(fw * 2.0) - 0.5);
        col = mix(col, flower, (1.0 - smoothstep(0.18, 0.26, d)) * (1.0 - far));
      }
    } else if (zone < 4.5) {
      // the greenhouses' lawn: kept short and bright, mown in wide stripes
      col = mix(farmColours[1], farmColours[0], 0.2) * (0.95 + 0.07 * fStripe(fp.x / 6.0, 0.5));
    } else if (zone < 5.5) {
      col = mix(grass, farmColours[1], 0.25);       // the homestead's lawn
      // (and drifts of wild flowers here and there in it)
      vec2 fc = floor(fw * 1.5);
      if (fHash(fc) > 0.985 && fNoise(fw * 0.02) > 0.55) {
        float d = length(fract(fw * 1.5) - 0.5);
        col = mix(col, fHash(fc + 3.0) < 0.5 ? vec3(0.98, 0.82, 0.3) : vec3(0.96, 0.96, 0.92), (1.0 - smoothstep(0.16, 0.24, d)) * (1.0 - far));
      }
    } else if (zone < 6.5) {
      // the service zone: short, drier grass, browner where the machines go
      col = mix(farmColours[0], farmColours[10], 0.45 + 0.25 * n1) * (0.94 + 0.1 * n2);
    } else {
      // the expansion land: fallow, straw-coloured grass with greener patches
      col = mix(farmColours[10], farmColours[0], smoothstep(0.45, 0.8, n1) * 0.6) * (0.9 + 0.2 * mix(n3, 0.5, far));
    }
    // the reservoir's sandy shore, from a metre or two outside its water out to a few metres
    float ex = (fw.x - farmWater.x) / farmWater.z, ez = (fw.y - farmWater.y) / farmWater.w;
    float depth = 1.0 - sqrt(ex * ex + ez * ez);
    col = mix(col, farmColours[15] * (0.92 + 0.12 * n3), smoothstep(-0.11, -0.05, depth));
    // roads (with two darker wheel lines) and paved paths and yards (pavers with joints)
    vec3 road = farmColours[11] * (0.92 + 0.12 * n3);
    col = mix(col, road, smoothstep(0.35, 0.65, ways.r));
    vec2 pv = fw / vec2(0.8, 0.55);
    float joint = max(fStripe(pv.x + 0.5 + floor(pv.y) * 0.5, 0.08), fStripe(pv.y + 0.5, 0.1));
    vec3 paver = mix(farmColours[13], farmColours[14], joint * (1.0 - far)) * (0.95 + 0.08 * n2);
    col = mix(col, paver, smoothstep(0.35, 0.65, ways.g));
    // THE STRATEGY VIEW'S GRID: a line every 100 m, the boundary stronger, in the team's accent
    vec2 g = abs(fract(fp / 100.0 + 0.5) - 0.5) * 100.0;
    float gw = max(0.3, fwidth(fp.x) * 0.9);
    float line = 1.0 - smoothstep(gw, gw * 1.6, min(g.x, g.y));
    float inFarm = step(0.0, fp.x) * step(fp.x, 1000.0) * step(0.0, fp.y) * step(fp.y, 1000.0);
    col = mix(col, vec3(0.55, 0.95, 1.0), line * farmGrid * inFarm * 0.45);
    diffuseColor.rgb = col;
  }`);
  };
  material.customProgramCacheKey = () => 'farm-ground-v1';
  return { material, uniforms };
}

/** The farm's ground: each section flat (two triangles) or a grid over its hills and the reservoir's bowl. */
function groundGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let r = 0; r < FARM.rows; r++) for (let c = 0; c < FARM.columns; c++) {
    const b = sectionBox(c, r);
    // (a section with any height on it is a grid of 4 m squares; one flat all over is two triangles)
    let hilly = false;
    for (let z = b.z0; z <= b.z1 && !hilly; z += 5) for (let x = b.x0; x <= b.x1 && !hilly; x += 5) if (Math.abs(heightAt(x, z)) > 1e-3) hilly = true;
    // (the sections round the house: 5 m squares, the farm's ground dropped 6 cm under the Homestead's plot, so its own
    //  lawn, porch and paving show over it: they are laid a few millimetres under 0, homesteadScene.ts)
    const underPlot = b.x0 < PLOT_EDGE && b.x1 > -PLOT_EDGE && b.z0 < PLOT_EDGE && b.z1 > -PLOT_EDGE;
    const n = hilly ? 25 : underPlot ? 20 : 1;
    const g = new THREE.PlaneGeometry(FARM.cell, FARM.cell, n, n);
    g.rotateX(-Math.PI / 2);
    g.translate(b.x0 + FARM.cell / 2, 0, b.z0 + FARM.cell / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, Math.abs(x) <= PLOT_EDGE + 1e-3 && Math.abs(z) <= PLOT_EDGE + 1e-3 ? -0.06 : heightAt(x, z));
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  return merged;
}
/** The land beyond the fence, out to 1.5 km from the farm's middle: 40 m squares over its rising hills. */
function beyondGeometry(): THREE.BufferGeometry {
  const R = 1500, step = 40, n = (R * 2) / step;
  const g = new THREE.PlaneGeometry(R * 2, R * 2, n, n);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)) - (Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))) < 500 ? 0.6 : 0));
  // (its triangles inside the farm left out: the farm's own ground is there, 0.6 m over the dropped corners)
  const index = g.index!, keep: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t), b = index.getX(t + 1), cc = index.getX(t + 2);
    const inside = [a, b, cc].every((v) => Math.abs(p.getX(v)) <= 500 && Math.abs(p.getZ(v)) <= 500);
    if (!inside) keep.push(a, b, cc);
  }
  g.setIndex(keep);
  g.computeVertexNormals();
  return g;
}

// ---- THE TREES ---------------------------------------------------------------------------------------------------------

/**
 * The orange tree's crown material: leaf green with oranges drawn as dots (real fruit colour, whatever the team). Flat
 * shaded far off (`flat`), smooth near (round crowns). Toward FAR_RING each crown FLATTENS into the ground (its height,
 * then its width, by its distance from the camera, worked out per tree in its vertex shader), where the ground's own
 * drawn canopy takes over: no tree pops out of sight.
 */
function crownMaterial(flat: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x3f7f35, roughness: 0.82, flatShading: flat });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.crownFade = { value: new THREE.Vector2(FAR_RING - RING_FADE, FAR_RING) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCrown;\nuniform vec2 crownFade;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vCrown = position * 1.0 + instanceMatrix[3].xyz * 0.37;
{
  // (how far this tree is from the camera: 1 near, 0 at FAR_RING; its height goes first, then its width, so it
  //  settles onto the ground's canopy disc and is gone)
  vec3 treeAt = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float keep = 1.0 - smoothstep(crownFade.x, crownFade.y, distance(treeAt, cameraPosition));
  float wide = smoothstep(0.0, 0.35, keep);
  transformed = vec3(transformed.x * wide, transformed.y * keep, transformed.z * wide);
}
#else
vCrown = position;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCrown;\nfloat cHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }')
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 cell = floor(vCrown * 4.0);
    float h = cHash(cell);
    float d = length(fract(vCrown * 4.0) - 0.5);
    float far = smoothstep(0.1, 0.35, fwidth(vCrown.x * 4.0));
    float fruit = step(0.66, h) * (1.0 - smoothstep(0.2, 0.28, d));
    // (the leaves: a fine, soft dapple, gone to its average far off; the fruit on top)
    float leaf = mix(cHash(floor(vCrown * 9.0)), 0.5, far);
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + 0.18 * leaf), vec3(1.0, 0.52, 0.06), mix(fruit, 0.1, far));
  }`);
  };
  m.customProgramCacheKey = () => `farm-crown-v3-${flat ? 'flat' : 'smooth'}`;
  return m;
}

/**
 * A scenic tree in one geometry, coloured by its points (trunk brown, leaves green): a round one or a conifer; `plain`, its
 * shape far off (past SCENERY_NEAR): one octahedron for a round crown (8 triangles), a five-sided spire for a conifer (5),
 * no trunk (too thin to see there).
 */
function sceneryTree(kind: 'round' | 'conifer', plain = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
    const n = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex), cols = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < cols.length; i += 3) { cols[i] = c.r; cols[i + 1] = c.g; cols[i + 2] = c.b; }
    n.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (n.attributes.uv) n.deleteAttribute('uv');
    return n;
  };
  if (plain && kind === 'round') {
    const a = new THREE.OctahedronGeometry(2.6, 0); a.scale(1, 0.95, 1); a.translate(0.3, 4.5, 0.15); parts.push(paint(a, 0x4f8c3d));
  } else if (plain) {
    const c = new THREE.ConeGeometry(2.3, 6.6, 5, 1, true); c.translate(0, 4.4, 0); parts.push(paint(c, 0x2f6a3a));
  } else if (kind === 'round') {
    const trunk = new THREE.CylinderGeometry(0.16, 0.24, 3, 6); trunk.translate(0, 1.5, 0); parts.push(paint(trunk, 0x6b4a32));
    const a = new THREE.IcosahedronGeometry(2.4, 0); a.scale(1, 0.85, 1); a.translate(0, 4.2, 0); parts.push(paint(a, 0x4d8a3c));
    const b = new THREE.IcosahedronGeometry(1.7, 0); b.translate(0.9, 5.4, 0.4); parts.push(paint(b, 0x5a9a43));
  } else {
    const trunk = new THREE.CylinderGeometry(0.14, 0.2, 2.2, 6); trunk.translate(0, 1.1, 0); parts.push(paint(trunk, 0x5e4330));
    for (let k = 0; k < 3; k++) { const c = new THREE.ConeGeometry(2.4 - k * 0.6, 3.2, 7); c.translate(0, 2.6 + k * 1.8, 0); parts.push(paint(c, 0x2f6a3a)); }
  }
  const merged = mergeGeometries(parts, false)!;
  merged.computeVertexNormals();
  for (const g of parts) g.dispose();
  return merged;
}

// ---- THE BUILDINGS -----------------------------------------------------------------------------------------------------

/** A greenhouse (12 x 40 m, its length north-south): a low pearl wall, an arched glass roof on champagne ribs, glass ends. */
function greenhouse(b: Batch, g: Feature): void {
  const W = g.w, D = g.d, base = 0.9, rise = 4.4, half = W / 2;
  // the base wall all round, an accent line along it, a cyan line at its foot
  b.box('pearl_panel', W, base, 0.25, g.x, base / 2, g.z - D / 2, undefined, 0.08);
  b.box('pearl_panel', W, base, 0.25, g.x, base / 2, g.z + D / 2, undefined, 0.08);
  b.box('pearl_panel', 0.25, base, D, g.x - half, base / 2, g.z, undefined, 0.08);
  b.box('pearl_panel', 0.25, base, D, g.x + half, base / 2, g.z, undefined, 0.08);
  for (const s of [-1, 1]) {
    b.box('neon_orange', 0.02, 0.06, D - 0.4, g.x + s * (half + 0.13), base - 0.12, g.z);
    b.box('neon_cyan', 0.02, 0.04, D - 0.4, g.x + s * (half + 0.13), 0.1, g.z);
  }
  // the arched glass roof (a half ellipse along z) and its ribs every 4 m
  // (a cylinder's half on its +z side, turned so that half is its top and its length runs north-south)
  const roof = new THREE.CylinderGeometry(1, 1, D, 28, 1, true, -Math.PI / 2, Math.PI);
  roof.rotateX(-Math.PI / 2);
  roof.scale(half, rise, 1);
  roof.translate(g.x, base, g.z);
  b.add('glass', roof);
  for (let z = -D / 2; z <= D / 2 + 1e-6; z += 4) {
    const rib = new THREE.TorusGeometry(1, 0.06 / half, 5, 24, Math.PI);
    rib.scale(half, rise, half);
    rib.translate(g.x, base, g.z + z);
    b.add('champagne_brushed', rib);
  }
  // the ridge: a champagne spine and an accent line on it
  b.box('champagne_brushed', 0.3, 0.2, D + 0.3, g.x, base + rise + 0.05, g.z, undefined, 0.06);
  b.box('neon_orange', 0.05, 0.04, D, g.x, base + rise + 0.17, g.z);
  // the glass ends (half ellipses), a door frame in the south one
  for (const s of [-1, 1]) {
    const end = new THREE.CircleGeometry(1, 28, 0, Math.PI);
    end.scale(half, rise, 1);
    end.translate(g.x, base, g.z + s * D / 2);
    b.add('glass', end);
  }
  b.box('champagne_brushed', 2.6, 2.7, 0.3, g.x, base + 1.0, g.z + D / 2, undefined, 0.1);
  b.box('graphite_brushed', 2.2, 2.5, 0.32, g.x, base + 0.9, g.z + D / 2);
  b.box('neon_cyan', 2.0, 0.05, 0.34, g.x, base + 2.25, g.z + D / 2);
}
/** What grows inside a greenhouse: orange saplings (Team Orange) or lettuce trays on racks (Team Lettuce). */
function greenhouseCrops(b: Batch, g: Feature, faction: Faction): void {
  for (const sx of [-3, 0, 3]) {
    b.box('graphite_brushed', 1.6, 0.75, g.d - 6, g.x + sx, 0.38, g.z, undefined, 0.05);
    if (faction === 'orange') {
      for (let z = -g.d / 2 + 4; z <= g.d / 2 - 4; z += 2.2) {
        b.cylinder('bark', 0.05, 0.04, 0.8, g.x + sx, 1.15, g.z + z, 5);
        const crown = new THREE.IcosahedronGeometry(0.5, 0);
        crown.translate(g.x + sx, 1.75, g.z + z);
        b.add('leaf', crown);
        const fruit = new THREE.IcosahedronGeometry(0.09, 0);
        fruit.translate(g.x + sx + 0.3, 1.7, g.z + z + 0.25);
        b.add('orange', fruit);
      }
    } else {
      for (let z = -g.d / 2 + 4; z <= g.d / 2 - 4; z += 0.55) for (const dx of [-0.45, 0, 0.45]) {
        const head = new THREE.IcosahedronGeometry(0.17, 0);
        head.scale(1, 0.6, 1);
        head.translate(g.x + sx + dx, 0.86, g.z + z);
        b.add('leaf', head);
      }
    }
  }
}
/** The workshop or the tractor garage (24 x 36 m): a rounded pearl hall, champagne parapet, solar roof, big south doors. */
function hall(b: Batch, f: Feature, kind: 'workshop' | 'garage'): void {
  const H = kind === 'garage' ? 7.5 : 6.8;
  b.box('pearl_panel', f.w, H, f.d, f.x, H / 2, f.z, undefined, 1.4);
  b.box('champagne_brushed', f.w + 0.4, 0.6, f.d + 0.4, f.x, H - 0.2, f.z, undefined, 0.3);
  // the accent lines: orange under the parapet, cyan at the foot (all round)
  b.box('neon_orange', f.w + 0.42, 0.07, f.d + 0.42, f.x, H - 0.62, f.z);
  b.box('neon_cyan', f.w + 0.06, 0.05, f.d + 0.06, f.x, 0.14, f.z);
  // the solar roof: rows of dark panels, tilted to the sun (south)
  for (let z = -f.d / 2 + 3; z <= f.d / 2 - 3; z += 4.2) {
    const panel = new THREE.BoxGeometry(f.w - 4, 0.08, 3.2);
    panel.rotateX(-0.28);
    panel.translate(f.x, H + 0.55, f.z + z);
    b.add('solar', panel);
  }
  // the south front: doors, their frames, an emblem over them
  const front = f.z + f.d / 2;
  const doors = kind === 'garage' ? [-5.5, 5.5] : [0];
  const dw = kind === 'garage' ? 9 : 11, dh = kind === 'garage' ? 5.6 : 4.8;
  for (const dx of doors) {
    b.box('champagne_brushed', dw + 0.8, dh + 0.5, 0.4, f.x + dx, (dh + 0.5) / 2, front + 0.05, undefined, 0.15);
    b.box('graphite_brushed', dw, dh, 0.42, f.x + dx, dh / 2, front + 0.06);
    for (let y = 0.6; y < dh - 0.2; y += 0.6) b.box('rubber', dw - 0.1, 0.04, 0.44, f.x + dx, y, front + 0.07);
    b.box('neon_orange', dw + 0.6, 0.06, 0.44, f.x + dx, dh + 0.3, front + 0.08);
  }
  // the emblem: a champagne disc with a cyan ring, and on it a wrench (the workshop) or a tractor's wheel (the garage)
  const ey = dh + 1.6;
  const disc = new THREE.CylinderGeometry(1.0, 1.0, 0.2, 28);
  disc.rotateX(Math.PI / 2);
  disc.translate(f.x, ey, front + 0.12);
  b.add('champagne_brushed', disc);
  const ring = new THREE.TorusGeometry(1.0, 0.07, 6, 28);
  ring.translate(f.x, ey, front + 0.22);
  b.add('neon_cyan', ring);
  if (kind === 'workshop') {
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.BoxGeometry(1.5, 0.22, 0.08);
      bar.rotateZ(a);
      bar.translate(f.x, ey, front + 0.25);
      b.add('neon_orange', bar);
    }
  } else {
    const wheel = new THREE.TorusGeometry(0.45, 0.12, 6, 18);
    wheel.translate(f.x, ey, front + 0.25);
    b.add('neon_orange', wheel);
  }
  // windows along the sides: a glass band with champagne mullions
  for (const s of [-1, 1]) {
    b.box('glass', 0.06, 1.4, f.d - 8, f.x + s * (f.w / 2 + 0.01), 3.6, f.z);
    for (let z = -f.d / 2 + 4; z <= f.d / 2 - 4 + 1e-6; z += 3.5) b.box('champagne_brushed', 0.1, 1.5, 0.12, f.x + s * (f.w / 2 + 0.02), 3.6, f.z + z);
  }
}
/** A silo: a pearl drum with champagne bands, a domed champagne top and a cyan ring. */
function silo(b: Batch, s: { x: number; z: number; r: number; h: number }): void {
  b.cylinder('pearl_panel', s.r, s.r, s.h, s.x, s.h / 2, s.z, 24);
  for (const y of [1.2, s.h * 0.45, s.h - 1.2]) b.cylinder('champagne_brushed', s.r + 0.06, s.r + 0.06, 0.35, s.x, y, s.z, 24);
  const dome = new THREE.SphereGeometry(s.r * 1.02, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.55, 1);
  dome.translate(s.x, s.h, s.z);
  b.add('champagne_brushed', dome);
  b.cylinder('neon_cyan', s.r + 0.08, s.r + 0.08, 0.08, s.x, s.h - 0.1, s.z, 24);
  b.cylinder('neon_orange', s.r + 0.08, s.r + 0.08, 0.06, s.x, s.h * 0.45 + 0.25, s.z, 24);
}
/** The solar array: four rows of ten tilted panels on graphite frames. */
function solarArray(b: Batch): void {
  for (let r = 0; r < SOLAR.rows; r++) for (let k = 0; k < SOLAR.panels; k++) {
    const x = SOLAR.x + k * 2.0, z = SOLAR.z + r * 4.0;
    b.box('graphite_brushed', 0.08, 1.0, 0.08, x, 0.5, z);
    const panel = new THREE.BoxGeometry(1.9, 0.06, 2.4);
    panel.rotateX(-0.45);
    panel.translate(x, 1.15, z);
    b.add('solar', panel);
  }
}
/** The main gate: two curved pearl pylons with accent lines, an arched beam between them carrying the sign. */
function mainGate(b: Batch): void {
  const half = GATE.width / 2 + 1;
  for (const s of [-1, 1]) {
    b.box('pearl_panel', 1.6, 5.6, 1.6, GATE.x + s * half, 2.8, GATE.z, undefined, 0.6);
    b.box('neon_orange', 0.06, 4.6, 1.62, GATE.x + s * (half - 0.82), 2.6, GATE.z);
    b.box('neon_cyan', 1.62, 0.06, 1.62, GATE.x + s * half, 0.3, GATE.z);
    b.box('champagne_brushed', 1.9, 0.4, 1.9, GATE.x + s * half, 5.75, GATE.z, undefined, 0.15);
  }
  b.box('champagne_brushed', GATE.width + 3.6, 0.9, 0.7, GATE.x, 6.1, GATE.z, undefined, 0.3);
  b.box('neon_orange', GATE.width + 3.4, 0.06, 0.72, GATE.x, 5.62, GATE.z);
}
/** The north service gate: two graphite posts with lights, a champagne bar. */
function serviceGate(b: Batch): void {
  for (const s of [-1, 1]) {
    b.box('graphite_brushed', 0.5, 2.6, 0.5, SERVICE_GATE.x + s * (SERVICE_GATE.width / 2 + 0.4), 1.3, SERVICE_GATE.z, undefined, 0.1);
    b.box('neon_orange', 0.52, 0.12, 0.52, SERVICE_GATE.x + s * (SERVICE_GATE.width / 2 + 0.4), 2.55, SERVICE_GATE.z);
  }
  b.box('champagne_brushed', SERVICE_GATE.width + 1.3, 0.25, 0.3, SERVICE_GATE.x, 2.75, SERVICE_GATE.z, undefined, 0.08);
}
/** The boundary fence's rails (champagne, a cyan line), open at the two gates; its posts are instanced. */
function fenceRails(b: Batch): void {
  const E = -FARM.x0;
  const side = (ax: number, az: number, bx: number, bz: number, gap: number | null): void => {
    // (a side with a gate is two runs, either side of it)
    const runs: [number, number, number, number][] = gap === null ? [[ax, az, bx, bz]] : [[ax, az, gap - 5.2, bz], [gap + 5.2, az, bx, bz]];
    for (const [x0, z0, x1, z1] of runs) {
      b.along('champagne_brushed', x0, z0, x1, z1, 0.95, 1.02, 0.07);
      b.along('champagne_brushed', x0, z0, x1, z1, 0.45, 0.5, 0.07);
      b.along('neon_cyan', x0, z0, x1, z1, 1.02, 1.04, 0.05);
    }
  };
  side(-E, -E, E, -E, SERVICE_GATE.x);
  side(-E, E, E, E, GATE.x);
  side(-E, -E, -E, E, null);
  side(E, -E, E, E, null);
}
/**
 * v0.3.119 THE SOLARPUNK FIELD EDGES NEAR THE HOMESTEAD (TOTL card C1.4, a light pass, PREVIEW): along the fields' south
 * edge by the cross road north of the house, a low pearl kerb with a cyan line and a solar post every 20 m (a graphite
 * post, a tilted solar cap, a cyan light); in the two field sections nearest the house (either side of the north road,
 * the row north of it) a drip line along every row of trees with a cyan emitter at each tree, and a smart valve station
 * at each section's corner by the road; and cyan light strips along both edges of the house's path south to the farm
 * road. Merged into the farm's own batches (no new draw but the solar caps join the solar roofs' mesh).
 */
function smartFieldEdges(b: Batch): void {
  const E = -FARM.x0, ROAD_Z = FARM.z0 + 400, EDGE_Z = ROAD_Z - 4.6;
  // the kerbs (the north road at x 0 leaves a gap), their cyan lines and the solar posts
  for (const [x0, x1] of [[-E + 4, -6], [6, E - 4]] as const) {
    b.along('pearl_panel', x0, EDGE_Z, x1, EDGE_Z, 0, 0.18, 0.3);
    b.along('neon_cyan', x0, EDGE_Z + 0.152, x1, EDGE_Z + 0.152, 0.13, 0.16, 0.02);
    for (let x = x0 + 10; x < x1; x += 20) {
      b.box('graphite_brushed', 0.1, 1.15, 0.1, x, 0.575, EDGE_Z - 0.4, undefined, 0.02);
      b.box('neon_cyan', 0.12, 0.05, 0.12, x, 0.9, EDGE_Z - 0.4);
      const cap = new THREE.BoxGeometry(0.42, 0.03, 0.3);
      cap.rotateX(-0.4);
      cap.translate(x, 1.2, EDGE_Z - 0.4);
      b.add('solar', cap);
    }
  }
  // the drip lines in the two nearest field sections (columns 4 and 6, the row north of the road), along each tree row
  for (const column of [4, 6]) {
    const box = sectionBox(column, 3);
    if (!isField(zoneOf(column, 3))) continue;
    for (let z = FARM.z0 + ORCHARD.zFrom; z < box.z1; z += ORCHARD.between) {
      if (z < box.z0) continue;
      // (the row's trees, as orchardTrees lays them: only where planting is clear)
      const xs: number[] = [];
      for (let x = FARM.x0 + ORCHARD.xFrom; x < box.x1; x += ORCHARD.along) if (x >= box.x0 && clearForPlanting(x, z, 1)) xs.push(x);
      if (xs.length < 2) continue;
      const lz = z + 0.6;
      b.along('rubber', xs[0] - 1.5, lz, xs[xs.length - 1] + 1.5, lz, 0.0, 0.035, 0.035);
      for (const x of xs) b.box('neon_cyan', 0.07, 0.03, 0.07, x, 0.045, lz);
    }
    // the valve station at the section's south corner nearest the north road
    const vx = column === 4 ? box.x1 - 9 : box.x0 + 9, vz = EDGE_Z - 2.2;
    b.box('pearl_panel', 1.3, 1.0, 0.8, vx, 0.5, vz, undefined, 0.15);
    b.box('screen', 0.7, 0.35, 0.02, vx, 0.68, vz + 0.41);
    b.box('neon_cyan', 0.7, 0.03, 0.03, vx, 0.45, vz + 0.41);
    b.box('neon_orange', 1.32, 0.04, 0.82, vx, 0.95, vz);
    b.along('rubber', vx, vz - 0.4, vx, box.z1 - 13, 0.0, 0.06, 0.06);
  }
  // cyan light strips along the house's path south to the farm road (outside the plot's fence)
  const path = PATHS[0], a = path.points[0], c = path.points[path.points.length - 1];
  for (const s of [-1, 1]) b.along('neon_cyan', a.x + s * (path.width / 2 + 0.05), Math.max(a.z, PLOT_EDGE + 0.5), c.x + s * (path.width / 2 + 0.05), c.z - 4.5, 0.0, 0.025, 0.05);
}

/**
 * The main gate's sign: the farm's name in cream on graphite, its glow the team's accent. (TOTL Homestead, 2026-12-13:
 * Joshua, "Use the selected farm name for the property's signage": the Career's own farm name, up to 24 letters, in
 * capitals, its letters made smaller to fit the board; "STERLING HOMESTEAD" when none is given.)
 */
export const DEFAULT_SIGN = 'STERLING HOMESTEAD';
function signTexture(faction: Faction, name: string = DEFAULT_SIGN): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#2a2e35'; c.fillRect(0, 0, 1024, 128);
  c.strokeStyle = TEAM_ACCENT[faction]; c.lineWidth = 6; c.strokeRect(8, 8, 1008, 112);
  const text = (name.trim() || DEFAULT_SIGN).toUpperCase();
  let size = 74;
  c.font = `bold ${size}px system-ui, sans-serif`;
  // (fitted inside the board's edge: 960 px of the 1024)
  const wide = c.measureText(text).width;
  if (wide > 960) size = Math.max(30, Math.floor(size * 960 / wide));
  c.font = `bold ${size}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = TEAM_ACCENT[faction]; c.shadowBlur = 18;
  c.fillStyle = '#fff4dc'; c.fillText(text, 512, 68);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** The solar panels: deep blue glass over cells with fine silver lines (a small picture drawn here, 0.5 m a repeat). */
function solarMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#1b2d52'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#24407a'; c.fillRect(3, 3, 26, 26); c.fillRect(35, 3, 26, 26); c.fillRect(3, 35, 26, 26); c.fillRect(35, 35, 26, 26);
  c.fillStyle = '#9fb0c8'; c.fillRect(0, 31, 64, 2); c.fillRect(31, 0, 2, 64);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.28, metalness: 0.35 });
}

/** A section's label for the strategy view (a small picture, drawn into the labels' atlas). */
function labelTexture(text: string, accent: string): { image: HTMLCanvasElement } {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = 'rgba(10,22,34,0.72)';
  c.beginPath(); c.roundRect(4, 8, 120, 48, 12); c.fill();
  c.strokeStyle = accent; c.lineWidth = 3; c.stroke();
  c.font = 'bold 34px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#eaf6ff'; c.fillText(text, 64, 34);
  return { image: canvas };
}

// ---- MAKING IT ---------------------------------------------------------------------------------------------------------

/**
 * Makes the farm round the Homestead Lab's house, in the Homestead's own materials (`M`), for a team.
 * `step` tells the splash what it is doing.
 */
export async function createFarmScene(M: HomesteadMaterials, faction: Faction, step?: (what: string) => void): Promise<FarmScene> {
  const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
  const group = new THREE.Group();
  group.name = 'farm';
  let team: Faction = faction;

  // ---- the ground and the land beyond ---------------------------------------------------------------------------------
  step?.('the land');
  const trees = orchardTrees();
  const ways = waysPicture(), zones = zonesPicture(), treeMap = treesPicture(trees);
  const ground = groundMaterial(ways, zones, treeMap);
  const groundMesh = new THREE.Mesh(groundGeometry(), ground.material);
  groundMesh.name = 'farm ground';
  groundMesh.receiveShadow = true;
  groundMesh.matrixAutoUpdate = false;
  group.add(groundMesh);
  const beyondMesh = new THREE.Mesh(beyondGeometry(), ground.material);
  beyondMesh.name = 'farm beyond';
  beyondMesh.matrixAutoUpdate = false;
  group.add(beyondMesh);
  await breathe();

  // ---- the water --------------------------------------------------------------------------------------------------------
  const waterGeo = new THREE.CircleGeometry(1, 72);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.scale(RESERVOIR.rx * 0.985, 1, RESERVOIR.rz * 0.985);
  waterGeo.translate(RESERVOIR.x, WATER.level, RESERVOIR.z);
  const water = new THREE.Mesh(waterGeo, new THREE.MeshStandardMaterial({ color: 0x2c7fa3, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.88 }));
  water.name = 'farm reservoir';
  water.renderOrder = 5;
  water.matrixAutoUpdate = false;
  group.add(water);

  // ---- the buildings ------------------------------------------------------------------------------------------------
  step?.('the greenhouses, workshop and garage');
  const built = new Batch();
  for (const g of GREENHOUSES) greenhouse(built, g);
  hall(built, WORKSHOP, 'workshop');
  hall(built, GARAGE, 'garage');
  for (const s of SILOS) silo(built, s);
  solarArray(built);
  mainGate(built);
  serviceGate(built);
  fenceRails(built);
  smartFieldEdges(built);
  // glowing bollards along the house's path south to the farm road and along the homestead's loop road near the house
  for (const p of PATHS) {
    const [a, bb] = [p.points[0], p.points[p.points.length - 1]];
    const len = Math.hypot(bb.x - a.x, bb.z - a.z), n = Math.floor(len / 12);
    for (let k = 1; k < n; k++) {
      const t = k / n, x = a.x + (bb.x - a.x) * t, z = a.z + (bb.z - a.z) * t;
      const nx = (bb.z - a.z) / len, nz = -(bb.x - a.x) / len;
      for (const s of [-1, 1]) {
        built.cylinder('champagne_brushed', 0.06, 0.05, 0.62, x + nx * s * (p.width / 2 + 0.4), 0.31, z + nz * s * (p.width / 2 + 0.4), 8);
        built.cylinder('neon_orange', 0.062, 0.062, 0.09, x + nx * s * (p.width / 2 + 0.4), 0.64, z + nz * s * (p.width / 2 + 0.4), 8);
      }
    }
  }
  const solar = solarMaterial();
  const buildingMeshes = built.build(group, M, 'farm', solar);
  await breathe();
  // the greenhouses' crops (their own meshes: they change with the team)
  const cropsGroup = new THREE.Group();
  cropsGroup.name = 'farm greenhouse crops';
  group.add(cropsGroup);
  const layCrops = (): void => {
    for (const child of [...cropsGroup.children]) { (child as THREE.Mesh).geometry.dispose(); cropsGroup.remove(child); }
    const b = new Batch();
    for (const g of GREENHOUSES) greenhouseCrops(b, g, team);
    b.build(cropsGroup, M, 'farm crops');
  };
  layCrops();

  // the gate's sign, both faces
  let signName = DEFAULT_SIGN;
  let sign = signTexture(team, signName);
  const signMaterial = new THREE.MeshBasicMaterial({ map: sign, side: THREE.DoubleSide });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(GATE.width + 2.6, (GATE.width + 2.6) / 8), signMaterial);
  signMesh.position.set(GATE.x, 6.12, GATE.z + 0.37);
  signMesh.rotation.y = Math.PI;
  signMesh.name = 'farm gate sign';
  group.add(signMesh);
  const signBack = signMesh.clone();
  signBack.position.z = GATE.z - 0.37;
  signBack.rotation.y = 0;
  group.add(signBack);

  // ---- the fence's posts and their lights (instanced) -----------------------------------------------------------------
  const E = -FARM.x0, postAt: XZ[] = [];
  for (let s = -E; s <= E; s += 6) {
    for (const p of [{ x: s, z: -E }, { x: s, z: E }, { x: -E, z: s }, { x: E, z: s }]) {
      const gate = (Math.abs(p.z - E) < 0.1 && Math.abs(p.x - GATE.x) < 6) || (Math.abs(p.z + E) < 0.1 && Math.abs(p.x - SERVICE_GATE.x) < 6);
      if (!gate) postAt.push(p);
    }
  }
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 1.25, 0.13), M.get('graphite_brushed'), postAt.length);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.07, 0.15), M.get('neon_orange'), postAt.length);
  const mtx = new THREE.Matrix4();
  postAt.forEach((p, i) => {
    posts.setMatrixAt(i, mtx.makeTranslation(p.x, 0.62, p.z));
    lights.setMatrixAt(i, mtx.makeTranslation(p.x, 1.27, p.z));
  });
  posts.name = 'farm fence posts'; lights.name = 'farm fence lights';
  group.add(posts, lights);

  // ---- the orchard ----------------------------------------------------------------------------------------------------
  step?.('the orchards');
  const crown = crownMaterial(true), nearCrown = crownMaterial(false);
  const trunkMat = M.get('bark');
  // (every tree's place, turn and size as an instance's matrix, worked out once: choosing the rings only copies them)
  const treeMatrices = new Float32Array(trees.length * 16);
  const q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  trees.forEach((t, i) => {
    const k = scaleAt(t);
    mtx.compose(p3.set(t.x, 0, t.z), q.setFromAxisAngle(up, (t.x * 0.37 + t.z) % 6.28), s3.set(k, k, k)).toArray(treeMatrices, i * 16);
  });
  // (the simple crown, to MID_RING: an icosahedron, 20 triangles)
  const midCrownGeo = new THREE.IcosahedronGeometry(1.55, 0);
  midCrownGeo.scale(1, 0.85, 1);
  midCrownGeo.translate(0, 2.55, 0);
  // (the plainer crown, to FAR_RING: an octahedron, 8 triangles, a little bigger so it fills the same outline)
  const farCrownGeo = new THREE.OctahedronGeometry(1.7, 0);
  farCrownGeo.scale(1, 0.8, 1);
  farCrownGeo.rotateY(Math.PI / 4);
  farCrownGeo.translate(0, 2.55, 0);
  // (the full trees near the camera: a rounder crown and a trunk)
  // (a lumpy round crown: an icosahedron's points joined, pushed in and out by a little noise, then lit smooth)
  const nearCrownGeo: THREE.BufferGeometry = mergeVertices(new THREE.IcosahedronGeometry(1.62, 2));
  {
    const p = nearCrownGeo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 + 0.09 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.9 - v.y * 2.3) + 0.05 * Math.sin(v.x * 7.3 + v.z * 5.1);
      v.multiplyScalar(k);
      p.setXYZ(i, v.x, v.y * 0.85 + 2.55, v.z);
    }
    nearCrownGeo.computeVertexNormals();
  }
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.16, 1.6, 7);
  trunkGeo.translate(0, 0.8, 0);
  const NEAR_MOST = 1400;
  // (each ring one instanced draw, refilled with the trees in it as the camera moves; the camera's view decides what is
  //  in them, so three.js need not cull them)
  const ring = (geo: THREE.BufferGeometry, material: THREE.Material, most: number, name: string): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(geo, material, Math.max(1, most));
    im.count = 0;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.name = name;
    group.add(im);
    return im;
  };
  const nearCrowns = ring(nearCrownGeo, nearCrown, NEAR_MOST, 'farm orchard (near)');
  const nearTrunks = ring(trunkGeo, trunkMat, NEAR_MOST, 'farm orchard trunks');
  const midCrowns = ring(midCrownGeo, crown, trees.length, 'farm orchard (mid)');
  const farCrowns = ring(farCrownGeo, crown, trees.length, 'farm orchard (far)');
  await breathe();

  // ---- the lettuce heads near the camera (Team Lettuce) ---------------------------------------------------------------
  const headGeo = new THREE.IcosahedronGeometry(0.17, 0);
  headGeo.scale(1, 0.58, 1);
  headGeo.translate(0, 0.07, 0);
  const HEADS_MOST = 4200;
  const heads = new THREE.InstancedMesh(headGeo, M.get('leaf'), HEADS_MOST);
  heads.count = 0;
  heads.frustumCulled = false;
  heads.name = 'farm lettuce (near)';
  group.add(heads);
  const rowsCache = new Map<number, { z: number; x0: number; x1: number }[]>();
  const rowsOf = (c: number, r: number): { z: number; x0: number; x1: number }[] => {
    const k = r * FARM.columns + c;
    let rows = rowsCache.get(k);
    if (!rows) { rows = lettuceRows(c, r); rowsCache.set(k, rows); }
    return rows;
  };

  // ---- the scenery: trees in the scenic land and beyond the fence, rocks ---------------------------------------------
  step?.('the scenery');
  const sceneryAt: { x: number; z: number; k: number; kind: 0 | 1; home?: boolean }[] = [];
  const sr = seeded(202);
  // (the scenic land: one tree every 300 m² or so, in clumps, off the roads and the water)
  for (let i = 0; i < 2600 && sceneryAt.length < 520; i++) {
    const x = FARM.x0 + sr() * FARM.size, z = FARM.z0 + sr() * FARM.size;
    const s = Math.floor((x - FARM.x0) / FARM.cell), r = Math.floor((z - FARM.z0) / FARM.cell);
    if (zoneOf(s, r) !== 'W' || !clearForPlanting(x, z, 3) || reservoirDepth(x, z) > -0.12) continue;
    if (sr() > 0.55 + 0.45 * Math.sin(x * 0.013) * Math.cos(z * 0.011)) continue;
    sceneryAt.push({ x, z, k: 0.8 + sr() * 0.5, kind: sr() < 0.7 ? 0 : 1 });
  }
  // (the homestead's lawn: a few shade trees, off the house's plot, the paths and the roads)
  for (let i = 0; i < 900 && sceneryAt.filter((t) => t.home).length < 46; i++) {
    const x = FARM.x0 + sr() * FARM.size, z = FARM.z0 + sr() * FARM.size;
    const s = Math.floor((x - FARM.x0) / FARM.cell), r = Math.floor((z - FARM.z0) / FARM.cell);
    if (zoneOf(s, r) !== 'H' || !clearForPlanting(x, z, 4) || (Math.abs(x) < 30 && Math.abs(z) < 30)) continue;
    sceneryAt.push({ x, z, k: 0.9 + sr() * 0.4, kind: 0, home: true });
  }
  // (beyond the fence: a belt of woods 20-600 m out, thicker further off)
  for (let i = 0; i < 6000 && sceneryAt.length < 1500; i++) {
    const x = (sr() * 2 - 1) * 1250, z = (sr() * 2 - 1) * 1250;
    const out = Math.max(Math.abs(x), Math.abs(z)) - E;
    if (out < 20 || out > 650 || sr() > Math.min(1, out / 260)) continue;
    sceneryAt.push({ x, z, k: 0.9 + sr() * 0.8, kind: sr() < 0.45 ? 0 : 1 });
  }
  const sceneryMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
  // (each scenic tree's matrix worked out once; in full near the camera, a plain shape further off: four draws, each
  //  refilled with the trees in or near the camera's view, as the orchard's rings are)
  const sceneryMatrices = new Float32Array(sceneryAt.length * 16);
  const sceneryY = new Float32Array(sceneryAt.length);
  sceneryAt.forEach((t, i) => {
    sceneryY[i] = heightAt(t.x, t.z) + 4;
    mtx.compose(p3.set(t.x, heightAt(t.x, t.z) - 0.1, t.z), q.setFromAxisAngle(up, t.x), s3.set(t.k, t.k * (0.9 + (t.z % 1) * 0.2), t.k)).toArray(sceneryMatrices, i * 16);
  });
  const sceneryMeshes = {
    near: [0, 1].map((kind) => ring(sceneryTree(kind === 0 ? 'round' : 'conifer'), sceneryMat, sceneryAt.filter((t) => t.kind === kind).length, `farm scenery ${kind === 0 ? 'round trees' : 'conifers'}`)),
    plain: [0, 1].map((kind) => ring(sceneryTree(kind === 0 ? 'round' : 'conifer', true), sceneryMat, sceneryAt.filter((t) => t.kind === kind).length, `farm scenery ${kind === 0 ? 'round trees' : 'conifers'} (far)`)),
  };
  // rocks along the reservoir's shore and in the scenic land
  const rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
  const rocks: XZ[] = [];
  for (let i = 0; i < 400 && rocks.length < 90; i++) {
    const a = sr() * Math.PI * 2, t = 1.04 + sr() * 0.12;
    const x = RESERVOIR.x + Math.cos(a) * RESERVOIR.rx * t, z = RESERVOIR.z + Math.sin(a) * RESERVOIR.rz * t;
    if (clearForPlanting(x, z)) rocks.push({ x, z });
  }
  for (const t of sceneryAt.slice(0, 60)) rocks.push({ x: t.x + 4, z: t.z - 3 });
  const rockMesh = new THREE.InstancedMesh(rockGeo, M.get('graphite_brushed').clone(), rocks.length);
  (rockMesh.material as THREE.MeshStandardMaterial).color.set(0x8d8b84);
  (rockMesh.material as THREE.MeshStandardMaterial).metalness = 0;
  (rockMesh.material as THREE.MeshStandardMaterial).roughness = 0.9;
  rocks.forEach((r, i) => { const k = 0.5 + sr() * 1.1; rockMesh.setMatrixAt(i, mtx.compose(p3.set(r.x, heightAt(r.x, r.z) - 0.15 * k, r.z), q.setFromAxisAngle(up, sr() * 6), s3.set(k * 1.3, k * 0.7, k))); });
  rockMesh.name = 'farm rocks';
  group.add(rockMesh);
  // (scenic tree trunks are solid: a grid of 10 m cells finds the ones near a step)
  const trunkGrid = new Map<string, XZ[]>();
  for (const t of sceneryAt) {
    if (Math.max(Math.abs(t.x), Math.abs(t.z)) > E) continue;
    const key = `${Math.floor(t.x / 10)},${Math.floor(t.z / 10)}`;
    (trunkGrid.get(key) ?? trunkGrid.set(key, []).get(key)!).push(t);
  }
  await breathe();

  // ---- the section labels (the strategy view) -------------------------------------------------------------------------
  // (all hundred in ONE draw: their pictures side by side in one atlas, one small card each, instanced, kept the same size
  //  on the screen at any height by its shader; a sprite each was a hundred draws)
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = 128 * FARM.columns; atlasCanvas.height = 64 * FARM.rows;
  const atlas = new THREE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.flipY = false;
  const labelGeo = new THREE.PlaneGeometry(1, 1);
  labelGeo.translate(0.5, -0.5, 0);   // its corner at the instance's place, the card below and to the right of it
  const cells = new Float32Array(FARM.columns * FARM.rows * 2);
  const labelUniforms = {
    labelAtlas: { value: atlas as THREE.Texture }, labelSize: { value: new THREE.Vector2(0.12, 0.13) },
    labelGrid: { value: new THREE.Vector2(FARM.columns, FARM.rows) }, labelFade: { value: new THREE.Vector2(600, 900) },
  };
  const labelMaterial = new THREE.ShaderMaterial({
    uniforms: labelUniforms,
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `
      attribute vec2 labelCell;
      uniform vec2 labelSize, labelGrid, labelFade;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        vec4 at = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        at.xy += position.xy * labelSize * at.w;
        gl_Position = at;
        vUv = (labelCell + vec2(uv.x, 1.0 - uv.y)) / labelGrid;
        vFade = 1.0 - smoothstep(labelFade.x, labelFade.y, at.w);
      }`,
    fragmentShader: `
      uniform sampler2D labelAtlas;
      varying vec2 vUv;
      varying float vFade;
      void main() {
        gl_FragColor = texture2D(labelAtlas, vUv);
        gl_FragColor.a *= vFade;
        if (gl_FragColor.a < 0.02) discard;
        #include <colorspace_fragment>
      }`,
  });
  const labels = new THREE.InstancedMesh(labelGeo, labelMaterial, FARM.columns * FARM.rows);
  for (let r = 0; r < FARM.rows; r++) for (let c = 0; c < FARM.columns; c++) {
    const i = r * FARM.columns + c, b = sectionBox(c, r);
    labels.setMatrixAt(i, mtx.makeTranslation(b.x0 + 5, 3, b.z0 + 5));
    cells[i * 2] = c; cells[i * 2 + 1] = r;
  }
  labelGeo.setAttribute('labelCell', new THREE.InstancedBufferAttribute(cells, 2));
  labels.frustumCulled = false;
  labels.renderOrder = 20;
  labels.visible = false;
  labels.name = 'farm section labels';
  group.add(labels);
  const layLabels = (): void => {
    const c = atlasCanvas.getContext('2d')!;
    c.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);
    for (let r = 0; r < FARM.rows; r++) for (let col = 0; col < FARM.columns; col++) {
      // (labels fixed to the compass, as the JSON says: on Lettuce's map, turned half round, A1 is the other corner)
      const text = team === 'lettuce' ? sectionLabel(FARM.columns - 1 - col, FARM.rows - 1 - r) : sectionLabel(col, r);
      c.drawImage(labelTexture(text, TEAM_ACCENT[team]).image as HTMLCanvasElement, col * 128, r * 64);
    }
    atlas.needsUpdate = true;
  };
  layLabels();

  // ---- the team -------------------------------------------------------------------------------------------------------
  const neon = M.get('neon_orange') as THREE.MeshStandardMaterial;
  const neonOwn = { color: neon.color.clone(), emissive: neon.emissive.clone() };
  const setFaction = (f: Faction): void => {
    team = f;
    ground.uniforms.farmLettuce.value = f === 'lettuce' ? 1 : 0;
    (ground.uniforms.farmAccent.value as THREE.Color).set(TEAM_ACCENT[f]);
    nearCrowns.visible = nearTrunks.visible = midCrowns.visible = farCrowns.visible = f === 'orange';
    heads.visible = f === 'lettuce';
    // (the accents: the Homestead's orange neon, the house's too, in the team's colour)
    if (f === 'orange') { neon.color.copy(neonOwn.color); neon.emissive.copy(neonOwn.emissive); }
    else { neon.color.set(TEAM_ACCENT.lettuce).multiplyScalar(0.12); neon.emissive.set(TEAM_ACCENT.lettuce); }
    layCrops();
    sign.dispose();
    sign = signTexture(f, signName);
    signMaterial.map = sign;
    signMaterial.needsUpdate = true;
    layLabels();
    chosenAt.set(Infinity, Infinity);
    ringAt.set(Infinity, Infinity, Infinity);
  };

  // ---- choosing what is near the camera -------------------------------------------------------------------------------
  const chosenAt = new THREE.Vector2(Infinity, Infinity);
  const camAt = new THREE.Vector3();
  /** The lettuce heads round a point near the camera (Team Lettuce). */
  const chooseHeads = (cx: number, cz: number): void => {
    let n = 0;
    const c0 = Math.floor((cx - LETTUCE_NEAR - FARM.x0) / FARM.cell), c1 = Math.floor((cx + LETTUCE_NEAR - FARM.x0) / FARM.cell);
    const r0 = Math.floor((cz - LETTUCE_NEAR - FARM.z0) / FARM.cell), r1 = Math.floor((cz + LETTUCE_NEAR - FARM.z0) / FARM.cell);
    for (let r = Math.max(0, r0); r <= Math.min(FARM.rows - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(FARM.columns - 1, c1); c++) {
      for (const row of rowsOf(c, r)) {
        if (Math.abs(row.z - cz) > LETTUCE_NEAR) continue;
        const from = Math.max(row.x0, cx - LETTUCE_NEAR), to = Math.min(row.x1, cx + LETTUCE_NEAR);
        // (the heads on the ground's own lattice: every LETTUCE.along from the farm's west edge)
        const grown = 0.5 + 0.65 * growthOf(c, r);
        for (let x = Math.ceil((from - FARM.x0) / LETTUCE.along) * LETTUCE.along + FARM.x0; x <= to && n < HEADS_MOST; x += LETTUCE.along) {
          const k = grown * (0.85 + ((Math.sin(x * 12.9898 + row.z * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.35);
          heads.setMatrixAt(n++, mtx.compose(p3.set(x, 0, row.z), q.setFromAxisAngle(up, x * 3.1), s3.set(k, k, k)));
        }
      }
    }
    heads.count = n;
    heads.instanceMatrix.needsUpdate = true;
  };

  // THE RINGS: which trees each draw holds, chosen again when the camera has moved RECHOOSE_RING or turned RETURN_RING
  // (or the near point has moved RECHOOSE). Only trees in the camera's view, widened by VIEW_MARGIN, or within
  // ALWAYS_WITHIN of it; the orchard's in full round the near point (NEAR), simple to MID_RING, plainer to FAR_RING
  // (a little past it, as the camera moves between choices: the crowns are flat by FAR_RING anyway); the scenery's in
  // full to SCENERY_NEAR, plain further off.
  const ringAt = new THREE.Vector3(Infinity, Infinity, Infinity), ringLook = new THREE.Vector3(), look = new THREE.Vector3();
  let nearOn = false;
  /** One instance's matrix copied from the matrices worked out once. */
  const put = (into: THREE.InstancedMesh, n: number, from: Float32Array, i: number): void => {
    (into.instanceMatrix.array as Float32Array).set(from.subarray(i * 16, i * 16 + 16), n * 16);
  };
  const chooseRings = (camera: THREE.Camera, nearX: number, nearZ: number): void => {
    const cam = camera as THREE.PerspectiveCamera;
    // (how wide the view is, corner to corner, and the margin round it: a tree outside that cone is left out)
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad((cam.fov ?? 60) / 2)) * Math.hypot(1, cam.aspect ?? 2));
    const cosView = Math.cos(Math.min(Math.PI, half + VIEW_MARGIN));
    const inView = (dx: number, dy: number, dz: number, d: number): boolean => d < ALWAYS_WITHIN || dx * look.x + dy * look.y + dz * look.z >= cosView * d;
    if (team === 'orange') {
      let n = 0, mid = 0, far = 0;
      const reach = FAR_RING + RECHOOSE_RING;
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        const dx = t.x - camAt.x, dy = 2.5 - camAt.y, dz = t.z - camAt.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > reach * reach) continue;
        const d = Math.sqrt(d2);
        if (!inView(dx, dy, dz, d)) continue;
        const nx = t.x - nearX, nz = t.z - nearZ;
        if (nearOn && nx * nx + nz * nz <= NEAR * NEAR && n < NEAR_MOST) {
          put(nearCrowns, n, treeMatrices, i); put(nearTrunks, n, treeMatrices, i); n++;
        } else if (d < MID_RING) put(midCrowns, mid++, treeMatrices, i);
        else put(farCrowns, far++, treeMatrices, i);
      }
      nearCrowns.count = nearTrunks.count = n;
      midCrowns.count = mid; farCrowns.count = far;
      for (const im of [nearCrowns, nearTrunks, midCrowns, farCrowns]) im.instanceMatrix.needsUpdate = true;
    }
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < sceneryAt.length; i++) {
      const t = sceneryAt[i];
      const dx = t.x - camAt.x, dy = sceneryY[i] - camAt.y, dz = t.z - camAt.z;
      const d = Math.hypot(dx, dy, dz);
      if (!inView(dx, dy, dz, d)) continue;
      const which = (d < SCENERY_NEAR ? 0 : 2) + t.kind;
      put(which < 2 ? sceneryMeshes.near[t.kind] : sceneryMeshes.plain[t.kind], counts[which]++, sceneryMatrices, i);
    }
    sceneryMeshes.near[0].count = counts[0]; sceneryMeshes.near[1].count = counts[1];
    sceneryMeshes.plain[0].count = counts[2]; sceneryMeshes.plain[1].count = counts[3];
    for (const im of [...sceneryMeshes.near, ...sceneryMeshes.plain]) im.instanceMatrix.needsUpdate = true;
  };

  setFaction(team);

  return {
    group,
    get faction(): Faction { return team; },
    heightAt,
    setFaction,
    setName(name: string) {
      signName = name;
      sign.dispose();
      sign = signTexture(team, signName);
      signMaterial.map = sign;
      signMaterial.needsUpdate = true;
    },
    update(camera: THREE.Camera, overhead: boolean): void {
      camera.getWorldPosition(camAt);
      const high = camAt.y - heightAt(camAt.x, camAt.z);
      const showOverhead = overhead || high > OVERHEAD_FROM;
      labels.visible = showOverhead;
      // (each card about 28 px tall on a phone held on its side: a share of the screen's height, its width by its aspect)
      //  smaller from very high up, where a hundred of them would cover the map; and faded out far off, toward the
      //  horizon, where they crowd)
      const aspect = (camera as THREE.PerspectiveCamera).aspect || 2;
      const size = 0.1 * THREE.MathUtils.clamp(220 / Math.max(1, high), 0.5, 1);
      labelUniforms.labelSize.value.set(size * 2 / aspect, size);
      labelUniforms.labelFade.value.set(Math.max(300, high * 2.6), Math.max(450, high * 3.6));
      ground.uniforms.farmGrid.value = showOverhead ? Math.min(1, Math.max(0.35, (high - 20) / 120)) : 0;
      // (the point the near things are chosen round: under the camera, a little ahead along its view; looking from high
      //  up there are none, the rings' simpler trees and the ground's canopy are enough there)
      camera.getWorldDirection(look);
      const nowNear = high <= 160;
      const ahead = Math.min(40, high * 1.5);
      const cx = camAt.x + look.x * ahead, cz = camAt.z + look.z * ahead;
      const nearMoved = nowNear && Math.hypot(cx - chosenAt.x, cz - chosenAt.y) > RECHOOSE;
      if (nearMoved) chosenAt.set(cx, cz);
      if (!nowNear) chosenAt.set(Infinity, Infinity);   // (so coming back down chooses them again at once)
      if (nowNear !== nearOn || nearMoved || camAt.distanceTo(ringAt) > RECHOOSE_RING || look.dot(ringLook) < Math.cos(RETURN_RING)) {
        nearOn = nowNear;
        ringAt.copy(camAt); ringLook.copy(look);
        chooseRings(camera, chosenAt.x, chosenAt.y);
      }
      if (team === 'lettuce') {
        if (!nowNear) { if (heads.count) heads.count = 0; }
        else if (nearMoved) chooseHeads(cx, cz);
      }
    },
    constrain(fromX: number, fromZ: number, out: { x: number; z: number }): void {
      // 1. inside the boundary fence (its gates shut for now: the land beyond is scenery)
      const lim = E - WALKER_RADIUS - 0.1;
      out.x = Math.max(-lim, Math.min(lim, out.x));
      out.z = Math.max(-lim, Math.min(lim, out.z));
      // 2. the orchard's trunks (Team Orange) and the scenic trees' trunks
      const push = (tx: number, tz: number, r: number): void => {
        const dx = out.x - tx, dz = out.z - tz, d = Math.hypot(dx, dz);
        if (d >= r) return;
        if (d < 1e-4) { out.x = tx + r; return; }
        out.x = tx + (dx / d) * r; out.z = tz + (dz / d) * r;
      };
      if (team === 'orange') {
        const t = nearestOrchardTree(out.x, out.z);
        if (t) push(t.x, t.z, TRUNK_RADIUS + WALKER_RADIUS);
      }
      const gx = Math.floor(out.x / 10), gz = Math.floor(out.z / 10);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of trunkGrid.get(`${gx + a},${gz + b}`) ?? []) push(t.x, t.z, 0.35 + WALKER_RADIUS);
      // 3. the buildings (boxes): pushed out the nearest way
      for (const blk of blocks) {
        const hx = blk.hw + WALKER_RADIUS, hz = blk.hd + WALKER_RADIUS;
        const dx = out.x - blk.x, dz = out.z - blk.z;
        if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
        const ox = hx - Math.abs(dx), oz = hz - Math.abs(dz);
        if (ox < oz) out.x = blk.x + Math.sign(dx || fromX - blk.x || 1) * hx; else out.z = blk.z + Math.sign(dz || fromZ - blk.z || 1) * hz;
      }
      // 4. the reservoir: wade in a little way, no further
      const d = reservoirDepth(out.x, out.z);
      if (d > WADE) {
        const ex = (out.x - RESERVOIR.x) / RESERVOIR.rx, ez = (out.z - RESERVOIR.z) / RESERVOIR.rz, len = Math.hypot(ex, ez) || 1;
        out.x = RESERVOIR.x + (ex / len) * (1 - WADE) * RESERVOIR.rx;
        out.z = RESERVOIR.z + (ez / len) * (1 - WADE) * RESERVOIR.rz;
      }
    },
    keepClear(from: THREE.Vector3, to: THREE.Vector3): void {
      if (team !== 'orange') return;
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz);
      const steps = Math.ceil(len / 0.2);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, x = from.x + dx * t, y = from.y + dy * t, z = from.z + dz * t;
        if (y < 0.9 || y > 4.4) continue;
        const tree = nearestOrchardTree(x, z);
        if (!tree) continue;
        // (a crown's room: its egg, 1.62 m round and 1.38 m tall at its scale, 2.55 m up, and 0.3 m more for the lens)
        const k = scaleAt(tree);
        const ex = (x - tree.x) / (1.62 * k + 0.3), ey = (y - 2.55 * k) / (1.38 * k + 0.3), ez = (z - tree.z) / (1.62 * k + 0.3);
        if (ex * ex + ey * ey + ez * ez < 1) {
          const back = Math.max(0, (i - 1) / steps);
          to.set(from.x + dx * back, from.y + dy * back, from.z + dz * back);
          return;
        }
      }
    },
    stats() {
      let draws = 0, triangles = 0;
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible) return;
        let visible = true;
        for (let p = m.parent; p; p = p.parent) if (!p.visible) visible = false;
        if (!visible) return;
        const im = m as THREE.InstancedMesh;
        const count = im.isInstancedMesh ? im.count : 1;
        if (count === 0) return;
        draws++;
        const g = m.geometry;
        triangles += ((g.index ? g.index.count : g.attributes.position.count) / 3) * count;
      });
      return {
        trees: team === 'orange' ? trees.length : 0, nearTrees: nearCrowns.count, midTrees: midCrowns.count, farTrees: farCrowns.count,
        scenery: sceneryMeshes.near[0].count + sceneryMeshes.near[1].count, sceneryPlain: sceneryMeshes.plain[0].count + sceneryMeshes.plain[1].count,
        heads: heads.count, draws, triangles: Math.round(triangles),
      };
    },
    dispose(): void {
      group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.Sprite).isSprite) m.geometry?.dispose(); });
      for (const t of [ways, zones, treeMap, sign, atlas]) t.dispose();
      labelMaterial.dispose(); solar.map?.dispose(); solar.dispose();
      ground.material.dispose(); crown.dispose(); nearCrown.dispose(); sceneryMat.dispose(); signMaterial.dispose(); (rockMesh.material as THREE.Material).dispose();
      (water.material as THREE.Material).dispose();
      void buildingMeshes;
      neon.color.copy(neonOwn.color); neon.emissive.copy(neonOwn.emissive);
    },
  };
}

/** The buildings' footprints, solid (farmLayout.ts). */
const blocks: readonly FarmBlock[] = farmBlocks();
void isField;
