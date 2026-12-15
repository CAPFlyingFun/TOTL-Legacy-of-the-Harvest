/* =====================================================================
   homestead/career/farmBeds.ts — THE CAREER'S FARM: ITS THREE RAISED BEDS, PLANTED, GROWN AND HARVESTED
   (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.2 Farm Gameplay).

   ONE CAREER MODULE, 'farm' (careerLink.ts MODULES), runs the three parts of the farm's gameplay:
     THE BEDS     (this file) each of the Homestead's three raised beds (homesteadLayout.ts PLOT.beds, bed-1/2/3 in that
                  order) draws the crop the EconomyState says grows in it: empty soil, then seedlings → young → full →
                  ready (a soft glow pulsing when ready); v0.3.120 gradually, in GROW_STEPS steps of its saved growth. Lettuce rosettes, carrot tops (feathery greens, orange shoulders
                  showing when ready), tomato plants on little stakes with green, then red, fruit. Procedural, ONE merged
                  mesh a bed and stage (vertex colours: one shared material, one draw a bed), rebuilt only when a bed's
                  stage changes (on the economy's 'bed' event, and a check twice a second — never every frame).
     THE CARD     near a bed (2.5 m from its middle, the one played) or tapping it, a compact card: empty → the crop
                  choice (seed cost, time, yield × price, profit) → economy `plant`; growing → % and time left; ready →
                  Harvest (economy `harvest`: the count flies up into the stock, a short notice). A bed a bot tends says
                  so and shows the crop it replants. Story triggers: 'planted' and 'harvested'.
     THE BOTS     farmBot.ts: each bot owned, in the plot, showing the work `advance` does (never doing it).
     THE GRID     farmGrid.ts: the strategy view's 10 × 10 section overlay and its section cards.

   THE ECONOMY IS THE ONLY TRUTH: nothing here keeps money, timers or crops of its own; every number shown is read from
   ECONOMY (economyConfig.ts) or the EconomyState. Everything made here is disposed on close.
   ===================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import './farm.css';
import type { CareerContext, CareerModule } from './careerLink';
import { ECONOMY, cropDef, type CropId } from '../../career/economyConfig';
import { bedOf, botFor, growth, harvest, isReady, onEconomy, plant, type BedId, type BedState, type EconomyState } from '../../career/economy';
import { storyTrigger } from '../../career/story/storyTypes';
import { PLOT, at } from '../world/homestead/homesteadLayout';
import { FarmBots } from './farmBot';
import { FarmGrid } from './farmGrid';

// ---- PURE HELPERS (tests/careerFarm.test.ts) ------------------------------------------------------------------------------

/** A bed's look: empty soil, then the four growth stages. */
export type CropStage = 'empty' | 'seedling' | 'young' | 'full' | 'ready';

/** GAME TUNING: where (share of the growth, 0..1) each stage begins; ready is the economy's own `isReady`. */
export const STAGE_FROM = { seedling: 0, young: 0.25, full: 0.6 } as const;

/** The stage a bed is in now (its growth from economy.ts `growth`, ready from `isReady`). */
export function stageOf(bed: BedState, now: number = Date.now()): CropStage {
  if (!bed.crop) return 'empty';
  if (isReady(bed, now)) return 'ready';
  const g = growth(bed, now);
  return g >= STAGE_FROM.full ? 'full' : g >= STAGE_FROM.young ? 'young' : 'seedling';
}

/** One bed where the world has it (metres): its box, its middle, its soil's top. */
export interface BedPlace {
  readonly id: BedId;
  /** 'Bed 1'... */
  readonly name: string;
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  readonly x: number; readonly z: number;
  /** its length (along x) and width (along z) */
  readonly w: number; readonly d: number;
}

/** The soil's top in a raised bed (homesteadScene.ts buildPlot: a 4 cm soil box centred at 0.37 m). */
export const SOIL_TOP = 0.39;
/** The bed's frame's top (0.45 m): a tap's box reaches a little over it. */
export const BED_TOP = 0.45;

/** THE BEDS: ECONOMY.beds (bed-1/2/3) on the Homestead's PLOT.beds in that order, in world metres (homesteadLayout `at`). */
export function bedPlaces(): BedPlace[] {
  return ECONOMY.beds.map((id, i) => {
    const [bx0, bz0, bx1, bz1] = PLOT.beds[i];
    const a = at(bx0, bz0), b = at(bx1, bz1);
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
    return { id, name: `Bed ${i + 1}`, x0, z0, x1, z1, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
  });
}

/** GAME TUNING: the bed card opens when the one played is within this many metres of a bed's middle. */
export const NEAR_BED = 2.5;

/** The bed nearest a point within `range` of its middle, or null. */
export function nearestBed(places: readonly BedPlace[], p: { x: number; z: number }, range: number = NEAR_BED): BedPlace | null {
  let best: BedPlace | null = null, bestD = range;
  for (const b of places) {
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d <= bestD) { best = b; bestD = d; }
  }
  return best;
}

