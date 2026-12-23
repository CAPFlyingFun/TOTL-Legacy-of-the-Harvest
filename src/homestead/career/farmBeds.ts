/* =====================================================================
   homestead/career/farmBeds.ts — THE CAREER'S FARM: ITS PLANTERS, BOUGHT AND PLACED, PLANTED, GROWN AND HARVESTED
   (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.2 Farm Gameplay; v0.3.124 Trello 03.10 buildable smart planters).

   v0.3.124: no fixed beds any more. The career's PLANTERS (economy.ts `planters`: Small, Medium, Large; bought, placed,
   moved, turned and sold) are drawn where they stand: each size's frame one instanced draw for all of them, each
   planter's crop its own merged mesh. BUILD MODE (from the Farm Office's Build tab, or Move / Rotate on a planter): a
   ghost planter the finger drags over the ground (snapped), green where it fits and red where it does not
   (planterLayout.ts `canPlace`), ⟳ to turn it, ✓ to place it (charged only then) or ✕. PRESS AND HOLD a planter: Move,
   Rotate or Sell (half its price back; a warning first if a crop would be lost). The planters are in everyone's way
   (planterObstacles.ts), so the family walks round them. The card adds each planter's Manual / Auto Bot and what an
   Auto Bot plants next (a crop or Random). A family job on a planter HOLDS it (economy.ts `hold`): no bot starts there
   until it is done; a planter a bot is working waits for the bot.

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
import { ECONOMY, cropDef, planterDef, type CropId, type PlanterSize } from '../../career/economyConfig';
import {
  buyPlanter, planterGate, cropFor, growth, harvest, hold, isReady, jobOn, movePlanter, onEconomy, plant, planterOf, planterRefund, release, sellPlanter,
  setManage, setPolicy, type BedId, type BedState, type CropPolicy, type EconomyState, type PlanterState,
} from '../../career/economy';
import { bedName } from '../../career/ui/format';
import { PLANTER_POOL } from '../world/homestead/planterObstacles';
import { canPlace, footprint, inside, placeArea, snap, snapTurn, PLACE, whyText, workSpot, axes } from './planterLayout';
import { storyTrigger } from '../../career/story/storyTypes';
import type { ActivityLog } from './activityLog';
import { FarmBots } from './farmBot';
import { FarmGrid } from './farmGrid';

// ---- PURE HELPERS (tests/careerFarm.test.ts) ------------------------------------------------------------------------------

/** A bed's look: empty soil, then the four growth stages. */
export type CropStage = 'empty' | 'seedling' | 'young' | 'full' | 'ready';

/** GAME TUNING: where (share of the growth, 0..1) each stage begins; ready is the economy's own `isReady`. */
export const STAGE_FROM = { seedling: 0, young: 0.25, full: 0.6 } as const;

/** The stage a bed is in now (its growth from economy.ts `growth`, ready from `isReady`). */
export function stageOf(bed: Pick<BedState, 'crop' | 'plantedAt' | 'readyAt'>, now: number = Date.now()): CropStage {
  if (!bed.crop) return 'empty';
  if (isReady(bed, now)) return 'ready';
  const g = growth(bed, now);
  return g >= STAGE_FROM.full ? 'full' : g >= STAGE_FROM.young ? 'young' : 'seedling';
}

/** v0.3.124 One planter where the world has it (metres): its id and name, size, middle, turn, length and width. */
export interface BedPlace {
  readonly id: BedId;
  /** 'Planter 4', or 'Bed 1' (a starter bed an older career kept) */
  readonly name: string;
  readonly size: PlanterSize;
  readonly x: number; readonly z: number; readonly yaw: number;
  /** its length (along its own x) and width */
  readonly w: number; readonly d: number;
}

/** The soil's top in a planter (a 4 cm soil box centred at 0.37 m). */
export const SOIL_TOP = 0.39;
/** The planter's frame's top (0.45 m): a tap's box reaches a little over it. */
export const BED_TOP = 0.45;

/** v0.3.124 A planter as placed (from its economy state). */
export function placeOf(p: Pick<PlanterState, 'id' | 'size' | 'x' | 'z' | 'yaw'>): BedPlace {
  const d = planterDef(p.size);
  return { id: p.id, name: bedName(p.id), size: p.size, x: p.x, z: p.z, yaw: p.yaw, w: d.w, d: d.d };
}
/** v0.3.124 Every planter as placed. */
export const bedPlaces = (eco: Pick<EconomyState, 'planters'>): BedPlace[] => eco.planters.map(placeOf);

/** GAME TUNING: a planter's card opens when the one played is within this many metres of its frame. */
export const NEAR_BED = 1.3;

/** How far a point is from a planter's frame (0 inside it). */
export function distanceTo(b: BedPlace, p: { x: number; z: number }): number {
  const a = axes(b.yaw), dx = p.x - b.x, dz = p.z - b.z;
  const lx = Math.abs(dx * a.ux + dz * a.uz) - b.w / 2, lz = Math.abs(dx * a.vx + dz * a.vz) - b.d / 2;
  return Math.hypot(Math.max(0, lx), Math.max(0, lz));
}

