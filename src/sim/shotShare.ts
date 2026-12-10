/* =====================================================================
   Shot share (v0.3.43) — "win by painting, not by fighting".

   Every automatic shooter (deployed units, and players the AI aims for:
   the bot, and you in Semi-Auto / Auto) has a ROLE: the share of its shots
   it may spend on enemy units. The rest go into painting tiles.

     🎨 Painter   0 %   only paints
     ⚖️ Hybrid   30 %   (default) mostly paints, sometimes fights
     ⚔️ Hunter  100 %   fights whenever an enemy unit is in reach, paints
                         when none is (so it's never idle)

   The share is per unit TYPE (WeaponStats.unitShare, in %, editable in the
   dev equipment editor). A unit's panel can override it: Paint = Painter,
   Hunt = Hunter, Auto = its type's share.

   How it's kept: each shooter remembers its last WINDOW shots (unit or
   tile). While its unit shots are under its share it may go for a unit;
   once over, it paints until it's back under. A Hybrid or Hunter with
   nothing it can paint still shoots units rather than standing idle.
   ===================================================================== */
import type { TargetMode } from './equipment';

/** How many recent shots the share is measured over. */
export const SHARE_WINDOW = 20;

export class ShotShare {
  private h: boolean[] = [];
  /** Remember one shot: true = at an enemy unit, false = at a tile. */
  record(atUnit: boolean): void {
    this.h.push(atUnit);
    if (this.h.length > SHARE_WINDOW) this.h.shift();
  }
  /** Share of recent shots that went at units (0..1); 0 before any shot. */
  get frac(): number {
    if (!this.h.length) return 0;
    let n = 0;
    for (const u of this.h) if (u) n++;
    return n / this.h.length;
  }
  get shots(): number { return this.h.length; }
}

/** The share (0..1) a shooter may spend on units under this targeting mode. */
export function unitLimit(mode: TargetMode, unitSharePct: number): number {
  if (mode === 'paint') return 0;            // Paint: Painter
  if (mode === 'equipment') return 1;        // Hunt: Hunter
  return Math.max(0, Math.min(100, unitSharePct ?? 30)) / 100;   // Auto: its type's role
}

/** May the shooter go for an enemy unit right now? */
export function wantUnits(mode: TargetMode, unitSharePct: number, share: ShotShare): boolean {
  const lim = unitLimit(mode, unitSharePct);
  if (lim <= 0) return false;
  if (lim >= 1) return true;
  return share.frac < lim;
}

/** With nothing it can paint, may it shoot units anyway (Hybrid / Hunter — never a Painter)? */
export function unitsWhenNothingToPaint(mode: TargetMode, unitSharePct: number): boolean {
  return unitLimit(mode, unitSharePct) > 0;
}
