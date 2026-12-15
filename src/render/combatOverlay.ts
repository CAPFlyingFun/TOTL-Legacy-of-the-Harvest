/* =====================================================================
   Combat overlay (v0.3.31, Phase 4B.4) — screen-space feedback drawn over
   the 3D arena as a few pooled HTML elements (crisp text, dark outlines,
   readable over orange and green at any zoom). VISUAL ONLY: it reads
   events the simulation already produces and never changes the game.

   EQUIPMENT HP BARS (v0.3.46, Option D)
     One compact bar per deployed piece, anchored to the piece in the world
     and placed just above the top of its WHOLE model on screen (turning
     head and barrel included), so it never covers its own model. Dark
     outlined track, green > 50 % · yellow 26–50 % · red ≤ 25 %, a small
     heart and the % centred inside when readable. Three detail tiers
     (indicatorDetail.ts) by how big a tile looks there, with hysteresis;
     every bar in a tier has identical dimensions. Crowded bars are
     staggered (selected / recently hit first), then simplified, and only
     hidden when almost fully covered; they come back when it clears.
     Bars never sit under the arena's toolbar / labels: near the top edge a
     bar moves just BELOW its piece instead. Nearer bars draw over farther
     ones. Ammo / reload now lives in the floor ring (indicatorRings.ts).
     Characters have NO bars (they can't be hurt).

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
import { BAR, BAR_NORMAL_PCT, NUMBER_SCALE, TierMemory, overlapFrac, type Rect, type Tier } from './indicatorDetail';
import type { OverlaySprite } from './overlaySprites';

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
  /** v0.3.58: where it is drawn this frame (its bottom middle, CSS px), its size (without the pulse) and the pulse */
  view: { x: number; y: number; size: number; pop: number; opacity: number } | null;
}

interface Bar {
  el: HTMLDivElement; fill: HTMLElement; pct: HTMLElement; heart: HTMLElement; track: HTMLElement;
  uid: number; lastHit: number; used: boolean;
  /** last applied look (so styles are only written when something changes) */
  look: string; fillKey: string;
  /** stagger level, time it could have dropped a level, smoothed screen y */
  level: number; calm: number; sy: number; soff: number; fresh: boolean;
  /** v0.3.58: what it looks like and where it is this frame (overlaySprites.ts draws it) */
  view: { x: number; y: number; w: number; h: number; opacity: number; z: number; tier: Tier; k: number; pct: boolean; heart: boolean; sel: boolean; enemy: boolean; f: number; pctTxt: string } | null;
}

/** What the battlefield adds each frame (v0.3.46). All optional so tests can skip it. */
export interface OverlayFrame {
  /** Size of one arena tile on screen (CSS px) at a world spot. */
  tilePx?: (x: number, h: number, y: number) => number;
  /** A piece's model extent: horizontal radius (head / barrel turning included) and top height. */
  bounds?: (e: Equip) => { r: number; top: number };
  /** Screen rectangles (overlay coords) no bar may sit under: toolbar, labels. */
  safe?: Rect[];
  /** Overlay size (bars are kept inside it). */
  width?: number; height?: number;
}

