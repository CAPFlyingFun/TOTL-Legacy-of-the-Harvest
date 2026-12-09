import { it } from 'vitest';
import { Match } from '../src/sim/match';
import { PLAYS, type Play } from '../src/sim/plays';
/** One AI vs AI match. a / b: lock 🍊 / 🥬 to one play (null = the coach decides). */
function game(a: Play | null, b: Play | null, seed: number) {
  const m = new Match({ mode: 'auto', seed });
  m.player.ai.coach.lock = a; m.bot!.ai.coach.lock = b;
  const used: Record<string, number> = {};
  let switches = 0, prev = [m.player.ai.coach.play, m.bot!.ai.coach.play];
  while (m.phase === 'running') {
    m.update(1 / 30);
    m.commanders.forEach((c, k) => { used[c.ai.coach.play] = (used[c.ai.coach.play] || 0) + 1; if (c.ai.coach.play !== prev[k]) { switches++; prev[k] = c.ai.coach.play; } });
  }
  const r = m.result!;
  return { diff: r.orangeTiles - r.lettuceTiles, winner: r.winner, used, switches, o: r.orange, l: r.lettuce };
}
// Slow: only runs when asked:  TOURNAMENT=1 npx vitest run tools/play-tournament.test.ts
it.runIf(!!process.env.TOURNAMENT)('play tournament', () => {
  const out: string[] = [];
  // 1) coach vs no coach (standard only), both sides
  let cw = 0, sw = 0, dr = 0, td = 0;
  for (let s = 1; s <= 10; s++) {
    const a = game(null, 'standard', s), b = game('standard', null, s + 50);
    if (a.winner === 'orange') cw++; else if (a.winner === 'lettuce') sw++; else dr++;
    if (b.winner === 'lettuce') cw++; else if (b.winner === 'orange') sw++; else dr++;
    td += a.diff - b.diff;
  }
  out.push(`COACH vs STANDARD ONLY (20 games, both sides): coach ${cw}-${sw}${dr ? '-' + dr : ''}, avg ${td >= 0 ? '+' : ''}${Math.round(td / 20)} tiles for the coach`);
  // 2) coach vs coach: how often each play is called
  const used: Record<string, number> = {}; let tot = 0, sws = 0, w = { orange: 0, lettuce: 0, draw: 0 }, big = 0;
  for (let s = 1; s <= 10; s++) {
    const r = game(null, null, 200 + s); w[r.winner]++; sws += r.switches; big = Math.max(big, Math.abs(r.o - r.l));
    for (const [k, v] of Object.entries(r.used)) { used[k] = (used[k] || 0) + v; tot += v; }
  }
  out.push(`COACH vs COACH (10): wins ${JSON.stringify(w)}, biggest gap ${big.toFixed(1)} pts, ~${Math.round(sws / 20)} play calls per side per match`);
  out.push('PLAY USE: ' + PLAYS.map(p => `${p} ${((used[p] || 0) / tot * 100).toFixed(1)}%`).join(', '));
  // 3) each play locked all match vs standard only (5 games each side)
  out.push('\nEACH PLAY LOCKED ALL MATCH vs STANDARD (10 games):');
  for (const p of PLAYS) {
    if (p === 'standard') continue;
    let pw = 0, pl = 0, d = 0;
    for (let s = 1; s <= 5; s++) {
      const a = game(p, 'standard', 300 + s), b = game('standard', p, 400 + s);
      if (a.winner === 'orange') pw++; else if (a.winner === 'lettuce') pl++;
      if (b.winner === 'lettuce') pw++; else if (b.winner === 'orange') pl++;
      d += a.diff - b.diff;
    }
    out.push(`  ${p.padEnd(10)} ${pw}-${pl}  avg ${d >= 0 ? '+' : ''}${Math.round(d / 10)} tiles`);
  }
  console.log(out.join('\n'));
}, 900000);
