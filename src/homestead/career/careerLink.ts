/* =====================================================================
   homestead/career/careerLink.ts — WHERE THE CAREER PLUGS INTO THE HOMESTEAD (v0.3.119, Chapter 1; Trello 00.04).

   The Homestead (homesteadRun.ts) knows nothing of money, crops, the story or the League: it makes one CareerLink when a
   career opens, steps it every frame, saves it with the slot and closes it on leaving. The link owns the career's
   EconomyState (career/economy.ts): loads it, catches up the time away ONCE (`catchUp`), simulates the bots every
   frame (`advance`), saves it with the Homestead and on hiding the page.

   EACH PART OF THE CAREER IS A MODULE (its own file, its own agent): it gets a CareerContext on `open`, a `frame` each
   frame and `close` on leaving. Add a module by adding one line to MODULES below; nothing else of the Homestead's code
   is touched. The modules share state only through the context (the economy, its events: `onEconomy`, the story's
   triggers: `storyTrigger`).
   ===================================================================== */
import type * as THREE from 'three';
import type { CareerSave } from '../../career/saves';
import { sharedProgression } from '../../progression/progression';
import { catchUp, loadEconomy, saveEconomy, advance, setDocks, setStarterBeds, type EconomyState, type ProductionReport } from '../../career/economy';
import { dockSpot } from './planterLayout';
import { PLOT, at } from '../world/homestead/homesteadLayout';
import { setChapterNow } from '../../career/chapterGate';
import { ActivityLog } from './activityLog';
import './activityLog.css';
import type { RailApi } from '../ui/rail';

/** What a module may use of the Homestead (read only; its own UI goes in `ui`, its own meshes in `world`). */
export interface CareerContext {
  readonly slot: number;
  readonly career: CareerSave;
  readonly economy: EconomyState;
  /** what the time away earned when this career opened (null: nothing counted); the economy module shows it once */
  readonly offline: ProductionReport | null;
  /** the farm's team ('lettuce': the same farm turned half round) */
  readonly team: 'orange' | 'lettuce';
  /** the HUD's layer over the game (stage.ts `ui`): a module adds its own elements here and removes them on close */
  readonly ui: HTMLElement;
  /** the world scene (metres): a module adds its own meshes here and removes and disposes them on close */
  readonly world: THREE.Scene;
  /** where the one played is now (metres) */
  playerAt(): { x: number; z: number };
  /** whether the strategy (🗺️) view is open */
  strategyOn(): boolean;
  /** the camera drawing the world (metres) */
  camera(): THREE.Camera;
  /** a short message: v0.3.122 an entry in the career's activity log (activityLog.ts), not a pop-up line */
  notice(text: string, seconds?: number): void;
  /** v0.3.122 the career's activity log: an entry that moves on in place (a farm job), by its id */
  readonly log?: ActivityLog;
  /** v0.3.131 the Side Rail HUD: the drawers, the wallet slot, the objective chip, finding places (homestead/ui/rail.ts) */
  readonly rail?: RailApi;
  /** save the slot now (the Homestead and the economy) */
  saveNow(): void;
  /**
   * v0.3.122 a farm job for the family: someone free walks to `spot`, works `seconds` facing `at`, and `finish` runs (or
   * `dropped`). False when no one can be sent at all. Absent: no one to send (jobs are done at once).
   */
  farmJob?(job: FarmJobAsk): boolean;
  /**
   * v0.3.130 MINI PAINT PRACTICE (trainingModule.ts): the one played draws `weapon` in the chosen outfit (place 'home':
   * casual, 'combat': her competition suit), aims and fires; `null` puts it away and gives her home outfit back.
   */
  practiceBody?(on: { weapon: string; place: 'home' | 'combat'; face?: number } | null): void;
  practiceAim?(yaw: number, shot: boolean): void;
  /** where the one played faces (GDM yaw: 0 toward +z) */
  playerYaw?(): number;
  /** who the one played is */
  playerId?(): string | null;
}

/** v0.3.122 a job at a bed, as the farm asks it of the Homestead */
export interface FarmJobAsk {
  readonly bed: string;
  readonly what: string;
  readonly spot: { x: number; z: number };
  readonly at: { x: number; z: number };
  readonly seconds: number;
  assigned(who: string): void;
  arrived(): void;
  finish(): void;
  dropped(why: string): void;
}

