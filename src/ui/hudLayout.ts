/* =====================================================================
   HUD layout — saved positions, sizes and opacity for on-screen
   controls (v0.3.14 "Edit HUD").

   • Positions are stored PROPORTIONALLY (0..1 of a box), so a layout
     adapts to any screen size. Most controls store their CENTRE; the
     vitals card and OPEN SUPPLIES store their TOP-LEFT corner (they grow
     and shrink with what they show, so they grow down and right).
   • v0.3.101 EVERY battle HUD element is a control. Two kinds:
       - 'css'   the joystick, FIRE, the vitals card and OPEN SUPPLIES:
                 placed by the CSS's --hud-x / --hud-y rules (as before);
       - 'shift' everything else (score bar, timer, pills, pause, CAM,
                 dev, ammo, Tower, energy bar, cards, buttons…): the page
                 lays it out as always, then it is MOVED from there with
                 the CSS `translate` and `scale` properties. Its space in
                 the layout is kept, so nothing else reflows (the arena
                 stays the same size), and its tap handlers are untouched.
     Each control's box ("frame") is the arena (things inside
     #arena-wrap, which clips them) or the whole battle screen (the bars
     above and below the arena in portrait).
   • A 'shift' control at its "natural" spot (hudNatural.json: where the
     page puts it today, measured at 430x932 / 932x430) is not moved at
     all, so the default look is exactly today's on every screen size.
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
     control is clamped fully inside its box.

   • v0.3.103 TWO SCENES, each with its own portrait and landscape
     layouts: 'arena' (the battle HUD, HUD_CONTROLS, saved as before under
     'tovl-hud-layout') and 'homestead' (the Homestead's overlay,
     HOMESTEAD_CONTROLS, saved under 'totl-hud-homestead'). Every
     Homestead control is a 'shift' one, so at its default spot it is not
     moved at all (today's look). Export / Import version 3 holds all four
     layouts: the arena's at the top level (as in versions 1 and 2) and the
     Homestead's under "homestead"; a version 1 or 2 file still imports,
     the Homestead's layouts then taken from the defaults.

   To make another control customizable later, add one line to
   HUD_CONTROLS (or HOMESTEAD_CONTROLS), its entry to hudDefaults.json and
   (a 'shift' one) to hudNatural.json.
   ===================================================================== */
import defaultsJson from './hudDefaults.json';
import naturalJson from './hudNatural.json';
import type { VitalsShown, VitalsStyle, VitalsUnits } from '../vitals/vitalsPanel';

export interface HudControlDef {
  id: string;
  label: string;
  /** v0.3.101 its name on its handle in the editor (the picker shows `label`) */
  short?: string;
  /** CSS selector of the element (inside the battle screen, #battle). */
  selector: string;
  /** what x/y mean: the control's centre (default), its top-left corner or (v0.3.101, 'shift' only) its top-right corner */
  anchor?: 'center' | 'topleft' | 'topright';
  /** this control's own size range (default HUD_LIMITS) */
  scaleMin?: number;
  scaleMax?: number;
  /** v0.3.101 how it is placed: by the --hud-x/--hud-y CSS ('css', default) or moved from where the page lays it out ('shift') */
  mode?: 'css' | 'shift';
  /** v0.3.101 the box x/y are fractions of: the arena (default) or the whole battle screen; (v0.3.103) the Homestead's screen */
  frame?: 'arena' | 'screen' | 'homestead';
  /** v0.3.103 which scene's HUD it belongs to (default the arena) */
  scene?: HudScene;
}

/** v0.3.103 the HUDs the editor edits, each with its own layouts: the battle's and the Homestead's. */
export type HudScene = 'arena' | 'homestead';
export const SCENES: readonly HudScene[] = ['arena', 'homestead'];

