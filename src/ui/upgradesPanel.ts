/* =====================================================================
   Permanent upgrades panel (v0.3.26) — top of the Upgrades screen.

   Buy Global Paint ATK and Global Tile HP levels (1 → 10) with ⬢ coins won
   in competitions. Purchases are only possible BETWEEN competitions: while
   one is running the buttons say "Locked during a competition", and nothing
   bought could change that match anyway (its loadout was locked at the start).
   Also shows the equipped handheld weapon (everyone starts with the Rapid Gun).

   v0.3.43: Unit Slots (2 at the start; buy the 3rd / 4th / 5th) and the
   LOADOUT — tap a unit to put it in a free slot or take it out. The units in
   your slots are the cards you get in battle.
   ===================================================================== */
import { ECONOMY } from '../career/economyConfig';
import { CONFIG, WEAPON_DEFAULTS } from '../sim/config';
import { effectiveAtk, LOADOUT_UNITS, READY_UNITS, type Progression, type UpgradeId } from '../progression/progression';

/** Card art for each unit (same pictures as the battle cards). */
const UNIT_IMG: Record<string, string> = { rapidGunTurret: 'assets/ui/card-rapid-gun.webp', shieldWall: 'assets/ui/card-shield-wall.webp', reloadTable: 'assets/ui/card-reload-table.webp', cannon: 'assets/ui/card-cannon.webp', scout: 'assets/ui/card-scout.webp' };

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
      const t = e.target as HTMLElement;
      const id = t.closest<HTMLElement>('[data-buy]')?.dataset.buy as UpgradeId | undefined;
      if (id && this.prog.buy(id)) this.render();
      if (t.closest('[data-buy-slot]') && this.prog.buySlot()) this.render();
      const lo = t.closest<HTMLElement>('[data-lo]')?.dataset.lo;
      if (lo && this.prog.toggleLoadout(lo)) this.render();
    });
    window.addEventListener('tovl:action', e => {
      if ((e as CustomEvent).detail?.type === 'navigate' && (e as CustomEvent).detail?.payload?.page === 'upgrades') this.render();
    });
    prog.onChange(() => this.render());
    this.render();
  }

  /** v0.3.43: buy the next unit slot. */
  private slotRow(): string {
    const p = this.prog, st = p.state, max = CONFIG.unitSlots.max, cost = p.nextSlotCost(), why = p.slotBlocker();
    const pips = Array.from({ length: max }, (_, i) => `<i class="${i < st.unitSlots ? 'on' : ''}"></i>`).join('');
    return `<div class="perm-row">
        <div class="perm-info"><strong>Unit Slots</strong><span class="perm-lv">${st.unitSlots} / ${max}</span>
          <div class="perm-pips" aria-hidden="true">${pips}</div><small>How many unit cards you bring into a battle. Choose them in your loadout below.</small></div>
        <button class="${why ? '' : 'primary'}" data-buy-slot ${why ? 'disabled' : ''}>${cost === null ? 'All unlocked' : why && why !== 'Not enough 🎟' ? esc(why) : `Unlock slot ${st.unitSlots + 1} · 🎟 ${cost.toLocaleString()}`}</button>
      </div>`;
  }

  /** v0.3.43: the loadout — your slots on top, every unit below (tap to add / remove). */
  private loadoutBox(): string {
    const p = this.prog, st = p.state, max = CONFIG.unitSlots.max, W = WEAPON_DEFAULTS;
    const slots = Array.from({ length: max }, (_, i) => {
      const k = st.loadout[i];
      if (k) return `<button class="lo-slot filled" data-lo="${k}" title="Tap to take out"><img src="${UNIT_IMG[k]}" alt=""><span>${esc(W[k]?.short ?? k)}</span></button>`;
      if (i < st.unitSlots) return `<div class="lo-slot empty"><b>＋</b><span>Empty</span></div>`;
      const price = CONFIG.unitSlots.costs[i - CONFIG.unitSlots.start];
      return `<div class="lo-slot locked"><b>🔒</b><span>${price ? '🎟 ' + price.toLocaleString() : 'Locked'}</span></div>`;
    }).join('');
    const units = LOADOUT_UNITS.map(k => {
      const inIt = st.loadout.includes(k), why = p.loadoutBlocker(k), ready = READY_UNITS.includes(k);
      const d = W[k];
      return `<button class="lo-unit ${inIt ? 'in' : ''}" data-lo="${k}" ${!inIt && why ? 'disabled' : ''}>
          <img src="${UNIT_IMG[k]}" alt=""><span class="lo-name">${esc(d?.short ?? k)}</span>
          <small>${ready ? `ϟ${d?.cost} · ▦${d?.slots}` : 'Coming soon'}</small>
          <em>${inIt ? '✓ In loadout' : !ready ? '' : why ? esc(why) : 'Add'}</em></button>`;
    }).join('');
    return `<div class="loadout">
        <div class="row between"><strong class="lo-title">Loadout</strong><span class="perm-lv">${st.loadout.length} / ${st.unitSlots} slots</span></div>
        <div class="lo-slots">${slots}</div>
        <div class="lo-units">${units}</div>
        <small class="lo-note">${p.inCompetition ? '🔒 Locked during a competition.' : 'Tap a unit to add it to a free slot, tap it again (or its slot) to take it out. These are your battle cards.'}</small>
      </div>`;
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
      <div class="row between perm-head"><h2>Permanent upgrades</h2><span class="perm-wallet" title="Shards · Tokens">⬢ ${st.coins.toLocaleString()} · 🎟 ${st.tokens.toLocaleString()}</span></div>
      ${row('paintAtk', `Every painting weapon: base ATK + ${st.levels.paintAtk - 1}. Your ${hand?.name ?? 'weapon'} hits with ATK ${atkNow}.`)}
      ${row('tileHp', `Your tiles start with ${st.levels.tileHp} HP, and every tile you capture gets ${st.levels.tileHp} HP.`)}
      ${this.slotRow()}
      ${this.loadoutBox()}
      <div class="row between perm-equip"><span>Equipped handheld</span><strong>${esc(hand?.name ?? st.handheld)}</strong></div>
      <p class="perm-note">${p.inCompetition
        ? '🔒 A competition is running: upgrades are locked until it ends.'
        : `Every completed competition pays ⬢ ${ECONOMY.currencies.shardsPerMatch.toLocaleString()} Shards, win or lose, and 🎟 ${ECONOMY.currencies.tokensPerTerritoryPoint} Tokens per territory point you hold. Shards buy ATK and HP; Tokens unlock unit slots. What you start a competition with is what you finish with.`}</p>`;
  }
}
