/* =====================================================================
   HUD layout — saved positions, sizes and opacity for on-screen
   controls (v0.3.14 "Edit HUD").

   • Positions are stored PROPORTIONALLY (0..1 of the arena box, control
     centre), so a layout adapts to any screen size.
   • Portrait and landscape layouts are saved separately, on this device
     (localStorage), so they survive closing the app and game updates.
   • No saved layout = the built-in default placement from the CSS.
   • The arena box already sits inside the safe areas (notch / Dynamic
     Island / home indicator, either landscape direction), and every
     control is clamped fully inside it.

   To make another control customizable later (dash, abilities, cards,
   energy…), add one line to HUD_CONTROLS.
   ===================================================================== */

export interface HudControlDef {
  id: string;
  label: string;
  /** CSS selector of the element (must live inside #controls). */
  selector: string;
}

/** Controls the player can move today. Future ones: add a row. */
export const HUD_CONTROLS: HudControlDef[] = [
  { id: 'joystick', label: 'Movement joystick', selector: '#joystick' },
  { id: 'fire', label: 'FIRE / aim', selector: '#fire' }
  // v0.3.15: ammo moved to a ring around the commander (counter hidden).
  // Add { id: 'ammo', label: 'Ammo counter', selector: '#ammo-hud' } back to make it placeable again.
];

export interface HudItem { x: number; y: number; scale: number; opacity: number }
export type HudOrientation = 'portrait' | 'landscape';
export type HudLayout = Record<string, HudItem>;

export const HUD_LIMITS = { scaleMin: 0.6, scaleMax: 1.5, opacityMin: 0.2, opacityMax: 1 };

const KEY = 'tovl-hud-layout';

export function orientation(): HudOrientation {
  return innerWidth > innerHeight ? 'landscape' : 'portrait';
}

export function loadLayouts(): Partial<Record<HudOrientation, HudLayout>> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    const out: Partial<Record<HudOrientation, HudLayout>> = {};
    for (const o of ['portrait', 'landscape'] as HudOrientation[]) {
      if (!raw[o] || typeof raw[o] !== 'object') continue;
      const lay: HudLayout = {};
      for (const def of HUD_CONTROLS) {
        const it = raw[o][def.id];
        if (it && [it.x, it.y, it.scale, it.opacity].every((v: unknown) => typeof v === 'number' && isFinite(v as number)))
          lay[def.id] = sanitize(it);
      }
      if (Object.keys(lay).length) out[o] = lay;
    }
    return out;
  } catch { return {}; }
}

export function saveLayouts(l: Partial<Record<HudOrientation, HudLayout>>): void {
  try {
    const clean: Partial<Record<HudOrientation, HudLayout>> = {};
    for (const o of ['portrait', 'landscape'] as HudOrientation[]) if (l[o] && Object.keys(l[o]!).length) clean[o] = l[o];
    if (Object.keys(clean).length) localStorage.setItem(KEY, JSON.stringify(clean));
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable: layout lasts this session only */ }
}

export function sanitize(it: HudItem): HudItem {
  const c = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  return {
    x: c(it.x, 0, 1), y: c(it.y, 0, 1),
    scale: c(it.scale, HUD_LIMITS.scaleMin, HUD_LIMITS.scaleMax),
    opacity: c(it.opacity, HUD_LIMITS.opacityMin, HUD_LIMITS.opacityMax)
  };
}

/** The box controls are placed in: the arena's inner area (already inside the safe areas). */
export function hudBox(): { left: number; top: number; width: number; height: number } | null {
  const aw = document.getElementById('arena-wrap');
  if (!aw) return null;
  const r = aw.getBoundingClientRect();
  return { left: r.left + aw.clientLeft, top: r.top + aw.clientTop, width: aw.clientWidth, height: aw.clientHeight };
}

/**
 * Apply a layout to the page (null = built-in defaults). Positions are
 * clamped so each control stays fully inside the arena box.
 */
export function applyLayout(layout: HudLayout | null | undefined): void {
  const controls = document.getElementById('controls');
  if (!controls) return;
  const custom = !!layout && Object.keys(layout).length > 0;
  controls.classList.toggle('hud-custom', custom);
  const box = hudBox()!;
  for (const def of HUD_CONTROLS) {
    const el = controls.querySelector(def.selector) as HTMLElement | null;
    if (!el) continue;
    const it = layout?.[def.id];
    if (!custom || !it) { el.classList.remove('hud-placed'); el.style.removeProperty('--hud-x'); el.style.removeProperty('--hud-y'); el.style.removeProperty('--hud-scale'); el.style.opacity = ''; continue; }
    // clamp the centre so the scaled control stays inside the box (4 px margin)
    const w = el.offsetWidth * it.scale, h = el.offsetHeight * it.scale, m = 4;
    const minX = box.width ? (w / 2 + m) / box.width : 0, minY = box.height ? (h / 2 + m) / box.height : 0;
    const x = Math.min(1 - minX, Math.max(minX, it.x)), y = Math.min(1 - minY, Math.max(minY, it.y));
    el.classList.add('hud-placed');
    el.style.setProperty('--hud-x', (x * 100).toFixed(3) + '%');
    el.style.setProperty('--hud-y', (y * 100).toFixed(3) + '%');
    el.style.setProperty('--hud-scale', String(it.scale));
    el.style.opacity = String(it.opacity);
  }
}

/** Where each control is right now, as a proportional layout (editor start point). */
export function readCurrentLayout(): HudLayout {
  const controls = document.getElementById('controls');
  const out: HudLayout = {};
  if (!controls) return out;
  const box = hudBox();
  if (!box) return out;
  for (const def of HUD_CONTROLS) {
    const el = controls.querySelector(def.selector) as HTMLElement | null;
    if (!el || !box.width || !box.height) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const scale = Number(el.style.getPropertyValue('--hud-scale')) || 1;
    const op = Number(el.style.opacity) || 1;
    out[def.id] = sanitize({ x: (r.left + r.width / 2 - box.left) / box.width, y: (r.top + r.height / 2 - box.top) / box.height, scale, opacity: op });
  }
  return out;
}