/** Dollars as the career shows them: "$1,240", cents only when there are any ("$2.50"). */
export function money(n: number): string {
  const cents = Math.round(Math.abs(n) * 100) % 100 !== 0;
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${n < 0 ? '−' : ''}$${s}`;
}

/** A crop's time, as the choice shows it: "45 s", "10 min", "1 h", "1 h 30 min". */
export function growTime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const h = Math.floor(seconds / 3600), m = Math.round((seconds % 3600) / 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Time left, as a growing bed shows it: "52s", "4m 07s", "1h 02m". */
export function timeLeft(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
}

/** One planting's money: what it sells for and its profit over its seeds (economyConfig's numbers). */
export function cropMoney(id: CropId): { sale: number; profit: number } {
  const d = cropDef(id), sale = d.yield * d.price;
  return { sale, profit: sale - d.seedCost };
}

const CROPS: readonly CropId[] = ['lettuce', 'carrots', 'tomatoes'];

// ---- THE CROPS, DRAWN -------------------------------------------------------------------------------------------------------

/** A small steady random number from a seed (the same plants every time). */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();

/** A piece: non-indexed, placed, coloured (a `color` attribute), with only position, normal and colour (to merge). */
function piece(g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  for (const name of Object.keys(n.attributes)) if (name !== 'position') n.deleteAttribute(name);
  tmpE.set(rx, ry, rz, 'YXZ');
  n.applyMatrix4(tmpM.compose(tmpV.set(x, y, z), tmpQ.setFromEuler(tmpE), tmpS.set(sx, sy, sz)));
  n.computeVertexNormals();
  tmpC.setHex(color);
  const c = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < c.length; i += 3) { c[i] = tmpC.r; c[i + 1] = tmpC.g; c[i + 2] = tmpC.b; }
  n.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return n;
}
const ico = (): THREE.BufferGeometry => new THREE.IcosahedronGeometry(1, 0);
const ball = (): THREE.BufferGeometry => new THREE.IcosahedronGeometry(1, 1);

/**
 * v0.3.120 GRADUAL GROWTH (Joshua, 2026-12-15: "visibly grow from empty soil to seedlings and gradually into fully
 * grown crops... use the actual saved growth percentages, including after offline production"): a bed's plants are
 * drawn at its growth (economy.ts `growth`, from the saved planting and ready times, so offline growth shows the moment
 * the career opens) in GROW_STEPS steps, each a little bigger and further on than the last -- leaves added, stems
 * longer, flowers, then fruit swelling and ripening. One merged mesh a bed still, rebuilt only when its step changes
 * (lettuce, 10 minutes: about every 37 seconds).
 */
export const GROW_STEPS = 16;

/** The step a bed is drawn at: 0..GROW_STEPS-1 growing, GROW_STEPS ready, -1 empty. */
export function growStep(bed: BedState, now: number = Date.now()): number {
  if (!bed.crop) return -1;
  if (isReady(bed, now)) return GROW_STEPS;
  return Math.min(GROW_STEPS - 1, Math.floor(growth(bed, now) * GROW_STEPS));
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
/** 0 before a, 1 after b, eased between */
const ramp = (g: number, a: number, b: number): number => { const t = clamp01((g - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixHex = (a: number, b: number, t: number): number => tmpC.setHex(a).lerp(new THREE.Color(b), clamp01(t)).getHex();

/** Below this growth a bed shows only seedlings: a stem and two seed leaves. */
const SEEDLING_UNTIL = 0.12;

/** A seedling: a thread of stem and two seed leaves (any crop; its greens a little different), `k` 0..1 of its size. */
function seedling(out: THREE.BufferGeometry[], x: number, z: number, r: () => number, leaf: number, k = 1): void {
  const h = (0.05 + r() * 0.02) * (0.35 + 0.65 * k), yaw = r() * Math.PI, sz = 0.4 + 0.6 * k;
  out.push(piece(new THREE.CylinderGeometry(0.004, 0.005, h, 3), 0x6f9a3a, x, h / 2, z));
  for (const s of [-1, 1]) out.push(piece(ico(), leaf, x + Math.cos(yaw) * s * 0.028 * sz, h, z + Math.sin(yaw) * s * 0.028 * sz, 0, -yaw, s * 0.4, 0.036 * sz, 0.009 * sz, 0.02 * sz));
}

/** A lettuce rosette at growth g: outer leaves added and widening, the inner ones closing into a pale heart late on. */
function lettuce(out: THREE.BufferGeometry[], x: number, z: number, r: () => number, g: number): void {
  const s = 0.22 + 0.78 * ramp(g, SEEDLING_UNTIL, 1), turn = r() * Math.PI * 2;
  const n = 3 + Math.round(4 * ramp(g, SEEDLING_UNTIL, 0.55));
  for (let k = 0; k < n; k++) {
    const a = turn + (k / n) * Math.PI * 2;
    out.push(piece(ico(), k % 2 ? 0x4f9a35 : 0x5fae3c, x + Math.cos(a) * 0.075 * s, 0.035 * s, z + Math.sin(a) * 0.075 * s, 0, -a, 0.45 + 0.25 * (1 - s), 0.1 * s, 0.03 * s, 0.065 * s));
  }
  const inner = Math.round(4 * ramp(g, 0.35, 0.75));
  for (let k = 0; k < inner; k++) {
    const a = turn + 0.4 + (k / 4) * Math.PI * 2;
    out.push(piece(ico(), 0x86cc50, x + Math.cos(a) * 0.035 * s, 0.07 * s, z + Math.sin(a) * 0.035 * s, 0, -a, 0.95, 0.065 * s, 0.025 * s, 0.05 * s));
  }
  const heart = ramp(g, 0.6, 1);
  if (heart > 0) out.push(piece(ball(), 0xc2ea86, x, 0.075 * s, z, 0, 0, 0, 0.045 * s * heart, 0.04 * s * heart, 0.045 * s * heart));
}

/** A carrot at growth g: fronds added and lengthening, the orange shoulder pushing up from the soil late on. */
function carrot(out: THREE.BufferGeometry[], x: number, z: number, r: () => number, g: number, ready: boolean): void {
  const s = 0.25 + 0.75 * ramp(g, SEEDLING_UNTIL, 0.9), turn = r() * Math.PI * 2;
  const n = 2 + Math.round(3 * ramp(g, SEEDLING_UNTIL, 0.5));
  for (let k = 0; k < n; k++) {
    const a = turn + (k / n) * Math.PI * 2, tilt = 0.25 + r() * 0.35, len = (0.16 + r() * 0.08) * s;
    const dx = Math.cos(a) * Math.sin(tilt), dz = Math.sin(a) * Math.sin(tilt), dy = Math.cos(tilt);
    out.push(piece(new THREE.CylinderGeometry(0.0035, 0.005, len, 3), 0x4a8a2e, x + (dx * len) / 2, (dy * len) / 2, z + (dz * len) / 2, 0, -a, -tilt));
    // (the feathery leaflets: tufts up each stem, more as it grows, the top one the biggest)
    const tufts = g < 0.35 ? 1 : g < 0.6 ? 2 : 3;
    for (let j = 1; j <= tufts; j++) {
      const t = (j + 3 - tufts) / 3, sz = (0.022 + 0.012 * j) * s;
      out.push(piece(ico(), j === tufts ? 0x63b23e : 0x4f9a32, x + dx * len * t, dy * len * t, z + dz * len * t, r() * 3, -a, -tilt, sz, sz * 0.35, sz * 0.8));
    }
  }
  const root = ready ? 1 : ramp(g, 0.55, 1) * 0.85;
  if (root > 0.05) {
    const up = -0.012 + 0.042 * root, rad = 0.012 + 0.02 * root;
    out.push(piece(new THREE.CylinderGeometry(rad, rad * 0.75, 0.05, 7), 0xf08a24, x, up - 0.025, z));
    out.push(piece(new THREE.CylinderGeometry(rad * 0.55, rad, 0.008, 7), 0xe27a1c, x, up + 0.004, z));
  }
}

/** A tomato plant at growth g on its stake: taller, more leaf clusters, yellow flowers, then fruit swelling and reddening. */
function tomato(out: THREE.BufferGeometry[], x: number, z: number, r: () => number, g: number, ready: boolean): void {
  const H = 0.1 + 0.46 * ramp(g, SEEDLING_UNTIL, 0.85), yaw = r() * Math.PI * 2;
  // (the stake: cream bamboo with a cyan tie near its top, a little taller than the plant will be)
  const sx = x + Math.cos(yaw) * 0.05, sz = z + Math.sin(yaw) * 0.05, stakeH = 0.68;
  out.push(piece(new THREE.BoxGeometry(0.018, stakeH, 0.018), 0xd9c9a0, sx, stakeH / 2 - 0.04, sz));
  out.push(piece(new THREE.BoxGeometry(0.026, 0.012, 0.026), 0x3fd8c8, sx, Math.max(0.08, H * 0.7), sz));
  out.push(piece(new THREE.CylinderGeometry(0.006 + 0.003 * H / 0.56, 0.009 + 0.005 * H / 0.56, H, 5), 0x4c7a2c, x, H / 2, z));
  const clusters = 2 + Math.round(5 * ramp(g, SEEDLING_UNTIL, 0.7));
  const leaf = 0.05 + 0.05 * ramp(g, SEEDLING_UNTIL, 0.7);
  for (let k = 0; k < clusters; k++) {
    const t = 0.25 + (0.75 * k) / clusters, a = yaw + k * 2.2, reach = (0.06 + 0.03 * Math.sin(k)) * (0.5 + 0.5 * H / 0.56);
    const sz2 = leaf * (1.1 - t * 0.35);
    out.push(piece(ico(), k % 2 ? 0x2f6e28 : 0x3f8a33, x + Math.cos(a) * reach, H * t, z + Math.sin(a) * reach, 0.3, -a, 0.35, sz2, sz2 * 0.4, sz2 * 0.75));
  }
  out.push(piece(ico(), 0x4f9a3a, x, H + 0.01, z, 0, yaw, 0, 0.045, 0.03, 0.045));
  // (flowers, then fruit where they were: green, swelling, blushing orange late, red when ready)
  const bloom = ramp(g, 0.4, 0.5) * (1 - ramp(g, 0.6, 0.7)), fruit = ready ? 1 : ramp(g, 0.58, 0.95);
  const ripe = ready ? 1 : ramp(g, 0.85, 1) * 0.6;
  for (let k = 0; k < 3; k++) {
    const t = 0.35 + k * 0.2, a = yaw + 1 + k * 2.4;
    for (let j = 0; j < 2 + (k % 2); j++) {
      const b = a + j * 0.7, fx = x + Math.cos(b) * 0.055, fy = H * t - j * 0.035, fz = z + Math.sin(b) * 0.055;
      if (bloom > 0.05) out.push(piece(ico(), 0xf4d23a, fx, fy, fz, 0, b, 0, 0.012 * bloom, 0.006 * bloom, 0.012 * bloom));
      if (fruit > 0.05) {
        const green = [0x8cc63f, 0x7ab934, 0x9fd04a][(k + j) % 3], red = [0xe8362a, 0xd92b22, 0xf04a2e][(k + j) % 3];
        const col = ripe >= 1 ? red : mixHex(green, 0xf08a2a, ripe / 0.6);
        const rr = (0.01 + 0.024 * fruit) * (ready ? 1 : 1);
        out.push(piece(ball(), col, fx, fy, fz, 0, 0, 0, rr, rr * 0.9, rr));
      }
    }
  }
}

/**
 * WHERE THE PLANTS STAND in a 4 × 1.2 m bed (bed-local metres, x along it, z across): two rows, between the
 * Homestead's own decorative lettuce (homesteadScene.ts: two rows at ±d/4, a head every 0.5 m from 0.3 m in), so
 * neither stands inside the other until the Environment agent takes those away. Tomatoes: one plant in two of those
 * gaps (bigger plants, fewer of them).
 */
export function plantSlots(crop: CropId, w: number, d: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const n = Math.round(w / 0.5);   // (the decorative heads in a row)
  for (const row of [-1, 1]) {
    for (let k = 0; k < n - 1; k++) {
      if (crop === 'tomatoes' && k % 2) continue;
      out.push({ x: -w / 2 + 0.55 + k * 0.5, z: (row * d) / 4 });
    }
  }
  return out;
}

/** One bed's crop at one growth step (or ready), merged into one geometry (vertex colours), in bed-local metres on the soil's top. */
export function cropGeometry(crop: CropId, step: number, w: number, d: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const r = seeded(crop.length * 97 + 13);
  const ready = step >= GROW_STEPS, g = ready ? 1 : (step + 0.5) / GROW_STEPS;
  for (const p of plantSlots(crop, w, d)) {
    const jx = (r() - 0.5) * 0.05, jz = (r() - 0.5) * 0.05, own = 0.9 + r() * 0.2;
    if (g < SEEDLING_UNTIL) {
      const leaf = crop === 'lettuce' ? 0x8fd35a : crop === 'carrots' ? 0x5faa38 : 0x6dbb45, k = clamp01(g / SEEDLING_UNTIL) * own;
      // (carrots are sown closer: three seedlings a place)
      if (crop === 'carrots') for (const o of [-0.09, 0, 0.09]) seedling(parts, p.x + jx + o, p.z + jz, r, leaf, k);
      else seedling(parts, p.x + jx, p.z + jz, r, leaf, k);
    } else if (crop === 'lettuce') lettuce(parts, p.x + jx, p.z + jz, r, Math.min(1, g * own));
    else if (crop === 'carrots') for (const o of [-0.1, 0.02, 0.13]) carrot(parts, p.x + jx + o, p.z + jz + (r() - 0.5) * 0.05, r, Math.min(1, g * own), ready);
    else tomato(parts, p.x + jx, p.z + jz, r, Math.min(1, g * (0.95 + 0.05 * own)), ready);
  }
  const merged = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** A soft rounded glow, drawn in code (the ready beds' pulse; the plane stretches it to the bed's shape). */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- THE BEDS IN THE WORLD --------------------------------------------------------------------------------------------------

/** The crops' shared look (made once a visit, disposed on close). */
interface CropKit {
  readonly grow: THREE.MeshStandardMaterial;
  /** the ready crops: the same, glowing softly (its emissive pulses) */
  readonly ready: THREE.MeshStandardMaterial;
  readonly glow: THREE.MeshBasicMaterial;
  readonly glowGeo: THREE.PlaneGeometry;
  /** crop + stage + bed size → its merged geometry (shared by every bed of that size) */
  readonly geos: Map<string, THREE.BufferGeometry>;
}

function makeKit(w: number, d: number): CropKit {
  const grow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, flatShading: true });
  const ready = grow.clone();
  ready.emissive.setHex(0x3b4a12);
  const glow = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xd8ff7a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowGeo = new THREE.PlaneGeometry(w + 0.2, d + 0.25);
  glowGeo.rotateX(-Math.PI / 2);
  return { grow, ready, glow, glowGeo, geos: new Map() };
}

class BedView {
  readonly group = new THREE.Group();
  private crop: THREE.Mesh | null = null;
  private readonly glow: THREE.Mesh;
  stage: CropStage | null = null;
  cropId: CropId | null = null;
  /** v0.3.120 the growth step drawn (growStep), or null before the first */
  step: number | null = null;

  constructor(readonly place: BedPlace, private readonly kit: CropKit) {
    this.group.name = `career ${place.id}`;
    // (a hair over the soil: nothing of it in the soil's own plane)
    this.group.position.set(place.x, SOIL_TOP + 0.004, place.z);
    this.glow = new THREE.Mesh(kit.glowGeo, kit.glow);
    this.glow.position.y = 0.01;
    this.glow.visible = false;
    this.glow.renderOrder = 3;
    this.group.add(this.glow);
  }

  /** Drawn as this bed is now: rebuilt only when its crop or growth step changed. Returns whether it changed. */
  show(bed: BedState, now: number): boolean {
    const stage = stageOf(bed, now), step = growStep(bed, now);
    if (step === this.step && bed.crop === this.cropId) return false;
    this.stage = stage; this.step = step; this.cropId = bed.crop;
    if (this.crop) { this.group.remove(this.crop); this.crop = null; }
    if (bed.crop && step >= 0) {
      const key = `${bed.crop}:${step}:${this.place.w}x${this.place.d}`;
      let geo = this.kit.geos.get(key);
      // (at most GROW_STEPS + 1 small geometries a crop, kept for the visit and disposed on close)
      if (!geo) { geo = cropGeometry(bed.crop, step, this.place.w, this.place.d); this.kit.geos.set(key, geo); }
      this.crop = new THREE.Mesh(geo, stage === 'ready' ? this.kit.ready : this.kit.grow);
      this.crop.name = `${this.place.id} ${bed.crop} ${stage}`;
      this.group.add(this.crop);
    }
    this.glow.visible = stage === 'ready';
    return true;
  }
}

// ---- THE BED CARD -----------------------------------------------------------------------------------------------------------

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** A button that answers a tap (and does not let it through to the picture below). */
function onTap(b: HTMLElement, fn: () => void): void {
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
}

/**
 * v0.3.122 A BED'S JOB ON ITS WAY (Joshua, 2026-12-15: "one of the characters should actually walk over to the planter and
 * perform the requested task"): asked from the card, done by whoever the Homestead sends (CareerContext `farmJob`); the
 * planting or harvest happens when they finish. One a bed; it lasts until done or dropped.
 */
export interface BedJob { readonly kind: 'plant' | 'harvest'; readonly crop: CropId; readonly bed: string; who: string | null; working: boolean; workFrom: number; readonly seconds: number }
/** GAME TUNING: how long the work at the bed takes (real seconds), once they are there */
export const FARM_WORK = Object.freeze({ plantSeconds: 4, harvestSeconds: 5, standOff: 0.42, reachIn: 0.12 });
const jobs = new Map<BedId, BedJob>();
/** v0.3.122 jobs just done, shown a moment in the task cards ("✓ Lettuce planted · ready in 45s"), then gone */
const doneJobs: { icon: string; who: string; text: string; until: number }[] = [];
const DONE_SHOWN_MS = 3500;

/**
 * v0.3.122 THE FARM'S TASK CARDS (Joshua, 2026-12-15: "add/move like a task cards or notification popup"): one small card
 * a job, upper left under the objective -- who, which bed, and where it's at: waiting for someone free, heading out,
 * then planting or harvesting with its bar; done, a tick and the result a moment. In place of the notices that said
 * "planting" while they were still walking.
 */
class TaskCards {
  readonly root: HTMLDivElement;
  private drawn = '';
  constructor(ui: HTMLElement) {
    this.root = el('div', 'fm-tasks');
    this.root.setAttribute('aria-live', 'polite');
    ui.appendChild(this.root);
  }
  update(now: number): void {
    while (doneJobs.length && doneJobs[0].until <= now) doneJobs.shift();
    const rows: { icon: string; who: string; text: string; state: string; bar: number | null }[] = [];
    for (const j of jobs.values()) {
      const d = cropDef(j.crop), verb = j.kind === 'plant' ? `plant ${d.name.toLowerCase()}` : `harvest the ${d.name.toLowerCase()}`;
      if (!j.who) rows.push({ icon: d.icon, who: j.bed, text: `Waiting for someone free to ${verb}`, state: 'wait', bar: null });
      else if (!j.working) rows.push({ icon: d.icon, who: `${j.who} · ${j.bed}`, text: `Heading out to ${verb}`, state: 'go', bar: null });
      else rows.push({ icon: d.icon, who: `${j.who} · ${j.bed}`, text: j.kind === 'plant' ? `Planting ${d.name.toLowerCase()}` : `Harvesting ${d.name.toLowerCase()}`, state: 'work', bar: Math.min(1, (now - j.workFrom) / 1000 / j.seconds) });
    }
    for (const d of doneJobs) rows.push({ icon: d.icon, who: d.who, text: d.text, state: 'done', bar: null });
    const key = rows.map((r) => `${r.icon}|${r.who}|${r.text}|${r.state}`).join('/');
    if (key !== this.drawn) {
      this.drawn = key;
      this.root.replaceChildren();
      for (const r of rows) {
        const c = el('div', 'fm-task', this.root);
        c.dataset.state = r.state;
        el('span', 'fm-task-icon', c, r.state === 'done' ? '✓' : r.icon);
        const t = el('div', 'fm-task-text', c);
        el('b', '', t, r.who);
        el('span', '', t, r.text);
        if (r.state === 'work') el('i', 'fm-task-bar', t).appendChild(el('i', ''));
      }
    }
    // (the bars every call)
    const bars = this.root.querySelectorAll<HTMLElement>('.fm-task-bar > i');
    let k = 0;
    for (const r of rows) if (r.state === 'work' && bars[k]) bars[k++].style.width = `${Math.round((r.bar ?? 0) * 100)}%`;
    this.root.hidden = rows.length === 0;
  }
  dispose(): void { this.root.remove(); }
}

/** Where someone stands to work a bed (its long side toward the house: the smaller z), and the soil they work at. */
export function bedWorkSpot(place: BedPlace): { spot: { x: number; z: number }; at: { x: number; z: number } } {
  return { spot: { x: place.x, z: place.z0 - FARM_WORK.standOff }, at: { x: place.x, z: place.z0 + FARM_WORK.reachIn } };
}

class BedCard {
  readonly root: HTMLDivElement;
  private readonly title: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly body: HTMLDivElement;
  private readonly botLine: HTMLDivElement;
  /** the bed shown (null: closed) */
  bed: BedPlace | null = null;
  /** what the body was drawn for (redrawn only when it changes) */
  private drawn = '';
  private bar: HTMLElement | null = null;
  private barText: HTMLElement | null = null;

  constructor(private readonly ctx: CareerContext, private readonly onClose: () => void, private readonly onHarvested: (from: DOMRect, crop: CropId, n: number) => void) {
    this.root = el('div', 'fm-card');
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    const head = el('div', 'fm-card-head', this.root);
    this.title = el('b', 'fm-card-title', head);
    this.sub = el('span', 'fm-card-sub', head);
    const x = el('button', 'fm-x', head, '×');
    x.type = 'button'; x.setAttribute('aria-label', 'Close');
    onTap(x, () => this.onClose());
    this.body = el('div', 'fm-card-body', this.root);
    this.botLine = el('div', 'fm-bot-line', this.root);
    ctx.ui.appendChild(this.root);
  }

  open(place: BedPlace): void {
    if (this.bed?.id !== place.id) this.drawn = '';
    this.bed = place;
    this.root.hidden = false;
    this.update(Date.now());
  }

  close(): void { this.bed = null; this.root.hidden = true; this.drawn = ''; }

  /** The card as the bed is now (the body redrawn only when its state changed; the bar and time every call). */
  update(now: number): void {
    const place = this.bed;
    if (!place) return;
    const eco = this.ctx.economy, bed = bedOf(eco, place.id), stage = stageOf(bed, now), bot = botFor(eco, place.id);
    const afford = CROPS.map((c) => (eco.cash >= cropDef(c).seedCost ? 1 : 0)).join('');
    const job = jobs.get(place.id);
    const key = `${stage}|${bed.crop}|${afford}|${bot?.id ?? ''}|${bed.autoCrop}|${eco.tutorialGrowUsed}|${job ? `${job.kind}${job.who}${job.working}` : ''}`;
    if (key !== this.drawn) { this.drawn = key; this.draw(place, eco, bed, stage, bot?.id ?? null); }
    if (this.bar && bed.crop && stage !== 'ready') {
      const g = growth(bed, now);
      this.bar.style.width = `${Math.round(g * 100)}%`;
      if (this.barText) this.barText.textContent = `${Math.floor(g * 100)}% · ${timeLeft((bed.readyAt - now) / 1000)} left`;
    }
  }

  private draw(place: BedPlace, eco: EconomyState, bed: BedState, stage: CropStage, botId: string | null): void {
    this.title.textContent = place.name;
    this.body.replaceChildren();
    this.bar = this.barText = null;
    this.root.dataset.stage = stage;
    const job = jobs.get(place.id);
    if (job) {
      // (v0.3.122 someone is on the way, or at work: no buttons until it's done)
      const d = cropDef(job.crop), doing = job.kind === 'plant' ? `plant ${d.name.toLowerCase()}` : `harvest the ${d.name.toLowerCase()}`;
      this.sub.textContent = job.working ? (job.kind === 'plant' ? 'Planting…' : 'Harvesting…') : 'On the way';
      const row = el('div', 'fm-growing', this.body);
      el('span', 'fm-crop-icon', row, d.icon);
      const info = el('div', 'fm-growing-info', row);
      el('b', '', info, job.who ? `${job.who} ${job.working ? (job.kind === 'plant' ? 'is planting' : 'is harvesting') : `is on the way to ${doing}`}` : `Waiting for someone free to ${doing}`);
      if (bed.crop && stage !== 'ready') {
        const track = el('div', 'fm-bar', info);
        this.bar = el('i', '', track);
        this.barText = el('span', 'fm-bar-text', info);
      }
    } else if (!bed.crop) {
      this.sub.textContent = 'Empty soil · choose a crop';
      const list = el('div', 'fm-crops', this.body);
      for (const id of CROPS) {
        const d = cropDef(id), m = cropMoney(id), first = !eco.tutorialGrowUsed;
        const b = el('button', 'fm-crop', list);
        b.type = 'button';
        b.dataset.crop = id;
        b.disabled = eco.cash < d.seedCost;
        el('span', 'fm-crop-icon', b, d.icon);
        el('b', 'fm-crop-name', b, d.name);
        el('span', 'fm-crop-row', b, `Seeds ${money(d.seedCost)}`);
        el('span', 'fm-crop-row', b, `⏱ ${first ? growTime(Math.min(d.growSeconds, ECONOMY.tutorial.firstGrowSeconds)) : growTime(d.growSeconds)}`);
        el('span', 'fm-crop-row', b, `${d.yield} × ${money(d.price)}`);
        el('span', 'fm-crop-profit', b, `+${money(m.profit)}`);
        if (b.disabled) el('span', 'fm-crop-row fm-short', b, 'Not enough cash');
        onTap(b, () => this.plant(place, id));
      }
      if (!eco.tutorialGrowUsed) el('div', 'fm-note', this.body, 'Your first planting grows fast, so you can see a whole harvest.');
    } else {
      const d = cropDef(bed.crop);
      const row = el('div', 'fm-growing', this.body);
      el('span', 'fm-crop-icon', row, d.icon);
      const info = el('div', 'fm-growing-info', row);
      el('b', '', info, d.name);
      if (stage === 'ready') {
        this.sub.textContent = 'Ready to harvest';
        el('span', 'fm-ready', info, `✨ Ready · ${d.yield} × ${money(d.price)} = ${money(d.yield * d.price)}`);
        const b = el('button', 'fm-harvest', this.body, `Harvest ${d.yield} ${d.icon}`);
        b.type = 'button';
        onTap(b, () => this.harvest(place, b));
      } else {
        this.sub.textContent = `Growing · ${stage === 'seedling' ? 'seedlings' : stage === 'young' ? 'young plants' : 'nearly there'}`;
        const track = el('div', 'fm-bar', info);
        this.bar = el('i', '', track);
        this.barText = el('span', 'fm-bar-text', info);
      }
    }
    const auto = bed.autoCrop ? cropDef(bed.autoCrop) : null;
    this.botLine.hidden = !botId;
    if (botId) this.botLine.textContent = `🤖 ${botId.replace('bot-', 'Bot ')} tends this bed · replants ${auto ? `${auto.icon} ${auto.name}` : '— plant one first'}`;
  }

  /**
   * v0.3.122 Send someone to do it (the Homestead's `farmJob`): it is done when they finish at the bed. Without one (a
   * test page) it is done at once, as before.
   */
  private send(place: BedPlace, kind: 'plant' | 'harvest', crop: CropId, done: () => void): void {
    if (!this.ctx.farmJob) { done(); return; }
    if (jobs.has(place.id)) return;
    const d = cropDef(crop), seconds = kind === 'plant' ? FARM_WORK.plantSeconds : FARM_WORK.harvestSeconds;
    const job: BedJob = { kind, crop, bed: place.name, who: null, working: false, workFrom: 0, seconds };
    jobs.set(place.id, job);
    const where = bedWorkSpot(place);
    const sent = this.ctx.farmJob({
      bed: place.id, what: kind === 'plant' ? `Planting ${d.name.toLowerCase()}` : `Harvesting ${d.name.toLowerCase()}`,
      spot: where.spot, at: where.at, seconds,
      assigned: (who) => { job.who = who || null; job.working = false; this.update(Date.now()); },
      arrived: () => { job.working = true; job.workFrom = Date.now(); this.update(Date.now()); },
      finish: () => { jobs.delete(place.id); this.doneBy = job.who ?? ''; done(); this.doneBy = ''; this.update(Date.now()); },
      dropped: (why) => { jobs.delete(place.id); this.ctx.notice(`${job.who ?? 'No one'} couldn't ${kind} ${place.name}${why ? ` (${why})` : ''}`, 2.2); this.update(Date.now()); },
    });
    if (!sent) { jobs.delete(place.id); this.ctx.notice(`No one can get to ${place.name} right now`, 2); }
    this.update(Date.now());
  }

  /** (who finished the job being completed now, for its task card) */
  private doneBy = '';

  /** v0.3.122 a finished job's line in the task cards a moment (or a notice, if nobody was sent: a test page) */
  private told(icon: string, text: string): void {
    if (this.ctx.farmJob) doneJobs.push({ icon, who: this.doneBy || 'Done', text, until: Date.now() + DONE_SHOWN_MS });
    else this.ctx.notice(`${icon} ${text}`, 2.4);
  }

  private plant(place: BedPlace, crop: CropId): void {
    const d = cropDef(crop);
    if (this.ctx.economy.cash < d.seedCost) { this.ctx.notice(`Not enough cash for ${d.name} seeds (${money(d.seedCost)})`, 2); return; }
    this.send(place, 'plant', crop, () => this.plantNow(place, crop));
  }

  private plantNow(place: BedPlace, crop: CropId): void {
    const d = cropDef(crop);
    const r = plant(this.ctx.economy, place.id, crop);
    if (r === 'ok') {
      const bed = bedOf(this.ctx.economy, place.id);
      this.told(d.icon, `${d.name} planted in ${place.name} · ready in ${growTime((bed.readyAt - bed.plantedAt) / 1000)}`);
      storyTrigger({ type: 'planted', what: crop });
      this.ctx.saveNow();
    } else if (r === 'cash') this.ctx.notice(`Not enough cash for ${d.name} seeds (${money(d.seedCost)})`, 2);
    this.update(Date.now());
  }

  private harvest(place: BedPlace, _from: HTMLElement): void {
    const crop = bedOf(this.ctx.economy, place.id).crop;
    if (!crop) return;
    this.send(place, 'harvest', crop, () => this.harvestNow(place));
  }

  private harvestNow(place: BedPlace): void {
    const crop = bedOf(this.ctx.economy, place.id).crop;
    // (the count flies up from the card if it's open, else from the middle of the screen)
    const rect = !this.root.hidden ? this.root.getBoundingClientRect() : new DOMRect(innerWidth / 2 - 40, innerHeight * 0.55, 80, 30);
    const n = harvest(this.ctx.economy, place.id);
    if (!crop || !n) return;
    const d = cropDef(crop);
    this.onHarvested(rect, crop, n);
    this.told(d.icon, `Harvested ${n} ${d.icon} ${d.name} · into the stock`);
    storyTrigger({ type: 'harvested', what: crop, amount: n });
    this.ctx.saveNow();
    this.update(Date.now());
  }
}

