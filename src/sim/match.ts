/* =====================================================================
   Match — one battle's simulation (the rules of the game).
   Never touches the page, canvas or Three.js. Renderers READ a match;
   the UI shows its snapshot().
   Fixed timestep: the game always advances in identical 1/30 s steps,
   however fast the phone draws.
   ===================================================================== */
import { CONFIG, TEAM, WEAPONS, WEAPON_DEFAULTS, STARTING_WEAPON, type TeamId, type WeaponStats } from "./config";
import { TileGrid } from './grid';
import { SpatialHash } from './spatial';
import { rngNext } from './scenarios';
import type { CollisionMode, Mover } from './movement';
import { Commander, vitalsBodyOf } from './commander';
import { HeroineVitals } from '../vitals/heroineVitals';
import { GameClock } from './gameClock';
/** v0.3.100 the match's game clock speed: x1, a game second each real second (GDM's normal is 6x: gameClock.ts NORMAL_SPEED) */
export const MATCH_CLOCK_SPEED = 1;
import type { Terrain } from './bodyNeeds';
import { Weapon as WeaponCls, type Weapon } from './weapon';
import { advanceProjectile, traceShot, walkCells, cellAt, paintArea, wearStep, WEAR, type Impact, type Projectile, type TeamStats } from './combat';
import { segmentHitsShape, reach } from './hitShapes';
import { Tower, towerFrame, shaftSolid, TOWER_LOCAL, roomFloor, tripLength, type Role } from './tower';
import { BODY, U as BODY_U, baseSolids, bodyCircles, circleOutOfBox, segmentHitsBox, segmentHitsCircle, type Solid } from './bodies';
import { fixedTables, makeTable, cardFacing, pushOutOfTable, type ReloadTable } from './reloadTables';
import { TUNING } from './tuning';
import type { Loadout } from '../progression/progression';
import { EquipmentSystem } from './equipment';
import { EquipmentAI } from './equipAI';

export type ControlMode = 'manual' | 'semi' | 'auto';
export type EndReason = 'time' | 'overtime' | 'surrender' | 'dev';

/** v0.3.92 a person's height (room units: 1.8 m): a shot from the tower lower than this can meet one */
const BODY_TOP = 1.8 * (62 / 1.7);

export interface Entity {
  id: string;
  kind: 'base' | 'commander' | 'unit';
  team: TeamId;
  /** World position in room units (y = down the screen in top view). */
  x: number; y: number; r: number;
  col?: number; row?: number; w?: number; h?: number;
  hp?: number; maxHp?: number;
  /** Facing angle in radians (0 = up the field). */
  facing?: number;
  /** v0.3.23: position at the start of the last sim step (for smooth drawing). */
  px?: number; py?: number;
  /** v0.3.92 how high above the ground (room units): riding the tower's lift, or up in its room */
  z?: number;
}

export interface MatchOptions {
  duration?: number; difficulty?: string; mode?: ControlMode; label?: string;
  /** v0.3.18: spawn the Lettuce bot commander (default true; tests can turn it off). */
  bot?: boolean;
  /** Random seed for AI choices (same seed = same match; tests use a fixed one). */
  seed?: number;
  /**
   * v0.3.26: what each side brings into this competition (permanent upgrade
   * levels + equipped handheld weapon). Copied and LOCKED when the match is
   * created — nothing changes them until it ends. Missing = level 1, Rapid Gun.
   */
  loadouts?: Partial<Record<TeamId, Loadout>>;
  /** Competition id (rewards are paid once per id). */
  id?: string;
  /** v0.3.87 1v1 (one competitor a team, as always) or 2v2 (two a team: roster ids orange-1/2, lettuce-1/2). */
  format?: MatchFormat;
  /** v0.3.89 which permanent character plays each roster place (characters/profiles.ts castFor) */
  cast?: Record<string, string>;
  /** v0.3.93 each place's ROLE ('ground' / 'tower'): a Tower Operator starts seated at its HQ's launcher. Default: all on the ground */
  roles?: Record<string, Role>;
  /** v0.3.89 Advanced Quick Battle: the four test looks (Settings → Characters) instead of the characters' own */
  testLooks?: boolean;
  /**
   * v0.3.120 THE SIDE YOU PLAY (Joshua, 2026-12-15: "Lettuce careers should play from the Lettuce side in
   * competitions"): your commander starts in that team's base, the opponent in the other. Default Orange (Test Battle).
   */
  side?: 'orange' | 'lettuce';
  /** v0.3.123 the time of day the match starts at (0..24): a career's Homestead time; else the device's own time of day.
   *  The sky and the arena's sun and moon follow the match's x1 clock from it. */
  hour?: number;
  /**
   * v0.3.130 EACH COMPETITOR'S OWN MARKER (career equipment, Trello 03.12), by roster place ('orange-1'...): its type, its
   * upgraded magazine (and reload time, if an upgrade changes it) and its condition (hundredths of a point, 10000 =
   * 100 %). Places not listed keep their team's loadout handheld at 100 % (the Grays, Test Battle). Fire rate, range,
   * splash and every other stat stay the type's own.
   */
  personal?: Record<string, { handheld: string; magazine?: number; reloadTime?: number; conditionBp?: number }>;
}

/** v0.3.87 competitors a team */
export type MatchFormat = '1v1' | '2v2';

export interface MatchResult {
  reason: EndReason;
  winner: 'orange' | 'lettuce' | 'draw';
  orangeTiles: number; lettuceTiles: number;
  orange: number; lettuce: number; neutral: number;
  elapsed: number;
  /** v0.3.130 shots each competitor fired with her own handheld (by roster place): a marker fired is a marker USED */
  handheldShots?: Record<string, number>;
}

/** Things that happened this step, for sounds / effects. Renderer drains them. */
/**
 * v0.3.132 HOW THE GLOBAL UPGRADES WORK (a study switch: the game is 'flat', as it always was; Joshua: "do not silently
 * change paid upgrades"). 'flat': Paint ATK level L adds L - 1 to every marker's ATK, Tile HP level L is L HP. 'percent':
 * Paint ATK level L is the marker's own ATK times 1 + atkPct (L - 1) / 100; Tile HP level L is 1 + hpPct (L - 1) / 100 HP.
 */
export const UPGRADE_RULE = { atk: 'flat' as 'flat' | 'percent', atkPct: 25, hp: 'flat' as 'flat' | 'percent', hpPct: 25 };
/** A shot's ATK for a marker's base ATK and the team's Paint ATK level (hundredths). */
export function atkOf(base: number, level: number): number {
  const v = UPGRADE_RULE.atk === 'percent' ? base * (1 + (UPGRADE_RULE.atkPct * (level - 1)) / 100) : base + level - 1;
  return Math.max(0, Math.round(v * 100) / 100);
}
/** A team's tile HP for its Tile HP level (hundredths). */
export function tileHpOf(level: number): number {
  return UPGRADE_RULE.hp === 'percent' ? Math.round((1 + (UPGRADE_RULE.hpPct * (level - 1)) / 100) * 100) / 100 : level;
}

export type MatchEvent =
  | { type: 'shot'; team: TeamId; x: number; y: number; dx: number; dy: number; /** v0.3.72 who fired: unit uid (0 = a character), character index */ src?: number; by?: number; /** v0.3.132 a Scatter round: its pellets and their spread (radians) */ pellets?: number; spread?: number }
  | ({ type: 'impact' } & Impact)
  /** v0.3.31: Capture Energy actually CREDITED (after the cap) — src = equipment uid, by = commander index. */
  | { type: 'energy'; team: TeamId; amount: number; src: number; by: number };

/** v0.3.29: what happened this match, per team (comparison reports, results). */
export interface MatchReport {
  deployed: Record<number, Record<string, number>>;
  destroyed: Record<number, Record<string, number>>;
  retired: Record<number, Record<string, number>>;
  /** Equipment damage DEALT by each team. */
  damage: Record<number, number>;
  /** Battle points actually gained (after the cap): passive income vs Capture Energy. */
  passive: Record<number, number>;
  capture: Record<number, number>;
  /** v0.3.31: energy GENERATED before the cap (generated − credited = lost to the cap). */
  passiveGen: Record<number, number>;
  captureGen: Record<number, number>;
  /** v0.3.31: equipment slots occupied: time integral (÷ match time = average) and peak. */
  slotTime: Record<number, number>;
  slotPeak: Record<number, number>;
}

export interface Snapshot {
  time: number; orange: number; lettuce: number;
  points: number; cap: number; mode: ControlMode; paused: boolean; phase: 'running' | 'ended';
  /** v0.3.27: equipment slots used / capacity (player's team), overtime flag. */
  slots: number; slotCap: number; overtime: boolean;
  /** v0.3.31: pieces of equipment deployed (a 2-slot Cannon counts once). */
  deployed: number;
}

export class Match {
  readonly duration: number;
  readonly difficulty: string;
  readonly label: string;

  timeLeft: number;
  elapsed = 0;
  ticks = 0;
  phase: 'running' | 'ended' = 'running';
  paused = false;
  speed = 1;
  result: MatchResult | null = null;