/** The planter nearest a point within `range` of its frame, or null. */
export function nearestBed(places: readonly BedPlace[], p: { x: number; z: number }, range: number = NEAR_BED): BedPlace | null {
  let best: BedPlace | null = null, bestD = range;
  for (const b of places) {
    const d = distanceTo(b, p);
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

/** One planting's money in a planter of a size: what it sells for and its profit over its seeds (economyConfig's numbers). */
export function cropMoney(id: CropId, size: PlanterSize = 'medium'): { sale: number; profit: number } {
  const d = cropFor({ size }, id), sale = Math.round(d.yield * d.price * 100) / 100;
  return { sale, profit: Math.round((sale - d.seedCost) * 100) / 100 };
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
export function growStep(bed: Pick<BedState, 'crop' | 'plantedAt' | 'readyAt'>, now: number = Date.now()): number {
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

// ---- THE PLANTERS IN THE WORLD -----------------------------------------------------------------------------------------------

/** The crops' shared look (made once a visit, disposed on close). */
interface CropKit {
  readonly grow: THREE.MeshStandardMaterial;
  /** the ready crops: the same, glowing softly (its emissive pulses) */
  readonly ready: THREE.MeshStandardMaterial;
  readonly glow: THREE.MeshBasicMaterial;
  /** a size's ready glow */
  readonly glowGeo: Map<PlanterSize, THREE.PlaneGeometry>;
  /** crop + stage + size → its merged geometry (shared by every planter of that size) */
  readonly geos: Map<string, THREE.BufferGeometry>;
}

function makeKit(): CropKit {
  const grow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, flatShading: true });
  const ready = grow.clone();
  ready.emissive.setHex(0x3b4a12);
  const glow = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xd8ff7a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowGeo = new Map<PlanterSize, THREE.PlaneGeometry>();
  for (const size of Object.keys(ECONOMY.planters) as PlanterSize[]) {
    const d = planterDef(size), g = new THREE.PlaneGeometry(d.w + 0.2, d.d + 0.25);
    g.rotateX(-Math.PI / 2);
    glowGeo.set(size, g);
  }
  return { grow, ready, glow, glowGeo, geos: new Map() };
}

/**
 * A PLANTER'S FRAME, one size (planter-local metres, its middle on the ground): graphite walls with an orange line along
 * each long side and soil inside, as the Homestead's raised beds were drawn. Two geometries: the frame and soil (vertex
 * colours), and the orange lines (an unlit glow).
 */
function frameGeometry(size: PlanterSize): { body: THREE.BufferGeometry; line: THREE.BufferGeometry } {
  const { w, d } = planterDef(size);
  const body: THREE.BufferGeometry[] = [], line: THREE.BufferGeometry[] = [];
  const box = (out: THREE.BufferGeometry[], c: number, bw: number, bh: number, bd: number, x: number, y: number, z: number): void => { out.push(piece(new THREE.BoxGeometry(bw, bh, bd), c, x, y, z)); };
  const G = 0x2b3038, SOIL = 0x4a3324;
  box(body, G, w, 0.45, 0.06, 0, 0.225, -d / 2 + 0.03); box(body, G, w, 0.45, 0.06, 0, 0.225, d / 2 - 0.03);
  box(body, G, 0.06, 0.45, d, -w / 2 + 0.03, 0.225, 0); box(body, G, 0.06, 0.45, d, w / 2 - 0.03, 0.225, 0);
  box(body, SOIL, w - 0.1, 0.04, d - 0.1, 0, 0.37, 0);
  for (const s of [-1, 1]) box(line, 0xff8a1e, w - 0.1, 0.025, 0.008, 0, 0.33, s * (d / 2 + 0.004));
  const b = mergeGeometries(body, false)!, l = mergeGeometries(line, false)!;
  for (const g of [...body, ...line]) g.dispose();
  return { body: b, line: l };
}

/** THE FRAMES: one instanced draw per size for the frames, one for their lines (all planters of that size). */
class Frames {
  readonly group = new THREE.Group();
  private readonly body: THREE.MeshStandardMaterial;
  private readonly line: THREE.MeshBasicMaterial;
  readonly geos = new Map<PlanterSize, { body: THREE.BufferGeometry; line: THREE.BufferGeometry }>();
  private meshes: THREE.InstancedMesh[] = [];

  constructor() {
    this.group.name = 'career planter frames';
    this.body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 });
    this.line = new THREE.MeshBasicMaterial({ color: 0xff8a1e });
    for (const size of Object.keys(ECONOMY.planters) as PlanterSize[]) this.geos.set(size, frameGeometry(size));
  }

  /** Every planter drawn where it stands (rebuilt only when planters come, go or move). */
  set(places: readonly BedPlace[], skip: BedId | null): void {
    for (const m of this.meshes) { this.group.remove(m); m.dispose(); }
    this.meshes = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
    for (const [size, g] of this.geos) {
      const list = places.filter((p) => p.size === size && p.id !== skip);
      if (!list.length) continue;
      for (const [geo, mat] of [[g.body, this.body], [g.line, this.line]] as const) {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((p, i) => im.setMatrixAt(i, m4.compose(at.set(p.x, 0, p.z), q.setFromAxisAngle(up, p.yaw), one)));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.name = `planters ${size}`;
        this.meshes.push(im);
        this.group.add(im);
      }
    }
  }

  dispose(): void {
    for (const m of this.meshes) m.dispose();
    this.meshes = [];
    for (const g of this.geos.values()) { g.body.dispose(); g.line.dispose(); }
    this.body.dispose(); this.line.dispose();
    this.group.removeFromParent();
  }
}

class BedView {
  readonly group = new THREE.Group();
  private crop: THREE.Mesh | null = null;
  private readonly glow: THREE.Mesh;
  stage: CropStage | null = null;
  cropId: CropId | null = null;
  /** v0.3.120 the growth step drawn (growStep), or null before the first */
  step: number | null = null;

  constructor(public place: BedPlace, private readonly kit: CropKit) {
    this.group.name = `career ${place.id}`;
    this.glow = new THREE.Mesh(kit.glowGeo.get(place.size)!, kit.glow);
    this.glow.position.y = 0.01;
    this.glow.visible = false;
    this.glow.renderOrder = 3;
    this.group.add(this.glow);
    this.moveTo(place);
  }

  /** v0.3.124 stood where its planter now is (moved or turned) */
  moveTo(place: BedPlace): void {
    this.place = place;
    // (a hair over the soil: nothing of it in the soil's own plane)
    this.group.position.set(place.x, SOIL_TOP + 0.004, place.z);
    this.group.rotation.y = place.yaw;
  }

  /** Drawn as this planter is now: rebuilt only when its crop or growth step changed. Returns whether it changed. */
  show(bed: BedState, now: number): boolean {
    const stage = stageOf(bed, now), step = growStep(bed, now);
    if (step === this.step && bed.crop === this.cropId) return false;
    this.stage = stage; this.step = step; this.cropId = bed.crop;
    if (this.crop) { this.group.remove(this.crop); this.crop = null; }
    if (bed.crop && step >= 0) {
      const key = `${bed.crop}:${step}:${this.place.size}`;
      let geo = this.kit.geos.get(key);
      // (at most GROW_STEPS + 1 small geometries a crop and size, kept for the visit and disposed on close)
      if (!geo) { geo = cropGeometry(bed.crop, step, this.place.w, this.place.d); this.kit.geos.set(key, geo); }
      this.crop = new THREE.Mesh(geo, stage === 'ready' ? this.kit.ready : this.kit.grow);
      this.crop.name = `${this.place.id} ${bed.crop} ${stage}`;
      this.group.add(this.crop);
    }
    this.glow.visible = stage === 'ready';
    return true;
  }

  dispose(): void { this.group.removeFromParent(); this.group.clear(); }
}

