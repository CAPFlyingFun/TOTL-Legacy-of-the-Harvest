/* =====================================================================
   Equipment placement (v0.3.27, Phase 4A) — card → preview → place.

     1. Tap a card (Rapid Turret, Shield Wall). Tap it again to cancel.
     2. Touch: press on the arena → a see-through preview appears under your
        finger with its firing range; drag to adjust; lift to place.
        Mouse: the preview follows the pointer; click to place.
        Green = valid, red = invalid (the reason shows in the status line).
     3. Shield Wall: ⟳ Rotate (or R) turns it 90° before placing.
     4. ✕ Cancel (or Esc) at any time. Battle points are only taken when the
        placement succeeds.
   The finger version holds the preview a little ABOVE your fingertip so you
   can see it. Rules live in the sim (EquipmentSystem.placeError / place).
   ===================================================================== */
import { CONFIG, TEAM, WEAPONS } from '../sim/config';
import { footprint, snapFootprint, isDeployable, type DeployKind } from '../sim/equipment';
import type { Match } from '../sim/match';
import type { EquipmentView } from '../render/equipmentView';

/** Battle cards → equipment (cards that aren't live yet say when they arrive). */
const CARD_KIND: Record<string, string> = { soldier: 'rapidGunTurret', tower: 'shieldWall', cannon: 'cannon', drone: 'scout' };
const LATER: Record<string, string> = { cannon: 'The Cannon arrives in Phase 4B.', scout: 'The Scout arrives in Phase 4C.' };

/** Finger placement: show the preview this many tiles above the fingertip. */
const FINGER_LIFT_TILES = 2.5;

export interface PlacementHost {
  match(): Match | null;
  view(): EquipmentView;
  status(text: string): void;
  toast(text: string): void;
  /** Card highlight / HUD refresh. */
  changed(): void;
}

export class Placement {
  card: string | null = null;
  private kind: DeployKind | null = null;
  private rot = 0;
  private at: { col: number; row: number } | null = null;
  private bar: HTMLElement | null = null;

  constructor(private readonly host: PlacementHost) {
    const wrap = document.getElementById('arena-wrap');
    if (wrap) {
      this.bar = document.createElement('div');
      this.bar.className = 'place-bar';
      this.bar.hidden = true;
      this.bar.innerHTML = `<span class="place-hint"></span><button type="button" data-pl="rotate">⟳ Rotate</button><button type="button" data-pl="cancel">✕ Cancel</button>`;
      this.bar.addEventListener('click', e => {
        const a = (e.target as HTMLElement).closest<HTMLElement>('[data-pl]')?.dataset.pl;
        if (a === 'rotate') this.rotate(); else if (a === 'cancel') this.cancel();
      });
      wrap.appendChild(this.bar);
    }
  }

  get active(): boolean { return !!this.kind; }

  /** A card was tapped. */
  select(card: string): void {
    const kind = CARD_KIND[card];
    if (this.card === card) { this.cancel(); return; }
    if (!kind || !isDeployable(kind)) { this.host.toast(LATER[kind] ?? 'Coming in a later phase.'); return; }
    this.card = card; this.kind = kind; this.rot = 0; this.at = null;
    this.refreshBar();
    this.host.status(`Place a ${WEAPONS[kind].short}: press your territory, drag to adjust, lift to place.`);
    this.host.changed();
  }

  cancel(): void {
    if (!this.kind) return;
    this.card = null; this.kind = null; this.at = null;
    this.host.view().setGhost(null);
    if (this.bar) this.bar.hidden = true;
    this.host.status('Placement cancelled.');
    this.host.changed();
  }

  rotate(): void {
    if (this.kind !== 'shieldWall') return;
    this.rot = (this.rot + 1) % 2;
    if (this.at) {   // keep it centred where it was
      const a = footprint(this.kind, 1 - this.rot), b = footprint(this.kind, this.rot);
      this.at = { col: this.at.col + Math.round((a.w - b.w) / 2), row: this.at.row + Math.round((a.h - b.h) / 2) };
    }
    this.update();
  }

  /** Pointer on the arena (world coords). Returns true when it used the pointer. */
  pointer(w: { x: number; y: number } | null, phase: 'down' | 'move' | 'up' | 'cancel', mouse: boolean): boolean {
    if (!this.kind) return false;
    if (phase === 'cancel') return true;          // a pinch started: keep the preview, don't place
    if (w && phase !== 'up') this.moveTo(w, mouse);
    if (phase === 'up') this.tryPlace();
    return true;
  }

  /** Mouse hover: the preview follows the pointer. */
  hover(w: { x: number; y: number } | null): void {
    if (this.kind && w) this.moveTo(w, true);
  }

  private moveTo(w: { x: number; y: number }, mouse: boolean): void {
    const fp = footprint(this.kind!, this.rot);
    const y = mouse ? w.y : w.y - FINGER_LIFT_TILES * CONFIG.grid.tile;
    this.at = snapFootprint(w.x, y, fp.w, fp.h);
    this.update();
  }

  /** Why it can't go here (null = fine). */
  private error(): string | null {
    const m = this.host.match();
    if (!m || !this.kind || !this.at) return 'Press your territory to choose a spot';
    return m.equipment.placeError(TEAM.ORANGE, this.kind, this.at.col, this.at.row, this.rot);
  }

  private tryPlace(): void {
    const m = this.host.match();
    if (!m || !this.kind || !this.at) return;
    const why = this.error();
    if (why) { this.host.toast(why); return; }
    const kind = this.kind;
    m.equipment.place(TEAM.ORANGE, kind, this.at.col, this.at.row, this.rot);
    this.card = null; this.kind = null; this.at = null;
    this.host.view().setGhost(null);
    if (this.bar) this.bar.hidden = true;
    this.host.status(`${WEAPONS[kind].short} placed · −${WEAPONS[kind].cost} ϟ`);
    this.host.changed();
  }

  /** Re-check validity (also called every frame: points and territory change). */
  update(): void {
    if (!this.kind) return;
    const m = this.host.match();
    if (!m || m.phase !== 'running') { this.cancel(); return; }
    this.refreshBar();
    if (!this.at) { this.host.view().setGhost(null); return; }
    const fp = footprint(this.kind, this.rot), why = this.error(), s = WEAPONS[this.kind];
    this.host.view().setGhost({ kind: this.kind, col: this.at.col, row: this.at.row, w: fp.w, h: fp.h, team: TEAM.ORANGE, valid: !why, range: s.attacks ? s.range : 0 });
    const hint = this.bar?.querySelector('.place-hint');
    if (hint) hint.textContent = why ? `✕ ${why}` : `✓ Lift to place · ${s.cost} ϟ`;
    this.bar?.classList.toggle('bad', !!why);
  }

  private refreshBar(): void {
    if (!this.bar || !this.kind) return;
    this.bar.hidden = false;
    (this.bar.querySelector('[data-pl="rotate"]') as HTMLElement).hidden = this.kind !== 'shieldWall';
    const hint = this.bar.querySelector('.place-hint');
    if (hint && !this.at) hint.textContent = `${WEAPONS[this.kind].short} · ${WEAPONS[this.kind].cost} ϟ · press your territory`;
  }
}
