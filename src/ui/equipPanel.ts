/* =====================================================================
   Equipment management panel (v0.3.29, Phase 4B.2c).
   Tap a deployed piece of equipment on the battlefield to open it.
     Your own gear:  picture, name, category, HP, ammo / reload, targeting
                     mode, slots, tiles captured, Capture Energy earned,
                     damage dealt, kills, time active — and the buttons
                     Paint · Hunt · Auto (v0.3.43 roles) · Retire (asks to confirm,
                     no refund) · Close.
     Enemy gear:     the same read-only facts (no buttons but Close).
   The numbers refresh a few times a second while it's open. If the piece is
   destroyed or retired while you look, the panel says so and keeps its stats.
   v0.3.46: also opens for a COMPETITOR (tap a character in Semi / Auto):
   name, team, weapon, ammo, reload, Paint ATK, unit damage — read-only and
   never any HP (competitors can't be hurt). Ammo and reload are no longer
   repeated, Paint ATK (tiles) and Unit damage (equipment) are told apart,
   "Kills" is now "Disabled", the panel has a team-colour accent, and it
   moves to the bottom of the arena when the selected thing is under it.
   ===================================================================== */
import { TEAM, type TeamId } from '../sim/config';
import { TARGET_MODES, type Equip, type TargetMode } from '../sim/equipment';
import { unitLimit } from '../sim/shotShare';
import type { Match } from '../sim/match';

const IMG: Record<string, string> = {
  rapidGunTurret: 'assets/ui/card-rapid-gun.webp', cannon: 'assets/ui/card-cannon.webp', shieldWall: 'assets/ui/card-shield-wall.webp', reloadTable: 'assets/ui/card-reload-table.webp'
};
const CATEGORY: Record<string, string> = { handheld: 'Handheld', movable: 'Movable', fixed: 'Fixed equipment' };

export interface EquipPanelHost {
  match(): Match | null;
  /** v0.3.46: a competitor's display name (Mary / John …). */
  competitorName?(index: number): string;
  status(text: string): void;
  toast(text: string): void;
  changed(): void;
}

export class EquipPanel {
  private el: HTMLElement | null = null;
  private uid = 0;
  /** v0.3.46: the competitor shown (index in match.commanders), -1 = equipment / none. */
  private comp = -1;
  /** v0.3.46: placed (top / bottom) since it opened */
  private placed = false;
  private confirmUntil = 0;
  private refresh = 0;
  /** When it opened: the click that a finger's tap fires right after must not press a button under it. */
  private openedAt = 0;