// ---- THE PLANTER CARD -------------------------------------------------------------------------------------------------------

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
 * v0.3.122 A PLANTER'S JOB ON ITS WAY (Joshua, 2026-12-15: "one of the characters should actually walk over to the planter and
 * perform the requested task"): asked from the card, done by whoever the Homestead sends (CareerContext `farmJob`); the
 * planting or harvest happens when they finish. One a planter; it lasts until done or dropped. v0.3.124: it HOLDS the
 * planter in the economy (no bot starts there meanwhile), let go when done or dropped.
 */
export interface BedJob { readonly kind: 'plant' | 'harvest'; readonly crop: CropId; readonly bed: string; who: string | null; working: boolean; workFrom: number; readonly seconds: number }
/** GAME TUNING: how long the work at the planter takes (real seconds), once they are there */
export const FARM_WORK = Object.freeze({ plantSeconds: 4, harvestSeconds: 5, standOff: 0.42, reachIn: 0.12 });
const jobs = new Map<BedId, BedJob>();
/**
 * v0.3.122 THE FARM'S JOBS IN THE CAREER'S ACTIVITY LOG (activityLog.ts): each job ONE entry, by its planter, moving on in
 * place -- waiting for someone free, heading out, planting or harvesting (its bar), then done with its result.
 */
function logJobs(log: ActivityLog | undefined, now: number): void {
  if (!log) return;
  for (const [bedId, j] of jobs) {
    const d = cropDef(j.crop), what = j.kind === 'plant' ? `Plant ${d.name.toLowerCase()}` : `Harvest ${d.name.toLowerCase()}`;
    const title = `${j.who ? `${j.who} · ` : ''}${j.bed} · ${what}`;
    if (!j.who) log.set(`job:${bedId}`, { icon: d.icon, title, text: 'Waiting for someone free', state: 'wait', bar: 0 });
    else if (!j.working) log.set(`job:${bedId}`, { icon: d.icon, title, text: 'Heading out', state: 'go', bar: 0 });
    else { const k = Math.min(1, (now - j.workFrom) / 1000 / j.seconds); log.set(`job:${bedId}`, { icon: d.icon, title, text: `${j.kind === 'plant' ? 'Planting' : 'Harvesting'} · ${Math.round(k * 100)}%`, state: 'work', bar: k }); }
  }
}

/** Where someone stands to work a planter (beside a long side: the one nearer `from`), and the soil they work at. */
export function bedWorkSpot(place: BedPlace, from?: { x: number; z: number }): { spot: { x: number; z: number }; at: { x: number; z: number } } {
  return workSpot(place, FARM_WORK.standOff, FARM_WORK.reachIn, from);
}

const POLICIES: readonly CropPolicy[] = ['lettuce', 'carrots', 'tomatoes', 'random'];
const policyIcon = (p: CropPolicy): string => (p === 'random' ? '🎲' : cropDef(p).icon);
const policyName = (p: CropPolicy): string => (p === 'random' ? 'Random' : cropDef(p).name);

class BedCard {
  readonly root: HTMLDivElement;
  private readonly title: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly body: HTMLDivElement;
  private readonly botLine: HTMLDivElement;
  private readonly manage: HTMLDivElement;
  /** the planter shown (null: closed) */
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
    this.manage = el('div', 'fm-manage', this.root);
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

  /** The card as the planter is now (the body redrawn only when its state changed; the bar and time every call). */
  update(now: number): void {
    const place = this.bed;
    if (!place) return;
    const eco = this.ctx.economy, bed = planterOf(eco, place.id);
    if (!bed) { this.onClose(); return; }
    const stage = stageOf(bed, now), botJob = jobOn(eco, place.id);
    const crew = botJob ? eco.bots.filter((b) => b.job === botJob.id) : [];
    const afford = CROPS.map((c) => (eco.cash >= cropFor(bed, c).seedCost ? 1 : 0)).join('');
    const job = jobs.get(place.id);
    const key = `${stage}|${bed.crop}|${afford}|${bed.manage}|${bed.policy}|${botJob ? `${botJob.kind}${crew.map((b) => b.id).join()}` : ''}|${eco.tutorialGrowUsed}|${job ? `${job.kind}${job.who}${job.working}` : ''}`;
    if (key !== this.drawn) { this.drawn = key; this.draw(place, eco, bed, stage); }
    if (this.bar && bed.crop && stage !== 'ready') {
      const g = growth(bed, now);
      this.bar.style.width = `${Math.round(g * 100)}%`;
      if (this.barText) this.barText.textContent = `${Math.floor(g * 100)}% · ${timeLeft((bed.readyAt - now) / 1000)} left`;
    }
  }

