/* =====================================================================
   Human characters — the setting (Settings → General → Characters).
   ---------------------------------------------------------------------
   v0.3.33: the humans are the DEFAULT commanders (the robot GLBs stay for
   the future AI robot companions, and still draw while the humans load or
   if their files fail). Saved on this device ('tovl-humans').

     on        draw the commanders as humans
     player    YOUR competitor's look
     opponent  the OTHER side's competitor's look
   Each look is independent:
     character  Mary or John
     pregnant   pregnancy on or off (female characters) — its OWN setting:
                Pregnancy OFF and Pregnancy ON at 0 % are different bodies
     belly      the belly, 0–200 % in 1 % steps (female characters)

   The team decides the palette (Team Orange = Bright Orange, Team Lettuce =
   Neon Green); the loadout decides the weapon. Neither is set here, and
   nothing here changes gameplay (speed, collision, stats).
   Later the storyline sets each character's pregnancy and belly per
   competition — not automatic yet.
   ===================================================================== */
import type { HumanId } from './library';

export interface CompetitorLook {
  character: HumanId;
  pregnant: boolean;
  /** 0–200, whole percent (1 % steps). */
  belly: number;
}

export interface HumanSettings {
  on: boolean;
  player: CompetitorLook;
  opponent: CompetitorLook;
  /** v0.3.88 2v2: your teammate (roster id orange-2) and the opponent's teammate (lettuce-2) */
  mate: CompetitorLook;
  opponentMate: CompetitorLook;
}

/** v0.3.88 which setting holds each roster id's look (orange-1 is `player` and lettuce-1 `opponent`, as in 1v1) */
export type LookSlot = 'player' | 'opponent' | 'mate' | 'opponentMate';
export const LOOK_SLOT: Readonly<Record<string, LookSlot>> = { 'orange-1': 'player', 'orange-2': 'mate', 'lettuce-1': 'opponent', 'lettuce-2': 'opponentMate' };
export const LOOK_SLOTS: readonly LookSlot[] = ['player', 'mate', 'opponent', 'opponentMate'];

const KEY = 'tovl-humans';
/** Which characters have a belly / pregnancy shape (the female ones). */
export const HAS_BELLY: Readonly<Record<HumanId, boolean>> = { mary: true, john: false };

export const HUMAN_DEFAULTS: HumanSettings = {
  on: true,
  player: { character: 'mary', pregnant: false, belly: 0 },
  opponent: { character: 'john', pregnant: false, belly: 0 },
  // v0.3.88 2v2: your teammate John (Nathan, with Mary as Aurora), the other side's Mary
  mate: { character: 'john', pregnant: false, belly: 0 },
  opponentMate: { character: 'mary', pregnant: false, belly: 0 }
};

/** A belly % as stored and used: 0–200, rounded to whole percent (never to 5 %). */
export const clampBelly = (v: unknown): number => Math.max(0, Math.min(200, Math.round(Number(v) || 0)));
const who = (v: unknown, d: HumanId): HumanId => (v === 'mary' || v === 'john' ? v : d);

function look(v: unknown, d: CompetitorLook): CompetitorLook {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CompetitorLook>;
  return { character: who(o.character, d.character), pregnant: typeof o.pregnant === 'boolean' ? o.pregnant : d.pregnant, belly: o.belly === undefined ? d.belly : clampBelly(o.belly) };
}

export function loadHumanSettings(): HumanSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return clone(HUMAN_DEFAULTS);
    return parseHumanSettings(JSON.parse(raw));
  } catch { return clone(HUMAN_DEFAULTS); }
}

/**
 * Read a saved setting. v0.3.30–v0.3.32 saved one pregnancy / belly for every
 * Mary ({ on, player: 'mary', opponent: 'john', pregnant, belly }); that is
 * carried over to BOTH competitors' looks.
 */
export function parseHumanSettings(s: unknown): HumanSettings {
  const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
  const on = typeof o.on === 'boolean' ? o.on : HUMAN_DEFAULTS.on;
  if (typeof o.player === 'string' || typeof o.opponent === 'string') {   // the old shape
    const shared = { pregnant: !!o.pregnant, belly: clampBelly(o.belly) };
    return {
      on,
      player: { character: who(o.player, 'mary'), ...shared },
      opponent: { character: who(o.opponent, 'john'), ...shared },
      mate: { ...HUMAN_DEFAULTS.mate }, opponentMate: { ...HUMAN_DEFAULTS.opponentMate }
    };
  }
  return { on, player: look(o.player, HUMAN_DEFAULTS.player), opponent: look(o.opponent, HUMAN_DEFAULTS.opponent),
    mate: look(o.mate, HUMAN_DEFAULTS.mate), opponentMate: look(o.opponentMate, HUMAN_DEFAULTS.opponentMate) };
}

export function saveHumanSettings(s: HumanSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* no storage */ }
}

export function clone(s: HumanSettings): HumanSettings { return { on: s.on, player: { ...s.player }, opponent: { ...s.opponent }, mate: { ...s.mate }, opponentMate: { ...s.opponentMate } }; }

/**
 * v0.3.88 A competitor's shown name: your team are the Sterlings (Mary's model is Aurora, John's is Nathan, until each
 * character's own profile comes, Trello 03.03); the other side's competitors have no names, only "Opponent" (and a
 * number in 2v2).
 */
export function competitorLabel(cm: { id: string; team: number }, character: HumanId, yourTeam: number): string {
  if (cm.team === yourTeam) return character === 'mary' ? 'Aurora' : 'Nathan';
  return cm.id.endsWith('-2') ? 'Opponent 2' : 'Opponent';
}
