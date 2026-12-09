/* =====================================================================
   Permanent upgrades panel (v0.3.26) — top of the Upgrades screen.

   Buy Global Paint ATK and Global Tile HP levels (1 → 10) with ⬢ coins won
   in competitions. Purchases are only possible BETWEEN competitions: while
   one is running the buttons say "Locked during a competition", and nothing
   bought could change that match anyway (its loadout was locked at the start).
   Also shows the equipped handheld weapon (everyone starts with the Rapid Gun).
   ===================================================================== */
import { CONFIG, WEAPON_DEFAULTS } from '../sim/config';
import { effectiveAtk, type Progression, type UpgradeId } from '../progression/progression';

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class UpgradesPanel {
  private el: HTMLElement | null = null;

  constructor(private readonly prog: Progression) {
    const screen = document.getElementById('upgrades');
    if (!screen) return;
    this.el = document.createElement('div');
    this.el.className = 'panel perm-upgrades';
    this.el.id = 'perm-upgrades';
    screen.querySelector('.head')?.after(this.el);
    this.el.addEventListener('click', e => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-buy]')?.dataset.buy as UpgradeId | undefined;
      if (id && this.prog.buy(id)) this.render();
    });
    window.addEventListener('tovl:action', e => {
      if ((e as CustomEvent).detail?.type === 'navigate' && (e as CustomEvent).detail?.payload?.page === 'upgrades') this.render();
    });
    prog.onChange(() => this.render());
    this.render();
  }

  render(): void {
    if (!this.el) return;
    const p = this.prog, st = p.state, hand = WEAPON_DEFAULTS[st.handheld];
    const row = (id: UpgradeId, effect: string) => {
      const u = CONFIG.upgrades[id], lv = st.levels[id], cost = p.nextCost(id), why = p.blocker(id);
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      return `<div class="perm-row">
        <div class="perm-info"><strong>${esc(u.name)}</strong><span class="perm-lv">Lv. ${lv} / ${u.max}</span>
          <div class="perm-pips" aria-hidden="true">${pips}</div><small>${esc(effect)}</small></div>
        <button class="${why ? '' : 'primary'}" data-buy="${id}" ${why ? 'disabled' : ''}>${cost === null ? 'Max level' : why && why !== 'Not enough ⬢' ? esc(why) : `Buy · ⬢ ${cost.toLocaleString()}`}</button>
      </div>`;
    };
    const atkNow = effectiveAtk(st.handheld, st.levels.paintAtk);
    this.el.innerHTML = `
      <div class="row between perm-head"><h2>Permanent upgrades</h2><span class="perm-wallet">⬢ ${st.coins.toLocaleString()}</span></div>
      ${row('paintAtk', `Every painting weapon: base ATK + ${st.levels.paintAtk - 1}. Your ${hand?.name ?? 'weapon'} hits with ATK ${atkNow}.`)}
      ${row('tileHp', `Your tiles start with ${st.levels.tileHp} HP, and every tile you capture gets ${st.levels.tileHp} HP.`)}
      <div class="row between perm-equip"><span>Equipped handheld</span><strong>${esc(hand?.name ?? st.handheld)}</strong></div>
      <p class="perm-note">${p.inCompetition
        ? '🔒 A competition is running: upgrades are locked until it ends.'
        : `Win ⬢ in competitions (winner: the full prize; the other side: 10% + 10% of its territory) and buy upgrades between them. What you start a competition with is what you finish with.`}</p>`;
  }
}