/** The harvest's count flying up from the button into the stock (the HUD's top), then gone. */
function flyCount(ui: HTMLElement, a: DOMRect, text: string): void {
  const u = ui.getBoundingClientRect();
  const f = el('div', 'fm-fly', ui, text);
  f.style.left = `${a.left - u.left + a.width / 2}px`;
  f.style.top = `${a.top - u.top}px`;
  const dy = -(a.top - u.top) + 60;
  f.animate([
    { transform: 'translate(-50%, 0) scale(1)', opacity: 1 },
    { transform: `translate(-50%, ${dy * 0.5}px) scale(1.25)`, opacity: 1, offset: 0.4 },
    { transform: `translate(-50%, ${dy}px) scale(0.7)`, opacity: 0 },
  ], { duration: 1100, easing: 'cubic-bezier(.3,.7,.4,1)' }).onfinish = () => f.remove();
  // (no animation where it is not supported: gone after the same time)
  setTimeout(() => f.remove(), 1300);
}

// ---- THE MODULE -------------------------------------------------------------------------------------------------------------

/** GAME TUNING: how often the beds' stages are checked (seconds) and the open card's time refreshed. */
const CHECK_EVERY = 0.5, CARD_EVERY = 0.25;
/** A tap: moves under this many pixels and lifts within this long (the stage's own numbers: stage.ts TAP_SLOP). */
const TAP_SLOP = 12, TAP_SECONDS = 0.35;