/** Every control the player can move. Parents before children (the view tools before CAM and dev). */
export const HUD_CONTROLS: HudControlDef[] = [
  { id: 'joystick', short: 'Move', label: 'Movement joystick', selector: '#joystick' },
  { id: 'fire', short: 'Fire', label: 'FIRE / aim', selector: '#fire' },
  // v0.3.100 GDM's vitals card (ui/vitalsHud.ts's .vitals-slot): portrait shows it at 40 %, so its range goes down to 25 %
  { id: 'vitals', short: 'Vitals', label: 'Vitals card', selector: '.vitals-slot', anchor: 'topleft', scaleMin: 0.25 },
  // v0.3.100 the reload table's OPEN SUPPLIES button, on its own (it sat under the card, at the card's size)
  { id: 'supplies', short: 'Supplies', label: 'Open supplies', selector: '#supplies-slot', anchor: 'topleft', scaleMin: 0.25 },
  // ---- v0.3.101 the rest of the battle HUD ----
  { id: 'score', short: 'Score', label: 'Team score bar', selector: '.battle-head .score', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 1.5 },
  { id: 'pause', short: 'Pause', label: 'Pause button', selector: '#pause', mode: 'shift', frame: 'screen', scaleMin: 0.6, scaleMax: 2 },
  { id: 'mission', short: 'Mode label', label: 'Mode label (QUICK / 1v1)', selector: '#battle-mission', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 2 },
  { id: 'timer', short: 'Timer', label: 'Match timer', selector: '#timer', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 2 },
  { id: 'modechip', short: 'Control mode', label: 'Control mode (MANUAL / AUTO / SEMI)', selector: '#battle-mode', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 2 },
  // (its top-right corner: the row is laid out from the right, and grows or shrinks to the left with the camera)
  { id: 'maptools', short: 'View tools', label: 'View tools (Art, zoom, Fit, 3D, Follow)', selector: '.map-tools', anchor: 'topright', mode: 'shift', scaleMin: 0.6, scaleMax: 2 },
  { id: 'cam', short: 'CAM', label: 'CAM button', selector: '#cam-toggle', mode: 'shift', scaleMin: 0.6, scaleMax: 2.5 },
  { id: 'dev', short: 'Dev', label: 'Developer (tools) button', selector: '#dev-open', mode: 'shift', scaleMin: 0.6, scaleMax: 2.5 },
  { id: 'ammo', short: 'Ammo', label: 'Ammo counter', selector: '#arena-label', mode: 'shift', scaleMin: 0.5, scaleMax: 2 },
  { id: 'tower', short: 'Tower', label: 'Tower button', selector: '#tower-btn', mode: 'shift', scaleMin: 0.5, scaleMax: 2 },
  { id: 'switch', short: 'Switch', label: '2v2 switch button', selector: '#switch-btn', mode: 'shift', scaleMin: 0.5, scaleMax: 2 },
  { id: 'energy', short: 'Energy', label: 'Energy bar (MAX / SLOTS / gears)', selector: '.battle-controls .energy', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 1.5 },
  { id: 'deck', short: 'Cards', label: 'Build cards / loadout', selector: '#deck', mode: 'shift', frame: 'screen', scaleMin: 0.4, scaleMax: 1.5 },
  { id: 'buttons', short: 'Buttons', label: 'Manual/Auto, Upgrades, Settings', selector: '.battle-buttons', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 1.5 },
  { id: 'status', short: 'Status', label: 'Status line', selector: '#battle-status', mode: 'shift', frame: 'screen', scaleMin: 0.5, scaleMax: 1.5 }
  // (the old #ammo-hud counter is hidden since v0.3.15; the ammo counter on screen is #arena-label)
];

/**
 * v0.3.103 EVERY control on the Homestead's screen (homestead/run/stage.ts), all placed from where its CSS lays them
 * out ('shift'), in the Homestead screen's safe area. (There is no camera stick: the view turns with a drag anywhere on
 * the picture. The thoughts have no button: a tap on someone, T, or Settings.)
 */