  private draw(place: BedPlace, eco: EconomyState, bed: PlanterState, stage: CropStage): void {
    this.title.textContent = place.name;
    this.body.replaceChildren();
    this.bar = this.barText = null;
    this.root.dataset.stage = stage;
    const job = jobs.get(place.id), botJob = jobOn(eco, place.id);
    const size = planterDef(bed.size).name;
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
    } else if (botJob) {
      // (v0.3.124 a bot is on it: the family waits for it)
      const d = cropDef(botJob.crop), crew = eco.bots.filter((b) => b.job === botJob.id).map((b) => b.id.replace('bot-', 'Bot '));
      this.sub.textContent = `${size} · ${botJob.kind === 'plant' ? 'a bot is planting' : 'a bot is harvesting'}`;
      const row = el('div', 'fm-growing', this.body);
      el('span', 'fm-crop-icon', row, '🤖');
      const info = el('div', 'fm-growing-info', row);
      el('b', '', info, `${crew.join(' + ') || 'A bot'} ${botJob.kind === 'plant' ? `planting ${d.name.toLowerCase()}` : `harvesting ${d.name.toLowerCase()}`}`);
      el('span', 'fm-bar-text', info, 'You can work it by hand once the bot is done.');
    } else if (!bed.crop) {
      this.sub.textContent = `${size} · empty soil · choose a crop`;
      const list = el('div', 'fm-crops', this.body);
      for (const id of CROPS) {
        const d = cropFor(bed, id), m = cropMoney(id, bed.size), first = !eco.tutorialGrowUsed;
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
      const d = cropFor(bed, bed.crop);
      const row = el('div', 'fm-growing', this.body);
      el('span', 'fm-crop-icon', row, d.icon);
      const info = el('div', 'fm-growing-info', row);
      el('b', '', info, d.name);
      if (stage === 'ready') {
        this.sub.textContent = `${size} · ready to harvest`;
        el('span', 'fm-ready', info, `✨ Ready · ${d.yield} × ${money(d.price)} = ${money(d.yield * d.price)}`);
        const b = el('button', 'fm-harvest', this.body, `Harvest ${d.yield} ${d.icon}`);
        b.type = 'button';
        onTap(b, () => this.harvest(place));
      } else {
        this.sub.textContent = `${size} · growing · ${stage === 'seedling' ? 'seedlings' : stage === 'young' ? 'young plants' : 'nearly there'}`;
        const track = el('div', 'fm-bar', info);
        this.bar = el('i', '', track);
        this.barText = el('span', 'fm-bar-text', info);
      }
    }
    // (v0.3.124 its management and what an Auto Bot plants next: the player's, any time)
    this.manage.replaceChildren();
    const seg = el('div', 'fm-seg', this.manage);
    for (const m of ['manual', 'auto'] as const) {
      const b = el('button', `fm-seg-btn${bed.manage === m ? ' is-on' : ''}`, seg, m === 'manual' ? '✋ Manual' : '🤖 Auto Bot');
      b.type = 'button';
      onTap(b, () => { setManage(eco, place.id, m); this.ctx.saveNow(); this.update(Date.now()); });
    }
    const picks = el('div', 'fm-policy', this.manage);
    for (const p of POLICIES) {
      const b = el('button', `fm-pol${bed.policy === p ? ' is-on' : ''}`, picks, policyIcon(p));
      b.type = 'button'; b.title = policyName(p); b.setAttribute('aria-label', `Bots plant ${policyName(p)}`);
      onTap(b, () => { setPolicy(eco, place.id, p); this.ctx.saveNow(); this.update(Date.now()); });
    }
    this.botLine.hidden = false;
    this.botLine.textContent = bed.manage === 'auto'
      ? (eco.bots.length ? `🤖 Any free bot tends it · plants ${policyIcon(bed.policy)} ${policyName(bed.policy)} next` : `🤖 Auto Bot · no bots yet (Farm Office) · plants ${policyIcon(bed.policy)} ${policyName(bed.policy)}`)
      : `✋ Only the family works it · bots would plant ${policyIcon(bed.policy)} ${policyName(bed.policy)}`;
  }

  /**
   * v0.3.122 Send someone to do it (the Homestead's `farmJob`): it is done when they finish at the planter. Without one (a
   * test page) it is done at once, as before. v0.3.124: the planter is held for them (no bot starts there meanwhile).
   */
  private send(place: BedPlace, kind: 'plant' | 'harvest', crop: CropId, done: () => void): void {
    const eco = this.ctx.economy;
    if (!this.ctx.farmJob) { done(); return; }
    if (jobs.has(place.id)) return;
    if (!hold(eco, place.id)) { this.ctx.notice(`A bot is working ${place.name}: wait for it to finish`, 2); return; }
    const d = cropDef(crop), seconds = kind === 'plant' ? FARM_WORK.plantSeconds : FARM_WORK.harvestSeconds;
    const job: BedJob = { kind, crop, bed: place.name, who: null, working: false, workFrom: 0, seconds };
    jobs.set(place.id, job);
    const where = bedWorkSpot(place, this.ctx.playerAt());
    const sent = this.ctx.farmJob({
      bed: place.id, what: kind === 'plant' ? `Planting ${d.name.toLowerCase()}` : `Harvesting ${d.name.toLowerCase()}`,
      spot: where.spot, at: where.at, seconds,
      assigned: (who) => { job.who = who || null; job.working = false; this.update(Date.now()); },
      arrived: () => { job.working = true; job.workFrom = Date.now(); this.update(Date.now()); },
      finish: () => { jobs.delete(place.id); this.doneBy = job.who ?? ''; done(); this.doneBy = ''; release(eco, place.id); this.update(Date.now()); },
      dropped: (why) => { jobs.delete(place.id); release(eco, place.id); this.ctx.notice(`${job.who ?? 'No one'} couldn't ${kind} ${place.name}${why ? ` (${why})` : ''}`, 2.2); this.update(Date.now()); },
    });
    if (!sent) { jobs.delete(place.id); release(eco, place.id); this.ctx.notice(`No one can get to ${place.name} right now`, 2); }
    this.update(Date.now());
  }

  /** (who finished the job being completed now, for its task card) */
  private doneBy = '';

  /** v0.3.122 a finished job's entry in the activity log (its own, moved on to done), or a notice (nobody sent: a test page) */
  private told(bedId: BedId, place: string, icon: string, what: string, text: string): void {
    if (this.ctx.log && this.ctx.farmJob) this.ctx.log.set(`job:${bedId}`, { icon, title: `${this.doneBy ? `${this.doneBy} · ` : ''}${place} · ${what}`, text: `Complete · ${text}`, state: 'done', bar: 1 });
    else this.ctx.notice(`${icon} ${what}: ${text}`, 2.4);
  }

  private plant(place: BedPlace, crop: CropId): void {
    const bed = planterOf(this.ctx.economy, place.id);
    if (!bed) return;
    const d = cropFor(bed, crop);
    if (this.ctx.economy.cash < d.seedCost) { this.ctx.notice(`Not enough cash for ${d.name} seeds (${money(d.seedCost)})`, 2); return; }
    this.send(place, 'plant', crop, () => this.plantNow(place, crop));
  }

  private plantNow(place: BedPlace, crop: CropId): void {
    const eco = this.ctx.economy, bed = planterOf(eco, place.id);
    if (!bed) return;
    const d = cropFor(bed, crop);
    const r = plant(eco, place.id, crop);
    if (r === 'ok') {
      this.told(place.id, place.name, d.icon, `Plant ${d.name.toLowerCase()}`, `ready in ${growTime((bed.readyAt - bed.plantedAt) / 1000)}`);
      storyTrigger({ type: 'planted', what: crop });
      this.ctx.saveNow();
    } else if (r === 'cash') this.ctx.notice(`Not enough cash for ${d.name} seeds (${money(d.seedCost)})`, 2);
    this.update(Date.now());
  }

  private harvest(place: BedPlace): void {
    const crop = planterOf(this.ctx.economy, place.id)?.crop;
    if (!crop) return;
    this.send(place, 'harvest', crop, () => this.harvestNow(place));
  }