class FarmModule implements CareerModule {
  readonly id = 'farm';
  private ctx: CareerContext | null = null;
  private places: BedPlace[] = [];
  private kit: CropKit | null = null;
  private views: BedView[] = [];
  private readonly group = new THREE.Group();
  private card: BedCard | null = null;
  private tasks: TaskCards | null = null;
  private tasksT = 0;
  private bots: FarmBots | null = null;
  private grid: FarmGrid | null = null;
  private stopEconomy: (() => void) | null = null;
  private checkT = 0;
  private cardT = 0;
  private time = 0;
  /** the card opened by a tap (stays until closed or another tap); else the bed the one played stands by */
  private tapped: BedId | null = null;
  /** a bed whose card was closed by hand while standing by it: not reopened until they walk away */
  private dismissed: BedId | null = null;
  private tapFrom: { id: number; x: number; y: number; t: number } | null = null;
  private wasStrategy = false;
  private host: HTMLElement | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly boxes: THREE.Box3[] = [];

  open(ctx: CareerContext): void {
    this.ctx = ctx;
    this.tapped = this.dismissed = null;
    this.tapFrom = null;
    this.wasStrategy = false;
    this.places = bedPlaces();
    this.kit = makeKit(this.places[0].w, this.places[0].d);
    this.group.name = 'career farm beds';
    for (const p of this.places) {
      const v = new BedView(p, this.kit);
      this.views.push(v);
      this.group.add(v.group);
      // (the tap's box: the bed's frame and a little over its plants)
      this.boxes.push(new THREE.Box3(new THREE.Vector3(p.x0 - 0.05, 0, p.z0 - 0.05), new THREE.Vector3(p.x1 + 0.05, BED_TOP + 0.35, p.z1 + 0.05)));
    }
    ctx.world.add(this.group);
    this.refreshBeds();
    this.tasks = new TaskCards(ctx.ui);
    this.card = new BedCard(ctx, () => this.closeCard(), (from, crop, n) => flyCount(ctx.ui, from, `+${n} ${cropDef(crop).icon}`));
    this.bots = new FarmBots(ctx, this.places);
    this.grid = new FarmGrid(ctx, this.places);
    this.stopEconomy = onEconomy((e) => {
      if (e.type === 'bed') this.refreshBeds();
      else if (e.type === 'production') { this.refreshBeds(); this.bots?.production(e.report); }
      else if (e.type === 'bots') this.bots?.sync();
      if (e.type !== 'cash' || this.card?.bed) this.card?.update(Date.now());
    });
    // (taps on the picture: the stage's own rule, on the stage itself, so a bed or a section can be tapped)
    this.host = ctx.ui.parentElement;
    this.host?.addEventListener('pointerdown', this.onDown);
    this.host?.addEventListener('pointermove', this.onMove);
    this.host?.addEventListener('pointerup', this.onUp);
    this.host?.addEventListener('pointercancel', this.onCancel);
  }

