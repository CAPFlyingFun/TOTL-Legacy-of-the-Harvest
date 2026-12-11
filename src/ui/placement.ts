/* =====================================================================
   Equipment placement (v0.3.29, Phase 4B.1) — drag → plan → deploy.

   STAGE 1 · DRAG  Press a card and drag it onto the battlefield. A see-
                   through copy of the real model follows (held a little
                   above your fingertip), snapped to the tile grid, with its
                   firing range.
   STAGE 2 · PLAN  Let go: it stays there as an inactive PLANNING object.
                   Letting go never deploys. Drag it again as often as you
                   like (press on or near it), rotate a Shield Wall, zoom /
                   pan / move freely — touches away from it work as usual.
                   Green = valid, red = invalid (with the reason).
                   A planning object exists only in this UI: only you see it;
                   the AI, projectiles, collision and the economy don't know
                   it's there; it costs nothing and takes no slots.
   STAGE 3 · DEPLOY  The toolbar (name, energy cost, slots, validity, Rotate,
                   Cancel, Deploy) stays until you deploy or cancel. Deploy
                   re-checks EVERYTHING (territory now, energy, slots,
                   characters, equipment, bases, arena) and only then takes
                   the energy and creates the real equipment. Invalid →
                   Deploy is disabled until fixed. Cancel costs nothing.
   Tap a card (no drag) → the same planning mode: tap the battlefield to
   put it down, then adjust and Deploy.
   ===================================================================== */
import { CONFIG, TEAM, WEAPONS, type WeaponStats } from '../sim/config';
import { footprint, snapFootprint, isDeployable, type DeployKind } from '../sim/equipment';
import type { Match } from '../sim/match';
import type { EquipmentView } from '../render/equipmentView';

/** Battle cards → equipment (cards not live yet say when they arrive). */
const CARD_KIND: Record<string, string> = { soldier: 'rapidGunTurret', tower: 'shieldWall', cannon: 'cannon', drone: 'scout', table: 'reloadTable' };
/** v0.3.31: card id → equipment kind (the HUD shows each card's energy and slot cost from it). */
export const CARD_KINDS: Readonly<Record<string, string>> = CARD_KIND;
const LATER: Record<string, string> = { scout: 'The Scout arrives in Phase 4C.' };
/** v0.3.29: kinds that can be turned 90° (the 3 x 3 cannon and 2 x 2 turret look the same either way). */
const ROTATES = new Set(['shieldWall', 'reloadTable']);

/** Finger placement: show the preview this many SCREEN pixels above the fingertip. */
const FINGER_LIFT_PX = 70;
/** A press within this many tiles of the planned object's edge grabs it. */
const GRAB_TILES = 1.5;
/** Pointer travel (px) that turns a card press into a drag. */
const DRAG_START_PX = 12;

type Pt = { x: number; y: number };

export interface PlacementHost {
  match(): Match | null;
  view(): EquipmentView;
  status(text: string): void;
  toast(text: string): void;
  /** Card highlight / HUD refresh. */
  changed(): void;
  /** Screen (client) point → ground point in room units, or null if off the arena. */
  clientToWorld(x: number, y: number): Pt | null;
  /** Is this client point over the arena canvas? */
  overArena(x: number, y: number): boolean;
}

export class Placement {
  card: string | null = null;
  private kind: DeployKind | null = null;
  private rot = 0;
  private at: { col: number; row: number } | null = null;
  /** Mouse hover preview before it's been put down (shown, not planned). */
  private hoverAt: { col: number; row: number } | null = null;
  /** 'drag' = following a finger from the card; 'plan' = resting / being moved; null = idle. */
  private stage: 'drag' | 'plan' | null = null;
  private grabbing = false;
  /** While moving a planned object: object centre minus finger (keeps your grip, no jump). */
  private grip: Pt = { x: 0, y: 0 };
  private bar: HTMLElement | null = null;
  private cardPress: { id: number; card: string; x: number; y: number } | null = null;
  private suppressClickUntil = 0;
  private lastState = '';

