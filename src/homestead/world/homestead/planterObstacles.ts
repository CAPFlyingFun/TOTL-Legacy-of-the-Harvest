// ============================================================================
// planterObstacles.ts -- THE PLANTERS AS THINGS IN THE WAY (v0.3.124, Trello 03.10 "buildable smart planters").
//
// The Homestead's walls and walk grid (homeBlocks.ts HomeWalls, homeNav.ts HomeNav) are made once, when the Homestead
// opens; the career's planters come and go while it is open (bought, moved, turned, sold). So there is a fixed POOL of
// planter boxes, made once and shared by the walls and the walk grid: each one in use is a planter's box (solid, laid
// into the walk grid's moving layer, as the chairs that pull out are), the rest are parked far off and not solid.
// The farm (homestead/career/farmBeds.ts) sets them with `setPlanters`; the walk grid lays them again whenever
// `version` changes. Pure numbers, no three.js.
// ============================================================================
import type { Block } from '../home/homeBlocks';
import type { NavBox } from '../home/homeNav';
import { ECONOMY } from '../../../career/economyConfig';

/** A planter's box as the farm gives it: its id, middle, length, width and turn (world metres, radians). */
export interface PlanterBox { readonly id: string; readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly yaw: number }

/** Where an unused box waits: far outside any walk grid. */
const PARKED = -1e6;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

class PlanterPool {
  /** the boxes (walls and walk grid alike: a Block is a NavBox too), ECONOMY.maxPlanters of them */
  readonly boxes: Mutable<Block>[] = [];
  private used: boolean[] = [];
  version = 0;

  constructor(size: number) {
    for (let i = 0; i < size; i++) {
      const k = i;
      this.boxes.push({ cx: PARKED, cz: PARKED, hx: 0.01, hz: 0.01, cos: 1, sin: 0, view: false, objectId: `planter-slot-${i}`, door: false, reach: 0.02, solid: () => this.used[k] });
      this.used.push(false);
    }
  }

  /** The planters now (at most the pool's size; the rest parked). */
  set(list: readonly PlanterBox[]): void {
    this.boxes.forEach((b, i) => {
      const p = list[i];
      this.used[i] = !!p;
      if (!p) { Object.assign(b, { cx: PARKED, cz: PARKED, hx: 0.01, hz: 0.01, cos: 1, sin: 0, reach: 0.02, objectId: `planter-slot-${i}` }); return; }
      // (a box's frame, homeBlocks.ts: lx = dx cos − dz sin, so cos/sin of the planter's own turn put its x along its length)
      Object.assign(b, { cx: p.x, cz: p.z, hx: p.w / 2, hz: p.d / 2, cos: Math.cos(p.yaw), sin: Math.sin(p.yaw), reach: Math.hypot(p.w, p.d) / 2, objectId: p.id });
    });
    this.version++;
  }

  /** The walk grid's view of them (the same objects). */
  get nav(): readonly NavBox[] { return this.boxes; }
}

/** THE POOL (one for the game: the Homestead is open once at a time). */
export const PLANTER_POOL = new PlanterPool(ECONOMY.maxPlanters);
