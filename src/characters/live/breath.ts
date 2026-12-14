// v0.3.63 her breathing's size (kept apart from kickSim so the Developer menu can set it without loading the live code)
/**
 * v0.3.63 (Joshua: "slightly exaggerated breathing effects", with no live body in matches): how much bigger her breaths
 * are than the builder's own (×). Developer setting, saved on this device (Settings → Developer).
 */
export const BREATH = { scale: loadBreath() };
// v0.3.107 (Joshua: "make both at 1 since live now"): GDM's own size, 1x, for everyone -- the builder's skin breath is on
//   every body now; a new key, so the 1.8 kept on a device by v0.3.63's setting no longer applies
const KEY = 'tovl-breath-v2';
function loadBreath(): number {
  try { const v = Number(localStorage.getItem(KEY)); if (localStorage.getItem(KEY) !== null && Number.isFinite(v) && v >= 0 && v <= 4) return v; } catch { /* no storage */ }
  return 1;
}
export function setBreath(scale: number): void {
  BREATH.scale = Math.max(0, Math.min(4, scale));
  try { localStorage.setItem(KEY, String(BREATH.scale)); } catch { /* no storage */ }
}
