/* =====================================================================
   HUD layout — saved positions, sizes and opacity for on-screen
   controls (v0.3.14 "Edit HUD").

   • Positions are stored PROPORTIONALLY (0..1 of the arena box), so a
     layout adapts to any screen size. Most controls store their CENTRE;
     the vitals card and OPEN SUPPLIES store their TOP-LEFT corner (they
     grow and shrink with what they show, so they grow down and right).
   • Portrait and landscape layouts are saved separately, on this device
     (localStorage), so they survive closing the app and game updates.
   • v0.3.100 THE BUILT-IN DEFAULTS are one bundled file, hudDefaults.json,
     in the same format as the editor's Export: the owner's export can be
     dropped in there as everyone's default. No saved layout = that file.
     A saved layout only needs the controls that differ; the rest come
     from the defaults.
   • v0.3.100 the vitals card's options (style, Basics/All, units and the
     stats hidden) are part of each orientation's layout too.
   • The arena box already sits inside the safe areas (notch / Dynamic
     Island / home indicator, either landscape direction), and every
     control is clamped fully inside it.

   To make another control customizable later (dash, abilities, cards,
   energy…), add one line to HUD_CONTROLS and its entry to hudDefaults.json.
   ===================================================================== */
import defaultsJson from './hudDefaults.json';
import type { VitalsShown, VitalsStyle, VitalsUnits } from '../vitals/vitalsPanel';

export interface HudControlDef {
  id: string;
  label: string;
  /** CSS selector of the element (inside #arena-wrap). */
  selector: string;
  /** what x/y mean: the control's centre (default) or its top-left corner */
  anchor?: 'center' | 'topleft';
  /** this control's own size range (default HUD_LIMITS) */
  scaleMin?: number;
  scaleMax?: number;
}

/** Controls the player can move today. Future ones: add a row. */
export const HUD_CONTROLS: HudControlDef[] = [
  { id: 'joystick', label: 'Movement joystick', selector: '#joystick' },
  { id: 'fire', label: 'FIRE / aim', selector: '#fire' },
  // v0.3.100 GDM's vitals card (ui/vitalsHud.ts's .vitals-slot): portrait shows it at 40 %, so its range goes down to 25 %
  { id: 'vitals', label: 'Vitals card', selector: '.vitals-slot', anchor: 'topleft', scaleMin: 0.25 },
  // v0.3.100 the reload table's OPEN SUPPLIES button, on its own (it sat under the card, at the card's size)
  { id: 'supplies', label: 'Open supplies', selector: '#supplies-slot', anchor: 'topleft', scaleMin: 0.25 }
  // v0.3.15: ammo moved to a ring around the commander (counter hidden).
  // Add { id: 'ammo', label: 'Ammo counter', selector: '#ammo-hud' } back to make it placeable again.
];

export interface HudItem { x: number; y: number; scale: number; opacity: number }
export type HudOrientation = 'portrait' | 'landscape';
export type HudLayout = Record<string, HudItem>;
export const ORIENTATIONS: readonly HudOrientation[] = ['portrait', 'landscape'];

export const HUD_LIMITS = { scaleMin: 0.6, scaleMax: 1.5, opacityMin: 0.2, opacityMax: 1 };

/** One control's size range. */
export function limitsOf(id?: string): { scaleMin: number; scaleMax: number } {
  const def = id ? HUD_CONTROLS.find(d => d.id === id) : undefined;
  return { scaleMin: def?.scaleMin ?? HUD_LIMITS.scaleMin, scaleMax: def?.scaleMax ?? HUD_LIMITS.scaleMax };
}

/* ---------------- the vitals card's options ---------------- */

/** Every line the vitals card can draw, each with its own show/hide toggle. */
export const VITALS_STAT_KEYS = ['heart', 'breaths', 'speed', 'health', 'water', 'food', 'stamina', 'energy', 'bathroom', 'fear',
  'adrenaline', 'mood', 'temperature', 'effort', 'chips'] as const;
export type VitalsStatKey = typeof VITALS_STAT_KEYS[number];

export interface HudVitalsOptions {
  style: VitalsStyle;
  shown: VitalsShown;
  units: VitalsUnits;
  /** the stats NOT shown (in VITALS_STAT_KEYS order) */
  hidden: VitalsStatKey[];
}

/** Everything one orientation keeps: where each control is, and the vitals card's options. */
export interface HudSet { controls: HudLayout; vitals: HudVitalsOptions }

