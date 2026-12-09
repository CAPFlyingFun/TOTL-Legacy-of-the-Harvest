/* =====================================================================
   Combat overlay (v0.3.31, Phase 4B.4) — screen-space feedback drawn over
   the 3D arena as a few pooled HTML elements (crisp text, dark outlines,
   readable over orange and green at any zoom). VISUAL ONLY: it reads
   events the simulation already produces and never changes the game.

   EQUIPMENT HP BARS
     One per deployed piece, above it: dark outlined track, green → yellow
     at 50 % → red at 25 %, a thin amber reload bar under it while it
     reloads. Never narrower than MIN_BAR_PX on screen however far you
     zoom out. Shows "HP 62/80" when selected or hit in the last 2.5 s.
     Visibility follows Settings → Combat feedback (always · damaged or
     selected · selected only · off). Characters have NO health bar (they
     can't be hurt); their ammo bar and reload ring stay in the 3D scene.

   CUMULATIVE FLOATING NUMBERS (like a combo counter)
     A number is created by the first event and UPDATED by every matching
     event after it instead of spawning new text:
       RED     −2, −4, −6 …  equipment damage, one counter per damaged piece
                              (all attackers add to it; actual HP lost only)
       YELLOW  +0.1, +0.2 …  Capture Energy actually credited, one counter
                              per character / piece that earned it
       WHITE   −1, −2 …      tile HP knocked off enemy tiles that kept their
                              colour, one counter per 4 x 4-tile patch (off by default)
       ORANGE  DISABLED      a piece shut down (its last damage number stays
                              where it was until it fades)
       GREEN                 reserved for repairs (none yet)
     Each update restarts a rolling inactivity timer (default 1 s); after it
     the number fades out (default 0.3 s) and the next event starts at zero.
     Counters stay pinned to their piece / character (they don't drift off).
   All elements come from one pool and are reused; nothing is created per hit.
   ===================================================================== */
import { CONFIG, TEAM } from '../sim/config';
import type { Equip, EquipEvent } from '../sim/equipment';
import type { Match, MatchEvent } from '../sim/match';
import { visual } from '../ui/visualSettings';

type Kind = 'damage' | 'energy' | 'tile' | 'disabled';

interface Counter {
  el: HTMLDivElement;
  key: string;
  kind: Kind;
  value: number;
  /** World position (room x, height, room y) — followed while the anchor lives. */
  x: number; h: number; y: number;
  /** Re-reads the anchor's position each frame; null = stays where it is. */
  follow: (() => { x: number; y: number } | null) | null;
  idle: number;
  pulse: number;
  /** Extra screen-space lift (px) so a piece's energy sits above its damage. */
  lift: number;
}

interface Bar { el: HTMLDivElement; fill: HTMLElement; rl: HTMLElement; label: HTMLElement; uid: number; lastHit: number; used: boolean }

/** Smallest an HP bar gets on screen (px), however far you zoom out. */
const MIN_BAR_PX = 34;
const MAX_BAR_PX = 70;
/** "HP 62/80" stays up this long after a hit (s). */
const HP_TEXT_AFTER_HIT = 2.5;
const POOL_MAX = 48;

export type Project = (x: number, h: number, y: number) => { x: number; y: number } | null;

export class CombatOverlay {
  readonly root: HTMLDivElement;
  private free: HTMLDivElement[] = [];
  private live = new Map<string, Counter>();
  private bars = new Map<number, Bar>();
  private barPool: Bar[] = [];
  private clock = 0;
  private match: Match | null = null;
  /** Counters created since the overlay was made (tests / the perf readout). */
  created = 0;

  /** `after`: the canvas — the overlay goes right after it, so the arena's buttons and controls stay on top. */
  constructor(parent: HTMLElement, after?: Element) {
    const root = document.createElement('div');
    root.className = 'combat-overlay';
    root.setAttribute('aria-hidden', 'true');
    if (after && after.parentElement === parent && parent.insertBefore) parent.insertBefore(root, after.nextSibling);
    else parent.appendChild(root);
    this.root = root;
  }

  setMatch(m: Match | null): void { this.clear(); this.match = m; }

  /** Live counters (for tests and the dev readout). */
  get active(): number { return this.live.size; }
  get pooled(): number { return this.free.length; }
  counterText(key: string): string | null { return this.live.get(key)?.el.textContent ?? null; }

  clear(): void {
    for (const c of this.live.values()) this.release(c.el);
    this.live.clear();
    for (const b of this.bars.values()) { b.el.hidden = true; b.used = false; this.barPool.push(b); }
    this.bars.clear();
  }