  readonly grid: TileGrid;
  readonly points: Record<number, number>;
  pointCap: number;   // v0.3.31: the dev menu may change it mid-match
  readonly spatial = new SpatialHash<Entity>(112);
  readonly entities: Entity[] = [];
  readonly bases: Entity[];
  /** your commander's body (v0.3.87: the one you control now: it changes when you switch) */
  commander: Entity;

  /** Per-team ATK and the HP new tiles get. Step 3 upgrades change these. */
  /** v0.3.26: this competition's id and both sides' LOCKED loadouts. */
  readonly id: string;
  readonly loadouts: Readonly<Record<number, Loadout>>;
  /** v0.3.43: is this unit in the team's loadout for this battle? (no list = every unit) */
  hasUnit(team: TeamId, kind: string): boolean { const u = this.loadouts[team]?.units; return !u || u.includes(kind); }
  readonly stats: Record<number, TeamStats> = {
    [TEAM.ORANGE]: { ...CONFIG.teamStart }, [TEAM.LETTUCE]: { ...CONFIG.teamStart }
  };
  /** 1 = tile can't be painted (base footprints). Shots stop on it. */
  readonly locked: Uint8Array;
  readonly lockedList: number[] = [];
  readonly projectiles: Projectile[] = [];
  readonly events: MatchEvent[] = [];

