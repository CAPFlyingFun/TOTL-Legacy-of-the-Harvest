/* =====================================================================
   homestead/run/homesteadSave.ts — THE HOMESTEAD, KEPT FOR EACH CAREER SLOT (TOTL Homestead, 2026-12-13).

   TOTL's Career keeps each slot's farm name, calendar and play time (career/saves.ts, `totl-career-1..3`: its agent's,
   not changed here). The Homestead keeps its own state beside it, one per slot, under `totl-homestead-<slot>`:
     team        the farm's team (🍊 Orange, 🥬 Lettuce: Lettuce is the same farm turned half round), chosen in the
                 Homestead's settings until New Game asks for it
     played      who is played (the other's mind runs them)
     clock       the day and the time of day (GDM's game clock: sim/gameClock.ts, 6x a real hour by default)
     people      where each stands and faces
     minds       each mind's own (their mood, memory, the day so far: mind/mind.ts `save`)
     larder      what is left in the fridge and pantry (homeWorld.ts `save`)
     view        first or third person, the camera's zoom
   THEIR VITALS are not in it: they are each character's own, carried between the Homestead and every match by first
   name, as TOTL's matches already carry them (ui/vitalsCarry.ts `loadVitals` / `saveVitals`). Deleting a career slot
   (Career → Delete) leaves this behind; a New Game in that slot starts it again (`clearHomestead`).
   ===================================================================== */

/** The farm's team. */
export type FarmTeam = 'orange' | 'lettuce';

export interface HomesteadSave {
  version: 1;
  team: FarmTeam;
  played: 'mary' | 'john';
  /** v0.3.108 AUTO: the one played lives by their mind too */
  auto?: boolean;
  clock: { day: number; secondOfDay: number; speed: number } | null;
  people: Partial<Record<'mary' | 'john', { x: number; z: number; yaw: number }>>;
  minds: Partial<Record<'mary' | 'john', unknown>>;
  larder: unknown;
  view: { mode: 'first' | 'third'; zoom: number; styles?: { style?: import('../../render/cameraStyles').CamStyle; kept?: Partial<Record<import('../../render/cameraStyles').CamStyle, { pitch: number; zoom: number }>> } } | null;
  /** when it was written (ISO), and the career's own `created`, to tell a new game in the same slot */
  saved: string;
  career: string;
}

const key = (slot: number): string => `totl-homestead-${slot}`;

/** The slot's Homestead, or null (a new career, or one from before the Homestead, or another career in the slot). */
export function readHomestead(slot: number, careerCreated: string): HomesteadSave | null {
  try {
    const raw = localStorage.getItem(key(slot));
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<HomesteadSave>;
    if (!s || s.version !== 1 || s.career !== careerCreated) return null;
    return {
      version: 1,
      team: s.team === 'lettuce' ? 'lettuce' : 'orange',
      played: s.played === 'john' ? 'john' : 'mary',
      auto: s.auto === true,
      clock: s.clock && Number.isFinite(s.clock.day) && Number.isFinite(s.clock.secondOfDay) ? s.clock : null,
      people: s.people ?? {},
      minds: s.minds ?? {},
      larder: s.larder ?? null,
      view: s.view ?? null,
      saved: typeof s.saved === 'string' ? s.saved : '',
      career: careerCreated,
    };
  } catch { return null; }
}

export function writeHomestead(slot: number, save: HomesteadSave): boolean {
  try { localStorage.setItem(key(slot), JSON.stringify(save)); return true; } catch { return false; }
}

export function clearHomestead(slot: number): void {
  try { localStorage.removeItem(key(slot)); } catch { /* (no storage) */ }
}