const hs = (d: Omit<HudControlDef, 'scene' | 'mode' | 'frame'>): HudControlDef => ({ ...d, scene: 'homestead', mode: 'shift', frame: 'homestead' });
export const HOMESTEAD_CONTROLS: HudControlDef[] = [
  hs({ id: 'move', short: 'Move', label: 'MOVE stick', selector: '.hs-move', scaleMin: 0.5, scaleMax: 1.6 }),
  // (its top-right corner: it grows to the left with its word and ⇄)
  hs({ id: 'prompt', short: 'Prompt', label: 'Interaction prompt (and its ⇄ more)', selector: '.hs-prompt', anchor: 'topright', scaleMin: 0.5, scaleMax: 2 }),
  hs({ id: 'swap', short: 'Swap', label: '🔄 Switch character', selector: '.hs-swap', scaleMin: 0.6, scaleMax: 2.5 }),
  hs({ id: 'cards', short: 'Portraits', label: '🧑 Portraits (tap one for their drawer; selected, tap the floor or a thing)', selector: '.hs-cards', scaleMin: 0.5, scaleMax: 1.6 }),
  hs({ id: 'auto', short: 'Auto', label: '🤖 AUTO (both live on their own)', selector: '.hs-auto', scaleMin: 0.6, scaleMax: 2.5 }),
  hs({ id: 'strategy', short: 'Map', label: '🗺️ MAP (strategy view and places)', selector: '.hs-strategy', scaleMin: 0.6, scaleMax: 2.5 }),
  hs({ id: 'view', short: 'CAM', label: 'CAM (tap the next camera, hold the list)', selector: '.hs-view', scaleMin: 0.6, scaleMax: 2.5 }),
  hs({ id: 'settings', short: 'Settings', label: '⚙ Homestead settings', selector: '.hs-settings', scaleMin: 0.6, scaleMax: 2.5 }),
  hs({ id: 'leave', short: 'Leave', label: '‹ Leave (back to the Career menu)', selector: '.hs-back', scaleMin: 0.6, scaleMax: 2.5 }),
  // (its top-left corner: the card is laid out from there and grows down and right)
  hs({ id: 'vitals', short: 'Vitals', label: 'Vitals card', selector: '.hs-vitals', anchor: 'topleft', scaleMin: 0.25 }),
  hs({ id: 'bath', short: 'Bathroom', label: '🚽 Bathroom button', selector: '.hs-bath', scaleMin: 0.6, scaleMax: 2.5 }),
  hs({ id: 'notice', short: 'Notice', label: 'Notice line (now playing…, restocked…)', selector: '.hs-notice', scaleMin: 0.5, scaleMax: 2 }),
  // v0.3.131 THE SIDE RAIL's own pieces
  hs({ id: 'wallet', short: 'Wallet', label: '💵 Wallet (tap for all four currencies)', selector: '.hs-wallet-slot', scaleMin: 0.6, scaleMax: 1.6 }),
  hs({ id: 'dock', short: 'Rail', label: '🌱🛠️🏆 Left rail: Farm, Workshop, League', selector: '.hs-dock', scaleMin: 0.6, scaleMax: 1.6 }),
  hs({ id: 'objective', short: 'Objective', label: '◆ Objective chip (tap for your tasks)', selector: '.hs-objective', scaleMin: 0.6, scaleMax: 1.6 })
];

/** v0.3.103 a scene's controls. */
export const controlsOf = (scene: HudScene = 'arena'): HudControlDef[] => scene === 'homestead' ? HOMESTEAD_CONTROLS : HUD_CONTROLS;
export const defOf = (id: string, scene: HudScene = 'arena'): HudControlDef | undefined => controlsOf(scene).find(d => d.id === id);
/** Where a control's anchor sits in its box, as fractions of its width and height (centre, top-left or top-right). */
export function anchorFrac(def: HudControlDef | undefined): { ax: number; ay: number } {
  const a = def?.anchor ?? 'center';
  return a === 'center' ? { ax: 0.5, ay: 0.5 } : { ax: a === 'topright' ? 1 : 0, ay: 0 };
}

export interface HudItem { x: number; y: number; scale: number; opacity: number }
export type HudOrientation = 'portrait' | 'landscape';
export type HudLayout = Record<string, HudItem>;
export const ORIENTATIONS: readonly HudOrientation[] = ['portrait', 'landscape'];

export const HUD_LIMITS = { scaleMin: 0.6, scaleMax: 1.5, opacityMin: 0.2, opacityMax: 1 };

