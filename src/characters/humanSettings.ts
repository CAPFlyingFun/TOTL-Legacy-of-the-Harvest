/* =====================================================================
   Human characters — the experimental setting (dev menu → View).
   ---------------------------------------------------------------------
   OFF by default: the robot commanders stay what everyone sees until the
   human characters are approved. Saved on this device ('tovl-humans').

     on        draw the commanders as humans (the robots stay as fallback)
     player    your character: Mary or John
     opponent  the other side's character: Mary or John
     pregnant  pregnancy on or off (Mary) — its OWN setting, not the belly
     belly     Mary's belly, 0-200 %

   The team decides the palette (Team Orange = Bright Orange, Team Lettuce =
   Neon Green); the loadout decides the weapon. Neither is set here.
   ===================================================================== */
import type { HumanId } from './library';

export interface HumanSettings {
  on: boolean;
  player: HumanId;
  opponent: HumanId;
  pregnant: boolean;
  belly: number;
}

const KEY = 'tovl-humans';
export const HUMAN_DEFAULTS: HumanSettings = { on: false, player: 'mary', opponent: 'john', pregnant: false, belly: 0 };

export function loadHumanSettings(): HumanSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...HUMAN_DEFAULTS };
    const s = JSON.parse(raw) as Partial<HumanSettings>;
    const who = (v: unknown, d: HumanId): HumanId => (v === 'mary' || v === 'john' ? v : d);
    return {
      on: !!s.on,
      player: who(s.player, HUMAN_DEFAULTS.player),
      opponent: who(s.opponent, HUMAN_DEFAULTS.opponent),
      pregnant: !!s.pregnant,
      belly: Math.max(0, Math.min(200, Number(s.belly) || 0)),
    };
  } catch { return { ...HUMAN_DEFAULTS }; }
}

export function saveHumanSettings(s: HumanSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* no storage */ }
}