  frame(dt: number, ctx: CareerContext): void {
    this.time += dt;
    const now = Date.now();
    this.checkT += dt;
    if (this.checkT >= CHECK_EVERY) { this.checkT = 0; this.refreshBeds(now); }
    // (the ready beds' soft pulse: one shared material)
    if (this.kit) {
      const p = 0.5 + 0.5 * Math.sin(this.time * 3);
      this.kit.glow.opacity = 0.22 + 0.3 * p;
      this.kit.ready.emissiveIntensity = 0.55 + 0.6 * p;
    }
    // THE CARD: a tapped bed's, else the one the one played stands by (not in the strategy view)
    const card = this.card!;
    // (opening the strategy view closes a tapped bed's card: the map's own taps take over)
    const strategy = ctx.strategyOn();
    if (strategy !== this.wasStrategy) { this.wasStrategy = strategy; if (strategy) this.tapped = null; }
    const near = strategy ? null : nearestBed(this.places, ctx.playerAt());
    if (this.dismissed && near?.id !== this.dismissed) this.dismissed = null;
    const want = this.tapped ? this.places.find((p) => p.id === this.tapped)! : near && near.id !== this.dismissed ? near : null;
    if (want && card.bed?.id !== want.id) card.open(want);
    else if (!want && card.bed) card.close();
    this.cardT += dt;
    if (card.bed && this.cardT >= CARD_EVERY) { this.cardT = 0; card.update(now); }
    // (v0.3.122 the task cards: their bars about 8 times a second, their rows when a job moves on)
    this.tasksT += dt;
    if (this.tasks && this.tasksT >= 0.12) { this.tasksT = 0; this.tasks.update(now); }
    this.bots?.frame(dt, now);
    this.grid?.frame(dt);
  }

