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
   v0.3.46 (Option D indicators):
     rings      ammo / reload rings on the floor                (default ON)
     hpPct      the % inside HP bars: auto (when readable) ·
                always · off                                    (default auto)
     adaptive   detail follows how big things look on screen;
                off = always the normal size                    (default ON)
     oppIndicators  the opponent's HP bars and ammo rings       (default ON)
     indicatorSize  HP bar size, 0.8–1.4 ×                      (default 1)
   v0.3.47:
     roofs      see-through headquarters roofs: hidden (when one hides a
                character, or you stand under it) · under (only when you
                stand under it) · off (always solid)        (default hidden)
   v0.3.59 the pre-battle screen (ui/matchLoading.ts, render/preBattle.ts):
     preBg      background: random (a new one each competition) ·
                championship · rival · arch                  (default random)
     pre3d      the competitors shown on it in 3D            (default ON)
     preCine    its slow cinematic push-in                   (default ON)
     preLeast   the least it shows, seconds (3–10)           (default 4)
   ===================================================================== */
export type PreBgMode = 'random' | 'championship' | 'rival' | 'arch';
export type HpBarMode = 'always' | 'damaged' | 'selected' | 'off';
export type HpPctMode = 'auto' | 'always' | 'off';
export type RoofMode = 'hidden' | 'under' | 'off';
/** v0.3.58 the HUD with the close cameras, and with the cinematic camera (game.ts updateHudMode). */
export type HudCloseMode = 'compact' | 'full';
export type HudCineMode = 'watch' | 'full';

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
  rings: boolean;
  hpPct: HpPctMode;
  adaptive: boolean;
  oppIndicators: boolean;
  indicatorSize: number;
  roofs: RoofMode;
  /** v0.3.55 close cameras (Follow, Shoulder, Orbit, Top, Side, Drone): how slowly they settle (1 = normal, more = smoother) */
  camSmooth: number;
  /**
   * v0.3.112 FIELD OF VIEW (Joshua: "Add a FOV in settings", two sliders, "max FOV @ 120° like my other games"):
   * first person, and the third-person cameras, degrees as on a landscape screen (40..120). A tall screen sees more
   * (x 70/58, as before), the far cameras less (x 45/58) -- `cameraFov`. Replaces v0.3.55's close-camera offset.
   */
  fovFirst: number;
  /** v0.3.112 GDM's skin depth (pores and creases) on bare skin (characters/skinDepth.ts) */
  skinDepth: boolean;
  fovThird: number;
  /** v0.3.58 HUD with the close cameras: compact (the status line and the Art / − / + / Fit / 2D buttons hidden) or full */
  hudClose: HudCloseMode;
  /** v0.3.58 HUD with the cinematic camera: watch (only the score and timer; a tap shows the rest) or full */
  hudCine: HudCineMode;
  /** v0.3.59 the pre-battle screen's background, its 3D competitors, its cinematic camera, the least it shows (s) */
  preBg: PreBgMode;
  pre3d: boolean;
  preCine: boolean;
  preLeast: number;
}

const KEY = 'tovl-visual';
export const VISUAL_DEFAULTS: Readonly<VisualSettings> = Object.freeze({
  damage: true, energy: true, tiles: false, opponent: true, flashes: true,
  textSize: 1, linger: 1, fade: 0.3, hpBars: 'always',
  rings: true, hpPct: 'auto', adaptive: true, oppIndicators: true, indicatorSize: 1, roofs: 'hidden',
  camSmooth: 1, skinDepth: true, fovFirst: 60, fovThird: 58, hudClose: 'compact', hudCine: 'watch',
  preBg: 'random', pre3d: true, preCine: true, preLeast: 4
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
      hpBars: (['always', 'damaged', 'selected', 'off'] as const).includes(s.hpBars as HpBarMode) ? s.hpBars as HpBarMode : d.hpBars,
      rings: b(s.rings, d.rings), adaptive: b(s.adaptive, d.adaptive), oppIndicators: b(s.oppIndicators, d.oppIndicators),
      hpPct: (['auto', 'always', 'off'] as const).includes(s.hpPct as HpPctMode) ? s.hpPct as HpPctMode : d.hpPct,
      indicatorSize: clamp(s.indicatorSize, 0.8, 1.4, d.indicatorSize),
      roofs: (['hidden', 'under', 'off'] as const).includes(s.roofs as RoofMode) ? s.roofs as RoofMode : d.roofs,
      camSmooth: clamp(s.camSmooth, 0.3, 3, d.camSmooth),
      fovFirst: clamp(s.fovFirst, 40, 120, d.fovFirst), skinDepth: b(s.skinDepth, d.skinDepth),
      // (the old offset kept: 58 + it)
      fovThird: clamp(s.fovThird ?? (Number.isFinite(Number((s as { camFov?: number }).camFov)) ? 58 + Number((s as { camFov?: number }).camFov) : undefined), 40, 120, d.fovThird),
      hudClose: s.hudClose === 'full' ? 'full' : 'compact', hudCine: s.hudCine === 'full' ? 'full' : 'watch',
      preBg: (['random', 'championship', 'rival', 'arch'] as const).includes(s.preBg as PreBgMode) ? s.preBg as PreBgMode : d.preBg,
      pre3d: b(s.pre3d, d.pre3d), preCine: b(s.preCine, d.preCine), preLeast: clamp(s.preLeast, 3, 10, d.preLeast)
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
      if (out) out.textContent = k === 'textSize' || k === 'indicatorSize' ? `${Math.round(Number(v) * 100)}%`
        : k === 'camSmooth' ? `${Number(v).toFixed(1)}×` : k === 'fovFirst' || k === 'fovThird' ? `${Math.round(Number(v))}°` : `${Number(v).toFixed(1)} s`;
    }
  };
  for (const el of els) {
    el.addEventListener(el instanceof HTMLInputElement && el.type === 'range' ? 'input' : 'change', () => {
      const k = el.dataset.visual as keyof VisualSettings;
      const rec = visual as unknown as Record<string, unknown>;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') rec[k] = el.checked;
      else if (k === 'hpBars' || k === 'hpPct' || k === 'roofs' || k === 'hudClose' || k === 'hudCine' || k === 'preBg') rec[k] = el.value;
      else rec[k] = Number(el.value);
      saveVisual(); show();
    });
  }
  root.querySelector<HTMLButtonElement>('#visual-reset')?.addEventListener('click', () => { resetVisual(); show(); });
  show();
}

/**
 * v0.3.112 A CAMERA'S FIELD OF VIEW (vertical degrees, as three.js takes it) from the two FOV settings: first person
 * `fovFirst`, the close cameras (Follow, Shoulder, Orbit) `fovThird`, the far ones (Top, Side, Drone, Cinematic...)
 * `fovThird` x 45/58; a tall screen x 70/58 (55/45 for the far ones) as before. At most 120.
 */
export function cameraFov(kind: 'first' | 'close' | 'far', aspect: number): number {
  const tall = aspect < 1;
  const base = kind === 'first' ? visual.fovFirst : kind === 'close' ? visual.fovThird : visual.fovThird * 45 / 58;
  const k = tall ? (kind === 'far' ? 55 / 45 : 70 / 58) : 1;
  return Math.max(20, Math.min(120, base * k));
}