  /* ------------------------------------------------------------------ */
  /*  events in                                                          */
  /* ------------------------------------------------------------------ */

  /** Equipment hits and shutdowns (call BEFORE the equipment view drains the list). */
  equipEvents(list: readonly EquipEvent[]): void {
    for (const ev of list) {
      const e = ev.e;
      if (ev.type === 'hit') {
        const b = this.bars.get(e.uid); if (b) b.lastHit = this.clock;
        if (!visual.damage || ev.amount <= 0) continue;
        const m = this.match;
        this.bump(`d${e.uid}`, 'damage', ev.amount, e.x, this.barHeight(e), e.y,
          () => (m && !e.gone ? { x: e.x, y: e.y } : null), 16);   // above the bar's "HP n/max" text
      } else if (ev.type === 'down') {
        const d = this.live.get(`d${e.uid}`); if (d) d.follow = null;      // its final number stays put
        const en = this.live.get(`e${e.uid}`); if (en) en.follow = null;
        if (e.gone?.reason === 'destroyed') this.bump(`x${e.uid}`, 'disabled', 0, e.x, this.barHeight(e), e.y, null, 36);
      }
    }
  }

  /** Match events: Capture Energy credited and tile damage. */
  matchEvents(list: readonly MatchEvent[]): void {
    const m = this.match;
    if (!m) return;
    for (const ev of list) {
      if (ev.type === 'energy') {
        if (!visual.energy || (!visual.opponent && ev.team !== TEAM.ORANGE)) continue;
        if (ev.src) {
          const e = m.equipment.get(ev.src);
          if (!e) continue;
          this.bump(`e${e.uid}`, 'energy', ev.amount, e.x, this.barHeight(e), e.y, () => (e.gone ? null : { x: e.x, y: e.y }), 36);
        } else if (ev.by >= 0 && m.commanders[ev.by]) {
          const c = m.commanders[ev.by].entity;
          this.bump(`c${ev.by}`, 'energy', ev.amount, c.x, 46, c.y, () => ({ x: c.x, y: c.y }), 8);
        }
      } else if (ev.type === 'impact' && ev.cracked > 0) {
        if (!visual.tiles || (!visual.opponent && ev.team !== TEAM.ORANGE)) continue;
        const pc = Math.floor(ev.col / 4), pr = Math.floor(ev.row / 4), g = CONFIG.grid;
        this.bump(`t${ev.team}:${pc},${pr}`, 'tile', ev.cracked, g.originX + (pc * 4 + 2) * g.tile, 6, g.originY + (pr * 4 + 2) * g.tile, null, 0);
      }
    }
  }

  private barHeight(e: Equip): number { return e.kind === 'shieldWall' ? 30 : e.kind === 'cannon' ? 46 : 40; }

  /** Add to a counter (or start one). */
  private bump(key: string, kind: Kind, amount: number, x: number, h: number, y: number, follow: Counter['follow'], lift: number): void {
    let c = this.live.get(key);
    if (c && c.idle > visual.linger) { this.release(c.el); this.live.delete(key); c = undefined; }   // fading: a new sequence starts at zero
    if (!c) {
      const el = this.take();
      if (!el) return;
      el.className = `cfx cfx-${kind}`;
      c = { el, key, kind, value: 0, x, h, y, follow, idle: 0, pulse: 0, lift };
      this.live.set(key, c);
      this.created++;
    }
    c.value += amount;
    c.idle = 0; c.pulse = 1;
    if (follow) c.follow = follow;
    c.el.textContent = kind === 'damage' ? `−${fmtInt(c.value)}` : kind === 'tile' ? `−${fmtInt(c.value)}` : kind === 'energy' ? `+${c.value.toFixed(1)}ϟ` : 'DISABLED';
    c.el.style.opacity = '1';
  }

  private take(): HTMLDivElement | null {
    let el = this.free.pop();
    if (!el) {
      if (this.live.size + this.free.length >= POOL_MAX) {   // full: reuse the oldest-idle one
        let oldest: Counter | null = null;
        for (const c of this.live.values()) if (!oldest || c.idle > oldest.idle) oldest = c;
        if (!oldest) return null;
        this.live.delete(oldest.key);
        return oldest.el;
      }
      el = document.createElement('div');
      this.root.appendChild(el);
    }
    el.hidden = false;
    return el;
  }

  private release(el: HTMLDivElement): void { el.hidden = true; el.textContent = ''; this.free.push(el); }

