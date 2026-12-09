/* =====================================================================
   Battle Report — detailed statistics (v0.3.31, Phase 4B.4).
   The main report stays as it was (result, score, reward); this adds a
   collapsed "Detailed statistics" section comparing both teams:
     tiles captured · final territory · passive and Capture Energy earned
     (generated vs actually credited) · energy lost to the cap · equipment
     deployed / disabled / retired · equipment damage dealt · average and
     peak equipment slots occupied.
   Every number comes from the match's own counters (match.report).
   ===================================================================== */
import { TEAM, type TeamId } from '../sim/config';
import type { Match, MatchResult } from '../sim/match';

export interface ReportRow { label: string; orange: string; lettuce: string; note?: string }

const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const byKind = (o: Record<string, number>) => {
  const n = (k: string) => o[k] ?? 0;
  return `${sum(o)}`.concat(sum(o) ? ` <small>(${n('rapidGunTurret')} T · ${n('cannon')} C · ${n('shieldWall')} W)</small>` : '');
};

/** The rows (also used by tests). */
export function reportRows(m: Match, r: MatchResult): ReportRow[] {
  const rp = m.report, t = (f: (team: TeamId) => string) => ({ orange: f(TEAM.ORANGE), lettuce: f(TEAM.LETTUCE) });
  const e1 = (v: number) => v.toFixed(1);
  const time = Math.max(1e-6, r.elapsed);
  return [
    { label: 'Tiles captured', ...t(k => String(m.painted[k])) },
    { label: 'Final territory', orange: `${r.orange.toFixed(1)}%`, lettuce: `${r.lettuce.toFixed(1)}%` },
    { label: 'Passive energy earned', ...t(k => `${e1(rp.passive[k])} ϟ`), note: 'credited' },
    { label: 'Capture Energy earned', ...t(k => `${e1(rp.capture[k])} ϟ`), note: 'credited' },
    { label: 'Energy generated', ...t(k => `${e1(rp.passiveGen[k] + rp.captureGen[k])} ϟ`), note: 'before the cap' },
    { label: 'Energy lost to the cap', ...t(k => `${e1(Math.max(0, rp.passiveGen[k] + rp.captureGen[k] - rp.passive[k] - rp.capture[k]))} ϟ`) },
    { label: 'Equipment deployed', ...t(k => byKind(rp.deployed[k])) },
    { label: 'Equipment disabled', ...t(k => byKind(rp.destroyed[k])) },
    { label: 'Equipment retired', ...t(k => byKind(rp.retired[k])) },
    { label: 'Equipment damage dealt', ...t(k => String(Math.round(rp.damage[k]))) },
    { label: 'Average slots occupied', ...t(k => `${(rp.slotTime[k] / time).toFixed(1)} / ${m.equipment.capacity()}`) },
    { label: 'Peak slots occupied', ...t(k => `${rp.slotPeak[k]} / ${m.equipment.capacity()}`) },
  ];
}

/** Fill (or create) the collapsed section under the reward panel. */
export function showBattleDetails(m: Match, r: MatchResult): void {
  const host = document.querySelector('#results .result');
  if (!host) return;
  let d = document.getElementById('result-details') as HTMLDetailsElement | null;
  if (!d) {
    d = document.createElement('details');
    d.id = 'result-details';
    d.className = 'panel result-details';
    host.querySelector('.stack')?.before(d);
  }
  d.open = false;
  const rows = reportRows(m, r);
  d.innerHTML = `<summary>📊 Detailed statistics</summary>
    <div class="rd-scroll"><table class="rd-table">
      <thead><tr><th></th><th class="o">🍊 Orange</th><th class="l">🥬 Lettuce</th></tr></thead>
      <tbody>${rows.map(x => `<tr><th>${x.label}${x.note ? ` <small>${x.note}</small>` : ''}</th><td>${x.orange}</td><td>${x.lettuce}</td></tr>`).join('')}</tbody>
    </table></div>`;
}

/** Nothing to show (demo results). */
export function hideBattleDetails(): void { document.getElementById('result-details')?.remove(); }
