/* =====================================================================
   homestead/homestead.ts — THE HOMESTEAD'S ONE DOOR INTO TOTL (GDM agent, 2026-12-13; Trello 02.04 / 03.05).

   The Career (career/careerScreen.ts `startCareer`, its agent's hook) sends `tovl:homestead` with the slot and its save
   when New Game or Continue is pressed; this opens the Homestead for it. Everything of the Homestead is fetched only
   then (the run, the house, the farm, the minds: `import()`), so the arena and the menus load nothing more than before.
   main.ts calls `bindHomestead(game)` once. `tovl:homestead-leave` closes it (v0.3.119: the Harvest League's entry).
   ===================================================================== */
import type { Game } from '../game';
import type { CareerSave } from '../career/saves';
import type { HomesteadRun } from './run/homesteadRun';

let run: HomesteadRun | null = null;

export function bindHomestead(game: Game): void {
  addEventListener('tovl:homestead', (e) => {
    const d = (e as CustomEvent<{ slot: number; save: CareerSave }>).detail;
    if (!d) return;
    void import('./run/homesteadRun').then(({ HomesteadRun: Run }) => {
      run ??= new Run(game);
      return run.openFor(d.slot, d.save);
    }).catch((err) => console.error('[homestead] could not load', err));
  });
  // v0.3.119 the Harvest League (career/league/leagueMatch.ts) leaves the Homestead to play its match: the run's own
  //   clean way out (saved, its career modules closed, everything it made disposed), as its ⟵ button does
  addEventListener('tovl:homestead-leave', () => { if (run?.isOpen) run.leave(); });
}