export interface CareerModule {
  readonly id: string;
  open(ctx: CareerContext): void | Promise<void>;
  frame(dt: number, ctx: CareerContext): void;
  close(ctx: CareerContext): void;
}

/** THE MODULES, in the order they open (each agent adds its own line; a module that fails to load is left out). */
const MODULES: (() => Promise<CareerModule>)[] = [
  // e.g. () => import('./farmBeds').then((m) => m.farmBeds),
  () => import('./economyModule').then((m) => m.economyModule),
  () => import('./farmBeds').then((m) => m.farm),   // v0.3.119 C1.2 the farm: beds, bots, strategy grid
  () => import('./leagueModule').then((m) => m.leagueModule),
  () => import('./storyModule').then((m) => m.storyModule),
  () => import('./workshopModule').then((m) => m.workshopModule),   // v0.3.130 Trello 03.12 the A.R.C.H. Workshop
  () => import('./trainingModule').then((m) => m.trainingModule),   // v0.3.130 Trello 03.12 Mini Paint practice
];

// v0.3.124 the economy's places in this Homestead: the bots' docks, and where an older career's three beds stood (its
//   migration keeps them there as Medium planters) -- set before any economy is loaded
setDocks(dockSpot);
setStarterBeds((i) => { const [x0, z0, x1, z1] = PLOT.beds[i]; const c = at((x0 + x1) / 2, (z0 + z1) / 2); return { x: c.x, z: c.z }; });

/** How often the bots' production is simulated while playing (seconds). */
const SIM_EVERY = 0.5;

export class CareerLink {
  readonly economy: EconomyState;
  private modules: CareerModule[] = [];
  private ctx: CareerContext;
  private simT = 0;
  private logT = 0;
  private readonly log: ActivityLog;

  constructor(slot: number, career: CareerSave, host: Omit<CareerContext, 'slot' | 'career' | 'economy' | 'offline'>) {
    const now = Date.now();
    this.economy = loadEconomy(slot, career.created, undefined, now);
    // (v0.3.133 its chapter's limits, for the battle upgrades: career/chapterGate.ts)
    setChapterNow(slot, career.created, this.economy.chapter);
    // (v0.3.126 an older career's ⬢ may have just moved into its wallet as Shards: the battle upgrades read again)
    sharedProgression()?.reload();
    // (the time away caught up once, before anything is shown; only the career played last earns)
    const offline = catchUp(slot, this.economy, now);
    saveEconomy(slot, this.economy);
    // (v0.3.122 one log for everything the career says: its notices come here too)
    this.log = new ActivityLog(host.ui);
    const log = this.log, rail = host.rail;
    // (v0.3.131 with the Side Rail the log lives in the Tasks drawer -- storyModule.ts -- and each message shows as a toast)
    if (rail) { log.root.remove(); log.showGoal = false; }
    this.ctx = { slot, career, economy: this.economy, offline, ...host, log, notice: (text, seconds) => {
      log.note(text, /^(not enough|no one|can't|couldn't)/i.test(text) ? 'warn' : 'note');
      rail?.toast(text, seconds);
    } };
  }

  async open(): Promise<void> {
    for (const load of MODULES) {
      try {
        const m = await load();
        await m.open(this.ctx);
        this.modules.push(m);
      } catch (e) { console.error('[career] a module could not open', e); }
    }
  }

  frame(dt: number): void {
    this.simT += dt;
    if (this.simT >= SIM_EVERY) { this.simT = 0; advance(this.economy, Date.now()); }
    for (const m of this.modules) {
      try { m.frame(dt, this.ctx); } catch (e) { console.error(`[career] ${m.id}`, e); }
    }
    this.logT += dt;
    if (this.logT >= 0.12) { this.logT = 0; this.log.draw(Date.now()); }
  }

  save(): void {
    advance(this.economy, Date.now());
    saveEconomy(this.ctx.slot, this.economy);
  }

  close(): void {
    this.save();
    for (const m of this.modules.splice(0)) {
      try { m.close(this.ctx); } catch (e) { console.error(`[career] ${m.id} close`, e); }
    }
    this.log.dispose();
  }
}