/** One control's size range. */
export function limitsOf(id?: string, scene: HudScene = 'arena'): { scaleMin: number; scaleMax: number } {
  const def = id ? defOf(id, scene) : undefined;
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

/** Both orientations of one scene. */
export interface HudScenePair { portrait: HudSet; landscape: HudSet }

/** The Export / Import / hudDefaults.json format. */
export const HUD_SHARE_FORMAT = 'totl-hud';
/**
 * v0.3.103 version 3: the Homestead's layouts too, under "homestead" (version 2, v0.3.101: every battle HUD element;
 * version 1: the joystick, FIRE, the card and OPEN SUPPLIES; both still read)
 */
export const HUD_SHARE_VERSION = 3;
export interface HudShare extends HudScenePair {
  format: typeof HUD_SHARE_FORMAT;
  version: number;
  /** the app version that made it (information only) */
  app?: string;
  /** v0.3.103 the Homestead's two layouts (`portrait` and `landscape` are the arena's, where versions 1 and 2 keep them) */
  homestead: HudScenePair;
}

/** Where each scene's layouts are kept on this device (the arena's key is the one it always had). */
const KEYS: Record<HudScene, string> = { arena: 'tovl-hud-layout', homestead: 'totl-hud-homestead-v2' };   // (v0.3.131 the Side Rail HUD: older Homestead layouts placed controls that moved, so they start again from these)
/** (before v0.3.100 the card's three choices were kept here, for both orientations: still read as a fallback) */
const LEGACY_VITALS_KEY = 'tovl-vitals';

export function orientation(): HudOrientation {
  return innerWidth > innerHeight ? 'landscape' : 'portrait';
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function sanitize(it: HudItem, id?: string, scene: HudScene = 'arena'): HudItem {
  const c = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const lim = limitsOf(id, scene);
  return {
    x: c(it.x, 0, 1), y: c(it.y, 0, 1),
    scale: c(it.scale, lim.scaleMin, lim.scaleMax),
    opacity: c(it.opacity, HUD_LIMITS.opacityMin, HUD_LIMITS.opacityMax)
  };
}

/** A control's entry if it is four finite numbers (clamped), else null. */
function itemOf(raw: unknown, id: string, scene: HudScene = 'arena'): HudItem | null {
  if (!isObj(raw)) return null;
  const { x, y, scale, opacity } = raw;
  if (!finite(x) || !finite(y) || !finite(scale) || !finite(opacity)) return null;
  return sanitize({ x, y, scale, opacity }, id, scene);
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

/* ---------------- v0.3.101 where the page itself puts the 'shift' controls ---------------- */

/** A 'shift' control's natural spot (hudNatural.json; v0.3.103 the Homestead's under "homestead"), or null (a 'css' control, or none listed). */
export function naturalItem(o: HudOrientation, id: string, scene: HudScene = 'arena'): HudItem | null {
  const n = naturalJson as unknown as Record<string, Record<string, unknown>>;
  const table = (scene === 'homestead' ? (n.homestead as Record<string, unknown> | undefined)?.[o] : n[o]) as Record<string, unknown> | undefined;
  return defOf(id, scene)?.mode === 'shift' ? itemOf(table?.[id], id, scene) : null;
}
/** True when a 'shift' control sits at its natural spot, full size and opacity: then it is not moved at all. */
export function isNatural(o: HudOrientation, id: string, it: HudItem | undefined, scene: HudScene = 'arena'): boolean {
  const n = naturalItem(o, id, scene);
  if (!n || !it) return false;
  const near = (a: number, b: number) => Math.abs(a - b) < 2e-4;
  return near(n.x, it.x) && near(n.y, it.y) && near(it.scale, 1) && near(it.opacity, 1);
}

/** One scene's two layouts from `src` (its "portrait" and "landscape"), each control checked; missing ones from `base`. */
function sanitizePair(src: Record<string, unknown>, scene: HudScene, base: HudScenePair | null): HudScenePair {
  const out = {} as HudScenePair;
  for (const o of ORIENTATIONS) {
    const set = isObj(src[o]) ? src[o] as Record<string, unknown> : {};
    const b = base?.[o];
    const ctl = isObj(set.controls) ? set.controls : {};
    const controls: HudLayout = {};
    for (const def of controlsOf(scene))
      controls[def.id] = itemOf(ctl[def.id], def.id, scene) ?? (b?.controls[def.id] ? { ...b.controls[def.id] } : naturalItem(o, def.id, scene) ?? { ...MIDDLE });
    out[o] = { controls, vitals: sanitizeVitals(set.vitals, b?.vitals ?? GDM_VITALS) };
  }
  return out;
}

/**
 * An Export / Import / defaults JSON, checked: anything that is not a TOTL HUD layout is REJECTED (throws, with a
 * message to show); inside one, numbers out of range are CLAMPED, unknown controls dropped, and anything missing or
 * malformed taken from `base` (the bundled defaults). v0.3.103 the arena's layouts are its top-level "portrait" and
 * "landscape" (every version), the Homestead's its "homestead" (version 3; an older file: the defaults').
 */
export function sanitizeShare(raw: unknown, base: HudShare | null = null): HudShare {
  if (!isObj(raw)) throw new Error('That is not a HUD layout (expected a JSON object).');
  if (raw.format !== undefined && raw.format !== HUD_SHARE_FORMAT) throw new Error(`That is not a TOTL HUD layout ("format" should be "${HUD_SHARE_FORMAT}").`);
  if (raw.version !== undefined && (!finite(raw.version) || raw.version > HUD_SHARE_VERSION))
    throw new Error(`This layout is version ${String(raw.version)}; this game reads version ${HUD_SHARE_VERSION}. Update the game first.`);
  const home = isObj(raw.homestead) ? raw.homestead : null;
  if (!isObj(raw.portrait) && !isObj(raw.landscape) && !(home && (isObj(home.portrait) || isObj(home.landscape))))
    throw new Error('No "portrait", "landscape" or "homestead" layout in it.');
  const arena = sanitizePair(raw, 'arena', base);
  const out = { format: HUD_SHARE_FORMAT, version: HUD_SHARE_VERSION } as HudShare;
  if (typeof raw.app === 'string') out.app = raw.app.slice(0, 40);
  out.portrait = arena.portrait;
  out.landscape = arena.landscape;
  out.homestead = sanitizePair(home ?? {}, 'homestead', base?.homestead ?? null);
  return out;
}

/** v0.3.104 which scenes' orientations a file carries (an older file: the arena's only). */
export type HudIncluded = Record<HudScene, HudOrientation[]>;
export const ALL_INCLUDED: Readonly<HudIncluded> = Object.freeze({ arena: [...ORIENTATIONS], homestead: [...ORIENTATIONS] });
/** v0.3.104 the layouts a raw file names (any object under a scene's "portrait" / "landscape"). */
export function includedOf(raw: unknown): HudIncluded {
  const r = isObj(raw) ? raw : {}, home = isObj(r.homestead) ? r.homestead : {};
  return { arena: ORIENTATIONS.filter((o) => isObj(r[o])), homestead: ORIENTATIONS.filter((o) => isObj(home[o])) };
}

/**
 * v0.3.104 every layout AS THIS DEVICE SHOWS IT NOW (what it saved, laid over the built-in defaults): what an import
 * fills from (the owner, 2026-12-13: "importing an older HUD export should preserve any layouts that aren't included in
 * that file rather than resetting them").
 */
export function currentShare(): HudShare {
  const arena = effectivePair('arena');
  return { format: HUD_SHARE_FORMAT, version: HUD_SHARE_VERSION, portrait: arena.portrait, landscape: arena.landscape, homestead: effectivePair('homestead') };
}

/**
 * The parsed form of pasted text: the layout, or why it was refused. v0.3.104: what the file leaves out comes from what
 * this device shows now (`currentShare`: its saved layouts, falling back to the defaults), not the defaults alone -- a
 * control missing from an orientation the file has, and the whole of each orientation or scene it does not have (a
 * version-1 or -2 file has the arena's only). `included` says which it had: `saveShare` saves only those.
 */
export function parseShare(text: string): { ok: true; share: HudShare; included: HudIncluded } | { ok: false; error: string } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'That is not valid JSON. Paste the whole text from Export, from { to }.' }; }
  try { return { ok: true, share: sanitizeShare(raw, currentShare()), included: includedOf(raw) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

let defaultsCache: HudShare | null = null;
/** The bundled defaults (hudDefaults.json), checked. A fresh copy each call. */
export function defaultShare(): HudShare {
  defaultsCache ??= sanitizeShare(defaultsJson);
  return structuredClone(defaultsCache);
}
/** v0.3.103 one scene's two layouts in a share (the arena's at its top level). */
export function pairOf(share: HudShare, scene: HudScene): HudScenePair {
  return scene === 'homestead' ? share.homestead : { portrait: share.portrait, landscape: share.landscape };
}
/** v0.3.103 a scene's built-in layout for an orientation (a fresh copy). */
export function defaultSet(o: HudOrientation, scene: HudScene = 'arena'): HudSet {
  return pairOf(defaultShare(), scene)[o];
}

/* ---------------- what this device keeps ---------------- */

interface Stored {
  portrait?: HudLayout;
  landscape?: HudLayout;
  vitals?: Partial<Record<HudOrientation, HudVitalsOptions>>;
}

function readStore(scene: HudScene = 'arena'): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS[scene]) || '{}');
    return isObj(raw) ? raw as Stored : {};
  } catch { return {}; }
}
function writeStore(s: Stored, scene: HudScene = 'arena'): void {
  const KEY = KEYS[scene];
  try {
    const clean: Stored = {};
    for (const o of ORIENTATIONS) if (s[o] && Object.keys(s[o]!).length) clean[o] = s[o];
    if (s.vitals && Object.keys(s.vitals).length) clean.vitals = s.vitals;
    if (Object.keys(clean).length) localStorage.setItem(KEY, JSON.stringify(clean));
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable: layout lasts this session only */ }
}

