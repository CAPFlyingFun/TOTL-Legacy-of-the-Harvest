/* =====================================================================
   career/equipment/equipmentMatch.ts — THE CAREER'S MARKERS IN A LEAGUE MATCH, AND AFTER IT (v0.3.130, Trello 03.12).

   BEFORE: each Sterling's carried copy (equipment.ts matchLoadout: their chosen one, or another usable one — never one
   being cleaned, never one copy in both hands) becomes the match's `personal` option for their roster place: its type,
   its upgraded magazine (and reload, if its type's levels change it) and its condition. The Grays get nothing here:
   their team's loadout at 100 % (Joshua: "Opponents use 100% condition").
   AFTER: a COMPLETED match (its clock ran out: league.ts `completed`) wears each copy that fired at least once, once per
   match id, if the workshop was already open — and opens the workshop when it was not (the first completed League
   match hands over the key and wears nothing).
   ===================================================================== */
import type { MatchOptions, MatchResult } from '../../sim/match';
import { WEAPONS } from '../../sim/config';
import { isCharacterId, type CharacterId } from '../../characters/profiles';
import { levelOf, matchLoadout, statsAt, wearForMatch, type EquipmentState } from './equipment';

/** Roster place → the copy carried there (kept by the League until the match ends). */
export type PlaceCopies = Record<string, string>;

/** The `personal` match option for the Sterlings in `cast`, and which copy each place carries. */
export function personalForMatch(e: EquipmentState, cast: Record<string, string>, now: number): { personal: NonNullable<MatchOptions['personal']>; copies: PlaceCopies } {
  const sterlings = Object.values(cast).filter((id): id is CharacterId => isCharacterId(id) && id.startsWith('sterling-'));
  const carried = matchLoadout(e, sterlings, now);
  const personal: NonNullable<MatchOptions['personal']> = {}, copies: PlaceCopies = {};
  for (const [place, who] of Object.entries(cast)) {
    const c = isCharacterId(who) ? carried[who] : undefined;
    if (!c) continue;
    const base = WEAPONS[c.type];
    if (!base) continue;
    const s = statsAt(c.type, levelOf(e, c.type), { magazine: base.magazine, reloadTime: base.reloadTime });
    personal[place] = { handheld: c.type, magazine: s.magazine, reloadTime: s.reloadTime, conditionBp: c.condition };
    copies[place] = c.id;
  }
  return { personal, copies };
}

/**
 * A League match ended. `completed`: its clock ran out (an early end or quitting wears nothing and opens nothing).
 * Returns what happened, for the results and the Story.
 */
export function afterMatch(e: EquipmentState, matchId: string, r: Pick<MatchResult, 'handheldShots'>, copies: PlaceCopies, completed: boolean, now: number): { worn: string[]; opened: boolean } {
  if (!completed) return { worn: [], opened: false };
  if (e.worn.includes(matchId)) return { worn: [], opened: false };   // (this match's end seen before: nothing twice)
  if (!e.workshopOpen) {
    // (the first completed match: the key handed over, nothing worn by it)
    e.workshopOpen = true;
    e.worn.push(matchId);
    return { worn: [], opened: true };
  }
  const used = Object.entries(copies).filter(([place]) => (r.handheldShots?.[place] ?? 0) > 0).map(([, id]) => id);
  return { worn: wearForMatch(e, matchId, used, now), opened: false };
}