  constructor(private readonly host: EquipPanelHost) {
    const wrap = document.getElementById('arena-wrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'eq-panel';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Equipment');
    el.innerHTML = `
      <div class="eqp-head">
        <img class="eqp-img" alt="">
        <div class="eqp-title"><strong class="eqp-name"></strong><span class="eqp-cat"></span></div>
        <button type="button" class="eqp-x" data-eqp="close" aria-label="Close">✕</button>
      </div>
      <div class="eqp-hp"><i></i><span></span></div>
      <dl class="eqp-stats"></dl>
      <div class="eqp-modes" role="group" aria-label="Targeting mode">
        ${TARGET_MODES.map(m => `<button type="button" data-eqp="mode" data-mode="${m.id}">${m.name}</button>`).join('')}
      </div>
      <div class="eqp-foot">
        <button type="button" class="danger" data-eqp="retire">Retire</button>
        <button type="button" data-eqp="close">Close</button>
      </div>`;
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-eqp]');
      if (!b || performance.now() - this.openedAt < 400) return;
      const a = b.dataset.eqp;
      if (a === 'close') this.close();
      else if (a === 'mode') this.setMode(b.dataset.mode as TargetMode);
      else if (a === 'retire') this.retire();
    });
    // taps inside the panel never reach the battlefield
    el.addEventListener('pointerdown', e => e.stopPropagation());
    wrap.appendChild(el);
    this.el = el;
  }

  get open(): boolean { return !!this.el && !this.el.hidden; }
  get shownUid(): number { return this.open && this.comp < 0 ? this.uid : 0; }
  /** v0.3.46: the competitor shown (-1 = none). */
  get shownComp(): number { return this.open ? this.comp : -1; }

  show(e: Equip): void {
    if (!this.el) return;
    this.uid = e.uid; this.comp = -1; this.placed = false; this.confirmUntil = 0; this.openedAt = performance.now();
    this.el.hidden = false;
    this.render(true);
  }

  /** v0.3.46: show a competitor (read-only, no HP). */
  showCompetitor(index: number): void {
    if (!this.el) return;
    this.uid = 0; this.comp = index; this.placed = false; this.confirmUntil = 0; this.openedAt = performance.now();
    this.el.hidden = false;
    this.render(true);
  }

  close(): void { if (this.el) this.el.hidden = true; this.uid = 0; this.comp = -1; }

  /**
   * v0.3.46: keep the selected thing visible — when its spot on screen (y, px
   * from the arena's top) would be under the panel, the panel moves to the bottom.
   */
  avoid(y: number | null, arenaH: number): void {
    if (!this.el || !this.open || y === null) return;
    const low = this.el.classList.contains('low');
    // the panel goes to the half the selected thing is NOT in (decided at once when it opens,
    // then with a margin so it doesn't hop while the thing moves near the middle)
    const mid = (48 + arenaH) / 2, margin = this.placed ? 28 : 0;
    if (!low && y < mid - margin) this.el.classList.add('low');
    else if (low && y > mid + margin) this.el.classList.remove('low');
    this.placed = true;
  }

  /** Called every frame; redraws ~6 times a second. */
  update(dt: number): void {
    if (!this.open) return;
    const m = this.host.match();
    if (!m) { this.close(); return; }
    this.refresh -= dt;
    if (this.refresh > 0) return;
    this.refresh = 0.16;
    this.render(false);
  }

  private equip(): Equip | undefined { return this.host.match()?.equipment.get(this.uid); }

  private setMode(mode: TargetMode): void {
    const e = this.equip();
    if (!e || e.gone || e.team !== (this.host.match()?.you ?? TEAM.ORANGE) || !e.weapon) return;
    if (e.mode !== mode) { e.mode = mode; e.hold = 0; e.retarget = 0; }
    this.host.status(`${this.name(e)}: targeting ${TARGET_MODES.find(t => t.id === mode)!.name}`);
    this.render(true);
  }

  private retire(): void {
    const m = this.host.match(), e = this.equip();
    if (!m || !e || e.gone || e.team !== m.you) return;
    if (performance.now() > this.confirmUntil) {   // first press asks
      this.confirmUntil = performance.now() + 3000;
      this.render(true);
      return;
    }
    m.equipment.retire(e.uid);
    this.host.status(`${this.name(e)} retired — ${e.slots} slot${e.slots === 1 ? '' : 's'} freed (no refund)`);
    this.host.changed();
    this.close();
  }

  /** v0.3.46: a competitor — read-only facts, never HP. */
  private renderCompetitor(full: boolean): void {
    const m = this.host.match(), el = this.el, cm = m?.commanders[this.comp];
    if (!m || !el || !cm) { this.close(); return; }
    const q = <T extends HTMLElement>(sel: string) => el.querySelector(sel) as T;
    const w = cm.weapon, s = w.stats, mine = cm.team === m.you;
    el.classList.toggle('enemy', !mine); el.classList.remove('gone'); el.classList.add('competitor');
    el.classList.toggle('team-o', mine); el.classList.toggle('team-l', !mine);
    if (full) {
      q<HTMLImageElement>('.eqp-img').hidden = true;
      q('.eqp-hp').hidden = true;   // competitors can't be hurt: no HP at all
      q('.eqp-name').textContent = this.host.competitorName?.(this.comp) ?? (mine ? 'You' : 'Opponent');
      q('.eqp-modes').hidden = true;
      q<HTMLButtonElement>('[data-eqp="retire"]').hidden = true;
    }
    q('.eqp-cat').textContent = `${cm === m.player ? 'You · ' : ''}Competitor · ${teamName(cm.team)}`;
    const total = Math.max(1, m.grid.counts[TEAM.ORANGE] + m.grid.counts[TEAM.LETTUCE]);
    const rows: [string, string][] = [['Weapon', s.name], ...weaponRows(w, s, m.shotAtk(cm.team, s)), ['Range', `${s.range} tiles`],
      ['Team tiles', String(m.painted[cm.team])], ['Team share', `${(m.grid.counts[cm.team] / total * 100).toFixed(1)}%`]];
    q('.eqp-stats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  }

  private name(e: Equip): string { return this.host.match()?.defs[e.kind]?.short ?? e.kind; }

  private render(full: boolean): void {
    if (this.comp >= 0) { this.renderCompetitor(full); return; }
    const m = this.host.match(), e = this.equip(), el = this.el;
    if (!m || !e || !el) { this.close(); return; }
    const s = m.defs[e.kind], mine = e.team === m.you, live = !e.gone;
    const q = <T extends HTMLElement>(sel: string) => el.querySelector(sel) as T;
    el.classList.toggle('enemy', !mine);
    el.classList.toggle('gone', !live);
    el.classList.toggle('team-o', e.team === TEAM.ORANGE); el.classList.toggle('team-l', e.team !== TEAM.ORANGE);
    el.classList.remove('competitor');
    if (full) {
      q<HTMLImageElement>('.eqp-img').hidden = false;
      q('.eqp-hp').hidden = false;
      q<HTMLImageElement>('.eqp-img').src = (import.meta.env.BASE_URL || './') + IMG[e.kind];
      q('.eqp-name').textContent = s.name;
    }
    q('.eqp-cat').textContent = `${CATEGORY[s.category] ?? s.category} · ${teamName(e.team)}`;
    const hpPct = Math.max(0, e.hp / e.maxHp);
    const bar = q('.eqp-hp i');
    bar.style.width = `${hpPct * 100}%`;
    bar.className = hpPct <= 0.25 ? 'low' : hpPct <= 0.5 ? 'mid' : '';
    q('.eqp-hp span').textContent = live ? `HP ${Math.ceil(e.hp)} / ${e.maxHp} · ${Math.round(hpPct * 100)}%` : e.gone!.reason === 'destroyed' ? 'Destroyed' : 'Retired';
    const w = e.weapon, rows: [string, string][] = [];
    if (w) {
      rows.push(...weaponRows(w, s, m.shotAtk(e.team, s)));
      // v0.3.43 role: what share of its shots may go at enemy units (shotShare.ts)
      const lim = Math.round(unitLimit(e.mode, s.unitShare) * 100);
      rows.push(['Role', lim <= 0 ? 'Painter' : lim >= 100 ? 'Hunter' : `Hybrid ${lim}%`]);
      if (e.share.shots) rows.push(['At units', `${Math.round(e.share.frac * 100)}% (last ${e.share.shots})`]);
    } else rows.push(['Role', 'Blocker']);
    rows.push(['Slots', String(e.slots)]);
    if (w) {
      rows.push(['Tiles', String(e.st.tiles)]);
      rows.push(['Energy', `+${e.st.energy.toFixed(1)} ϟ`]);
      rows.push(['Damage dealt', String(Math.round(e.st.damage))]);
      rows.push(['Disabled', String(e.st.kills)]);   // units it shut down (a non-lethal sport)
    } else rows.push(['Absorbed', String(Math.round(e.st.taken))]);
    rows.push(['Active', clock(e.st.time)]);
    q('.eqp-stats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const modes = q('.eqp-modes');
    modes.hidden = !mine || !w;
    for (const b of Array.from(modes.querySelectorAll<HTMLButtonElement>('button'))) {
      if (b.dataset.mode === 'balanced') b.textContent = `Auto (${Math.round(s.unitShare)}%)`;   // its type's role
      b.classList.toggle('on', b.dataset.mode === e.mode);
      b.setAttribute('aria-pressed', String(b.dataset.mode === e.mode));
      b.disabled = !live;
    }
    const ret = q<HTMLButtonElement>('[data-eqp="retire"]');
    ret.hidden = !mine;
    ret.disabled = !live;
    const asking = performance.now() < this.confirmUntil;
    ret.textContent = asking ? 'Confirm retire (no refund)' : 'Retire';
    ret.classList.toggle('asking', asking);
  }
}

/** v0.3.46: ammo + reload without repeating each other; Paint ATK (tiles) vs Unit damage (equipment). */
function weaponRows(w: { ammo: number; magazine: number; unlimited: boolean; reloading: boolean; reloadProgress: number; reloadLeft: number }, s: { reloadTime: number; atk: number; damage: number }, atk = s.atk): [string, string][] {
  return [
    ['Ammo', w.unlimited ? '∞' : `${w.reloading ? 0 : w.ammo} / ${w.magazine}`],
    ['Reload', w.reloading ? `${Math.round(w.reloadProgress * 100)}% · ${w.reloadLeft.toFixed(1)}s left` : `Ready · ${s.reloadTime}s`],
    // (v0.3.92: the effective ATK, upgrades included, paints and damages: one number)
    ['ATK', `${atk} / shot`],
    ['Unit damage', `${atk} HP / hit`],
  ];
}

function teamName(t: TeamId): string { return t === TEAM.ORANGE ? 'Team Orange' : 'Team Lettuce'; }
function clock(s: number): string { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${r < 10 ? '0' : ''}${r}`; }
