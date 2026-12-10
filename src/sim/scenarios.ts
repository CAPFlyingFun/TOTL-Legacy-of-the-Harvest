/* =====================================================================
   Scenarios — preset battlefield layouts for testing (dev menu) and,
   later, campaign missions and other room layouts. Pure functions.
   ===================================================================== */
import { CONFIG, TEAM, type TeamId } from './config';
import type { TileGrid } from './grid';

const hp = () => CONFIG.tile.startHp;

/** Seeded random generator so a scenario is repeatable. */
export function rng(seed: number): () => number {
  const s = { a: seed >>> 0 };
  return () => rngNext(s);
}

/** v0.3.45: the same generator with its state in a plain object, so a saved match can carry on exactly. */
export function rngNext(s: { a: number }): number {
  let a = s.a | 0;
  a = (a + 0x6D2B79F5) | 0;
  s.a = a;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function applyWidths(grid: TileGrid, widths: number[]): void {
  for (let r = 0; r < grid.rows; r++)
    for (let c = 0; c < grid.cols; c++)
      grid.setCell(c, r, c < widths[r] ? TEAM.ORANGE : TEAM.LETTUCE, hp());
}

export const Scenarios = {
  startSplit(grid: TileGrid): void { grid.fillStartSplit(hp()); },

  /** Wavy front where Orange owns EXACTLY `share` (0..1) of the grid. */
  frontLine(grid: TileGrid, share: number, roughness = 0.5, seed = 7): void {
    const rand = rng(seed), cols = grid.cols, rows = grid.rows;
    const target = Math.round(share * grid.size);
    const base = share * cols, amp = roughness * 9;
    const p1 = rand() * 6.28, p2 = rand() * 6.28;
    const widths: number[] = new Array(rows);
    let sum = 0;
    for (let r = 0; r < rows; r++) {
      const wave = Math.sin(r * 0.11 + p1) * amp + Math.sin(r * 0.37 + p2) * amp * 0.4 + (rand() - 0.5) * amp * 0.5;
      widths[r] = Math.max(0, Math.min(cols, Math.round(base + wave)));
      sum += widths[r];
    }
    let diff = target - sum, r = 0, guard = rows * cols * 2;
    while (diff !== 0 && guard-- > 0) {
      const i = r++ % rows;
      if (diff > 0 && widths[i] < cols) { widths[i]++; diff--; }
      else if (diff < 0 && widths[i] > 0) { widths[i]--; diff++; }
    }
    applyWidths(grid, widths);
  },

  /** Flip a random fraction of tiles to the other team. */
  scatter(grid: TileGrid, fraction = 0.05, seed = Date.now()): void {
    const rand = rng(seed), n = Math.round(grid.size * fraction);
    for (let k = 0; k < n; k++) {
      const i = Math.floor(rand() * grid.size), o = grid.owner[i];
      grid.setTile(i, (o === TEAM.ORANGE ? TEAM.LETTUCE : TEAM.ORANGE) as TeamId, hp());
    }
  },

  /** 2 x 2 checkered quarters (future room layout preview). */
  quarters(grid: TileGrid): void {
    const hc = grid.cols / 2, hr = grid.rows / 2;
    for (let r = 0; r < grid.rows; r++)
      for (let c = 0; c < grid.cols; c++)
        grid.setCell(c, r, (c < hc) === (r < hr) ? TEAM.ORANGE : TEAM.LETTUCE, hp());
  },

  /** Box-in-a-box (future room layout preview). */
  boxInBox(grid: TileGrid): void {
    const mc = grid.cols * 0.25, mr = grid.rows * 0.25;
    for (let r = 0; r < grid.rows; r++)
      for (let c = 0; c < grid.cols; c++) {
        const inner = c >= mc && c < grid.cols - mc && r >= mr && r < grid.rows - mr;
        grid.setCell(c, r, inner ? TEAM.LETTUCE : TEAM.ORANGE, hp());
      }
  }
};