  close(ctx: CareerContext): void {
    this.stopEconomy?.(); this.stopEconomy = null;
    this.host?.removeEventListener('pointerdown', this.onDown);
    this.host?.removeEventListener('pointermove', this.onMove);
    this.host?.removeEventListener('pointerup', this.onUp);
    this.host?.removeEventListener('pointercancel', this.onCancel);
    this.host = null;
    this.card?.root.remove(); this.card = null;
    jobs.clear(); doneJobs.length = 0;   // (v0.3.122 a job not finished is let go: nothing was charged for it)
    this.tasks?.dispose(); this.tasks = null;
    this.bots?.dispose(); this.bots = null;
    this.grid?.dispose(); this.grid = null;
    ctx.world.remove(this.group);
    this.group.clear();
    this.views = [];
    this.boxes.length = 0;
    if (this.kit) {
      for (const g of this.kit.geos.values()) g.dispose();
      this.kit.grow.dispose(); this.kit.ready.dispose();
      this.kit.glow.map?.dispose(); this.kit.glow.dispose(); this.kit.glowGeo.dispose();
      this.kit = null;
    }
    this.ctx = null;
  }

  /** Every bed drawn as it is now (each rebuilt only if its stage changed). */
  private refreshBeds(now: number = Date.now()): void {
    const eco = this.ctx?.economy;
    if (!eco) return;
    for (const v of this.views) v.show(bedOf(eco, v.place.id), now);
  }