/** A bar counts as "recently hit" (drawn with priority) this long (s). */
const RECENT_HIT = 2.5;
/** Gap between a model's top and its bar (px). */
const GAP = 3;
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
  private tiers = new TierMemory();
  private numTiers = new TierMemory();
  /** v0.3.46: where each piece's bar ended up this frame (for its numbers) */
  private barTop = new Map<number, { x: number; y: number }>();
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
          () => (m && !e.gone ? { x: e.x, y: e.y } : null), 0);   // v0.3.46: right on top of its bar
      } else if (ev.type === 'down') {
        const d = this.live.get(`d${e.uid}`); if (d) d.follow = null;      // its final number stays put
        const en = this.live.get(`e${e.uid}`); if (en) en.follow = null;
        if (e.gone?.reason === 'destroyed') this.bump(`x${e.uid}`, 'disabled', 0, e.x, this.barHeight(e), e.y, null, 18);
      }
    }
  }

  /** Match events: Capture Energy credited and tile damage. */
  matchEvents(list: readonly MatchEvent[]): void {
    const m = this.match;
    if (!m) return;
    for (const ev of list) {
      if (ev.type === 'energy') {
        if (!visual.energy || (!visual.opponent && ev.team !== m.you)) continue;
        if (ev.src) {
          const e = m.equipment.get(ev.src);
          if (!e) continue;
          this.bump(`e${e.uid}`, 'energy', ev.amount, e.x, this.barHeight(e), e.y, () => (e.gone ? null : { x: e.x, y: e.y }), 18);
        } else if (ev.by >= 0 && m.commanders[ev.by]) {
          const c = m.commanders[ev.by].entity;
          this.bump(`c${ev.by}`, 'energy', ev.amount, c.x, 72, c.y, () => ({ x: c.x, y: c.y }), 8);
        }
      } else if (ev.type === 'impact' && ev.cracked > 0) {
        if (!visual.tiles || (!visual.opponent && ev.team !== m.you)) continue;
        const pc = Math.floor(ev.col / 4), pr = Math.floor(ev.row / 4), g = CONFIG.grid;
        this.bump(`t${ev.team}:${pc},${pr}`, 'tile', ev.cracked, g.originX + (pc * 4 + 2) * g.tile, 6, g.originY + (pr * 4 + 2) * g.tile, null, 0);
      }
    }
  }

  private barHeight(e: Equip): number { return e.kind === 'shieldWall' ? 30 : e.kind === 'cannon' ? 46 : e.kind === 'reloadTable' ? 40 : 40; }

  /** Add to a counter (or start one). */
  private bump(key: string, kind: Kind, amount: number, x: number, h: number, y: number, follow: Counter['follow'], lift: number): void {
    let c = this.live.get(key);
    if (c && c.idle > visual.linger) { this.release(c.el); this.live.delete(key); c = undefined; }   // fading: a new sequence starts at zero
    if (!c) {
      const el = this.take();
      if (!el) return;
      el.className = `cfx cfx-${kind}`;
      c = { el, key, kind, value: 0, x, h, y, follow, idle: 0, pulse: 0, lift, view: null };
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
  update(dt: number, project: Project, ox: number, oy: number, selectedUid: number, f: OverlayFrame = {}): void {
    this.clock += dt;
    // bars first: numbers then sit on top of their piece's bar
    this.updateBars(dt, project, ox, oy, selectedUid, f);
    const m = this.match;
    const scale = visual.textSize, linger = visual.linger, fade = visual.fade;
    const seenNum = new Set<string>();
    // ---- floating numbers
    for (const c of this.live.values()) {
      c.idle += dt;
      c.pulse = Math.max(0, c.pulse - dt * 6);
      const life = c.kind === 'disabled' ? linger + 0.4 : linger;
      if (c.idle >= life + fade) { this.live.delete(c.key); this.release(c.el); continue; }
      if (c.follow) { const p = c.follow(); if (p) { c.x = p.x; c.y = p.y; } else c.follow = null; }
      // v0.3.46: smaller when zoomed out, so a number never dwarfs the bars and rings around it
      let k = 1;
      if (f.tilePx && visual.adaptive) { seenNum.add(c.key); k = NUMBER_SCALE[this.numTiers.get(c.key, f.tilePx(c.x, c.h, c.y))]; }
      const uid = c.key[0] === 'd' || c.key[0] === 'e' || c.key[0] === 'x' ? Number(c.key.slice(1)) : NaN;
      const top = Number.isFinite(uid) ? this.barTop.get(uid) : undefined;
      let sx: number, sy: number;
      if (top) { sx = top.x; sy = top.y - 2; }
      else { const s = project(c.x, c.h, c.y); if (!s) { c.el.style.opacity = '0'; c.view = null; continue; } sx = ox + s.x; sy = oy + s.y - 14 * k; }
      const fa = c.idle > life ? 1 - (c.idle - life) / fade : 1;
      c.el.style.opacity = fa.toFixed(2);
      const sz = scale * k * (1 + c.pulse * 0.25);
      c.view = { x: sx, y: sy - c.lift * scale * k, size: scale * k, pop: 1 + c.pulse * 0.25, opacity: fa };
      c.el.style.transform = `translate(${sx.toFixed(1)}px, ${(sy - c.lift * scale * k).toFixed(1)}px) translate(-50%, -100%) scale(${sz.toFixed(2)})`;
    }
    if (f.tilePx) this.numTiers.forget(seenNum as Set<string | number>);
    void m;
  }

  /** v0.3.46 Option D HP bars: tiers, model bounds, stagger, safe areas. */
  private updateBars(dt: number, project: Project, ox: number, oy: number, selectedUid: number, f: OverlayFrame): void {
    const m = this.match;
    this.barTop.clear();
    const seen = new Set<number>();
    if (m && visual.hpBars !== 'off') {
      const items: { b: Bar; e: Equip; cx: number; top: number; bottom: number; left: number; right: number; w: number; h: number; prio: number; depth: number; tier: Tier; simple: boolean }[] = [];
      for (const e of m.equipment.list) {
        if (e.gone) continue;
        const sel = e.uid === selectedUid, damaged = e.hp < e.maxHp;
        if (visual.hpBars === 'selected' && !sel) continue;
        if (visual.hpBars === 'damaged' && !sel && !damaged) continue;
        if (!visual.oppIndicators && e.team !== m.you && !sel) continue;
        // the whole model's extent on screen (head / barrel at any angle)
        const bd = f.bounds ? f.bounds(e) : { r: e.w * CONFIG.grid.tile / 2, top: this.barHeight(e) };
        let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, n = 0;
        for (let a = 0; a < 8; a++) {
          const dx = Math.sin(a * Math.PI / 4) * bd.r, dy = Math.cos(a * Math.PI / 4) * bd.r;
          for (const h of [0, bd.top]) {
            const s = project(e.x + dx, h, e.y + dy);
            if (!s) continue;
            n++; if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y; if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
          }
        }
        const c = project(e.x, bd.top, e.y);
        if (!c || !n) continue;
        const tile = f.tilePx ? f.tilePx(e.x, bd.top, e.y) : 12;
        const tier: Tier = visual.adaptive ? this.tiers.get(e.uid, tile) : 1;
        let b = this.bars.get(e.uid);
        if (!b) { b = this.bar(e.uid); this.bars.set(e.uid, b); b.lastHit = e.lastHit >= 0 && m.elapsed - e.lastHit < 0.2 ? this.clock : -99; }
        seen.add(e.uid);
        const recent = this.clock - b.lastHit < RECENT_HIT;
        const dim = this.dims(tier);
        const sizeK = visual.indicatorSize;
        const w = (dim.w + (dim.heart ? dim.heart + 2 : 0)) * sizeK, h = Math.max(dim.h, dim.heart) * sizeK;
        items.push({ b, e, cx: ox + c.x, top: oy + minY, bottom: oy + maxY, left: ox + minX, right: ox + maxX, w, h, prio: sel ? 2 : recent ? 1 : 0, depth: c.y, tier, simple: false });
      }
      // priority first, then nearer the camera (lower on screen) first
      items.sort((a, b) => b.prio - a.prio || b.depth - a.depth);
      const placed: Rect[] = [];
      const safe = f.safe ?? [];
      const W = f.width ?? Infinity;
      let z = items.length + 10;
      for (const it of items) {
        const b = it.b, step = it.h + 2;
        // above the model; flipped just below it when the top spot is under the toolbar / off the top
        const aboveY = it.top - GAP - it.h;
        const hitsSafe = (y: number) => y < 0 || safe.some(r => overlapFrac({ x: it.cx - it.w / 2, y, w: it.w, h: it.h }, r) > 0);
        const below = hitsSafe(aboveY);
        const yAt = (lvl: number) => below ? it.bottom + GAP + lvl * step : aboveY - lvl * step;
        const rectAt = (lvl: number): Rect => ({ x: it.cx - it.w / 2, y: yAt(lvl), w: it.w, h: it.h });
        const cover = (r: Rect) => placed.reduce((s, p) => s + overlapFrac(r, p), 0);
        // other pieces' models (their middle part) are soft obstacles: a bar prefers not to sit on a neighbour
        const models = items.filter(o => o !== it).map(o => ({ x: o.left + (o.right - o.left) * 0.15, y: o.top + (o.bottom - o.top) * 0.15, w: (o.right - o.left) * 0.7, h: (o.bottom - o.top) * 0.7 }));
        const onModel = (r: Rect) => models.some(q => overlapFrac(r, q) > 0.25);
        const okAt = (l: number) => cover(rectAt(l)) === 0 && !(!below && hitsSafe(yAt(l)));
        let lvl = -1;
        for (let l = 0; l <= 2; l++) if (okAt(l) && !onModel(rectAt(l))) { lvl = l; break; }
        if (lvl < 0) for (let l = 0; l <= 2; l++) if (okAt(l)) { lvl = l; break; }
        // calm down: only drop to a lower level after it has been free for a moment (no jitter)
        if (lvl >= 0 && lvl < b.level) { b.calm += dt; if (b.calm < 0.35 && cover(rectAt(b.level)) === 0) lvl = b.level; else b.calm = 0; }
        else b.calm = 0;
        let hide = false;
        if (lvl < 0) {
          // crowded: keep the least-covered spot, simplify; hide only when nearly fully covered
          let best = 0, bc = Infinity;
          for (let l = 0; l <= 2; l++) { const c = cover(rectAt(l)); if (c < bc) { bc = c; best = l; } }
          lvl = best; it.simple = it.prio === 0;
          hide = it.prio === 0 && bc > 0.7;
        }
        b.level = lvl;
        const r = rectAt(lvl);
        // keep inside the arena sideways
        if (r.x < 2) r.x = 2; if (r.x + r.w > W - 2) r.x = W - 2 - r.w;
        // the piece itself is under the toolbar: its bar would be too, so it waits until it's clear
        if (safe.some(q => overlapFrac(r, q) > 0)) hide = true;
        if (!hide) placed.push(r);
        // only the STAGGER offset glides (no lag behind the piece when the camera moves); snaps while paused
        const off = r.y - rectAt(0).y;
        b.soff = b.fresh || dt <= 0 ? off : b.soff + (off - b.soff) * Math.min(1, dt * 16);
        b.fresh = false;
        b.sy = rectAt(0).y + b.soff;
        this.paint(b, it.e, it.tier, it.simple, it.e.uid === selectedUid);
        b.el.style.opacity = hide ? '0' : '1';
        b.el.style.zIndex = String(z);
        { const d = this.dims(it.tier), k = visual.indicatorSize, f = Math.max(0, Math.min(1, it.e.hp / (it.e.maxHp || 1)));
          const pct = !it.simple && d.font > 0 && visual.hpPct !== 'off' && (it.tier === 2 || visual.hpPct === 'always');
          b.view = { x: r.x, y: b.sy, w: it.w, h: it.h, opacity: hide ? 0 : 1, z, tier: it.tier, k, pct, heart: !it.simple && d.heart > 0, sel: it.e.uid === selectedUid, enemy: it.e.team !== (m?.you ?? TEAM.ORANGE), f, pctTxt: `${Math.round(f * 100)}%` }; }
        z--;
        b.el.style.transform = `translate(${r.x.toFixed(1)}px, ${b.sy.toFixed(1)}px)`;
        if (!hide) this.barTop.set(it.e.uid, { x: r.x + r.w / 2, y: Math.min(b.sy, below ? it.top : b.sy) });
      }
    }
    for (const [uid, b] of this.bars) if (!seen.has(uid)) { b.el.hidden = true; b.used = false; this.bars.delete(uid); this.barPool.push(b); }
    this.tiers.forget(seen as Set<string | number>);
  }

  private dims(tier: Tier): { w: number; h: number; border: number; radius: number; heart: number; font: number } {
    if (visual.hpPct === 'always' && tier === 1) return BAR_NORMAL_PCT;
    return BAR[tier];
  }

  /** Write the bar's look (only what changed). */
  private paint(b: Bar, e: Equip, tier: Tier, simple: boolean, sel: boolean): void {
    const d = this.dims(tier), k = visual.indicatorSize;
    const showPct = !simple && d.font > 0 && visual.hpPct !== 'off' && (tier === 2 || visual.hpPct === 'always');
    const showHeart = !simple && d.heart > 0;
    const look = `${tier}|${k}|${showPct}|${showHeart}|${sel}|${e.team}`;
    if (b.look !== look) {
      b.look = look;
      b.track.style.width = `${(d.w * k).toFixed(1)}px`;
      b.track.style.height = `${(d.h * k).toFixed(1)}px`;
      b.track.style.borderWidth = `${d.border}px`;
      b.track.style.borderRadius = `${d.radius}px`;
      b.heart.style.display = showHeart ? '' : 'none';   // (an <svg> has no .hidden)
      if (showHeart) { b.heart.style.width = b.heart.style.height = `${(d.heart * k).toFixed(1)}px`; }
      b.pct.hidden = !showPct;
      if (showPct) b.pct.style.fontSize = `${(d.font * k).toFixed(1)}px`;
      b.el.classList.toggle('enemy', e.team !== (this.match?.you ?? TEAM.ORANGE));
      b.el.classList.toggle('sel', sel);
    }
    const f = Math.max(0, Math.min(1, e.hp / (e.maxHp || 1)));
    const pctTxt = `${Math.round(f * 100)}%`;
    const fk = `${pctTxt}|${showPct}`;
    if (b.fillKey !== fk) {
      b.fillKey = fk;
      b.fill.style.width = `${(f * 100).toFixed(1)}%`;
      b.fill.className = f <= 0.25 ? 'hpf low' : f <= 0.5 ? 'hpf mid' : 'hpf';
      if (showPct) b.pct.textContent = pctTxt;
    }
  }

  private bar(uid: number): Bar {
    let b = this.barPool.pop();
    if (!b) {
      const el = document.createElement('div');
      el.className = 'eqbar';
      el.innerHTML = '<svg class="hph" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 9 1.2 5.3A2.3 2.3 0 0 1 5 2.3a2.3 2.3 0 0 1 3.8 3Z"/></svg><div class="hpt"><i class="hpf"></i><b class="hpp"></b></div>';
      this.root.appendChild(el);
      b = { el, fill: el.querySelector('.hpf') as HTMLElement, pct: el.querySelector('.hpp') as HTMLElement, heart: el.querySelector('.hph') as unknown as HTMLElement,
        track: el.querySelector('.hpt') as HTMLElement, uid, lastHit: -99, used: true, look: '', fillKey: '', level: 0, calm: 0, sy: 0, soff: 0, fresh: true, view: null };
    }
    b.uid = uid; b.used = true; b.lastHit = -99; b.el.hidden = false; b.level = 0; b.calm = 0; b.soff = 0; b.fresh = true; b.look = ''; b.fillKey = ''; b.view = null;
    return b;
  }

  /**
   * v0.3.58 DRAWN IN THE 3D PICTURE (overlaySprites.ts): the page elements stay hidden (`gl`), and each bar and number is
   * given to the battlefield as a sprite to draw between the world and the characters.
   */
  set gl(on: boolean) { this.root.style.display = on ? 'none' : ''; }
  *sprites(): Generator<OverlaySprite> {
    for (const [uid, b] of this.bars) {
      const v = b.view;
      if (!v || v.opacity <= 0) continue;
      yield {
        id: `b${uid}`, look: `${v.tier}|${v.k}|${v.pct}|${v.heart}|${v.sel}|${v.enemy}|${v.pctTxt}|${v.w.toFixed(1)}|${v.h.toFixed(1)}`,
        x: v.x - 2, y: v.y - 2, w: v.w + 4, h: v.h + 4, opacity: v.opacity, z: 1000 + v.z, pop: 1,
        draw: (ctx) => drawBar(ctx, v, this.dims(v.tier)),
      };
    }
    for (const c of this.live.values()) {
      const v = c.view;
      if (!v || v.opacity <= 0.01) continue;
      const text = c.el.textContent ?? '', font = NUMBER_FONT[c.kind] * v.size, stroke = 3 * v.size;
      const w = textWidth(text, font, c.kind) + stroke * 2 + 8, h = font * 1.25 + stroke * 2 + 6;
      yield {
        id: `n${c.key}`, look: `${c.kind}|${text}|${font.toFixed(2)}`,
        x: v.x - w / 2, y: v.y - h + 3, w, h, opacity: v.opacity, z: 5000, pop: v.pop,
        draw: (ctx, cw, ch) => drawNumber(ctx, text, c.kind, font, stroke, cw, ch),
      };
    }
  }

  /** Test read-back: bar tier / staggering level / hidden, by piece uid. */
  barState(uid: number): { tier: string; level: number; hidden: boolean; w: string; h: string; y: number; pct: boolean } | null {
    const b = this.bars.get(uid);
    return b ? { tier: b.look.split('|')[0], level: b.level, hidden: b.el.style.opacity === '0', w: b.track.style.width, h: b.track.style.height, y: b.sy, pct: !b.pct.hidden } : null;
  }
}

function fmtInt(v: number): string { return String(Math.round(v)); }

/* ---- v0.3.58: the bars and numbers drawn as the page drew them (index.html .eqbar, .cfx) ---- */
const NUMBER_FONT: Record<Kind, number> = { damage: 16, energy: 15, tile: 13, disabled: 14 };
const NUMBER_COLOR: Record<Kind, string> = { damage: '#ff4d3d', energy: '#ffe14a', tile: '#ffffff', disabled: '#ff9a2e' };
const FONT = (px: number) => `900 ${px.toFixed(2)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
let measurer: CanvasRenderingContext2D | null = null;
function textWidth(text: string, px: number, kind: Kind): number {
  measurer ??= document.createElement('canvas').getContext('2d');
  if (!measurer) return text.length * px * 0.6;
  measurer.font = FONT(px);
  return measurer.measureText(text).width + (kind === 'disabled' ? text.length * px * 0.08 : 0);
}
function drawNumber(ctx: CanvasRenderingContext2D, text: string, kind: Kind, px: number, stroke: number, w: number, h: number): void {
  ctx.font = FONT(px);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  if (kind === 'disabled') (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(px * 0.08).toFixed(1)}px`;
  const x = w / 2, y = h - stroke - 3 - px * 0.12;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1;
  ctx.lineWidth = stroke; ctx.strokeStyle = '#0b0f14'; ctx.strokeText(text, x, y);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = NUMBER_COLOR[kind]; ctx.fillText(text, x, y);
}
function drawBar(ctx: CanvasRenderingContext2D, v: NonNullable<Bar['view']>, d: { w: number; h: number; border: number; radius: number; heart: number; font: number }): void {
  const k = v.k, pad = 2;
  let x = pad;
  const midY = pad + v.h / 2;
  if (v.heart) {
    const s = d.heart * k;
    ctx.save(); ctx.translate(x, midY - s / 2); ctx.scale(s / 10, s / 10);
    const p = new Path2D('M5 9 1.2 5.3A2.3 2.3 0 0 1 5 2.3a2.3 2.3 0 0 1 3.8 3Z');
    ctx.fillStyle = '#ff4d5e'; ctx.fill(p); ctx.lineWidth = 0.9; ctx.strokeStyle = '#000'; ctx.stroke(p);
    ctx.restore();
    x += s + 2;
  }
  const tw = d.w * k, th = d.h * k, ty = midY - th / 2, r = d.radius;
  // the outline glow (white, an enemy's orange, the selected piece's brighter white)
  ctx.lineWidth = v.sel ? 2 : 1; ctx.strokeStyle = v.sel ? '#ffffff' : v.enemy ? 'rgba(255,138,106,0.67)' : 'rgba(255,255,255,0.4)';
  round(ctx, x - 0.5, ty - 0.5, tw + 1, th + 1, r + 0.5); ctx.stroke();
  ctx.fillStyle = '#000'; round(ctx, x, ty, tw, th, r); ctx.fill();
  const b = d.border;
  ctx.fillStyle = '#0b1218'; round(ctx, x + b, ty + b, tw - 2 * b, th - 2 * b, Math.max(0, r - b)); ctx.fill();
  if (v.f > 0) {
    ctx.fillStyle = v.f <= 0.25 ? '#ff4436' : v.f <= 0.5 ? '#ffd23a' : '#5fe04a';
    round(ctx, x + b, ty + b, Math.max(1, (tw - 2 * b) * v.f), th - 2 * b, 1); ctx.fill();
  }
  if (v.pct) {
    const px = d.font * k;
    ctx.font = `800 ${px.toFixed(2)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = '#000'; ctx.strokeText(v.pctTxt, x + tw / 2, midY + 0.5);
    ctx.fillStyle = '#fff'; ctx.fillText(v.pctTxt, x + tw / 2, midY + 0.5);
  }
}
function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + q, y); ctx.arcTo(x + w, y, x + w, y + h, q); ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q); ctx.arcTo(x, y, x + w, y, q); ctx.closePath();
}