  private harvestNow(place: BedPlace): void {
    const crop = planterOf(this.ctx.economy, place.id)?.crop;
    // (the count flies up from the card if it's open, else from the middle of the screen)
    const rect = !this.root.hidden ? this.root.getBoundingClientRect() : new DOMRect(innerWidth / 2 - 40, innerHeight * 0.55, 80, 30);
    const n = harvest(this.ctx.economy, place.id);
    if (!crop || !n) return;
    const d = cropDef(crop);
    this.onHarvested(rect, crop, n);
    this.told(place.id, place.name, d.icon, `Harvest ${d.name.toLowerCase()}`, `${n} into the stock`);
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

// ---- BUILD MODE: the ghost planter, dragged, turned and placed ------------------------------------------------------------

/** v0.3.124 the Farm Office's Build tab asks for a planter of a size to be placed (window event: farmOffice.ts). */
export const FARM_BUILD_EVENT = 'totl:farm-build';

interface Placing {
  size: PlanterSize;
  /** a planter being moved (null: a new one being bought) */
  moving: BedId | null;
  x: number; z: number; yaw: number;
  why: ReturnType<typeof canPlace>;
}

class Builder {
  readonly group = new THREE.Group();
  private readonly okMat: THREE.MeshBasicMaterial;
  private readonly badMat: THREE.MeshBasicMaterial;
  private readonly lineMat: THREE.MeshBasicMaterial;
  private ghost: THREE.Group | null = null;
  private readonly bar: HTMLDivElement;
  private readonly info: HTMLElement;
  private readonly why: HTMLElement;
  private readonly place: HTMLButtonElement;
  placing: Placing | null = null;
  /** the finger dragging the ghost (null: none) */
  drag: { id: number; dx: number; dz: number } | null = null;

  constructor(private readonly ctx: CareerContext, private readonly frames: Frames, private readonly done: (p: Placing, ok: boolean) => void) {
    this.group.name = 'career planter ghost';
    this.okMat = new THREE.MeshBasicMaterial({ color: 0x3dff9a, transparent: true, opacity: 0.55, depthWrite: false });
    this.badMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.55, depthWrite: false });
    this.lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false });
    this.bar = el('div', 'fm-build', ctx.ui);
    this.bar.hidden = true;
    this.bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    const top = el('div', 'fm-build-top', this.bar);
    this.info = el('b', 'fm-build-info', top);
    this.why = el('span', 'fm-build-why', top);
    el('div', 'fm-build-hint', this.bar, 'Drag the planter to move it · ⟳ turns it');
    const row = el('div', 'fm-build-row', this.bar);
    const turn = el('button', 'fm-build-btn', row, '⟳ Rotate'); turn.type = 'button';
    onTap(turn, () => this.turn());
    const cancel = el('button', 'fm-build-btn is-cancel', row, '✕ Cancel'); cancel.type = 'button';
    onTap(cancel, () => this.finish(false));
    this.place = el('button', 'fm-build-btn is-ok', row, '✓ Place'); this.place.type = 'button';
    onTap(this.place, () => this.finish(true));
    ctx.world.add(this.group);
  }

  get on(): boolean { return !!this.placing; }

  /** Start placing: a new planter of `size` at (x, z), or one being moved/turned (`moving`). */
  start(size: PlanterSize, x: number, z: number, yaw: number, moving: BedId | null): void {
    this.placing = { size, moving, x: snap(x), z: snap(z), yaw: snapTurn(yaw), why: 'ok' };
    if (this.ghost) { this.group.remove(this.ghost); this.ghost = null; }
    const g = this.frames.geos.get(size)!;
    this.ghost = new THREE.Group();
    this.ghost.add(new THREE.Mesh(g.body, this.okMat), new THREE.Mesh(g.line, this.lineMat));
    this.ghost.renderOrder = 6;
    this.group.add(this.ghost);
    this.bar.hidden = false;
    this.check();
  }

  /** Move the ghost to a ground point (snapped). */
  moveTo(x: number, z: number): void {
    const p = this.placing;
    if (!p) return;
    const a = placeArea();
    p.x = snap(Math.max(a.x0 - 2, Math.min(a.x1 + 2, x)));
    p.z = snap(Math.max(a.z0 - 2, Math.min(a.z1 + 2, z)));
    this.check();
  }

  turn(): void {
    const p = this.placing;
    if (!p) return;
    p.yaw = snapTurn(p.yaw + PLACE.TURN);
    this.check();
  }

  /** Is (x, z) on the ghost (a little grown, for a finger)? */
  hits(x: number, z: number): boolean {
    const p = this.placing;
    return !!p && inside(footprint(p.size, p.x, p.z, p.yaw), x, z, 0.35);
  }

  private check(): void {
    const p = this.placing;
    if (!p || !this.ghost) return;
    p.why = canPlace(p.size, p.x, p.z, p.yaw, this.ctx.economy.planters, p.moving);
    this.ghost.position.set(p.x, 0.01, p.z);
    this.ghost.rotation.y = p.yaw;
    const ok = p.why === 'ok';
    (this.ghost.children[0] as THREE.Mesh).material = ok ? this.okMat : this.badMat;
    const def = planterDef(p.size), cash = this.ctx.economy.cash;
    const afford = p.moving || cash + 1e-9 >= def.price;
    this.info.textContent = p.moving ? `Move ${bedName(p.moving)}` : `${def.name} planter · ${money(def.price)}`;
    this.why.textContent = !afford ? `Need ${money(def.price - cash)} more` : whyText(p.why);
    this.why.className = `fm-build-why${ok && afford ? ' is-ok' : ''}`;
    this.place.disabled = !ok || !afford;
    this.place.textContent = p.moving ? '✓ Put here' : `✓ Place · ${money(def.price)}`;
  }

  private finish(ok: boolean): void {
    const p = this.placing;
    if (!p) return;
    if (ok && (p.why !== 'ok' || this.place.disabled)) return;
    this.placing = null;
    this.drag = null;
    this.bar.hidden = true;
    if (this.ghost) { this.group.remove(this.ghost); this.ghost = null; }
    this.done(p, ok);
  }

  cancel(): void { this.finish(false); }

  dispose(): void {
    this.bar.remove();
    this.group.removeFromParent();
    this.okMat.dispose(); this.badMat.dispose(); this.lineMat.dispose();
  }
}

// ---- PRESS AND HOLD: Move, Rotate, Sell ---------------------------------------------------------------------------------

class PlanterMenu {
  readonly root: HTMLDivElement;
  private id: BedId | null = null;