  constructor(private readonly host: PlacementHost) {
    const wrap = document.getElementById('arena-wrap');
    if (wrap) {
      this.bar = document.createElement('div');
      this.bar.className = 'place-bar';
      this.bar.hidden = true;
      this.bar.innerHTML = `
        <div class="pb-info"><div class="pb-top"><strong class="pb-name"></strong><span class="pb-cost"></span></div><span class="pb-state"></span></div>
        <button type="button" data-pl="rotate" aria-label="Rotate">⟳</button>
        <button type="button" data-pl="cancel" aria-label="Cancel">✕</button>
        <button type="button" class="primary" data-pl="deploy">Deploy</button>`;
      this.bar.addEventListener('click', e => {
        const a = (e.target as HTMLElement).closest<HTMLElement>('[data-pl]')?.dataset.pl;
        if (a === 'rotate') this.rotate(); else if (a === 'cancel') this.cancel(); else if (a === 'deploy') this.deploy();
      });
      wrap.appendChild(this.bar);
    }
    // Stage 1: press a card and drag it out (document-level so the finger can leave the card)
    const deck = document.getElementById('deck');
    deck?.addEventListener('pointerdown', e => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-card]')?.dataset.card;
      if (c && this.host.match()?.phase === 'running') this.cardPress = { id: e.pointerId, card: c, x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', e => this.cardMove(e), { passive: true });
    addEventListener('pointerup', e => this.cardUp(e));
    addEventListener('pointercancel', e => { if (this.cardPress?.id === e.pointerId) this.cardPress = null; if (this.stage === 'drag') this.cancel(); });
  }

  get active(): boolean { return !!this.kind; }

  /** v0.3.29: the running match's locked definitions (the live table outside a match). */
  private def(kind: string): WeaponStats { return (this.host.match()?.defs ?? WEAPONS)[kind]; }

  /** A card was TAPPED (click from the shell). A drag that just ended swallows its click. */
  select(card: string): void {
    if (performance.now() < this.suppressClickUntil) return;
    if (this.card === card && this.stage === 'plan') { this.cancel(); return; }
    if (!this.begin(card)) return;
    this.stage = 'plan';
    this.host.status(`Tap the battlefield to put the ${this.def(this.kind!).short} down, then adjust and Deploy.`);
    this.update();
  }

  private begin(card: string): boolean {
    const kind = CARD_KIND[card];
    if (!kind || !isDeployable(kind)) { this.host.toast(LATER[kind] ?? 'Coming in a later phase.'); return false; }
    if (this.kind) this.host.view().setGhost(null);
    this.card = card; this.kind = kind; this.rot = 0; this.at = null; this.hoverAt = null; this.grabbing = false;
    this.syncReserve();   // v0.3.36: set aside right away, before the AI's next think
    this.host.changed();
    return true;
  }

  /* ---------------- Stage 1: dragging from a card ---------------- */
  private cardMove(e: PointerEvent): void {
    const p = this.cardPress;
    if (p && p.id === e.pointerId && this.stage !== 'drag' && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_START_PX) {
      if (!this.begin(p.card)) { this.cardPress = null; return; }
      this.stage = 'drag';
      this.host.status(`Drag the ${this.def(this.kind!).short} onto your territory and let go to plan it.`);
    }
    if (this.stage === 'drag' && p?.id === e.pointerId) {
      if (this.host.overArena(e.clientX, e.clientY)) {
        const lift = e.pointerType === 'mouse' ? 0 : FINGER_LIFT_PX;
        const w = this.host.clientToWorld(e.clientX, e.clientY - lift);
        if (w) this.moveTo(w);
      } else { this.at = null; }
      this.update();
    }
  }

  private cardUp(e: PointerEvent): void {
    if (this.cardPress?.id !== e.pointerId) return;
    this.cardPress = null;
    if (this.stage !== 'drag') return;
    this.suppressClickUntil = performance.now() + 400;   // the click that follows is part of this drag
    if (!this.at) { this.cancel(); return; }               // let go off the battlefield: nothing planned
    this.stage = 'plan';                                  // Stage 2 — never deploys on release
    this.host.status('Planned. Drag it to adjust, then press Deploy.');
    this.update();
  }

  /* ---------------- Stage 2: planning ---------------- */

  /** Does a press at this canvas point belong to placement (grab the plan / put it down)? */
  claims(w: Pt | null): boolean {
    if (this.stage !== 'plan' || !w) return false;
    if (!this.at) return true;                           // tap-to-select: the next tap puts it down
    const g = CONFIG.grid, fp = footprint(this.kind!, this.rot);
    const cx = g.originX + (this.at.col + fp.w / 2) * g.tile, cy = g.originY + (this.at.row + fp.h / 2) * g.tile;
    return Math.abs(w.x - cx) <= (fp.w / 2 + GRAB_TILES) * g.tile && Math.abs(w.y - cy) <= (fp.h / 2 + GRAB_TILES) * g.tile;
  }

  /** Arena pointer (world). Returns true when placement used it. */
  pointer(w: Pt | null, phase: 'down' | 'move' | 'up' | 'cancel', _mouse: boolean, _liftedW?: Pt | null): boolean {
    if (this.stage !== 'plan') return false;
    if (phase === 'down') {
      if (!this.claims(w)) return false;
      this.grabbing = true;
      if (!this.at) { this.moveTo(w!); this.grip = { x: 0, y: 0 }; }   // tap-to-select: put it right here
      else { const c = this.centre(); this.grip = { x: c.x - w!.x, y: c.y - w!.y }; }   // grab it where you touched
      this.update();
      return true;
    }
    if (!this.grabbing) return false;
    if (phase === 'cancel' || phase === 'up') { this.grabbing = false; this.update(); return true; }
    if (w) this.moveTo({ x: w.x + this.grip.x, y: w.y + this.grip.y });
    this.update();
    return true;
  }

  private centre(): Pt {
    const g = CONFIG.grid, fp = footprint(this.kind!, this.rot);
    return { x: g.originX + (this.at!.col + fp.w / 2) * g.tile, y: g.originY + (this.at!.row + fp.h / 2) * g.tile };
  }

  /** Mouse hover before it's been put down: the preview follows the pointer. */
  hover(w: Pt | null): void {
    if (this.stage !== 'plan' || this.at) return;
    if (w) { const fp = footprint(this.kind!, this.rot); this.hoverAt = snapFootprint(w.x, w.y, fp.w, fp.h); } else this.hoverAt = null;
  }

  private moveTo(w: Pt): void {
    const fp = footprint(this.kind!, this.rot);
    this.at = snapFootprint(w.x, w.y, fp.w, fp.h);
  }

  rotate(): void {
    if (!this.kind || !ROTATES.has(this.kind)) return;
    this.rot = (this.rot + 1) % 2;
    if (this.at) {   // keep it centred where it was
      const a = footprint(this.kind, 1 - this.rot), b = footprint(this.kind, this.rot);
      this.at = { col: this.at.col + Math.round((a.w - b.w) / 2), row: this.at.row + Math.round((a.h - b.h) / 2) };
    }
    this.update();
  }

  cancel(): void {
    if (!this.kind) return;
    const was = this.stage;
    this.card = null; this.kind = null; this.at = null; this.stage = null; this.grabbing = false;
    this.syncReserve();
    this.host.view().setGhost(null);
    if (this.bar) this.bar.hidden = true;
    if (was) this.host.status('Placement cancelled — nothing spent.');
    this.host.changed();
  }

  /* ---------------- Stage 3: deploy ---------------- */

  /** Why it can't be deployed right now (null = it can). Re-checked live. */
  error(): string | null {
    const m = this.host.match();
    if (!m || !this.kind) return 'No competition running';
    if (!this.at) return 'Put it on the battlefield first';
    return m.equipment.placeError(TEAM.ORANGE, this.kind, this.at.col, this.at.row, this.rot);
  }

  deploy(): boolean {
    const m = this.host.match();
    if (!m || !this.kind || !this.at || this.stage !== 'plan') return false;
    const why = this.error();                        // revalidate EVERYTHING right now
    if (why) { this.host.toast(why); this.update(); return false; }
    const kind = this.kind;
    if (!m.equipment.place(TEAM.ORANGE, kind, this.at.col, this.at.row, this.rot)) { this.update(); return false; }
    this.card = null; this.kind = null; this.at = null; this.stage = null; this.grabbing = false;
    this.syncReserve();
    this.host.view().setGhost(null);
    if (this.bar) this.bar.hidden = true;
    this.host.status(`${this.def(kind).short} deployed · −${this.def(kind).cost} ϟ`);
    this.host.changed();
    return true;
  }

  /**
   * v0.3.31: while you drag or plan a piece, its energy and slots are set aside
   * so your team's AI (Auto, or the helper switch) can't spend them first —
   * it may still place something smaller in what's left. Cancel or deploy and
   * they're free again. v0.3.36: also updated the moment a piece starts or ends.
   */
  private syncReserve(): void {
    const r = this.host.match()?.reserved[TEAM.ORANGE];
    if (r) { const d = this.kind ? this.def(this.kind) : null; r.cost = d ? d.cost : 0; r.slots = d ? d.slots : 0; }
  }

  /** Re-check validity and redraw (also every frame: energy and territory change). */
  update(): void {
    const m = this.host.match();
    this.syncReserve();
    if (!this.kind) return;
    if (!m || m.phase !== 'running') { this.cancel(); return; }
    const s = this.def(this.kind), fp = footprint(this.kind, this.rot), why = this.error();
    const show = this.at ?? this.hoverAt;
    const showWhy = this.at ? why : show ? m.equipment.placeError(TEAM.ORANGE, this.kind, show.col, show.row, this.rot) : null;
    if (show) this.host.view().setGhost({ kind: this.kind, col: show.col, row: show.row, w: fp.w, h: fp.h, team: TEAM.ORANGE, valid: !showWhy, range: s.attacks ? s.range : 0 });
    else this.host.view().setGhost(null);
    const b = this.bar;
    if (!b) return;
    b.hidden = false;
    b.classList.toggle('bad', !!why && !!this.at);
    b.classList.toggle('dragging', this.stage === 'drag');
    (b.querySelector('.pb-name') as HTMLElement).textContent = s.short;
    // v0.3.31: energy (cyan ϟ) and slots (violet ▦) as two badges
    (b.querySelector('.pb-cost') as HTMLElement).innerHTML = `<span class="cost-en" title="Energy">ϟ${s.cost}</span><span class="cost-sl" title="Equipment slots">▦${s.slots}</span>`;
    const state = this.stage === 'drag' ? (this.at ? (why ? `✕ ${why}` : '✓ Let go to plan it here') : 'Drag onto the battlefield')
      : !this.at ? 'Tap the battlefield to put it down'
      : why ? `✕ ${why}` : '✓ Valid — press Deploy';
    (b.querySelector('.pb-state') as HTMLElement).textContent = state;
    // the full reason also goes in the status line under the cards (only when it changes)
    if (state !== this.lastState) { this.lastState = state; if (this.stage === 'plan' && this.at) this.host.status(`${s.short}: ${state}`); }
    (b.querySelector('[data-pl="rotate"]') as HTMLElement).hidden = !ROTATES.has(this.kind);
    const dep = b.querySelector('[data-pl="deploy"]') as HTMLButtonElement;
    dep.disabled = this.stage !== 'plan' || !!why;
  }
}
