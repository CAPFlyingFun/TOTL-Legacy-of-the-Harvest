/* =====================================================================
   homestead/career/workshopFurnish.ts — THE WORKSHOP SHOWS WHAT HAS BEEN BOUGHT (v0.3.130, Trello 03.12).

   The career's equipment (career/equipment/equipment.ts) turned into what the workshop's interior draws: its big door
   open once the key is handed over, the terminal, each bought berth (lit) and the marker racked in it (glowing while it
   cleans), each training station and the course — only once bought. The interior (world/farm/workshopInterior.ts)
   draws it; this file only says what to draw, and only when it changed.
   ===================================================================== */
import { isCleaning, type EquipmentState } from '../../career/equipment/equipment';
import type { MarkerType } from '../../career/equipment/equipmentConfig';

export interface WorkshopFurnishing {
  open: boolean;
  terminal: boolean;
  berths: number;
  racked: { berth: number; type: MarkerType; cleaning: boolean }[];
  stations: { precision: boolean; coverage: boolean; timedRun: boolean };
  course: boolean;
}

type Apply = (f: WorkshopFurnishing) => void;
let apply: Apply | null = null;
let last = '';
let lastF: WorkshopFurnishing | null = null;

/** The interior registers how it draws (once the farm is built). */
export function onWorkshopFurnish(fn: Apply | null): void { apply = fn; last = ''; if (fn && lastF) fn(lastF); }

/** What the workshop should show for this equipment now. */
export function furnishingOf(e: EquipmentState, now: number = Date.now()): WorkshopFurnishing {
  return {
    open: e.workshopOpen,
    terminal: e.facilities.terminal,
    berths: e.facilities.berths,
    racked: e.copies.filter((c) => c.berth !== null).map((c) => ({ berth: c.berth!, type: c.type, cleaning: isCleaning(c, now) })),
    stations: { ...e.facilities.stations },
    course: e.facilities.course,
  };
}

/** Bring the workshop's look up to date (cheap when nothing changed). */
export function syncWorkshop(e: EquipmentState, now: number = Date.now()): WorkshopFurnishing {
  const f = furnishingOf(e, now), key = JSON.stringify(f);
  lastF = f;
  if (key !== last && apply) { last = key; apply(f); }
  return f;
}