  constructor(private readonly ctx: CareerContext, private readonly act: (what: 'move' | 'rotate' | 'sell', id: BedId) => void) {
    this.root = el('div', 'fm-menu', ctx.ui);
    this.root.hidden = true;
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get open(): boolean { return !this.root.hidden; }

  show(id: BedId, sx: number, sy: number): void {
    const eco = this.ctx.economy, p = planterOf(eco, id);
    if (!p) return;
    this.id = id;
    this.root.replaceChildren();
    el('b', 'fm-menu-title', this.root, `${bedName(id)} · ${planterDef(p.size).name}`);
    const add = (label: string, fn: () => void, cls = ''): void => { const b = el('button', `fm-menu-btn ${cls}`, this.root, label); b.type = 'button'; onTap(b, fn); };
    add('✥ Move', () => this.pick('move'));
    add('⟳ Rotate', () => this.pick('rotate'));
    add(`$ Sell · ${money(planterRefund(p))}`, () => this.confirmSell(), 'is-sell');
    add('✕', () => this.hide(), 'is-x');
    const u = this.ctx.ui.getBoundingClientRect();
    this.root.hidden = false;
    const r = this.root.getBoundingClientRect();
    this.root.style.left = `${Math.max(8, Math.min(u.width - r.width - 8, sx - u.left - r.width / 2))}px`;
    this.root.style.top = `${Math.max(60, Math.min(u.height - r.height - 8, sy - u.top - r.height - 24))}px`;
  }

  private pick(what: 'move' | 'rotate'): void { const id = this.id; this.hide(); if (id) this.act(what, id); }

  /** Selling: a warning first when a crop would be lost (Trello 03.10). */
  private confirmSell(): void {
    const id = this.id, p = id ? planterOf(this.ctx.economy, id) : null;
    if (!id || !p) { this.hide(); return; }
    this.root.replaceChildren();
    el('b', 'fm-menu-title', this.root, `Sell ${bedName(id)} for ${money(planterRefund(p))}?`);
    if (p.crop) el('div', 'fm-menu-warn', this.root, `⚠ The ${cropDef(p.crop).name.toLowerCase()} growing in it will be lost.`);
    else el('div', 'fm-menu-note', this.root, `Half of the ${money(p.paid)} it cost.`);
    const row = el('div', 'fm-menu-row', this.root);
    const yes = el('button', 'fm-menu-btn is-sell', row, 'Sell'); yes.type = 'button';
    onTap(yes, () => { this.hide(); this.act('sell', id); });
    const no = el('button', 'fm-menu-btn', row, 'Keep it'); no.type = 'button';
    onTap(no, () => this.hide());
  }

  hide(): void { this.root.hidden = true; this.id = null; }
  dispose(): void { this.root.remove(); }
}

// ---- THE MODULE -------------------------------------------------------------------------------------------------------------

/** GAME TUNING: how often the planters' stages are checked (seconds) and the open card's time refreshed. */
const CHECK_EVERY = 0.5, CARD_EVERY = 0.25;
/** A tap: moves under this many pixels and lifts within this long (the stage's own numbers: stage.ts TAP_SLOP); a press and hold: this long. */
const TAP_SLOP = 12, TAP_SECONDS = 0.35, HOLD_SECONDS = 0.55;

class FarmModule implements CareerModule {
  readonly id = 'farm';
  private ctx: CareerContext | null = null;
  private places: BedPlace[] = [];
  private kit: CropKit | null = null;
  private frames: Frames | null = null;
  private views = new Map<BedId, BedView>();
  private readonly group = new THREE.Group();
  private card: BedCard | null = null;
  private builder: Builder | null = null;
  private menu: PlanterMenu | null = null;
  private tasksT = 0;
  private bots: FarmBots | null = null;
  private grid: FarmGrid | null = null;
  private stopEconomy: (() => void) | null = null;
  private checkT = 0;
  private cardT = 0;
  private time = 0;
  /** the card opened by a tap (stays until closed or another tap); else the planter the one played stands by */
  private tapped: BedId | null = null;
  /** a planter whose card was closed by hand while standing by it: not reopened until they walk away */
  private dismissed: BedId | null = null;
  private tapFrom: { id: number; x: number; y: number; t: number; on: BedId | null } | null = null;
  private wasStrategy = false;
  private host: HTMLElement | null = null;
  private readonly ray = new THREE.Raycaster();

  open(ctx: CareerContext): void {
    this.ctx = ctx;
    this.tapped = this.dismissed = null;
    this.tapFrom = null;
    this.wasStrategy = false;
    this.kit = makeKit();
    this.frames = new Frames();
    this.group.name = 'career farm planters';
    this.group.add(this.frames.group);
    ctx.world.add(this.group);
    this.syncPlanters();
    this.card = new BedCard(ctx, () => this.closeCard(), (from, crop, n) => flyCount(ctx.ui, from, `+${n} ${cropDef(crop).icon}`));
    this.builder = new Builder(ctx, this.frames, (p, ok) => this.placed(p, ok));
    this.menu = new PlanterMenu(ctx, (what, id) => this.menuAct(what, id));
    this.bots = new FarmBots(ctx);
    this.grid = new FarmGrid(ctx);
    this.stopEconomy = onEconomy((e) => {
      if (e.type === 'bed') this.refreshBeds();
      else if (e.type === 'planters') this.syncPlanters();
      else if (e.type === 'production') { this.refreshBeds(); this.bots?.production(e.report); }
      else if (e.type === 'bots') this.bots?.sync();
      if (e.type !== 'cash' || this.card?.bed) this.card?.update(Date.now());
    });
    addEventListener(FARM_BUILD_EVENT, this.onBuild);
    // (taps on the picture: the stage's own rule, on the stage itself, so a planter or a section can be tapped; build
    //  mode's drag is caught first, so the camera does not move with it)
    this.host = ctx.ui.parentElement;
    this.host?.addEventListener('pointerdown', this.onDown, true);
    this.host?.addEventListener('pointermove', this.onMove, true);
    this.host?.addEventListener('pointerup', this.onUp, true);
    this.host?.addEventListener('pointercancel', this.onCancel, true);
  }

