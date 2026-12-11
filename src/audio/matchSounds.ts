/* =====================================================================
   What the match sounds like (v0.3.72): the match's own event list (shots,
   impacts, units deployed / hit / down — the list the effects already read)
   turned into sounds, quieter the further from you. No audio here: the
   choice alone (tested in tests/sound.test.ts); sound.ts plays it.
   ===================================================================== */
import type { MatchEvent } from '../sim/match';
import type { EquipEvent } from '../sim/equipment';
import type { SoundId } from './sound';

export interface Heard { id: SoundId; level: number }

/** How loud something is from this far away (room units; `tile` = one tile): full within 8 tiles, down to 12 % at ~50. */
export function distanceLevel(dx: number, dy: number, tile: number): number {
  const d = Math.hypot(dx, dy) / tile;
  return Math.max(0.12, Math.min(1, 1 - (d - 8) / 48));
}

export interface Listener {
  /** you: where (room units), your team, your index among the commanders */
  x: number; y: number; team: number; index: number;
  tile: number;
  /** a unit's kind by uid (undefined: not there any more) */
  kindOf: (uid: number) => string | undefined;
}

/** The sounds for one frame's events. */
export function hearMatch(events: readonly MatchEvent[], equip: readonly EquipEvent[], me: Listener): Heard[] {
  const out: Heard[] = [];
  const at = (x: number, y: number) => distanceLevel(x - me.x, y - me.y, me.tile);
  for (const ev of events) {
    if (ev.type === 'shot') {
      if (!ev.src) {
        // a character's gun: yours full, the others' quieter (so you can tell your own fire)
        out.push({ id: 'rapid-gun-shot', level: ev.by === me.index ? 1 : 0.6 * at(ev.x, ev.y) });
      } else {
        out.push({ id: me.kindOf(ev.src) === 'cannon' ? 'cannon-shot' : 'turret-shot', level: at(ev.x, ev.y) });
      }
    } else if (ev.type === 'impact') {
      const l = at(ev.x, ev.y);
      if (ev.splash > 0) { out.push({ id: 'cannon-impact', level: l }); continue; }
      if (ev.hitEquip && me.kindOf(ev.hitEquip) === 'shieldWall') continue;   // (the shield's own hit sound, below)
      // (the field starts almost all painted, so nearly every flip takes the other side's tiles: the chime is YOUR
      //  side painting, the swoosh-zap THEM taking yours — a warning, quieter the further away)
      if (ev.team === me.team) out.push({ id: ev.flipped > 0 ? 'tile-capture' : 'paint-splat', level: l });
      else if ((ev.stolen ?? 0) > 0) out.push({ id: 'tile-steal', level: l });
      else out.push({ id: 'paint-splat', level: 0.8 * l });
    }
  }
  for (const ev of equip) {
    const l = at(ev.e.x, ev.e.y);
    if (ev.type === 'deployed') out.push({ id: ev.e.kind === 'shieldWall' ? 'shield-wall-up' : 'turret-deploy', level: l });
    else if (ev.type === 'hit') { if (ev.e.kind === 'shieldWall') out.push({ id: 'shield-hit', level: l }); }
    else if (ev.type === 'down' && ev.e.gone?.reason === 'destroyed') out.push({ id: 'unit-destroyed', level: l });
  }
  return out;
}