/** The Export / Import / hudDefaults.json format. */
export const HUD_SHARE_FORMAT = 'totl-hud';
export const HUD_SHARE_VERSION = 1;
export interface HudShare {
  format: typeof HUD_SHARE_FORMAT;
  version: number;
  /** the app version that made it (information only) */
  app?: string;
  portrait: HudSet;
  landscape: HudSet;
}

const KEY = 'tovl-hud-layout';
/** (before v0.3.100 the card's three choices were kept here, for both orientations: still read as a fallback) */
const LEGACY_VITALS_KEY = 'tovl-vitals';

export function orientation(): HudOrientation {
  return innerWidth > innerHeight ? 'landscape' : 'portrait';
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function sanitize(it: HudItem, id?: string): HudItem {
  const c = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const lim = limitsOf(id);
  return {
    x: c(it.x, 0, 1), y: c(it.y, 0, 1),
    scale: c(it.scale, lim.scaleMin, lim.scaleMax),
    opacity: c(it.opacity, HUD_LIMITS.opacityMin, HUD_LIMITS.opacityMax)
  };
}

/** A control's entry if it is four finite numbers (clamped), else null. */
function itemOf(raw: unknown, id: string): HudItem | null {
  if (!isObj(raw)) return null;
  const { x, y, scale, opacity } = raw;
  if (!finite(x) || !finite(y) || !finite(scale) || !finite(opacity)) return null;
  return sanitize({ x, y, scale, opacity }, id);
}

/** The vitals options, every field checked; anything missing or wrong comes from `base`. */
export function sanitizeVitals(raw: unknown, base: HudVitalsOptions): HudVitalsOptions {
  const r = isObj(raw) ? raw : {};
  const hidden = Array.isArray(r.hidden) ? r.hidden : base.hidden;
  return {
    style: r.style === 'list' || r.style === 'gauges' ? r.style : base.style,
    shown: r.shown === 'basics' || r.shown === 'all' ? r.shown : base.shown,
    units: r.units === 'imperial' || r.units === 'metric' || r.units === 'both' ? r.units : base.units,
    hidden: VITALS_STAT_KEYS.filter(k => hidden.includes(k))
  };
}

/** GDM's own defaults for the card (only if hudDefaults.json itself were missing an entry). */
const GDM_VITALS: HudVitalsOptions = { style: 'list', shown: 'basics', units: 'both', hidden: [] };
const MIDDLE: HudItem = { x: 0.5, y: 0.5, scale: 1, opacity: 1 };

/**
 * An Export / Import / defaults JSON, checked: anything that is not a TOTL HUD layout is REJECTED (throws, with a
 * message to show); inside one, numbers out of range are CLAMPED, unknown controls dropped, and anything missing or
 * malformed taken from `base` (the bundled defaults).
 */
export function sanitizeShare(raw: unknown, base: HudShare | null = null): HudShare {
  if (!isObj(raw)) throw new Error('That is not a HUD layout (expected a JSON object).');
  if (raw.format !== undefined && raw.format !== HUD_SHARE_FORMAT) throw new Error(`That is not a TOTL HUD layout ("format" should be "${HUD_SHARE_FORMAT}").`);
  if (raw.version !== undefined && (!finite(raw.version) || raw.version > HUD_SHARE_VERSION))
    throw new Error(`This layout is version ${String(raw.version)}; this game reads version ${HUD_SHARE_VERSION}. Update the game first.`);
  if (!isObj(raw.portrait) && !isObj(raw.landscape)) throw new Error('No "portrait" or "landscape" layout in it.');
  const out = { format: HUD_SHARE_FORMAT, version: HUD_SHARE_VERSION } as HudShare;
  if (typeof raw.app === 'string') out.app = raw.app.slice(0, 40);
  for (const o of ORIENTATIONS) {
    const src = isObj(raw[o]) ? raw[o] as Record<string, unknown> : {};
    const b = base?.[o];
    const ctl = isObj(src.controls) ? src.controls : {};
    const controls: HudLayout = {};
    for (const def of HUD_CONTROLS) controls[def.id] = itemOf(ctl[def.id], def.id) ?? (b ? { ...b.controls[def.id] } : { ...MIDDLE });
    out[o] = { controls, vitals: sanitizeVitals(src.vitals, b?.vitals ?? GDM_VITALS) };
  }
  return out;
}

/** The parsed form of pasted text: the layout, or why it was refused. */
export function parseShare(text: string): { ok: true; share: HudShare } | { ok: false; error: string } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'That is not valid JSON. Paste the whole text from Export, from { to }.' }; }
  try { return { ok: true, share: sanitizeShare(raw, defaultShare()) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

let defaultsCache: HudShare | null = null;
/** The bundled defaults (hudDefaults.json), checked. A fresh copy each call. */
export function defaultShare(): HudShare {
  defaultsCache ??= sanitizeShare(defaultsJson);
  return structuredClone(defaultsCache);
}

/* ---------------- what this device keeps ---------------- */

interface Stored {
  portrait?: HudLayout;
  landscape?: HudLayout;
  vitals?: Partial<Record<HudOrientation, HudVitalsOptions>>;
}

function readStore(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return isObj(raw) ? raw as Stored : {};
  } catch { return {}; }
}
function writeStore(s: Stored): void {
  try {
    const clean: Stored = {};
    for (const o of ORIENTATIONS) if (s[o] && Object.keys(s[o]!).length) clean[o] = s[o];
    if (s.vitals && Object.keys(s.vitals).length) clean.vitals = s.vitals;
    if (Object.keys(clean).length) localStorage.setItem(KEY, JSON.stringify(clean));
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable: layout lasts this session only */ }
}

/** The saved control positions (only those this device saved). */
export function loadLayouts(): Partial<Record<HudOrientation, HudLayout>> {
  const raw = readStore();
  const out: Partial<Record<HudOrientation, HudLayout>> = {};
  for (const o of ORIENTATIONS) {
    if (!isObj(raw[o])) continue;
    const lay: HudLayout = {};
    for (const def of HUD_CONTROLS) { const it = itemOf((raw[o] as Record<string, unknown>)[def.id], def.id); if (it) lay[def.id] = it; }
    if (Object.keys(lay).length) out[o] = lay;
  }
  return out;
}

/** Save control positions (an orientation left out or empty = back to the defaults). The vitals options are kept. */
export function saveLayouts(l: Partial<Record<HudOrientation, HudLayout>>): void {
  const s = readStore();
  for (const o of ORIENTATIONS) s[o] = l[o];
  writeStore(s);
}

/** The vitals options saved for an orientation (null: none saved). */
export function loadVitalsOptions(o: HudOrientation): HudVitalsOptions | null {
  const v = readStore().vitals?.[o];
  return v ? sanitizeVitals(v, defaultShare()[o].vitals) : null;
}
/** Save (or with null, forget) an orientation's vitals options. */
export function saveVitalsOptions(o: HudOrientation, v: HudVitalsOptions | null): void {
  const s = readStore();
  const all = { ...(s.vitals ?? {}) };
  if (v) all[o] = sanitizeVitals(v, defaultShare()[o].vitals); else delete all[o];
  s.vitals = all;
  writeStore(s);
}

/**
 * The card's choices kept before v0.3.100 (Developer menu, both orientations) moved into the HUD layout once, so a
 * phone keeps its look; after that, Reset goes back to hudDefaults.json.
 */
function migrateLegacyVitals(): void {
  try {
    const raw = localStorage.getItem(LEGACY_VITALS_KEY);
    if (raw === null) return;
    localStorage.removeItem(LEGACY_VITALS_KEY);
    const old = JSON.parse(raw);
    for (const o of ORIENTATIONS) if (!loadVitalsOptions(o)) {
      const base = defaultShare()[o].vitals;
      saveVitalsOptions(o, sanitizeVitals({ ...(isObj(old) ? old : {}), hidden: base.hidden }, base));
    }
  } catch { /* nothing kept, or no storage */ }
}

/** What an orientation shows: the defaults, with what this device saved laid over them. */
export function effectiveSet(o: HudOrientation): HudSet {
  migrateLegacyVitals();
  const d = defaultShare()[o];
  const saved = loadLayouts()[o] ?? {};
  return {
    controls: { ...d.controls, ...saved },
    vitals: loadVitalsOptions(o) ?? d.vitals
  };
}

/** Both orientations as an Export (the editor passes its unsaved drafts). */
export function buildShare(sets: Record<HudOrientation, HudSet>, app?: string): HudShare {
  const share: HudShare = { format: HUD_SHARE_FORMAT, version: HUD_SHARE_VERSION, portrait: structuredClone(sets.portrait), landscape: structuredClone(sets.landscape) };
  if (app) share.app = app;
  return sanitizeShare(share, defaultShare());
}
/** The Export text: two-space JSON, numbers rounded to 4 places (plenty for a phone screen). */
export function shareText(share: HudShare): string {
  return JSON.stringify(share, (_k, v) => typeof v === 'number' ? Math.round(v * 10000) / 10000 : v, 2);
}

/** Save an imported layout as this device's, for both orientations. */
export function saveShare(share: HudShare): void {
  const s = readStore();
  s.portrait = share.portrait.controls; s.landscape = share.landscape.controls;
  s.vitals = { portrait: share.portrait.vitals, landscape: share.landscape.vitals };
  writeStore(s);
}

/* ---------------- on the page ---------------- */

/** The box controls are placed in: the arena's inner area (already inside the safe areas). */
export function hudBox(): { left: number; top: number; width: number; height: number } | null {
  const aw = document.getElementById('arena-wrap');
  if (!aw) return null;
  const r = aw.getBoundingClientRect();
  return { left: r.left + aw.clientLeft, top: r.top + aw.clientTop, width: aw.clientWidth, height: aw.clientHeight };
}

/** v0.3.100 whoever shows the vitals card (ui/vitalsHud.ts) is told its options when a layout is applied. */
let vitalsListener: ((v: HudVitalsOptions) => void) | null = null;
export function onVitalsOptions(fn: (v: HudVitalsOptions) => void): void { vitalsListener = fn; }

/** Apply a whole orientation: the controls' places and the vitals card's options. */
export function applySet(set: HudSet): void {
  applyLayout(set.controls);
  vitalsListener?.(set.vitals);
}

/**
 * Apply a layout to the page (null = the CSS's own placement, used only to measure it). Positions are clamped so
 * each control stays fully inside the arena box.
 */
export function applyLayout(layout: HudLayout | null | undefined): void {
  const wrap = document.getElementById('arena-wrap');
  const controls = document.getElementById('controls');
  if (!wrap) return;
  const custom = !!layout && Object.keys(layout).length > 0;
  const box = hudBox()!;
  let inControls = false;
  for (const def of HUD_CONTROLS) {
    const el = wrap.querySelector(def.selector) as HTMLElement | null;
    if (!el) continue;
    const it = layout?.[def.id];
    if (!custom || !it) { el.classList.remove('hud-placed'); el.style.removeProperty('--hud-x'); el.style.removeProperty('--hud-y'); el.style.removeProperty('--hud-scale'); el.style.opacity = ''; continue; }
    if (controls?.contains(el)) inControls = true;
    // clamp so the scaled control stays inside the box (4 px margin)
    const w = el.offsetWidth * it.scale, h = el.offsetHeight * it.scale, m = 4;
    let x: number, y: number;
    if (def.anchor === 'topleft') {
      const maxX = box.width ? 1 - (w + m) / box.width : 1, maxY = box.height ? 1 - (h + m) / box.height : 1;
      const minX = box.width ? m / box.width : 0, minY = box.height ? m / box.height : 0;
      x = Math.max(minX, Math.min(maxX, it.x)); y = Math.max(minY, Math.min(maxY, it.y));
    } else {
      const minX = box.width ? (w / 2 + m) / box.width : 0, minY = box.height ? (h / 2 + m) / box.height : 0;
      x = Math.min(1 - minX, Math.max(minX, it.x)); y = Math.min(1 - minY, Math.max(minY, it.y));
    }
    el.classList.add('hud-placed');
    el.style.setProperty('--hud-x', (x * 100).toFixed(3) + '%');
    el.style.setProperty('--hud-y', (y * 100).toFixed(3) + '%');
    el.style.setProperty('--hud-scale', String(it.scale));
    el.style.opacity = String(it.opacity);
  }
  controls?.classList.toggle('hud-custom', custom && inControls);
}

/** Where each control is right now, as a proportional layout (used to measure the CSS's own placement). */
export function readCurrentLayout(): HudLayout {
  const wrap = document.getElementById('arena-wrap');
  const out: HudLayout = {};
  const box = hudBox();
  if (!wrap || !box || !box.width || !box.height) return out;
  for (const def of HUD_CONTROLS) {
    const el = wrap.querySelector(def.selector) as HTMLElement | null;
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const scale = Number(el.style.getPropertyValue('--hud-scale')) || 1;
    const op = Number(el.style.opacity) || 1;
    const x = def.anchor === 'topleft' ? r.left - box.left : r.left + r.width / 2 - box.left;
    const y = def.anchor === 'topleft' ? r.top - box.top : r.top + r.height / 2 - box.top;
    out[def.id] = sanitize({ x: x / box.width, y: y / box.height, scale, opacity: op }, def.id);
  }
  return out;
}
