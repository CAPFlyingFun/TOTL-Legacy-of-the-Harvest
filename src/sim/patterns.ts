/* =====================================================================
   Painting patterns (v0.3.21) — the AI's "mowing styles", adapted from
   Mow & Grow's mowing mind (src/mind/mowJob.ts: messy / nearest / neat).

     loose    random front-line tile (Mow & Grow "messy")
     runs     nearest front tile, then a run of shots ALONG the front
              in one direction before picking again ("nearest" + straight run)
     stripes  sweep the front in order, top→bottom then back up, like
              mowing rows; every other sweep goes on the DIAGONAL ("neat")
     rings    paint outward in a circle around where the commander stands,
              going round and round (Joshua's circular idea)
     drift    (v0.3.23) Perlin noise: a slowly moving map of "hot spots"
              over the arena; it works the hottest stretch of the nearby
              front, and as the hot spots drift, so does its painting

   Each commander picks its own pattern and switches to a different random
   one about once a minute (45–75 s), so the two teams don't mirror each
   other. Safety rules in ai.ts (paint under you, nearby enemies) come first.
   Pure functions over the match: no page or Three.js code.
   ===================================================================== */
import { CONFIG, type TeamId } from './config';
import type { Match } from './match';
import { Perlin } from './noise';

export type PaintPattern = 'loose' | 'runs' | 'stripes' | 'rings' | 'drift';
export const PAINT_PATTERNS: PaintPattern[] = ['loose', 'runs', 'stripes', 'rings', 'drift'];

/** Drift: size of the hot spots (smaller = bigger spots) and how fast they move. */
const DRIFT_SCALE = 0.35, DRIFT_SPEED = 0.2;

/** Per-commander pattern memory. */
export class PatternState {
  pattern: PaintPattern = 'loose';
  /** Seconds until the next random switch. */
  timer = 0;
  /** Dev / tests: force one pattern (null = switch at random). */
  lock: PaintPattern | null = null;
  private started = false;
  // runs
  runLeft = 0; runDir = 1; runAt: { c: number; r: number } | null = null;
  // stripes
  sweepDir = 1; diagonal = false; lastKey = -Infinity;
  /** The last tile this pattern picked (so the next 3x3 splash doesn't overlap it). */
  last: { c: number; r: number } | null = null;
  // rings
  ringCenter: { c: number; r: number } | null = null; ringAngle = 0;
  // drift (seeded from the match the first time it's used)
  noise: Perlin | null = null;

  /** Advance the switch timer; pick a new pattern when it runs out. */
  tick(m: Match, dt: number): void {
    if (this.lock) { if (this.pattern !== this.lock) this.set(this.lock); return; }
    this.timer -= dt;
    if (this.timer > 0) return;
    // first pick: any of them; later: always a different one
    const choices = this.started ? PAINT_PATTERNS.filter(p => p !== this.pattern) : PAINT_PATTERNS;
    this.started = true;
    this.set(choices[Math.floor(m.rand() * choices.length)] ?? 'loose');
    this.timer = 45 + m.rand() * 30;
  }

  set(p: PaintPattern): void {
    this.pattern = p;
    this.runLeft = 0; this.runAt = null;
    this.lastKey = -Infinity; this.ringCenter = null; this.ringAngle = 0; this.last = null;
  }
}

/** Share of the front tiles in range that count as "nearest" (v0.3.22). */
const NEAREST_SHARE = 0.33;

const cellOf = (m: Match, i: number) => ({ c: i % m.grid.cols, r: (i / m.grid.cols) | 0 });

/**
 * Pick the next target tile for this pattern from the front line within
 * `range` tiles of (x,y). Returns -1 if nothing can be hit.
 */
export function pickByPattern(m: Match, st: PatternState, team: TeamId, x: number, y: number, range: number,
  focus: { x: number; y: number } | null = null): number {
  const i = pickInner(m, st, team, x, y, range, focus);
  if (i >= 0) st.last = cellOf(m, i);
  return i;
}

