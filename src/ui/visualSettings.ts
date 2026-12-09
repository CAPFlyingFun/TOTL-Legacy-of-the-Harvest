/* =====================================================================
   Combat feedback settings (v0.3.31, Phase 4B.4) — what the battlefield
   SHOWS about hits, energy and equipment health. Visual only: none of it
   changes the game. Saved on this device ('tovl-visual').

     damage     red cumulative equipment-damage numbers        (default ON)
     energy     yellow cumulative Capture Energy numbers        (default ON)
     tiles      white cumulative tile-HP damage numbers         (default OFF)
     opponent   the opponent's own numbers (its Capture Energy and tile
                damage) — damage on anyone's equipment follows `damage`  (ON)
     flashes    equipment hit flashes                           (default ON)
     textSize   floating text size, 0.7–1.6 ×                   (default 1)
     linger     inactivity before a number fades, seconds       (default 1)
     fade       fade-out time, seconds                          (default 0.3)
     hpBars     equipment HP bars: always · damaged (or selected) ·
                selected · off                                  (default always)
   ===================================================================== */
export type HpBarMode = 'always' | 'damaged' | 'selected' | 'off';

export interface VisualSettings {
  damage: boolean;
  energy: boolean;
  tiles: boolean;
  opponent: boolean;
  flashes: boolean;
  textSize: number;
  linger: number;
  fade: number;
  hpBars: HpBarMode;
}

const KEY = 'tovl-visual';
export const VISUAL_DEFAULTS: Readonly<VisualSettings> = Object.freeze({
  damage: true, energy: true, tiles: false, opponent: true, flashes: true,
  textSize: 1, linger: 1, fade: 0.3, hpBars: 'always'
});

const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/** The one live copy every renderer reads (changes apply at once). */
export const visual: VisualSettings = load();

function load(): VisualSettings {
  const d = { ...VISUAL_DEFAULTS };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw) as Partial<VisualSettings>;
    const b = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
    return {
      damage: b(s.damage, d.damage), energy: b(s.energy, d.energy), tiles: b(s.tiles, d.tiles),
      opponent: b(s.opponent, d.opponent), flashes: b(s.flashes, d.flashes),
      textSize: clamp(s.textSize, 0.7, 1.6, d.textSize), linger: clamp(s.linger, 0.3, 3, d.linger), fade: clamp(s.fade, 0.1, 1.5, d.fade),
      hpBars: (['always', 'damaged', 'selected', 'off'] as const).includes(s.hpBars as HpBarMode) ? s.hpBars as HpBarMode : d.hpBars
    };
  } catch { return d; }
}

export function saveVisual(): void {
  try { localStorage.setItem(KEY, JSON.stringify(visual)); } catch { /* no storage */ }
}

export function resetVisual(): void { Object.assign(visual, VISUAL_DEFAULTS); saveVisual(); }

/**
 * Wire the Settings → General → "Combat feedback" panel (index.html) to the
 * live settings. Each control has data-visual="<key>".
 */
export function bindVisualPanel(root: ParentNode = document): void {
  const els = Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-visual]'));
  const show = () => {
    for (const el of els) {
      const k = el.dataset.visual as keyof VisualSettings, v = visual[k];
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!v;
      else el.value = String(v);
      const out = el.parentElement?.querySelector('output');
      if (out) out.textContent = k === 'textSize' ? `${Math.round(Number(v) * 100)}%` : `${Number(v).toFixed(1)} s`;
    }
  };
  for (const el of els) {
    el.addEventListener(el instanceof HTMLInputElement && el.type === 'range' ? 'input' : 'change', () => {
      const k = el.dataset.visual as keyof VisualSettings;
      const rec = visual as unknown as Record<string, unknown>;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') rec[k] = el.checked;
      else if (k === 'hpBars') rec[k] = el.value;
      else rec[k] = Number(el.value);
      saveVisual(); show();
    });
  }
  root.querySelector<HTMLButtonElement>('#visual-reset')?.addEventListener('click', () => { resetVisual(); show(); });
  show();
}