  private closeCard(): void {
    const shown = this.card?.bed?.id ?? null;
    if (this.tapped) this.tapped = null;
    else if (shown) this.dismissed = shown;
    this.card?.close();
  }

  // ---- taps on the picture ----
  private readonly onDown = (e: PointerEvent): void => {
    const t = e.target as HTMLElement;
    if (t !== this.host && !t.classList.contains('hs-canvas') && !t.classList.contains('hs-ui')) return;
    this.tapFrom = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  private readonly onMove = (e: PointerEvent): void => {
    const f = this.tapFrom;
    if (f && f.id === e.pointerId && Math.hypot(e.clientX - f.x, e.clientY - f.y) > TAP_SLOP) this.tapFrom = null;
  };
  private readonly onUp = (e: PointerEvent): void => {
    const f = this.tapFrom;
    this.tapFrom = null;
    if (!f || f.id !== e.pointerId || (performance.now() - f.t) / 1000 > TAP_SECONDS) return;
    this.tap(f.x, f.y);
  };
  private readonly onCancel = (): void => { this.tapFrom = null; };

  /** A tap at a screen point: a bed's card, else (in the strategy view) a section's card; else the tapped card closes. */
  tap(clientX: number, clientY: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.host) return;
    const canvas = this.host.querySelector('canvas') ?? this.host;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const cam = ctx.camera();
    cam.updateMatrixWorld();
    this.ray.setFromCamera(ndc, cam);
    let best = -1, bestD = Infinity;
    const hit = new THREE.Vector3();
    this.boxes.forEach((b, i) => {
      if (this.ray.ray.intersectBox(b, hit)) { const d = hit.distanceTo(this.ray.ray.origin); if (d < bestD) { bestD = d; best = i; } }
    });
    if (best >= 0) {
      this.tapped = this.places[best].id;
      this.dismissed = null;
      this.grid?.closeCard();
      return;
    }
    if (this.tapped) { this.tapped = null; this.card?.close(); }
    if (ctx.strategyOn()) this.grid?.tap(this.ray.ray);
  }
}

/** THE CAREER'S FARM (careerLink.ts MODULES): the beds, the bots and the strategy grid. */
export const farm: CareerModule = new FarmModule();