function pickInner(m: Match, st: PatternState, team: TeamId, x: number, y: number, range: number,
  focus: { x: number; y: number } | null): number {
  let pool = m.frontTiles(team, x, y, range);
  if (!pool.length) return -1;
  // v0.3.22: work the NEAREST stretch of the front (the closest third of the
  // front tiles in range, at least 8) instead of anywhere within range — less
  // running back and forth across the map. v0.3.24: nearest to the called
  // PLAY's focus point when there is one (plays.ts).
  {
    const f = focus ?? { x, y };
    const g0 = CONFIG.grid, cx = (f.x - g0.originX) / g0.tile - 0.5, cy = (f.y - g0.originY) / g0.tile - 0.5;
    const dd = (j: number) => { const p = cellOf(m, j); return (p.c - cx) ** 2 + (p.r - cy) ** 2; };
    pool.sort((a, b) => dd(a) - dd(b));
    pool = pool.slice(0, Math.max(8, Math.ceil(pool.length * NEAREST_SHARE)));
  }
  // Ordered patterns step 3 tiles at a time: a shot's 3x3 splash would mostly
  // repaint the last one's if the next target were right beside it (tested:
  // touching targets wasted paint and lost to random picks).
  if (st.pattern !== 'loose' && st.last) {
    const L = st.last;
    const spaced = pool.filter(j => { const p = cellOf(m, j); return Math.max(Math.abs(p.c - L.c), Math.abs(p.r - L.r)) > 2; });
    if (spaced.length) pool = spaced;
  }
  const g = CONFIG.grid;
  const me = { c: (x - g.originX) / g.tile - 0.5, r: (y - g.originY) / g.tile - 0.5 };
  // try candidates in the pattern's order until one can actually be hit
  const firstReachable = (order: number[]) => {
    for (let k = 0; k < order.length && k < 40; k++) if (m.clearShot(x, y, order[k], team)) return order[k];
    return -1;
  };
  const byScore = (score: (i: number) => number) => pool.slice().sort((a, b) => score(a) - score(b));
  const d2 = (a: { c: number; r: number }, b: { c: number; r: number }) => (a.c - b.c) ** 2 + (a.r - b.r) ** 2;

  switch (st.pattern) {
    case 'loose': {
      // random among the nearest stretch (bases block shots: try a few)
      const p = pool.slice();
      for (let tries = 0; tries < 24 && p.length; tries++) {
        const k = Math.floor(m.rand() * p.length), i = p[k];
        if (m.clearShot(x, y, i, team)) return i;
        p[k] = p[p.length - 1]; p.pop();
      }
      return -1;
    }

    case 'runs': {
      // continue the run: the front tile nearest the next spot along it
      if (st.runLeft > 0 && st.runAt) {
        const next = { c: st.runAt.c, r: st.runAt.r + st.runDir * 3 };
        const i = firstReachable(byScore(j => d2(cellOf(m, j), next)).filter(j => d2(cellOf(m, j), next) <= 16));
        if (i >= 0) { st.runLeft--; st.runAt = cellOf(m, i); return i; }
      }
      // start a new run at the nearest front tile, heading up or down the front
      const i = firstReachable(byScore(j => d2(cellOf(m, j), me)));
      if (i < 0) return -1;
      st.runAt = cellOf(m, i); st.runDir = m.rand() < 0.5 ? -1 : 1; st.runLeft = 4 + Math.floor(m.rand() * 5);
      return i;
    }

    case 'stripes': {
      // sweep order: by row (straight) or row + column (diagonal), in sweepDir
      const flip = team === 1 ? 1 : -1;   // diagonals slant toward the enemy side for both teams
      const key = (j: number) => { const p = cellOf(m, j); return (st.diagonal ? p.r + flip * p.c : p.r) * st.sweepDir; };
      const ahead = pool.filter(j => key(j) > st.lastKey + 2);   // next stripe: 3 rows on
      const order = (ahead.length ? ahead : []).sort((a, b) => key(a) - key(b) || d2(cellOf(m, a), me) - d2(cellOf(m, b), me));
      let i = firstReachable(order);
      if (i < 0) {
        // reached the end of the sweep: turn round (and alternate straight / diagonal)
        st.sweepDir *= -1; st.diagonal = !st.diagonal; st.lastKey = -Infinity;
        i = firstReachable(pool.slice().sort((a, b) => key(a) - key(b)));
      }
      if (i >= 0) st.lastKey = key(i);
      return i;
    }

    case 'rings': {
      // paint outward round the spot where the pattern started, going round
      if (!st.ringCenter) st.ringCenter = { c: me.c, r: me.r };
      const ctr = st.ringCenter;
      const dist = (j: number) => Math.sqrt(d2(cellOf(m, j), ctr));
      const nearest = Math.min(...pool.map(dist));
      const band = pool.filter(j => dist(j) <= nearest + 2.5);   // the current ring
      const ang = (j: number) => { const p = cellOf(m, j); return Math.atan2(p.r - ctr.r, p.c - ctr.c); };
      const turn = (j: number) => { let a = ang(j) - st.ringAngle; while (a < 0) a += Math.PI * 2; return a; };
      const i = firstReachable(band.sort((a, b) => turn(a) - turn(b)));
      if (i >= 0) st.ringAngle = ang(i) + 0.5;   // next shot a bit further round
      return i >= 0 ? i : firstReachable(pool);
    }

    case 'drift': {
      // hottest spot of the nearby front right now (noise in space + time)
      const nz = st.noise ??= new Perlin(Math.floor(m.rand() * 4294967296));
      const t = m.elapsed * DRIFT_SPEED;
      const heat = (j: number) => { const p = cellOf(m, j); return nz.noise3(p.c * DRIFT_SCALE, p.r * DRIFT_SCALE, t); };
      return firstReachable(byScore(j => -heat(j)));
    }
  }
}
