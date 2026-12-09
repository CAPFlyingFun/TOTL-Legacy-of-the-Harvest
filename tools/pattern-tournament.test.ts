import { it } from 'vitest';
import { Match } from '../src/sim/match';
import { PAINT_PATTERNS, type PaintPattern } from '../src/sim/patterns';
function play(a: PaintPattern | null, b: PaintPattern | null, seed: number) {
  const m = new Match({ mode: 'auto', seed });
  m.player.ai.paint.lock = a; m.bot!.ai.paint.lock = b;
  const start = m.grid.owner.slice(), touched = new Uint8Array(m.grid.size);
  while (m.phase === 'running') { m.update(1 / 30); if (m.ticks % 15 === 0) for (let i = 0; i < m.grid.size; i++) if (m.grid.owner[i] !== start[i]) touched[i] = 1; }
  let n = 0; for (const t of touched) n += t;
  const r = m.result!;
  return { diff: r.orangeTiles - r.lettuceTiles, winner: r.winner, contested: n, o: r.orange, l: r.lettuce };
}
// Slow (~10 s): only runs when asked:  TOURNAMENT=1 npx vitest run tools/pattern-tournament.test.ts
it.runIf(!!process.env.TOURNAMENT)('pattern tournament', () => {
  const out: string[] = [];
  // 1) mixed vs mixed
  let w = { orange: 0, lettuce: 0, draw: 0 }, cont = 0, big = 0, margins: number[] = [];
  for (let s = 1; s <= 12; s++) { const r = play(null, null, s); w[r.winner]++; cont += r.contested; margins.push(Math.abs(r.diff)); big = Math.max(big, Math.abs(r.o - r.l)); }
  out.push(`MIXED vs MIXED (12): wins ${JSON.stringify(w)}, avg contested ${Math.round(cont / 12)}, avg margin ${Math.round(margins.reduce((a, b) => a + b) / 12)} tiles, biggest gap ${big.toFixed(1)} pts`);
  // 2) round robin, both sides, 5 seeds each side
  const score: Record<string, { w: number; l: number; d: number; tiles: number; cont: number; n: number }> = {};
  for (const p of PAINT_PATTERNS) score[p] = { w: 0, l: 0, d: 0, tiles: 0, cont: 0, n: 0 };
  const pairs: string[] = [];
  for (let i = 0; i < PAINT_PATTERNS.length; i++) for (let j = 0; j < PAINT_PATTERNS.length; j++) {
    if (i === j) continue;
    const A = PAINT_PATTERNS[i], B = PAINT_PATTERNS[j];
    let aw = 0, bw = 0, dr = 0, td = 0;
    for (let s = 1; s <= 5; s++) {
      const r = play(A, B, 100 + s * 7 + i * 31 + j * 13);
      td += r.diff;
      if (r.winner === 'orange') { aw++; score[A].w++; score[B].l++; } else if (r.winner === 'lettuce') { bw++; score[B].w++; score[A].l++; } else { dr++; score[A].d++; score[B].d++; }
      score[A].tiles += r.diff; score[B].tiles -= r.diff; score[A].cont += r.contested; score[B].cont += r.contested; score[A].n++; score[B].n++;
    }
    pairs.push(`🍊 ${A.padEnd(7)} vs 🥬 ${B.padEnd(7)}: ${aw}-${bw}${dr ? '-' + dr : ''}  (avg ${td >= 0 ? '+' : ''}${Math.round(td / 5)} tiles for 🍊)`);
  }
  out.push('\nROUND ROBIN (each pair 5 games, both sides):\n' + pairs.join('\n'));
  out.push('\nSTANDINGS:\n' + PAINT_PATTERNS.map(p => ({ p, ...score[p] })).sort((a, b) => b.w - a.w || b.tiles - a.tiles)
    .map(s => `${s.p.padEnd(8)} W${s.w} L${s.l} D${s.d}  avg ${s.tiles >= 0 ? '+' : ''}${Math.round(s.tiles / s.n)} tiles/game  contested ${Math.round(s.cont / s.n)}`).join('\n'));
  console.log(out.join('\n'));
}, 900000);