  /** v0.3.75 the fixed reload tables (sim/reloadTables.ts): at each base and by the side walls of each half. */
  readonly tables: ReloadTable[] = fixedTables();
  /** v0.3.91 the HQ pillars: nobody walks or shoots through them (bodies.ts); v0.3.92 + each tower's elevator shaft */
  solids: Solid[] = [];
  /** v0.3.92 each team's HQ command tower (sim/tower.ts) */
  towers: Tower[] = [];
  towerOf(team: TeamId): Tower { return this.towers.find(t => t.team === team)!; }
  /** v0.3.92 the pillars (less the rear corner one: the elevator shaft stands there) and the shafts */
  private buildSolids(): Solid[] {
    const out: Solid[] = [];
    for (const b of CONFIG.bases) {
      const f = towerFrame(b), rx = f.x - f.m * 35, ry = f.y + f.m * 35;   // (the rear corner pillar's middle)
      for (const s of baseSolids([b])) if (Math.hypot((s.l + s.r) / 2 - rx, (s.t + s.b) / 2 - ry) > 1) out.push(s);
      out.push(shaftSolid(f));
    }
    return out;
  }
  /**
   * v0.3.130 a grid cell a body cannot stand in because an HQ pillar or a tower's elevator shaft fills (part of) it. Routes
   * go round these: a route along the edge of a base used to run into the shaft, and Auto then circled by its own reload
   * table for the rest of a match (Trello 03.12 balance study).
   */
  solidCell(col: number, row: number): boolean {
    if (!this.solidCells) {
      const g = CONFIG.grid, cells = new Uint8Array(g.cols * g.rows), pad = 4;
      for (const s of this.solids) {
        const c0 = Math.max(0, Math.floor((s.l - pad - g.originX) / g.tile)), c1 = Math.min(g.cols - 1, Math.floor((s.r + pad - g.originX) / g.tile));
        const r0 = Math.max(0, Math.floor((s.t - pad - g.originY) / g.tile)), r1 = Math.min(g.rows - 1, Math.floor((s.b + pad - g.originY) / g.tile));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * g.cols + c] = 1;
      }
      this.solidCells = cells;
    }
    const g = CONFIG.grid;
    return col >= 0 && row >= 0 && col < g.cols && row < g.rows && this.solidCells[row * g.cols + col] === 1;
  }
  private solidCells: Uint8Array | null = null;

  /** v0.3.75 every reload table a team can use now: its fixed ones and its Reload Table cards still standing. */
  tablesFor(team: TeamId): ReloadTable[] {
    const out = this.tables.filter(t => t.team === team);
    for (const e of this.equipment.list) if (e.kind === 'reloadTable' && e.team === team && !e.gone)
      out.push(makeTable(e.uid, e.team, e.col, e.row, e.w, e.h, cardFacing(e.team, e.w >= e.h ? 0 : 1), false));
    return out;
  }
  /** v0.3.75 a point (with `pad` round it) on a fixed table: walking steers round them */
  tableBlockedAt(x: number, y: number, pad: number): boolean {
    const g = CONFIG.grid;
    for (const t of this.tables) {
      const l = g.originX + t.col * g.tile - pad, tp = g.originY + t.row * g.tile - pad;
      if (x >= l && y >= tp && x <= l + t.w * g.tile + 2 * pad && y <= tp + t.h * g.tile + 2 * pad) return true;
    }
    return false;
  }
  /** v0.3.75 a fixed table on this tile (cards can't go on one) */
  tableAt(col: number, row: number): ReloadTable | null {
    for (const t of this.tables) if (col >= t.col && col < t.col + t.w && row >= t.row && row < t.row + t.h) return t;
    return null;
  }

  /** Dev: no reload wait. */
  instantReload = false;
  /**
   * v0.3.100 GDM's ONE GAME CLOCK (sim/gameClock.ts, GDM core/gameClock.ts as-is): her body's slow clocks (her gut, her
   * sleepiness) run on it through `gameHoursPerSecond`, set for everyone each step as GDM sets it each frame, starting at
   * 7:00. IN A MATCH AT x1 (the owner, 2026-12-13: "everything runs at normal x1 speed"): a game second a real second, not
   * GDM's normal 6x -- her bladder rises a few percent over a battle, her food and water drain slowly. v0.3.123: the arena's sky and
   * its sun and moon follow it too (render/arenaWorld.ts), from MatchOptions.hour. The Developer menu's Sleep 8 hours moves it on (GDM `clock.skip`).
   */
  clock = new GameClock(7, MATCH_CLOCK_SPEED);
  /**
   * v0.3.100 A MAP'S GROUND AND WATER (sim/bodyNeeds.ts Terrain: GDM's island `groundAt`, `waterAt`, `seaLevel`): her vitals
   * feel its slope, the water's depth at her feet and her wet skin. None of TOTL's arenas has any: null, flat and dry.
   */
  terrain: Terrain | null = null;
  /**
   * v0.3.100 THE BATHROOM PAUSED (the owner: "the bathroom doesn't fit during a competition"; GDM's house for TOTL will be
   * the only place she goes): on in every battle. No 🚽, no must-go, no visits for anyone (sim/bodyNeeds.ts); her bladder
   * still fills, slowly, at the x1 clock. Off (the house, later): GDM's bathroom as ported.
   */
  bathroomPaused = true;
  /**
   * v0.3.100 WHAT EACH RELOAD TABLE HOLDS TO EAT AND DRINK (the owner: the tables are TOTL's food and water, GDM's fridge
   * and pantry): by table id, each of GDM's items (vitals/food/food.ts FOOD_ITEMS) and how many are left, filled as GDM's
   * fridge and pantry start (START_STOCK) the first time it is opened (sim/bodyNeeds.ts `suppliesOf`).
   */
  supplies: Record<number, Record<string, number>> = {};
  /** v0.3.100 who the last body-block stopped on (a commander's index, -1 a pillar or none): an enemy shot's hit on her */
  private lastBlockWho = -1;
  /** Color Collision mode (dev menu). Same rules for player and bot. */
  collisionMode: CollisionMode = CONFIG.collision.defaultMode;
  /** Every mobile shooter. [0] = the player's commander; the bot joins later. */
  readonly commanders: Commander[] = [];
  /** v0.3.87 1v1 or 2v2 */
  format: MatchFormat = '1v1';
  /** v0.3.89 Advanced Quick Battle: test looks (Settings → Characters) instead of the characters' own */
  testLooks = false;
  /** v0.3.87 the competitor you control now (switchControl changes it; your teammate is driven by the AI) */
  player: Commander;
  /** The Lettuce bot commander (same Commander + AI + rules as the player), or null. */
  readonly bot: Commander | null;
  /**
   * v0.3.24: shots that flipped tiles in the last 10 s (where, which team
   * shot, when). The coach reads it to see what the enemy just took.
   */
  readonly flips: { x: number; y: number; team: TeamId; t: number }[] = [];
  /** v0.3.25: tiles each team has captured with shots this match (painting efficiency). */
  readonly painted: Record<number, number> = { 1: 0, 2: 0 };
  /** v0.3.27 Phase 4A: deployed fixed equipment (turrets, shield walls). */
  readonly equipment: EquipmentSystem;
  /**
   * v0.3.27: AI equipment buyers. Lettuce (the bot) always has one; the
   * player's Orange one only runs when `autoDeploy[ORANGE]` is on (dev / tests,
   * for fair AI vs AI). Same rules as placing by hand.
   */
  readonly equipAI: Record<number, EquipmentAI>;
  readonly autoDeploy: Record<number, boolean>;
  /** v0.3.120 the team you play (MatchOptions.side) and the other */
  readonly you: TeamId;
  readonly them: TeamId;
  /**
   * v0.3.31: AI RETIREMENT of idle equipment, separate from deployment. For
   * the player's team both are Settings → Controls switches (default OFF) and
   * work in Manual, Semi-Auto and Auto alike; the bot's team has both on.
   */
  readonly autoRetire: Record<number, boolean>;
  /**
   * v0.3.31: energy and slots the player has set aside for equipment they are
   * PLANNING (placement toolbar open). The equipment AI leaves them alone, so
   * automatic deployment never makes the planned piece unaffordable.
   */
  readonly reserved: Record<number, { cost: number; slots: number }> = { [TEAM.ORANGE]: { cost: 0, slots: 0 }, [TEAM.LETTUCE]: { cost: 0, slots: 0 } };
  /** v0.3.27: in overtime (nobody had 51% when the clock ran out). */
  overtime = false;
  overtimeElapsed = 0;
  /**
   * v0.3.29: this competition's LOCKED equipment definitions (a copy of the
   * table when the match was created). Every weapon, turret and cannon reads
   * these. Only the dev menu may still tune them mid-match.
   */
  readonly defs: Record<string, WeaponStats>;
  readonly report: MatchReport = {
    deployed: { 1: {}, 2: {} }, destroyed: { 1: {}, 2: {} }, retired: { 1: {}, 2: {} },
    damage: { 1: 0, 2: 0 }, passive: { 1: 0, 2: 0 }, capture: { 1: 0, 2: 0 },
    passiveGen: { 1: 0, 2: 0 }, captureGen: { 1: 0, 2: 0 }, slotTime: { 1: 0, 2: 0 }, slotPeak: { 1: 0, 2: 0 }
  };
  /** v0.3.29: Capture Energy on for this match (copied from CONFIG at the start). */
  captureEnergy: boolean;
  captureEnergyPerTile: number;
  /** Match random numbers (AI target picks). Seeded so a match can be replayed. */
  /** v0.3.45: the random generator's state (saved with the match) and the generator itself. */
  readonly rngState: { a: number };
  rand: () => number;

  // ---- the player's commander, exposed for the controls / UI / tests
  get mode(): ControlMode { return this.player.control; }
  set mode(v: ControlMode) { this.player.control = v; }
  get moveX(): number { return this.player.moveX; }
  set moveX(v: number) { this.player.moveX = v; }
  get moveY(): number { return this.player.moveY; }
  set moveY(v: number) { this.player.moveY = v; }
  get aim(): { x: number; y: number } | null { return this.player.aim; }
  set aim(v: { x: number; y: number } | null) { this.player.aim = v; }
  /** Seconds until the next shot is allowed (fire interval). */
  get reload(): number { return this.player.weapon.cooldown; }
  set reload(v: number) { this.player.weapon.cooldown = v; }
  get weapon(): Weapon { return this.player.activeWeapon(this); }   // (v0.3.92: the tower's launcher while you're seated at it)
  /** Manual: reload the magazine early. */
  reloadMagazine(): boolean { return this.phase === 'running' && this.player.weapon.startReload(); }
  get moving(): boolean { return this.player.moving; }
  get mover(): Mover { return this.player.mover; }
  get autoTarget(): { x: number; y: number } | null { return this.player.autoTarget; }

  private readonly step = 1 / CONFIG.match.stepHz;
  private acc = 0;
  private endListeners: ((r: MatchResult) => void)[] = [];

  constructor(opts: MatchOptions = {}) {
    const g = CONFIG.grid;
    this.duration = opts.duration || CONFIG.match.defaultDuration;
    this.difficulty = opts.difficulty || 'Normal';
    this.label = opts.label || 'QUICK / 1v1';
    this.timeLeft = this.duration;
    { const now = new Date(); this.clock = new GameClock(opts.hour ?? now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600, MATCH_CLOCK_SPEED); }
    this.rngState = { a: (opts.seed ?? ((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0)) >>> 0 };
    this.rand = () => rngNext(this.rngState);
    const defs: Record<string, WeaponStats> = {};
    for (const k in WEAPONS) defs[k] = { ...WEAPONS[k] };
    this.defs = defs;
    this.captureEnergy = CONFIG.captureEnergy.on;
    this.captureEnergyPerTile = CONFIG.captureEnergy.perTile;

    this.grid = new TileGrid(g.cols, g.rows);
    this.grid.fillStartSplit(CONFIG.tile.startHp);

    // v0.3.26: lock both sides' permanent stats for the whole competition.
    // Paint ATK level and Tile HP level come from upgrades bought BETWEEN
    // matches; effective paint ATK = weapon base ATK + level − 1 (shotAtk),
    // and every friendly tile starts with (and every capture gets) the team's
    // Tile HP level.
    this.you = opts.side === 'lettuce' ? TEAM.LETTUCE : TEAM.ORANGE;
    this.them = this.you === TEAM.ORANGE ? TEAM.LETTUCE : TEAM.ORANGE;
    // (v0.3.134 no side has a head start: each looks at its own moments, from the match's seed)
    { const seed = this.rngState.a; this.equipAI = { [this.you]: new EquipmentAI(this.you, seed), [this.them]: new EquipmentAI(this.them, seed) }; }
    this.autoDeploy = { [this.you]: false, [this.them]: true };
    this.autoRetire = { [this.you]: false, [this.them]: true };
    this.id = opts.id ?? `m-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const lo = (t: TeamId): Loadout => Object.freeze({
      paintAtkLevel: 1, tileHpLevel: 1, handheld: STARTING_WEAPON, baseIncome: CONFIG.points.baseIncome,
      ...(opts.loadouts?.[t] ?? {})
    });
    this.loadouts = Object.freeze({ [TEAM.ORANGE]: lo(TEAM.ORANGE), [TEAM.LETTUCE]: lo(TEAM.LETTUCE) });
    for (const t of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[]) {
      this.stats[t].atk = this.loadouts[t].paintAtkLevel;
      this.stats[t].tileHp = tileHpOf(this.loadouts[t].tileHpLevel);   // (v0.3.132 by UPGRADE_RULE: flat, as the game)
      if (this.stats[t].tileHp !== CONFIG.tile.startHp)
        for (let i = 0; i < this.grid.size; i++) if (this.grid.owner[i] === t) this.grid.setTile(i, t, this.stats[t].tileHp);
    }

    this.points = { [TEAM.ORANGE]: CONFIG.points.start, [TEAM.LETTUCE]: CONFIG.points.start };
    this.pointCap = CONFIG.points.cap;

    this.bases = CONFIG.bases.map((b, n) => this.add({
      id: 'base-' + n, kind: 'base', team: b.team,
      col: b.col, row: b.row, w: b.w, h: b.h,
      x: g.originX + (b.col + b.w / 2) * g.tile,
      y: g.originY + (b.row + b.h / 2) * g.tile,
      r: Math.max(b.w, b.h) * g.tile / 2
    }));

    this.solids = this.buildSolids();
    this.towers = CONFIG.bases.map(b => new Tower(b.team, towerFrame(b), this.defs));
    const home = this.bases.find(b => b.team === this.you)!;
    this.commander = this.add({
      id: 'commander', kind: 'commander', team: this.you,
      // v0.3.44: start in the middle of your own base, under its roof
      x: home.x,
      y: home.y,
      r: CONFIG.commander.radius,
      facing: 0
    });

    this.player = new Commander(this.commander, this.loadouts[this.you].handheld, this.defs);
    this.player.control = opts.mode || 'manual';
    this.commanders.push(this.player);

    // v0.3.18: Lettuce bot — a mirror of the player's commander, always in Auto
    if (opts.bot !== false) {
      const lh = this.bases.find(b => b.team === this.them)!;
      const e = this.add({
        id: 'bot', kind: 'commander', team: this.them,
        // v0.3.44: the bot starts in the middle of its base too
        x: lh.x,
        y: lh.y,
        r: CONFIG.commander.radius,
        facing: 0
      });
      this.bot = new Commander(e, this.loadouts[this.them].handheld, this.defs);
      this.bot.control = 'auto';
      this.commanders.push(this.bot);
    } else this.bot = null;

    // v0.3.87 THE ROSTER: each competitor's stable id (orange-1 is you to start, lettuce-1 the first opponent); in 2v2
    // a second of each, beside the first in their base, always driven by the AI unless you switch to them
    this.format = opts.format === '2v2' ? '2v2' : '1v1';
    const yours = this.you === TEAM.ORANGE ? 'orange' : 'lettuce', theirs = yours === 'orange' ? 'lettuce' : 'orange';
    this.player.id = `${yours}-1`;
    if (this.bot) this.bot.id = `${theirs}-1`;
    if (this.format === '2v2') {
      const side = CONFIG.grid.tile * 1.5;
      for (const [lead, id] of [[this.player, `${yours}-2`], [this.bot, `${theirs}-2`]] as const) {
        if (!lead) continue;
        const team = lead.entity.team, b = this.baseOf(team);
        lead.entity.x = b.x - side; lead.mover.x = lead.entity.x;
        const e = this.add({ id, kind: 'commander', team, x: b.x + side, y: b.y, r: CONFIG.commander.radius, facing: 0 });
        const mate = new Commander(e, this.loadouts[team].handheld, this.defs);
        mate.id = id; mate.control = 'auto';
        this.commanders.push(mate);
      }
      this.assignLanes();
    }
    // v0.3.89 who plays each place (their names and looks come from their character profiles)
    for (const c of this.commanders) c.characterId = opts.cast?.[c.id] ?? '';
    for (const c of this.commanders) c.vitals = new HeroineVitals(vitalsBodyOf(c.characterId));   // v0.3.99 her own body's vitals
    // v0.3.130 each competitor's own marker (career): its type and upgraded magazine in a table of her own, its condition
    for (const c of this.commanders) {
      const own = opts.personal?.[c.id];
      if (!own || !this.defs[own.handheld]) continue;
      const stats: WeaponStats = { ...this.defs[own.handheld] };
      if (Number.isFinite(own.magazine) && own.magazine! > 0) stats.magazine = Math.floor(own.magazine!);
      if (Number.isFinite(own.reloadTime) && own.reloadTime! > 0) stats.reloadTime = own.reloadTime!;
      c.weapon = new WeaponCls(own.handheld, { ...this.defs, [own.handheld]: stats });
      c.weapon.needsTable = true;
      c.conditionBp = Math.max(0, Math.min(10000, Math.round(own.conditionBp ?? 10000)));
      // (v0.3.132 the wear's carry starts half a step in: its marker's own step, hundredths x 10000)
      { const A = Math.round(this.shotAtk(c.team, stats) * 100); c.atkCarry = (WEAR.mode === 'exact' ? 1 : wearStep(A)) * 5000; }
    }
    this.testLooks = !!opts.testLooks;
    // v0.3.93 ROLES: a Tower Operator starts in its seat up in the tower (no ride before the match)
    for (const c of this.commanders) { const r = opts.roles?.[c.id]; if (r === 'tower') { c.role = 'tower'; this.seatNow(c); } }
    this.assignLanes();

    // Base footprints: protected, never owned, never painted, never scored.
    this.locked = new Uint8Array(this.grid.size);
    for (const b of CONFIG.bases)
      for (let r = b.row; r < b.row + b.h; r++)
        for (let c = b.col; c < b.col + b.w; c++) {
          const i = this.grid.index(c, r);
          this.locked[i] = b.team;   // v0.3.44: which team's base (its own team walks and shoots through it)
          this.lockedList.push(i);
          this.grid.setTile(i, TEAM.NEUTRAL, 0);
        }
    this.equipment = new EquipmentSystem(this);
  }

  // ---------------------------------------------------------------- player

  /** Player: fire in a direction (or the way you're facing). Runs next step. */
  fire(dirX?: number, dirY?: number): boolean {
    if (this.phase !== 'running') return false;
    return this.player.fire(dirX, dirY);
  }

  /** Strict + Dash mode: the player dashes the way they're walking (or facing). */
  dash(): void { this.player.dash(); }

  /** Where the next shot would land along a direction (aim reticle). */
  predict(dirX: number, dirY: number): { x: number; y: number } {
    const c = this.commander, len = Math.hypot(dirX, dirY) || 1, w = this.player.weapon.stats;
    return traceShot(c.x, c.y, dirX / len, dirY / len, c.team, this.shotAtk(c.team, w), this.grid, this.locked, w.range * CONFIG.grid.tile, this.equipment.teamAt, w.area ?? 0);
  }

  /** Is (x,y) within `tiles` tiles of this team's base footprint? */
  nearBase(team: TeamId, x: number, y: number, tiles: number): boolean {
    const g = CONFIG.grid, b = this.bases.find(e => e.team === team)!;
    const pad = tiles * g.tile;
    const left = g.originX + b.col! * g.tile - pad, top = g.originY + b.row! * g.tile - pad;
    const right = g.originX + (b.col! + b.w!) * g.tile + pad, bottom = g.originY + (b.row! + b.h!) * g.tile + pad;
    return x >= left && x <= right && y >= top && y <= bottom;
  }

  /** Set a team's tile HP and (optionally) apply it to all its tiles now. Dev tool. */
  setTileHp(team: TeamId, hp: number, applyExisting: boolean): void {
    this.stats[team].tileHp = hp;
    if (!applyExisting) return;
    for (let i = 0; i < this.grid.size; i++) if (this.grid.owner[i] === team) this.grid.setTile(i, team, hp);
  }

  /** Index of the nearest tile this team can paint (enemy or neutral, not a base), or -1. */
  nearestEnemyTileIndex(team: TeamId, x: number, y: number, lane: readonly [number, number] | null = null): number {
    const g = CONFIG.grid, grid = this.grid, lc0 = lane ? lane[0] : 0, lc1 = lane ? lane[1] : grid.cols - 1;
    const cx = (x - g.originX) / g.tile - 0.5, cy = (y - g.originY) / g.tile - 0.5;
    let best = -1, bestD = Infinity;
    for (let r = 0; r < grid.rows; r++) {
      const dy = r - cy, dy2 = dy * dy;
      if (dy2 >= bestD) continue;
      const row = r * grid.cols;
      for (let c = lc0; c <= lc1; c++) {
        const i = row + c;
        if (grid.owner[i] === team || this.locked[i]) continue;
        const dx = c - cx, d = dx * dx + dy2;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    return best;
  }

  /**
   * Nearest paintable tile within `maxTiles` that a straight shot can actually
   * reach (no base in the way). Bases block shots, so a tile hidden behind or
   * under a base is skipped instead of being shot at forever. -1 if none.
   */
  nearestReachableEnemyTile(team: TeamId, x: number, y: number, maxTiles: number, lane: readonly [number, number] | null = null): number {
    const g = CONFIG.grid, grid = this.grid;
    const cx = (x - g.originX) / g.tile - 0.5, cy = (y - g.originY) / g.tile - 0.5;
    const r0 = Math.max(0, Math.floor(cy - maxTiles)), r1 = Math.min(grid.rows - 1, Math.ceil(cy + maxTiles));
    const c0 = Math.max(lane ? lane[0] : 0, Math.floor(cx - maxTiles)), c1 = Math.min(lane ? lane[1] : grid.cols - 1, Math.ceil(cx + maxTiles));
    const max2 = maxTiles * maxTiles, cand: [number, number][] = [];
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const i = r * grid.cols + c;
        if (grid.owner[i] === team || this.locked[i]) continue;
        const d = (c - cx) ** 2 + (r - cy) ** 2;
        if (d <= max2) cand.push([d, i]);
      }
    cand.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < cand.length; k++)
      if (this.clearShot(x, y, cand[k][1], team)) return cand[k][1];
    return -1;
  }

  /**
   * v0.3.19 front-line targeting: a RANDOM enemy tile within `maxTiles` that
   * touches this team's colour (shares an edge with one of its tiles) and that
   * a straight shot can reach. Spreads the fight along the whole front instead
   * of everyone hammering the same nearest tile. -1 if none.
   */
  randomFrontTile(team: TeamId, x: number, y: number, maxTiles: number, lane: readonly [number, number] | null = null): number {
    const pool = this.frontTiles(team, x, y, maxTiles, lane);
    // random picks until one can be hit (bases block shots)
    for (let tries = 0; tries < 24 && pool.length; tries++) {
      const k = Math.floor(this.rand() * pool.length), i = pool[k];
      if (this.clearShot(x, y, i, team)) return i;
      pool[k] = pool[pool.length - 1]; pool.pop();
    }
    return -1;
  }

  /** Every enemy tile within `maxTiles` that shares an edge with this team's colour (the front line). */
  frontTiles(team: TeamId, x: number, y: number, maxTiles: number, lane: readonly [number, number] | null = null): number[] {
    const g = CONFIG.grid, grid = this.grid, cols = grid.cols, rows = grid.rows, o = grid.owner;
    const cx = (x - g.originX) / g.tile - 0.5, cy = (y - g.originY) / g.tile - 0.5;
    const r0 = Math.max(0, Math.floor(cy - maxTiles)), r1 = Math.min(rows - 1, Math.ceil(cy + maxTiles));
    const c0 = Math.max(lane ? lane[0] : 0, Math.floor(cx - maxTiles)), c1 = Math.min(lane ? lane[1] : cols - 1, Math.ceil(cx + maxTiles));
    const max2 = maxTiles * maxTiles, pool: number[] = [];
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c;
        if (o[i] === team || this.locked[i]) continue;
        if ((c - cx) ** 2 + (r - cy) ** 2 > max2) continue;
        const touches = (c > 0 && o[i - 1] === team && !this.locked[i - 1]) || (c < cols - 1 && o[i + 1] === team && !this.locked[i + 1]) ||
          (r > 0 && o[i - cols] === team && !this.locked[i - cols]) || (r < rows - 1 && o[i + cols] === team && !this.locked[i + cols]);
        if (touches) pool.push(i);
      }
    return pool;
  }

  /** Can a straight shot from (x,y) reach tile i without hitting a base? */
  clearShot(x: number, y: number, i: number, team?: TeamId): boolean {
    const t = this.tileCenter(i), sh = this.equipment?.teamAt;
    let ok = true;
    walkCells(x, y, t.x, t.y, (col, row) => {
      if (!this.grid.inBounds(col, row)) { ok = false; return false; }
      const j = this.grid.index(col, row);
      // v0.3.29: any OPPOSING equipment stops the shot (the tile under it can't be painted either)
      if (team && sh && sh[j] && sh[j] !== team) { ok = false; return false; }
      if (j === i) return false;
      if (this.locked[j] && this.locked[j] !== team) { ok = false; return false; }   // v0.3.44: own base lets shots out
      return true;
    });
    // v0.3.91 the competitor choosing: no shot through another person or an HQ pillar
    if (ok && this.shotFrom) { const me = this.shotFrom; if (this.bodyBlock(x, y, t.x, t.y, this.commanders.indexOf(me)) !== null) ok = false; }
    return ok;
  }

  /**
   * v0.3.29 automated targeting: would a shot from (x,y) reach tile i?
   * Stops: arena edge, bases, enemy equipment (except `targetUid`, the gear
   * we're aiming at) and — for direct shots — enemy ground soaking up its ATK
   * (a lobbed shell flies over ground). Friendly equipment lets shots pass.
   */
  canHit(x: number, y: number, i: number, team: TeamId, atk: number, lob: boolean, targetUid: number): boolean {
    const t = this.tileCenter(i), eq = this.equipment, grid = this.grid;
    let ok = true, power = Math.round(atk * 100), first = true;   // (v0.3.132 hundredths, as the tiles)
    walkCells(x, y, t.x, t.y, (col, row) => {
      if (!grid.inBounds(col, row)) { ok = false; return false; }
      const j = grid.index(col, row);
      if (targetUid && eq.occupied[j] === targetUid) return false;   // reached the gear we want
      if (j === i) return false;
      if (this.locked[j] && this.locked[j] !== team) { ok = false; return false; }   // v0.3.44: own base lets shots out
      if (eq.teamAt[j] && eq.teamAt[j] !== team) { ok = false; return false; }
      if (!lob && !first && grid.owner[j] !== team) {
        power -= grid.hpC[j];
        if (power <= 0) { ok = false; return false; }
      }
      first = false;
      return true;
    });
    return ok;
  }

  nearestEnemyTile(team: TeamId, x: number, y: number): { x: number; y: number } | null {
    const i = this.nearestEnemyTileIndex(team, x, y);
    return i < 0 ? null : this.tileCenter(i);
  }

  tileCenter(i: number): { x: number; y: number } {
    const g = CONFIG.grid, col = i % this.grid.cols, row = (i / this.grid.cols) | 0;
    return { x: g.originX + (col + 0.5) * g.tile, y: g.originY + (row + 0.5) * g.tile };
  }

  baseOf(team: TeamId): Entity { return this.bases.find(b => b.team === team)!; }

  /**
   * Keep a unit on the grid and out of the ENEMY base (circle vs box push-out) — v0.3.44: its own base is a canopy it
   * walks under. v0.3.91 a COMPETITOR by its real body (bodies.ts: her torso, and her belly in front of her): each
   * circle kept off the walls, the equipment, the tables, the other team's HQ and every HQ pillar.
   */
  keepInArena(c: Entity): void {
    const cm = c.kind === 'commander' ? this.commanders.find(o => o.entity === c) : undefined;
    if (!cm) { const q = { x: c.x, y: c.y, r: c.r }; this.pushCircle(q, c.team); c.x = q.x; c.y = q.y; return; }
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (const [x, y, r] of bodyCircles(c.x, c.y, c.facing ?? 0, cm.body)) {
        const q = { x, y, r };
        this.pushCircle(q, c.team);
        if (q.x !== x || q.y !== y) { c.x += q.x - x; c.y += q.y - y; moved = true; }
      }
      if (!moved) break;
    }
  }
  /** one circle kept on the grid and off everything solid (team: its own HQ is walked under) */
  private pushCircle(c: { x: number; y: number; r: number }, team: TeamId): void {
    const g = CONFIG.grid;
    const minX = g.originX + c.r, maxX = g.originX + g.cols * g.tile - c.r;
    const minY = g.originY + c.r, maxY = g.originY + g.rows * g.tile - c.r;
    c.x = Math.min(maxX, Math.max(minX, c.x));
    c.y = Math.min(maxY, Math.max(minY, c.y));
    // v0.3.29: fixed equipment blocks walking (slide along it)
    this.equipment?.pushOut(c);
    // v0.3.75: and the fixed reload tables
    if (this.tables) for (const t of this.tables) pushOutOfTable(t, c);
    // v0.3.91: and the HQ pillars
    for (const s of this.solids ?? []) { const [dx, dy] = circleOutOfBox(c.x, c.y, c.r, s); c.x += dx; c.y += dy; }
    for (const b of this.bases) {
      if (b.team === team) continue;
      const l = g.originX + b.col! * g.tile, t = g.originY + b.row! * g.tile;
      const [dx, dy] = circleOutOfBox(c.x, c.y, c.r, { l, t, r: l + b.w! * g.tile, b: t + b.h! * g.tile });
      c.x += dx; c.y += dy;
    }
  }

  /**
   * v0.3.91 PEOPLE DON'T WALK THROUGH EACH OTHER: after everyone has stepped, two competitors whose bodies overlap are
   * pushed apart (half each; one busy at a reload table stays put and the other gives way), then kept off the walls
   * and solids again.
   */
  private separatePeople(): void {
    const cs = this.commanders, gap = BODY.gap * BODY_U;
    for (let it = 0; it < 4; it++) {   // (v0.3.98: 4 passes: one pushed against a table or a wall is pushed back into the other)
      let any = false;
      for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) {
        const A = cs[a], B = cs[b], ea = A.entity, eb = B.entity;
        if (A.tw.at !== 'ground' || B.tw.at !== 'ground') continue;   // (v0.3.92: up in the tower or riding: not on the ground)
        if (Math.abs(ea.x - eb.x) > 60 || Math.abs(ea.y - eb.y) > 60) continue;
        let bx = 0, by = 0, most = 0;
        for (const [x1, y1, r1] of bodyCircles(ea.x, ea.y, ea.facing ?? 0, A.body))
          for (const [x2, y2, r2] of bodyCircles(eb.x, eb.y, eb.facing ?? 0, B.body)) {
            let dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
            const pen = r1 + r2 + gap - d;
            if (pen <= most) continue;
            if (d < 1e-6) { dx = ea.x <= eb.x ? 1 : -1; dy = 0; d = 1; }
            most = pen; bx = dx / d; by = dy / d;
          }
        if (most <= 0) continue;
        any = true;
        const fa = A.table.phase === 'using' ? 0 : B.table.phase === 'using' ? 1 : 0.5;
        ea.x -= bx * most * fa; ea.y -= by * most * fa;
        eb.x += bx * most * (1 - fa); eb.y += by * most * (1 - fa);
        for (const [cm, e] of [[A, ea], [B, eb]] as const) { if (cm.table.phase !== 'using') this.keepInArena(e); cm.mover.x = e.x; cm.mover.y = e.y; this.spatial.update(e); }
      }
      if (!any) break;
    }
  }

  /**
   * v0.3.91 WHAT A STRAIGHT SHOT FROM a→b MEETS FIRST: another competitor's body (never the one firing: `by`) or an
   * HQ pillar, as the share of the way (0..1), or null. People are never hurt (they aren't targets): the shot just
   * stops on them.
   */
  bodyBlock(ax: number, ay: number, bx: number, by: number, shooter: number): number | null {
    let best: number | null = null;
    const minX = Math.min(ax, bx) - 30, maxX = Math.max(ax, bx) + 30, minY = Math.min(ay, by) - 30, maxY = Math.max(ay, by) + 30;
    this.commanders.forEach((o, k) => {
      if (k === shooter || o.tw.at !== 'ground') return;
      const e = o.entity;
      if (e.x < minX || e.x > maxX || e.y < minY || e.y > maxY) return;
      for (const [x, y, r] of bodyCircles(e.x, e.y, e.facing ?? 0, o.body)) {
        const t = segmentHitsCircle(ax, ay, bx, by, x, y, r);
        if (t !== null && (best === null || t < best)) { best = t; this.lastBlockWho = k; }
      }
    });
    for (const s of this.solids ?? []) {
      if (s.r < minX || s.l > maxX || s.b < minY || s.t > maxY) continue;
      const t = segmentHitsBox(ax, ay, bx, by, s);
      if (t !== null && (best === null || t < best)) { best = t; this.lastBlockWho = -1; }
    }
    return best;
  }
  /** v0.3.91 the competitor the AI is choosing for (its clearShot checks also look for people and pillars on the way) */
  shotFrom: Commander | null = null;
  /** v0.3.91 a point (with `pad`) on a pillar or another competitor's body: walking steers round them */
  solidAt(x: number, y: number, pad: number, me?: Commander): boolean {
    for (const s of this.solids ?? []) if (x >= s.l - pad && x <= s.r + pad && y >= s.t - pad && y <= s.b + pad) return true;
    for (const o of this.commanders) {
      if (o === me || o.tw.at !== 'ground') continue;
      const e = o.entity;
      if (Math.abs(e.x - x) > 40 || Math.abs(e.y - y) > 40) continue;
      for (const [cx, cy, r] of bodyCircles(e.x, e.y, e.facing ?? 0, o.body)) if (Math.hypot(x - cx, y - cy) < r + pad) return true;
    }
    return false;
  }

  /** Paint power of a weapon for a team: the weapon's ATK plus the team's ATK upgrades (team ATK starts at 1 = +0). */
  shotAtk(team: TeamId, w: WeaponStats): number { return atkOf(w.atk, this.stats[team].atk); }   // (v0.3.132 to the hundredth; UPGRADE_RULE)

  /**
   * v0.3.130 A WORN MARKER'S SHOT: its effective ATK × its condition, the fraction left over carried to her next shot, so
   * over many shots it is exactly in proportion. v0.3.132 IN WHOLE STEPS (`wearStep`: 1 ATK for a whole-number ATK, else
   * the whole shot -- 0.5 for the Rapid Gun, 0.1 for a Scatter pellet, 1.5 with an upgrade): at 97.25 % about one shot in
   * 36 is a step weaker (a 0.5 shot paints nothing; a 3 ATK shot is 2), never a sliver less and never more than the shot
   * -- so slight wear never leaves a tile needing one more shot for a hundredth of HP. Integer hundredths: no drift.
   */
  wornAtk(c: Commander, atk: number): number {
    const A = Math.round(atk * 100), Q = WEAR.mode === 'exact' ? 1 : wearStep(A);
    c.atkCarry += A * c.conditionBp;
    const steps = Math.floor(c.atkCarry / (Q * 10000));
    c.atkCarry -= steps * Q * 10000;
    return (steps * Q) / 100;
  }

  /**
   * Fire one shot of any weapon for a team. `src` = uid of the equipment
   * firing (0 = a character). `land` = a lobbed shell's distance to its aim point.
   */
  spawnShot(team: TeamId, x: number, y: number, dx: number, dy: number, w: WeaponStats = this.defs[STARTING_WEAPON], src = 0, land = 0, by = -1): void {
    let atk = this.shotAtk(team, w);
    const len = Math.hypot(dx, dy) || 1;
    // v0.3.130 her own handheld (not the tower's launcher, not a unit): counted, and its condition applied as WHOLE paint
    //   units with the fraction carried to her next shot (Commander.atkCarry) — 100 % is exactly the old behaviour
    const shooter = src === 0 && by >= 0 && w.category === 'handheld' ? this.commanders[by] : undefined;
    if (shooter) shooter.handheldShots++;
    dx /= len; dy /= len;
    const lob = !!w.lob;
    // v0.3.132 PELLETS: a round of n pellets fanned evenly across spreadDeg (one pellet: straight on), each its own shot
    //   with the full ATK (worn each on its own: wearStep); an AREA shot bursts on the first tile it can paint
    const n = Math.max(1, Math.floor(w.pellets ?? 1)), spread = n > 1 ? (w.spreadDeg ?? 0) * Math.PI / 180 : 0;
    for (let k = 0; k < n; k++) {
      const a = n > 1 ? -spread / 2 + (spread * k) / (n - 1) : 0, ca = Math.cos(a), sa = Math.sin(a);
      const px = dx * ca - dy * sa, py = dx * sa + dy * ca;
      const pAtk = shooter && shooter.conditionBp < 10000 ? this.wornAtk(shooter, atk) : atk;
      this.projectiles.push({
        team, x, y, dx: px, dy: py,
        // (v0.3.92 Joshua: a hit on enemy equipment takes its EFFECTIVE ATK in HP, the team's ATK upgrades included: ATK 10 =
        //  10 HP a hit; each weapon's own strength is its base ATK. People are never hurt; friendly gear never)
        speed: w.projectileSpeed, power: pAtk, atk: pAtk, splash: w.splash, damage: pAtk, src, lob, by,
        ...(w.area ? { area: w.area } : {}), ...(n > 1 ? { pellet: true } : {}),
        traveled: 0, maxRange: lob && land > 0 ? Math.min(land, w.range * CONFIG.grid.tile) : w.range * CONFIG.grid.tile, lastCell: -1, alive: true
      });
    }
    this.events.push({ type: 'shot', team, x, y, dx, dy, src, by, ...(n > 1 ? { pellets: n, spread } : {}) });
  }

  /**
   * v0.3.43: the first enemy unit HEAD (turret head / barrel, cannon carriage /
   * barrel) a shot moving `step` units would touch, or null.
   */
  private headHit(p: Projectile, step: number): { uid: number; d: number; x: number; y: number } | null {
    if (step <= 0) return null;
    const bx = p.x + p.dx * step, by = p.y + p.dy * step, pad = 1.5;
    let best: { uid: number; d: number; x: number; y: number } | null = null;
    for (const e of this.equipment.list) {
      if (e.team === p.team) continue;   // (v0.3.72: every unit, the Shield Wall too: its shape, not its tiles)
      const r = reach(e) + step + pad;
      if (Math.abs(e.x - p.x) > r || Math.abs(e.y - p.y) > r) continue;
      const t = segmentHitsShape(e, p.x, p.y, bx, by, pad);
      if (t === null) continue;
      const d = t * step;
      if (!best || d < best.d) best = { uid: e.uid, d, x: p.x + p.dx * d, y: p.y + p.dy * d };
    }
    return best;
  }

  private stepProjectiles(dt: number): void {
    const eq = this.equipment;
    // an OPPOSING piece of equipment on the tile stops the shot (friendly gear lets it through)
    // v0.3.72: a STRAIGHT shot stops on a unit's real shape (headHit: base + head, the model's own outline), not on
    //   its floor tiles; a cannon SHELL still lands on the tiles it comes down on
    const hitEquip = (i: number, p: Projectile) => (p.lob && eq.teamAt[i] && eq.teamAt[i] !== p.team ? eq.occupied[i] : 0);
    for (const p of this.projectiles) {
      // v0.3.43: a straight shot stops where it touches an enemy unit's turning
      // head / barrel (src/sim/hitShapes.ts) — those stick out past its tiles
      const step = Math.min(p.speed * dt, p.maxRange - p.traveled);
      const head = p.lob ? null : this.headHit(p, step);
      // v0.3.91 a straight shot stops on a person's body or an HQ pillar (people take nothing: not targets)
      let bt: number | null = null, bd: number | null = null;
      this.lastBlockWho = -1;
      if (step > 0 && !p.lob) { bt = this.bodyBlock(p.x, p.y, p.x + p.dx * step, p.y + p.dy * step, p.by ?? -1); bd = bt === null ? null : bt * step; }
      else if (step > 0 && p.high) {
        // (v0.3.92 from the tower: coming down along its line to the aim point, only its last part is low enough (below a
        //  person's height) to meet anyone or anything)
        const low = p.maxRange * Math.max(0, 1 - BODY_TOP / p.high), from = Math.max(0, low - p.traveled);
        if (from < step) { const t = this.bodyBlock(p.x + p.dx * from, p.y + p.dy * from, p.x + p.dx * step, p.y + p.dy * step, p.by ?? -1); if (t !== null) bd = from + t * (step - from); }
      }
      if (bd !== null && (!head || bd < head.d)) {
        // (v0.3.100 an enemy's shot stopped on her body: a hit, her vitals' THREAT: sim/bodyNeeds.ts)
        const who = this.commanders[this.lastBlockWho];
        if (who && who.team !== p.team) who.hitAt = this.elapsed;
        let hit = advanceProjectile(p, bd, this.grid, this.locked, this.stats[p.team], hitEquip);
        if (p.alive && !hit) {
          const c = cellAt(p.x, p.y);
          p.alive = false; p.power = 0;
          hit = { x: p.x, y: p.y, col: c.col, row: c.row, team: p.team, flipped: 0, hitEquip: 0, src: p.src, splash: 0, damage: 0, by: p.by ?? -1, cracked: 0 };
          // (v0.3.132 a Launcher shell stopped by someone bursts there: paint on the floor, nobody hurt)
          if (p.area) { this.burstAt(p, hit); this.events.push({ type: 'impact', ...hit }); this.afterHit(hit); continue; }
          this.events.push({ type: 'impact', ...hit });
          continue;
        }
        if (hit) { this.events.push({ type: 'impact', ...hit }); this.afterHit(hit); }
        continue;
      }
      let hit = advanceProjectile(p, head ? head.d : p.speed * dt, this.grid, this.locked, this.stats[p.team], hitEquip);
      if (!hit && head && p.alive) {
        // reached the head first: the shot is used up there and the unit takes its damage
        const c = cellAt(head.x, head.y);
        p.alive = false; p.power = 0; p.x = head.x; p.y = head.y;
        hit = { x: head.x, y: head.y, col: c.col, row: c.row, team: p.team, flipped: 0, hitEquip: head.uid, src: p.src, splash: 0, damage: p.damage, by: p.by ?? -1, cracked: 0 };
        if (p.area) this.burstAt(p, hit);   // (v0.3.132 a Launcher shell on enemy gear bursts there too)
      }
      if (hit) { this.events.push({ type: 'impact', ...hit }); this.afterHit(hit); }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) if (!this.projectiles[i].alive) this.projectiles.splice(i, 1);
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
    while (this.flips.length && this.elapsed - this.flips[0].t > 10) this.flips.shift();
  }
  /** v0.3.132 a Launcher shell stopped short (by gear or someone): its square painted where it stopped, into `hit` */
  private burstAt(p: Projectile, hit: Impact): void {
    if (!this.grid.inBounds(hit.col, hit.row)) return;
    const a = paintArea(this.grid, this.locked, hit.col, hit.row, p.team, p.atk, this.stats[p.team], p.area!, p.dx, p.dy);
    hit.flipped += a.flipped; hit.area = a.area;
  }

  /** an impact's paint, Capture Energy and damage (v0.3.91: one place, for a shot stopped early too) */
  private afterHit(hit: Impact): void {
    const eq = this.equipment;
    {
        if (hit.flipped > 0) this.flips.push({ x: hit.x, y: hit.y, team: hit.team, t: this.elapsed });
        this.painted[hit.team] += hit.flipped;
        const src = hit.src ? eq.get(hit.src) : undefined;
        if (src && hit.flipped > 0) { src.st.tiles += hit.flipped; src.idle = 0; }
        if (hit.flipped > 0) {
          const got = this.gainCaptureEnergy(hit.team, hit.flipped);
          if (src) src.st.energy += got;
          if (got > 0) this.events.push({ type: 'energy', team: hit.team, amount: got, src: hit.src, by: hit.by });
        }
        this.damageAt(hit);
    }
  }

  /**
   * v0.3.29: equipment damage from one impact. The gear it hit directly takes
   * the shot's damage; a splash (cannon blast) also hurts every OTHER enemy
   * gear in its area — once per piece per blast. Friendly gear is never hurt.
   */
  private damageAt(hit: Impact): void {
    if (hit.damage <= 0) return;
    const eq = this.equipment, victims = new Set<number>();
    if (hit.hitEquip) victims.add(hit.hitEquip);
    const R = Math.floor(hit.splash);
    if (R > 0)
      for (let r = hit.row - R; r <= hit.row + R; r++)
        for (let c = hit.col - R; c <= hit.col + R; c++) {
          if (!this.grid.inBounds(c, r)) continue;
          const i = this.grid.index(c, r);
          if (eq.occupied[i] && eq.teamAt[i] !== hit.team) victims.add(eq.occupied[i]);
        }
    // (v0.3.132 an area burst: every enemy piece in its square)
    const a = hit.area;
    if (a)
      for (let r = a.row; r < a.row + a.n; r++)
        for (let c = a.col; c < a.col + a.n; c++) {
          if (!this.grid.inBounds(c, r)) continue;
          const i = this.grid.index(c, r);
          if (eq.occupied[i] && eq.teamAt[i] !== hit.team) victims.add(eq.occupied[i]);
        }
    for (const uid of victims) eq.damage(uid, hit.damage, hit.src);
  }

  /** v0.3.29 Capture Energy: +perTile per converted tile, up to the cap. Returns what was actually added. */
  gainCaptureEnergy(team: TeamId, tiles: number): number {
    if (!this.captureEnergy || tiles <= 0) return 0;
    const before = this.points[team];
    this.report.captureGen[team] += tiles * this.captureEnergyPerTile;
    this.points[team] = Math.min(this.pointCap, before + tiles * this.captureEnergyPerTile);
    const got = this.points[team] - before;
    this.report.capture[team] += got;
    return got;
  }

  private add(e: Entity): Entity { this.entities.push(e); this.spatial.insert(e); return e; }

  onEnd(fn: (r: MatchResult) => void): void { this.endListeners.push(fn); }

  /**
   * v0.3.93 A COMPETITOR'S ROLE: 'tower' sends them up to their HQ's launcher (they walk to the lift and ride up, by
   * themselves), 'ground' brings them down; the lanes are shared out again.
   */
  setRole(cm: Commander, role: Role): void {
    if (cm.role === role) return;
    cm.role = role;
    this.assignLanes();
  }
  /** v0.3.93 put a competitor straight into their tower's seat (a Tower Operator at the start) */
  seatNow(cm: Commander): void {
    const T = this.towerOf(cm.team), e = cm.entity, p = T.world(TOWER_LOCAL.seat.x, TOWER_LOCAL.seat.z);
    e.x = cm.mover.x = p.x; e.y = cm.mover.y = p.y; e.z = roomFloor(); e.px = e.x; e.py = e.y;
    e.facing = T.seatFacing; cm.heading = e.facing;
    cm.tw.at = 'seated'; cm.tw.dir = 'up'; cm.tw.t = tripLength('up'); cm.tw.want = 'tower'; cm.sit = 1;
    T.launcher.operator = this.commanders.indexOf(cm);
    this.spatial.update(e);
  }

  /** v0.3.87 a competitor by roster id */
  byId(id: string): Commander | undefined { return this.commanders.find(c => c.id === id); }
  /** v0.3.87 the competitors on a team, in roster order */
  teamOf(team: TeamId): Commander[] { return this.commanders.filter(c => c.entity.team === team); }

  /**
   * v0.3.87 SWITCH WHICH OF YOUR TEAM YOU CONTROL: the one you leave is driven by the AI (Auto), the one you take gets
   * the mode you were playing in (Manual / Semi / Auto). `id` a teammate's roster id, or none for the next one.
   * False if there is no one to switch to.
   */
  switchControl(id?: string): boolean {
    const mine = this.teamOf(this.player.entity.team);
    if (mine.length < 2) return false;
    const next = id ? mine.find(c => c.id === id) : mine[(mine.indexOf(this.player) + 1) % mine.length];
    if (!next || next === this.player) return false;
    const was = this.player, mode = was.control;
    was.control = 'auto'; was.moveX = 0; was.moveY = 0; was.aim = null;
    next.control = mode; next.moveX = 0; next.moveY = 0; next.aim = null;
    this.player = next; this.commander = next.entity;
    return true;
  }

  /**
   * v0.3.87 2v2 LANES (the AI teammates share the field instead of painting the same ground): the field split down its
   * middle (a few columns' overlap); each team's first competitor takes the half on its base's side, the second the
   * other. Their walking goals (where they roam, the ground they walk to) stay in their lane; what they shoot from
   * where they stand is anything in reach.
   */
  assignLanes(): void {
    const cols = this.grid.cols, mid = cols / 2, lap = 3;
    const left: [number, number] = [0, Math.ceil(mid + lap) - 1], right: [number, number] = [Math.floor(mid - lap), cols - 1];
    for (const team of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[]) {
      // (v0.3.93: lanes are for the competitors on the GROUND: one alone there has the whole field)
      const mine = this.teamOf(team).filter(c => c.role !== 'tower');
      for (const c of this.teamOf(team)) if (c.role === 'tower') c.lane = null;
      if (mine.length < 2) { for (const c of mine) c.lane = null; continue; }
      const b = this.baseOf(team), baseLeft = (b.x - CONFIG.grid.originX) / CONFIG.grid.tile < mid;
      mine[0].lane = baseLeft ? left : right; mine[1].lane = baseLeft ? right : left;
      for (let k = 2; k < mine.length; k++) mine[k].lane = null;
    }
  }

  /** v0.3.45: called after a saved match is loaded (src/sim/snapshot.ts) — rebuild what can't be saved. */
  afterRestore(): void {
    // v0.3.87 a match saved before the roster: its format and ids
    const fm = this as unknown as { format?: MatchFormat };
    if (!fm.format) fm.format = '1v1';
    if ((this as { testLooks?: boolean }).testLooks === undefined) this.testLooks = true;   // (v0.3.89: a match saved before the profiles keeps the looks it was played with)
    this.commanders.forEach((c, k) => { if (!c.id) c.id = c === this.player ? (this.you === TEAM.ORANGE ? 'orange-1' : 'lettuce-1') : c === this.bot ? (this.you === TEAM.ORANGE ? 'lettuce-1' : 'orange-1') : `c-${k}`; });
    // v0.3.75: a match saved before the reload tables comes back without them (a save is rebuilt field by field, no
    //   setup runs): the fixed tables, and the Reload Table in its locked unit list (its characters' table state:
    //   Commander.afterRestore)
    const me = this as unknown as { tables?: ReloadTable[] };
    if (!me.tables) me.tables = fixedTables();
    this.solids = this.buildSolids();   // (v0.3.91: the HQ pillars, never saved)
    // v0.3.92 a match saved before the towers: its towers (and the launcher in its locked weapon table)
    if (!this.defs.towerLauncher && WEAPON_DEFAULTS.towerLauncher) this.defs.towerLauncher = { ...WEAPON_DEFAULTS.towerLauncher };
    if (!this.towers || !this.towers.length) this.towers = CONFIG.bases.map(b => new Tower(b.team, towerFrame(b), this.defs));
    if (!this.defs.reloadTable && WEAPON_DEFAULTS.reloadTable) this.defs.reloadTable = { ...WEAPON_DEFAULTS.reloadTable };
    this.rand = () => rngNext(this.rngState);
    if (!this.clock) this.clock = new GameClock(7, MATCH_CLOCK_SPEED);   // (v0.3.100: a save from before the clock)
    this.terrain ??= null; this.lastBlockWho ??= -1; this.supplies ??= {}; this.bathroomPaused ??= true;
    this.endListeners = [];
    this.events.length = 0;
    this.acc = 0;
  }

  /**
   * v0.3.23 smooth drawing: where to DRAW an entity this frame. The sim moves
   * in 30 steps a second, the screen draws 60+, so we blend between the last
   * two steps (shown about 1/30 s behind — not noticeable). Gameplay always
   * uses the real position. Big jumps (dev teleport, respawn) aren't blended.
   */
  drawPos(e: Entity): { x: number; y: number } {
    if (!TUNING.smoothDraw || e.px === undefined || e.py === undefined || this.phase !== 'running' || this.paused) return { x: e.x, y: e.y };
    const a = Math.min(1, Math.max(0, this.acc / this.step));
    if (Math.hypot(e.x - e.px, e.y - e.py) > CONFIG.grid.tile * 3) return { x: e.x, y: e.y };
    return { x: e.px + (e.x - e.px) * a, y: e.py + (e.y - e.py) * a };
  }

  /** Called once per drawn frame with real elapsed seconds. */
  update(realDt: number): void {
    if (this.phase !== 'running' || this.paused) return;
    this.acc += Math.min(realDt, 0.25) * this.speed;
    const maxSteps = CONFIG.match.maxCatchUpSteps * this.speed;
    let steps = 0;
    while (this.acc >= this.step && steps < maxSteps) {
      this.fixedStep(this.step);
      this.acc -= this.step;
      steps++;
      if (this.phase !== 'running') break;
    }
    if (steps >= maxSteps) this.acc = 0;
  }

  /** One identical slice of game time. All future rules go in here. */
  private fixedStep(dt: number): void {
    this.ticks++;
    this.elapsed += dt;
    // alternate who goes first each step so neither team gets an edge
    const cs = this.commanders, n = cs.length, first = this.ticks % n;
    for (const cm of cs) { cm.entity.px = cm.entity.x; cm.entity.py = cm.entity.y; }
    const shots0 = this.projectiles.length;   // (v0.3.99: the shots they fire this step, for their vitals)
    for (let k = 0; k < n; k++) cs[(first + k) % n].step(this, dt);
    this.separatePeople();   // v0.3.91
    // v0.3.99 GDM'S VITALS: everyone's, from what they just did (how far they really went, whether they fired)
    // (v0.3.100 GDM: THE GAME CLOCK moves on, and everyone's slow clocks with it; then their needs and vitals: bodyNeeds.ts)
    this.clock.advance(dt);
    for (const c of cs) c.vitals.gameHoursPerSecond = this.clock.hoursPerRealSecond;
    for (let k = 0; k < n; k++) { let fired = false; for (let i = shots0; i < this.projectiles.length; i++) if (this.projectiles[i].by === k) { fired = true; break; } cs[k].stepVitals(dt, fired, this); }
    for (const t of this.towers) t.step(dt);   // v0.3.92 an empty lift fetching someone
    for (const t of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[])
      if ((this.autoDeploy[t] || this.autoRetire[t]) && (t === this.you || this.bot)) this.equipAI[t].tick(this, dt, this.autoDeploy[t], this.autoRetire[t]);
    this.equipment.step(dt);
    this.stepProjectiles(dt);
    this.earnPoints(dt);
    this.tickClock(dt);
  }

  /**
   * v0.3.27 win rule (CONFIG.rules, configurable): when regulation ends, a
   * team with at least winPct (51%) wins. Otherwise, with overtime on, play
   * continues and the FIRST team to reach winPct wins; after maxOvertime
   * seconds it's a draw. With overtime off, the bigger share wins (old rule).
   */
  private tickClock(dt: number): void {
    const R = CONFIG.rules;
    if (this.overtime) {
      this.overtimeElapsed += dt;
      const p = this.exactPercents();
      if (p.orange >= R.winPct || p.lettuce >= R.winPct) this.end('overtime');
      else if (this.overtimeElapsed >= R.maxOvertime) this.end('overtime', true);
      return;
    }
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft > 0) return;
    const p = this.exactPercents();
    if (!R.overtime || p.orange >= R.winPct || p.lettuce >= R.winPct) this.end('time');
    else { this.overtime = true; this.overtimeElapsed = 0; }
  }

  /** Unrounded territory shares (the 51% rule must not be decided by rounding). */
  exactPercents(): { orange: number; lettuce: number } {
    const s = this.scoreCounts(), n = Math.max(1, s.total);
    return { orange: s.orange / n * 100, lettuce: s.lettuce / n * 100 };
  }

  /**
   * v0.3.26 battle points: each side earns its base income (1/s) plus
   * bonusPer10 (0.1/s) for every FULL 10 percentage points of territory above
   * 50%, up to the cap (20). Reset every match; spent on deploys in Phase 4.
   */
  pointIncome(team: TeamId): number {
    const p = this.percents(), mine = team === TEAM.ORANGE ? p.orange : p.lettuce;
    const steps = Math.max(0, Math.floor((mine - 50) / 10 + 1e-9));
    return this.loadouts[team].baseIncome + steps * CONFIG.points.bonusPer10;
  }
  private earnPoints(dt: number): void {
    for (const t of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[]) {
      const before = this.points[t], inc = this.pointIncome(t) * dt;
      this.points[t] = Math.min(this.pointCap, before + inc);
      this.report.passive[t] += this.points[t] - before;
      this.report.passiveGen[t] += inc;
      const used = this.equipment.slotsUsed(t);
      this.report.slotTime[t] += used * dt;
      if (used > this.report.slotPeak[t]) this.report.slotPeak[t] = used;
    }
  }

  /** Whole-number percentages that always add up correctly. */
  /**
   * Tile totals that count for the score: PAINTABLE tiles only. The two 6x6
   * base footprints are never owned or scored, so a team can reach 100%.
   * (Running grid counts minus whatever sits on the 72 base tiles — cheap.)
   */
  scoreCounts(): { orange: number; lettuce: number; neutral: number; total: number } {
    const c = this.grid.counts, o = this.grid.owner;
    let lo = 0, ll = 0, ln = 0;
    for (const i of this.lockedList) { const w = o[i]; if (w === TEAM.ORANGE) lo++; else if (w === TEAM.LETTUCE) ll++; else ln++; }
    return {
      orange: c[TEAM.ORANGE] - lo, lettuce: c[TEAM.LETTUCE] - ll, neutral: c[TEAM.NEUTRAL] - ln,
      total: this.grid.size - this.lockedList.length
    };
  }

  /**
   * Percentages of the paintable tiles with one decimal (v0.3.20: close
   * matches showed 50%–50% even when one side won by dozens of tiles).
   * Orange + Lettuce always add up to exactly 100.0 when nothing is neutral.
   */
  percents() {
    const s = this.scoreCounts(), n = s.total, d1 = (v: number) => Math.round(v * 10) / 10;
    const orange = d1(s.orange / n * 100);
    const neutral = d1(s.neutral / n * 100);
    const lettuce = s.neutral === 0 ? d1(100 - orange) : d1(s.lettuce / n * 100);
    return { orange, lettuce, neutral };
  }

  end(reason: EndReason = 'time', forceDraw = false): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const sc = this.scoreCounts(), o = sc.orange, l = sc.lettuce;
    // with the 51% rule a completed match needs winPct to win (overtime decides the rest)
    const R = CONFIG.rules, ex = this.exactPercents();
    const needPct = R.overtime && (reason === 'time' || reason === 'overtime');
    const winner = forceDraw ? 'draw'
      : needPct ? (ex.orange >= R.winPct ? 'orange' : ex.lettuce >= R.winPct ? 'lettuce' : 'draw')
      : o > l ? 'orange' : l > o ? 'lettuce' : 'draw';
    this.result = {
      reason, winner,
      orangeTiles: o, lettuceTiles: l, ...this.percents(), elapsed: this.elapsed,
      handheldShots: Object.fromEntries(this.commanders.map((c) => [c.id, c.handheldShots])),
    };
    for (const fn of this.endListeners) fn(this.result);
  }

  snapshot(): Snapshot {
    const p = this.percents();
    return {
      // tiny epsilon: 30 steps of 1/30 s can land at 2.0000000000000004
      time: this.overtime ? Math.max(0, Math.ceil(CONFIG.rules.maxOvertime - this.overtimeElapsed - 1e-6)) : Math.ceil(this.timeLeft - 1e-6),
      orange: p.orange, lettuce: p.lettuce,
      points: this.points[this.you], cap: this.pointCap,
      slots: this.equipment.slotsUsed(this.you), slotCap: this.equipment.capacity(), overtime: this.overtime,
      deployed: this.equipment.list.filter(e => e.team === this.you).length,
      mode: this.mode, paused: this.paused, phase: this.phase
    };
  }
}