  frame(dt: number, ctx: CareerContext): void {
    this.time += dt;
    const now = Date.now();
    this.checkT += dt;
    if (this.checkT >= CHECK_EVERY) { this.checkT = 0; this.refreshBeds(now); }
    // (the ready planters' soft pulse: one shared material)
    if (this.kit) {
      const p = 0.5 + 0.5 * Math.sin(this.time * 3);
      this.kit.glow.opacity = 0.22 + 0.3 * p;
      this.kit.ready.emissiveIntensity = 0.55 + 0.6 * p;
    }
    // (a press held on a planter: its menu)
    if (this.tapFrom?.on && !this.builder?.on && (performance.now() - this.tapFrom.t) / 1000 >= HOLD_SECONDS) {
      const f = this.tapFrom;
      this.tapFrom = null;
      this.card?.close();
      this.tapped = null;
      this.menu?.show(f.on!, f.x, f.y);
    }
    // THE CARD: a tapped planter's, else the one the one played stands by (not in the strategy view, not while building)
    const card = this.card!;
    const strategy = ctx.strategyOn();
    if (strategy !== this.wasStrategy) { this.wasStrategy = strategy; if (strategy) this.tapped = null; }
    const quiet = strategy || !!this.builder?.on || !!this.menu?.open;
    const near = quiet ? null : nearestBed(this.places, ctx.playerAt());
    if (this.dismissed && near?.id !== this.dismissed) this.dismissed = null;
    const tappedPlace = this.tapped && !this.builder?.on ? this.places.find((p) => p.id === this.tapped) ?? null : null;
    const want = tappedPlace ?? (near && near.id !== this.dismissed ? near : null);
    if (want && card.bed?.id !== want.id) card.open(want);
    else if (!want && card.bed) card.close();
    this.cardT += dt;
    if (card.bed && this.cardT >= CARD_EVERY) { this.cardT = 0; card.update(now); }
    // (v0.3.122 the jobs in the activity log: their bars about 8 times a second, their lines when a job moves on)
    this.tasksT += dt;
    if (this.tasksT >= 0.12) { this.tasksT = 0; logJobs(ctx.log, now); }
    this.bots?.frame(dt, now);
    this.grid?.frame(dt);
  }

  close(ctx: CareerContext): void {
    this.stopEconomy?.(); this.stopEconomy = null;
    removeEventListener(FARM_BUILD_EVENT, this.onBuild);
    this.host?.removeEventListener('pointerdown', this.onDown, true);
    this.host?.removeEventListener('pointermove', this.onMove, true);
    this.host?.removeEventListener('pointerup', this.onUp, true);
    this.host?.removeEventListener('pointercancel', this.onCancel, true);
    this.host = null;
    this.card?.root.remove(); this.card = null;
    this.builder?.dispose(); this.builder = null;
    this.menu?.dispose(); this.menu = null;
    // (v0.3.122 a job not finished is let go: nothing was charged for it; v0.3.124 and its hold)
    for (const id of jobs.keys()) release(ctx.economy, id);
    jobs.clear();
    this.bots?.dispose(); this.bots = null;
    this.grid?.dispose(); this.grid = null;
    PLANTER_POOL.set([]);
    for (const v of this.views.values()) v.dispose();
    this.views.clear();
    this.frames?.dispose(); this.frames = null;
    ctx.world.remove(this.group);
    this.group.clear();
    if (this.kit) {
      for (const g of this.kit.geos.values()) g.dispose();
      this.kit.grow.dispose(); this.kit.ready.dispose();
      this.kit.glow.map?.dispose(); this.kit.glow.dispose();
      for (const g of this.kit.glowGeo.values()) g.dispose();
      this.kit = null;
    }
    this.places = [];
    this.ctx = null;
  }

  /** v0.3.124 the planters drawn and in everyone's way as the economy has them (a planter came, went or moved). */
  private syncPlanters(): void {
    const ctx = this.ctx, kit = this.kit;
    if (!ctx || !kit) return;
    this.places = bedPlaces(ctx.economy);
    const moving = this.builder?.placing?.moving ?? null;
    this.frames?.set(this.places, moving);
    for (const [id, v] of this.views) if (!this.places.some((p) => p.id === id)) { v.dispose(); this.views.delete(id); }
    for (const p of this.places) {
      let v = this.views.get(p.id);
      if (!v) { v = new BedView(p, kit); this.views.set(p.id, v); this.group.add(v.group); }
      else v.moveTo(p);
      v.group.visible = p.id !== moving;
    }
    PLANTER_POOL.set(this.places.filter((p) => p.id !== moving).map((p) => ({ id: p.id, x: p.x, z: p.z, w: p.w, d: p.d, yaw: p.yaw })));
    this.refreshBeds();
    this.bots?.setPlaces(this.places);
    if (this.tapped && !this.places.some((p) => p.id === this.tapped)) this.tapped = null;
  }

  /** Every planter drawn as it is now (each rebuilt only if its stage changed). */
  private refreshBeds(now: number = Date.now()): void {
    const eco = this.ctx?.economy;
    if (!eco) return;
    for (const p of eco.planters) this.views.get(p.id)?.show(p, now);
  }

  private closeCard(): void {
    const shown = this.card?.bed?.id ?? null;
    if (this.tapped) this.tapped = null;
    else if (shown) this.dismissed = shown;
    this.card?.close();
  }

  // ---- build mode ----
  /** The Farm Office's Build tab: a planter of a size to place, in front of the one played. */
  private readonly onBuild = (e: Event): void => {
    const size = (e as CustomEvent<{ size: PlanterSize }>).detail?.size;
    const ctx = this.ctx;
    if (!ctx || !size || !this.builder) return;
    // (v0.3.133 the chapter's limit: nothing to place)
    const gate = planterGate(ctx.economy);
    if (gate) { ctx.notice(`🔒 More planters: ${gate}`, 2.4); return; }
    this.menu?.hide();
    this.card?.close(); this.tapped = null;
    const at = this.freeSpot(size, ctx.playerAt());
    this.builder.start(size, at.x, at.z, 0, null);
  };

  /** Somewhere a planter of `size` fits near a point (the nearest free spot on a 1 m spiral), else the point. */
  private freeSpot(size: PlanterSize, from: { x: number; z: number }): { x: number; z: number } {
    const others = this.ctx!.economy.planters;
    for (let r = 2; r < 26; r += 1) {
      for (let k = 0; k < Math.max(8, r * 6); k++) {
        const a = (k / Math.max(8, r * 6)) * Math.PI * 2, x = snap(from.x + Math.cos(a) * r), z = snap(from.z + Math.sin(a) * r);
        if (canPlace(size, x, z, 0, others) === 'ok') return { x, z };
      }
    }
    return from;
  }