/** The saved control positions (only those this device saved), of a scene (default the arena). */
export function loadLayouts(scene: HudScene = 'arena'): Partial<Record<HudOrientation, HudLayout>> {
  const raw = readStore(scene);
  const out: Partial<Record<HudOrientation, HudLayout>> = {};
  for (const o of ORIENTATIONS) {
    if (!isObj(raw[o])) continue;
    const lay: HudLayout = {};
    for (const def of controlsOf(scene)) { const it = itemOf((raw[o] as Record<string, unknown>)[def.id], def.id, scene); if (it) lay[def.id] = it; }
    if (Object.keys(lay).length) out[o] = lay;
  }
  return out;
}

/** Save control positions (an orientation left out or empty = back to the defaults). The vitals options are kept. */
export function saveLayouts(l: Partial<Record<HudOrientation, HudLayout>>, scene: HudScene = 'arena'): void {
  const s = readStore(scene);
  for (const o of ORIENTATIONS) s[o] = l[o];
  writeStore(s, scene);
}

/** The vitals options saved for an orientation (null: none saved). */
export function loadVitalsOptions(o: HudOrientation, scene: HudScene = 'arena'): HudVitalsOptions | null {
  const v = readStore(scene).vitals?.[o];
  return v ? sanitizeVitals(v, defaultSet(o, scene).vitals) : null;
}
/** Save (or with null, forget) an orientation's vitals options. */
export function saveVitalsOptions(o: HudOrientation, v: HudVitalsOptions | null, scene: HudScene = 'arena'): void {
  const s = readStore(scene);
  const all = { ...(s.vitals ?? {}) };
  if (v) all[o] = sanitizeVitals(v, defaultSet(o, scene).vitals); else delete all[o];
  s.vitals = all;
  writeStore(s, scene);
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

/** What an orientation shows (of a scene, default the arena): the defaults, with what this device saved laid over them. */
export function effectiveSet(o: HudOrientation, scene: HudScene = 'arena'): HudSet {
  if (scene === 'arena') migrateLegacyVitals();
  const d = defaultSet(o, scene);
  const saved = loadLayouts(scene)[o];
  const controls = { ...d.controls };
  // v0.3.101 a layout saved before every element was a control keeps the new ones where the page puts them (the
  // defaults move some of them to fit the owner's card, which that layout may not have)
  if (saved) for (const def of controlsOf(scene)) if (!(def.id in saved)) { const n = naturalItem(o, def.id, scene); if (n) controls[def.id] = n; }
  return {
    controls: { ...controls, ...(saved ?? {}) },
    vitals: loadVitalsOptions(o, scene) ?? d.vitals
  };
}
/** v0.3.103 both orientations of a scene, as this device shows them. */
export function effectivePair(scene: HudScene = 'arena'): HudScenePair {
  return { portrait: effectiveSet('portrait', scene), landscape: effectiveSet('landscape', scene) };
}

/**
 * Every layout as an Export (the editor passes its unsaved drafts): the arena's two and (v0.3.103) the Homestead's
 * two (left out: as this device shows them).
 */
export function buildShare(sets: Record<HudOrientation, HudSet>, app?: string, homestead?: HudScenePair): HudShare {
  const home = homestead ?? effectivePair('homestead');
  const share: HudShare = { format: HUD_SHARE_FORMAT, version: HUD_SHARE_VERSION, portrait: structuredClone(sets.portrait), landscape: structuredClone(sets.landscape), homestead: structuredClone(home) };
  if (app) share.app = app;
  return sanitizeShare(share, defaultShare());
}
/** The Export text: two-space JSON, numbers rounded to 4 places (plenty for a phone screen). */
export function shareText(share: HudShare): string {
  return JSON.stringify(share, (_k, v) => typeof v === 'number' ? Math.round(v * 10000) / 10000 : v, 2);
}

/**
 * Save an imported layout as this device's: (v0.3.104) the orientations of each scene the file had (`included`, from
 * `parseShare`; left out: all four). Every other layout is kept exactly as this device has it, saved or default.
 */
export function saveShare(share: HudShare, included: Readonly<HudIncluded> = ALL_INCLUDED): void {
  for (const scene of SCENES) {
    const pair = pairOf(share, scene), want = included[scene];
    if (!want.length) continue;
    const s = readStore(scene);
    const vitals = { ...(s.vitals ?? {}) };
    for (const o of want) { s[o] = pair[o].controls; vitals[o] = pair[o].vitals; }
    s.vitals = vitals;
    writeStore(s, scene);
  }
}

/**
 * v0.3.103 THE EDITOR'S SAVE, for the scene it edits: each orientation it changed saved ('edited') or forgotten
 * ('reset': back to the built-in layout); the other scene is never touched.
 */
export function commitDrafts(scene: HudScene, drafts: Partial<Record<HudOrientation, HudSet>>,
  changed: Partial<Record<HudOrientation, 'edited' | 'reset'>>): void {
  const out = { ...loadLayouts(scene) };
  for (const o of ORIENTATIONS) {
    if (changed[o] === 'reset') { delete out[o]; saveVitalsOptions(o, null, scene); }
    else if (changed[o] === 'edited' && drafts[o]) { out[o] = drafts[o]!.controls; saveVitalsOptions(o, drafts[o]!.vitals, scene); }
  }
  saveLayouts(out, scene);
}

/* ---------------- on the page ---------------- */

/**
 * The box controls are placed in: the arena's inner area (already inside the safe areas), or (v0.3.101) the battle
 * screen, or (v0.3.103) the Homestead's screen inside its safe areas (its .hs-ui layer, less its padding).
 */
export function hudBox(frame: 'arena' | 'screen' | 'homestead' = 'arena'): { left: number; top: number; width: number; height: number } | null {
  if (frame === 'homestead') {
    const ui = document.querySelector('.hs-stage .hs-ui') as HTMLElement | null;
    if (!ui) return null;
    const r = ui.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const cs = getComputedStyle(ui), px = (v: string | undefined) => parseFloat(v ?? '') || 0;
    const l = px(cs.paddingLeft), t = px(cs.paddingTop), rt = px(cs.paddingRight), b = px(cs.paddingBottom);
    return { left: r.left + l, top: r.top + t, width: r.width - l - rt, height: r.height - t - b };
  }
  if (frame === 'screen') {
    const b = document.getElementById('battle');
    if (b) { const r = b.getBoundingClientRect(); if (r.width && r.height) return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  }
  const aw = document.getElementById('arena-wrap');
  if (!aw) return null;
  const r = aw.getBoundingClientRect();
  return { left: r.left + aw.clientLeft, top: r.top + aw.clientTop, width: aw.clientWidth, height: aw.clientHeight };
}
export const boxOf = (def: HudControlDef) => hudBox(def.frame ?? 'arena');

/** A control's element on the page (null if it isn't there right now, e.g. the Tower button between matches). */
export function elementOf(def: HudControlDef): HTMLElement | null {
  const root = (def.scene === 'homestead' ? document.querySelector('.hs-stage') : document.getElementById('battle')) ?? document;
  return root.querySelector(def.selector) as HTMLElement | null;
}

/** v0.3.100 whoever shows the vitals card (ui/vitalsHud.ts; v0.3.103 the Homestead's own) is told its options when a layout is applied. */
const vitalsListeners: Partial<Record<HudScene, (v: HudVitalsOptions) => void>> = {};
export function onVitalsOptions(fn: ((v: HudVitalsOptions) => void) | null, scene: HudScene = 'arena'): void {
  if (fn) vitalsListeners[scene] = fn; else delete vitalsListeners[scene];
}

/** Apply a whole orientation (of a scene, default the arena): the controls' places and the vitals card's options. */
export function applySet(set: HudSet, scene: HudScene = 'arena'): void {
  applyLayout(set.controls, scene);
  vitalsListeners[scene]?.(set.vitals);
}

/** per scene: the layout on screen now (re-applied when a 'shift' control changes size or appears) */
const lastLayout: Partial<Record<HudScene, HudLayout>> = {};
/** per scene: what each moved 'shift' control was given (its size and opacity, for readCurrentLayout) */
const shifted: Record<HudScene, Map<string, HudItem>> = { arena: new Map(), homestead: new Map() };

/** Apply the layout on screen again (a control just appeared, e.g. the Tower button at the start of a match). */
export function reapplyLayout(scene: HudScene = 'arena'): void {
  const l = lastLayout[scene];
  if (l) applyLayout(l, scene);
}

/* v0.3.101 a moved 'shift' control is placed from where the page lays it out; if that changes (its text gets wider,
   the cards are redrawn, it is shown after being hidden) it is placed again */
let ro: ResizeObserver | null = null;
const watched = new WeakSet<Element>();
let roQueued = false;
function watch(el: HTMLElement): void {
  if (typeof ResizeObserver === 'undefined') return;
  ro ??= new ResizeObserver(() => {
    if (roQueued) return;
    roQueued = true;
    requestAnimationFrame(() => { roQueued = false; for (const sc of SCENES) { const l = lastLayout[sc]; if (l) placeShifted(l, sc); } });
  });
  for (const e of [el, el.parentElement]) if (e && !watched.has(e)) { watched.add(e); ro.observe(e); }
}

/** Put a 'shift' control back where the page lays it out. */
function unshift(el: HTMLElement): void {
  el.classList.remove('hud-moved', 'hud-rel');
  el.style.removeProperty('translate');
  el.style.removeProperty('scale');
  el.style.removeProperty('filter');
}

/** Move the 'shift' controls (their natural spot, measured with only their size applied, then a translate to the target). */
function placeShifted(layout: HudLayout, scene: HudScene = 'arena'): void {
  const o = orientation(), m = 4, moved = shifted[scene];
  for (const def of controlsOf(scene)) {
    if (def.mode !== 'shift') continue;
    const el = elementOf(def);
    if (!el) continue;
    const it = layout[def.id];
    // (at its natural spot it is left alone; unless a control around it was moved: CAM and dev stay where their
    // layout says when the view tools row moves)
    const inMoved = !!el.parentElement?.closest('.hud-moved');
    if (!it || (isNatural(o, def.id, it, scene) && !inMoved)) { unshift(el); moved.delete(def.id); continue; }
    const box = boxOf(def);
    if (!box) continue;
    watch(el);
    moved.set(def.id, it);
    // (static elements get position: relative so their z-index lifts them over the arena when moved onto it)
    el.classList.remove('hud-rel');
    el.classList.add('hud-moved');
    if (getComputedStyle(el).position === 'static') el.classList.add('hud-rel');
    el.style.removeProperty('translate');
    if (Math.abs(it.scale - 1) > 1e-4) el.style.setProperty('scale', String(it.scale)); else el.style.removeProperty('scale');
    if (it.opacity < 0.999) el.style.setProperty('filter', `opacity(${it.opacity})`); else el.style.removeProperty('filter');
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;   // (hidden right now: placed when it shows, by the ResizeObserver)
    // (its top-left corner, so the anchor lands on the target, kept fully inside the box with a 4 px margin)
    const { ax, ay } = anchorFrac(def);
    const fit = (start: number, len: number, lo: number, size: number) => len + m * 2 >= size ? lo + (size - len) / 2 : Math.min(lo + size - len - m, Math.max(lo + m, start));
    const left = fit(box.left + it.x * box.width - ax * r.width, r.width, box.left, box.width);
    const top = fit(box.top + it.y * box.height - ay * r.height, r.height, box.top, box.height);
    const dx = left - r.left, dy = top - r.top;
    el.style.setProperty('translate', `${dx.toFixed(2)}px ${dy.toFixed(2)}px`);
  }
}

/**
 * Apply a layout to the page (null = the CSS's own placement, used only to measure it). Positions are clamped so
 * each control stays fully inside its box.
 */
export function applyLayout(layout: HudLayout | null | undefined, scene: HudScene = 'arena'): void {
  const custom = !!layout && Object.keys(layout).length > 0;
  // v0.3.103 the Homestead's controls are all moved from where its CSS lays them out
  if (scene === 'homestead') {
    if (custom) { lastLayout.homestead = layout!; placeShifted(layout!, scene); return; }
    delete lastLayout.homestead;
    for (const def of HOMESTEAD_CONTROLS) { const el = elementOf(def); if (el) unshift(el); }
    shifted.homestead.clear();
    return;
  }
  const wrap = document.getElementById('arena-wrap');
  const controls = document.getElementById('controls');
  if (!wrap) return;
  if (custom) lastLayout.arena = layout!; else delete lastLayout.arena;
  const box = hudBox()!;
  let inControls = false;
  for (const def of HUD_CONTROLS) {
    if (def.mode === 'shift') continue;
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
  if (custom) placeShifted(layout!);
  else {
    for (const def of HUD_CONTROLS) if (def.mode === 'shift') { const el = elementOf(def); if (el) unshift(el); }
    shifted.arena.clear();
  }
}

/** Where each control is right now, as a proportional layout (used to measure the CSS's own placement). */
export function readCurrentLayout(scene: HudScene = 'arena'): HudLayout {
  const out: HudLayout = {};
  for (const def of controlsOf(scene)) {
    const el = elementOf(def), box = boxOf(def);
    if (!el || !box || !box.width || !box.height) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    let scale: number, op: number;
    if (def.mode === 'shift') { const s = shifted[scene].get(def.id); scale = s?.scale ?? 1; op = s?.opacity ?? 1; }
    else { scale = Number(el.style.getPropertyValue('--hud-scale')) || 1; op = Number(el.style.opacity) || 1; }
    const { ax, ay } = anchorFrac(def);
    const x = r.left + ax * r.width - box.left, y = r.top + ay * r.height - box.top;
    out[def.id] = sanitize({ x: x / box.width, y: y / box.height, scale, opacity: op }, def.id, scene);
  }
  return out;
}
