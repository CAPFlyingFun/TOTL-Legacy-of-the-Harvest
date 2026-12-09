import { it } from 'vitest';
import { Match } from '../src/sim/match';
import { TEAM } from '../src/sim/config';
it('eq', () => {
  for (const [label, o, l] of [['both deploy', true, true], ['only Lettuce deploys', false, true]] as const) {
    let w = { orange: 0, lettuce: 0, draw: 0 }, ot = 0; const rows: string[] = []; let ms = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const m = new Match({ mode: 'auto', seed });
      m.autoDeploy[TEAM.ORANGE] = o; m.autoDeploy[TEAM.LETTUCE] = l;
      const t0 = performance.now();
      let first = '';
      while (m.phase === 'running') { m.update(1 / 30); if (!first && m.equipment.list.length) first = `${m.elapsed.toFixed(0)}s`; }
      ms += performance.now() - t0;
      const r = m.result!; w[r.winner]++; if (r.reason === 'overtime') ot++;
      const cnt = (t: number, k: string) => m.equipment.list.filter(e => e.team === t && e.kind === k).length;
      rows.push(`seed ${seed}: ${r.orange}–${r.lettuce} ${r.winner} (${r.reason}) 🍊 T${cnt(1, 'rapidGunTurret')}/S${cnt(1, 'shieldWall')} 🥬 T${cnt(2, 'rapidGunTurret')}/S${cnt(2, 'shieldWall')} first@${first} last: ${m.equipAI[2].last}`);
    }
    console.log(`== ${label}: wins ${JSON.stringify(w)}, ${ot} went to overtime, ${(ms / 6).toFixed(0)} ms per 7-min match\n` + rows.join('\n'));
  }
});