  /** The ghost let go: bought and placed, moved, or nothing. */
  private placed(p: Placing, ok: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ok && p.moving) {
      movePlanter(ctx.economy, p.moving, p.x, p.z, p.yaw);
      ctx.notice(`${bedName(p.moving)} moved`, 1.6);
      ctx.saveNow();
    } else if (ok) {
      const gate = planterGate(ctx.economy), made = buyPlanter(ctx.economy, p.size, p.x, p.z, p.yaw);
      if (!made && gate) ctx.notice(`🔒 More planters: ${gate}`, 2.4);
      else if (!made) ctx.notice(`Not enough money for a ${planterDef(p.size).name.toLowerCase()} planter`, 2);
      else {
        ctx.notice(`${planterDef(p.size).name} planter placed · ${money(made.paid)}`, 2);
        storyTrigger({ type: 'planter-bought', what: p.size });
        ctx.saveNow();
        this.tapped = made.id;
      }
    }
    this.syncPlanters();
  }

  private menuAct(what: 'move' | 'rotate' | 'sell', id: BedId): void {
    const ctx = this.ctx, p = ctx ? planterOf(ctx.economy, id) : null;
    if (!ctx || !p || !this.builder) return;
    if (what === 'sell') {
      if (jobs.has(id)) { ctx.notice(`Someone is working ${bedName(id)}: wait for them`, 2); return; }
      const back = sellPlanter(ctx.economy, id);
      if (back !== null) { ctx.notice(`${bedName(id)} sold · ${money(back)} back`, 2); ctx.saveNow(); }
      return;
    }
    if (jobs.has(id)) { ctx.notice(`Someone is working ${bedName(id)}: wait for them`, 2); return; }
    this.builder.start(p.size, p.x, p.z, p.yaw + (what === 'rotate' ? PLACE.TURN : 0), id);
    this.syncPlanters();
  }

  // ---- the picture: taps, press and hold, and build mode's drag ----
  /** The ground point (y 0) under a screen point, or null. */
  private ground(clientX: number, clientY: number, y = 0): { x: number; z: number } | null {
    const ctx = this.ctx;
    if (!ctx || !this.host) return null;
    const canvas = this.host.querySelector('canvas') ?? this.host;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const cam = ctx.camera();
    cam.updateMatrixWorld();
    this.ray.setFromCamera(ndc, cam);
    const d = this.ray.ray.direction, o = this.ray.ray.origin;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = (y - o.y) / d.y;
    return t > 0 ? { x: o.x + d.x * t, z: o.z + d.z * t } : null;
  }

  /** The planter under a screen point (its top), or null. */
  private planterAt(clientX: number, clientY: number): BedPlace | null {
    for (const y of [BED_TOP, 0]) {
      const g = this.ground(clientX, clientY, y);
      if (!g) continue;
      const hit = this.places.find((p) => inside(footprint(p.size, p.x, p.z, p.yaw), g.x, g.z, 0.08));
      if (hit) return hit;
    }
    return null;
  }

  private onPicture(e: PointerEvent): boolean {
    const t = e.target as HTMLElement;
    return t === this.host || t.classList.contains('hs-canvas') || t.classList.contains('hs-ui') || t.tagName === 'CANVAS';
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (!this.onPicture(e)) return;
    const b = this.builder;
    if (b?.on) {
      const g = this.ground(e.clientX, e.clientY);
      if (g && b.hits(g.x, g.z) && e.isPrimary) {
        // (the finger on the ghost: it drags the ghost, not the camera)
        b.drag = { id: e.pointerId, dx: b.placing!.x - g.x, dz: b.placing!.z - g.z };
        try { this.host?.setPointerCapture(e.pointerId); } catch { /* (not capturable) */ }
        e.stopPropagation();
        e.preventDefault();
        return;
      }
    }
    if (this.menu?.open) this.menu.hide();
    this.tapFrom = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: b?.on ? null : this.planterAt(e.clientX, e.clientY)?.id ?? null } : null;
  };
  private readonly onMove = (e: PointerEvent): void => {
    const b = this.builder;
    if (b?.drag && b.drag.id === e.pointerId) {
      const g = this.ground(e.clientX, e.clientY);
      if (g) b.moveTo(g.x + b.drag.dx, g.z + b.drag.dz);
      e.stopPropagation();
      return;
    }
    const f = this.tapFrom;
    if (f && f.id === e.pointerId && Math.hypot(e.clientX - f.x, e.clientY - f.y) > TAP_SLOP) this.tapFrom = null;
  };
  private readonly onUp = (e: PointerEvent): void => {
    const b = this.builder;
    if (b?.drag && b.drag.id === e.pointerId) { b.drag = null; e.stopPropagation(); return; }
    const f = this.tapFrom;
    this.tapFrom = null;
    if (!f || f.id !== e.pointerId || (performance.now() - f.t) / 1000 > TAP_SECONDS) return;
    // (building: a tap on the ground puts the ghost there)
    if (b?.on) { const g = this.ground(f.x, f.y); if (g) b.moveTo(g.x, g.z); return; }
    this.tap(f.x, f.y);
  };
  private readonly onCancel = (): void => { this.tapFrom = null; if (this.builder) this.builder.drag = null; };

  /** A tap at a screen point: a planter's card, else (in the strategy view) a section's card; else the tapped card closes. */
  tap(clientX: number, clientY: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.host) return;
    const hit = this.planterAt(clientX, clientY);
    if (hit) {
      this.tapped = hit.id;
      this.dismissed = null;
      this.grid?.closeCard();
      return;
    }
    if (this.tapped) { this.tapped = null; this.card?.close(); }
    if (ctx.strategyOn()) {
      const canvas = this.host.querySelector('canvas') ?? this.host;
      const r = canvas.getBoundingClientRect();
      this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), ctx.camera());
      this.grid?.tap(this.ray.ray);
    }
  }

  /** For the browser check: the build mode's ghost, and placing it. */
  debug(): { placing: Placing | null; place(x: number, z: number, yaw?: number): void; confirm(): void; cancel(): void } {
    const b = this.builder;
    return {
      placing: b?.placing ?? null,
      place: (x, z, yaw) => { if (b?.placing) { if (yaw !== undefined) b.placing.yaw = snapTurn(yaw); b.moveTo(x, z); } },
      confirm: () => (b as unknown as { finish(ok: boolean): void } | null)?.finish(true),
      cancel: () => b?.cancel(),
    };
  }
}

/** THE CAREER'S FARM (careerLink.ts MODULES): the planters, the bots and the strategy grid. */
export const farm: CareerModule = new FarmModule();