  /* ------------------------------------------------------------------ */
  /*  every frame                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Move everything to where its piece / character is on screen.
   * `ox/oy` = the canvas's offset inside the overlay's parent.
   */
  update(dt: number, project: Project, ox: number, oy: number, selectedUid: number): void {
    this.clock += dt;
    const m = this.match;
    const scale = visual.textSize, linger = visual.linger, fade = visual.fade;
    // ---- floating numbers
    for (const c of this.live.values()) {
      c.idle += dt;
      c.pulse = Math.max(0, c.pulse - dt * 6);
      const life = c.kind === 'disabled' ? linger + 0.4 : linger;
      if (c.idle >= life + fade) { this.live.delete(c.key); this.release(c.el); continue; }
      if (c.follow) { const p = c.follow(); if (p) { c.x = p.x; c.y = p.y; } else c.follow = null; }
      const s = project(c.x, c.h, c.y);
      if (!s) { c.el.style.opacity = '0'; continue; }
      const k = c.idle > life ? 1 - (c.idle - life) / fade : 1;
      c.el.style.opacity = k.toFixed(2);
      const sz = scale * (1 + c.pulse * 0.25);
      c.el.style.transform = `translate(${(ox + s.x).toFixed(1)}px, ${(oy + s.y - 14 - c.lift * scale).toFixed(1)}px) translate(-50%, -100%) scale(${sz.toFixed(2)})`;
    }
    // ---- equipment HP bars
    const seen = new Set<number>();
    if (m && visual.hpBars !== 'off') {
      for (const e of m.equipment.list) {
        const sel = e.uid === selectedUid, damaged = e.hp < e.maxHp;
        if (visual.hpBars === 'selected' && !sel) continue;
        if (visual.hpBars === 'damaged' && !sel && !damaged) continue;
        const top = project(e.x, this.barHeight(e), e.y);
        if (!top) continue;
        // on-screen width of the footprint → bar width (with a minimum)
        const g = CONFIG.grid, half = e.w * g.tile / 2;
        const l = project(e.x - half, this.barHeight(e), e.y), r = project(e.x + half, this.barHeight(e), e.y);
        const px = l && r ? Math.hypot(r.x - l.x, r.y - l.y) : MIN_BAR_PX;
        const w = Math.max(MIN_BAR_PX, Math.min(MAX_BAR_PX, px * 0.9));
        let b = this.bars.get(e.uid);
        if (!b) { b = this.bar(e.uid); this.bars.set(e.uid, b); b.lastHit = e.lastHit >= 0 && m.elapsed - e.lastHit < 0.2 ? this.clock : -99; }
        seen.add(e.uid);
        const f = Math.max(0, Math.min(1, e.hp / (e.maxHp || 1)));
        b.fill.style.width = `${(f * 100).toFixed(1)}%`;
        b.fill.className = f <= 0.25 ? 'hpf low' : f <= 0.5 ? 'hpf mid' : 'hpf';
        const wpn = e.weapon;
        const rl = !!wpn && wpn.reloading;
        b.rl.hidden = !rl;
        if (rl) (b.rl.firstElementChild as HTMLElement).style.width = `${(wpn!.reloadProgress * 100).toFixed(1)}%`;
        const showText = sel || this.clock - b.lastHit < HP_TEXT_AFTER_HIT;
        b.label.hidden = !showText;
        if (showText) b.label.textContent = `${Math.ceil(e.hp)}/${e.maxHp}`;
        b.el.classList.toggle('enemy', e.team !== TEAM.ORANGE);
        b.el.classList.toggle('sel', sel);
        b.el.style.width = `${w.toFixed(0)}px`;
        b.el.style.transform = `translate(${(ox + top.x).toFixed(1)}px, ${(oy + top.y).toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
    for (const [uid, b] of this.bars) if (!seen.has(uid)) { b.el.hidden = true; b.used = false; this.bars.delete(uid); this.barPool.push(b); }
  }

  private bar(uid: number): Bar {
    let b = this.barPool.pop();
    if (!b) {
      const el = document.createElement('div');
      el.className = 'eqbar';
      el.innerHTML = '<span class="hpl"></span><div class="hpt"><i class="hpf"></i></div><div class="rlt"><i></i></div>';
      this.root.appendChild(el);
      b = { el, fill: el.querySelector('.hpf') as HTMLElement, rl: el.querySelector('.rlt') as HTMLElement, label: el.querySelector('.hpl') as HTMLElement, uid, lastHit: -99, used: true };
    }
    b.uid = uid; b.used = true; b.lastHit = -99; b.el.hidden = false;
    return b;
  }
}

function fmtInt(v: number): string { return String(Math.round(v)); }

