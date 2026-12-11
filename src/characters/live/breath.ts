// v0.3.63 her breathing's size (kept apart from kickSim so the Developer menu can set it without loading the live code)
/**
 * v0.3.63 (Joshua: "slightly exaggerated breathing effects", with no live body in matches): how much bigger her breaths
 * are than the builder's own (×). Developer setting, saved on this device (Settings → Developer).
 */
export const BREATH = { scale: loadBreath() };
function loadBreath(): number {
  try { const v = Number(localStorage.getItem('tovl-breath')); if (localStorage.getItem('tovl-breath') !== null && Number.isFinite(v) && v >= 0 && v <= 4) return v; } catch { /* no storage */ }
  return 1.8;
}
export function setBreath(scale: number): void {
  BREATH.scale = Math.max(0, Math.min(4, scale));
  try { localStorage.setItem('tovl-breath', String(BREATH.scale)); } catch { /* no storage */ }
}
