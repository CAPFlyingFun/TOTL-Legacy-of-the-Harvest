/* =====================================================================
   Commander — one mobile shooter (the player now; the bot's commander
   uses the same class later, so both teams follow identical rules).

   Each fixed step:
     1. control mode decides who drives:
          manual : player moves, aims and fires
          semi   : player moves; AI picks targets, aims and fires
          auto   : AI moves, picks targets, aims, fires and retreats
     2. walk (Color Collision rules in movement.ts, arena edge, bases)
     3. weapon timers (fire interval, faster near base; magazine reload)
     4. fire if a shot was asked for and the weapon is ready
   ===================================================================== */
import { CONFIG, STARTING_WEAPON, type TeamId, type WeaponStats } from './config';
import type { TargetMode } from './equipment';
import { BODY_DEFAULT, U, type BodyShape } from './bodies';
import { TOWER, TOWER_LOCAL, freshTowerState, tripPose, roomFloor, launcherHeight, type Role, type Tower, type TowerState } from './tower';
import { TABLES, ROUTINE_TOTAL, nearestTable, routeTo, routineRate, type ReloadTable } from './reloadTables';
import { Weapon } from './weapon';
import { segmentHitsShape } from './hitShapes';
import { newMover, stepMover, tryDash, type Mover } from './movement';
import { AIController } from './ai';
import { SimBodyTurn } from './simBodyTurn';
import { TUNING } from './tuning';
import { TurnSmoother } from '../characters/turnSmoother';
import { Pace, PACE_TUNING } from '../input/pace';
import { HeroineVitals, lungsOfSave, type HeroineBody } from '../vitals/heroineVitals';
import { PROFILE_DEFAULTS, type CharacterId } from '../characters/profiles';
import { CARRIED_START, atTable, freshNeeds, stepBodyNeeds, windedWeightOf, type CarriedItem, type Eating, type NeedsState } from './bodyNeeds';
import type { ControlMode, Entity, Match } from './match';

type Pt = { x: number; y: number };

export class Commander {
  readonly mover: Mover;
  readonly ai = new AIController();
  /** v0.3.87 this competitor's stable roster id (orange-1, orange-2, lettuce-1, lettuce-2) */
  id = '';
  /** v0.3.89 the permanent character playing this place (characters/profiles.ts: sterling-nathan, gray-sue, …); '' none */
  characterId = '';
  /** v0.3.87 2v2: the columns its AI walks in (Match.assignLanes); null = the whole field */
  lane: [number, number] | null = null;
  control: ControlMode = 'manual';

  /** Player input (-1..1 each axis). Ignored in Auto. */
  moveX = 0; moveY = 0;
  /** Player aim (unit vector) or null. Only used in Manual. */
  aim: Pt | null = null;
  /**
   * The equipped HANDHELD weapon (v0.3.26: chosen by the loadout, separate
   * from the character; everyone starts with the Rapid Gun): magazine, fire
   * interval and reload (weapon.ts).
   */
  weapon: Weapon;
  /**
   * v0.3.130 HER OWN MARKER'S CONDITION (career equipment, Trello 03.12): its paint power is multiplied by this, in
   * hundredths of a percentage point (10000 = 100 %: exactly as before). `atkCarry` keeps the fraction left over, so a worn
   * marker paints at its full power and now and then fires a weaker (or non-painting) shot: on average exactly in
   * proportion, never a 1-HP tile needing two shots because of rounding (match.ts spawnShot).
   */
  conditionBp = 10000;
  atkCarry = 5000;
  /** v0.3.130 shots fired with her own handheld this match (a marker counts as USED for wear when > 0) */
  handheldShots = 0;
  /**
   * v0.3.75 THE RELOAD TABLE: 'going' (Auto, to `at`), 'using' (`t` seconds into the drain-and-fill routine at `at`).
   * `hint`: the nearest of its team's tables while its gun is low (the player's 🍊 / 🥬 marker and floor arrows).
   */
  readonly table: { phase: 'none' | 'going' | 'using'; at: ReloadTable | null; t: number; hint: ReloadTable | null } = { phase: 'none', at: null, t: 0, hint: null };
  /** v0.3.75 Auto's route to its table (reloadTables.ts routeTo), how old it is, and whether it is still getting closer */
  private route: { x: number; y: number }[] | null = null;
  private routeAge = 0; private routeFor = 0; private routeStall = 0; private routeBest = Infinity;
  /**
   * v0.3.130 GETTING TO A TABLE IN A TIGHT SPOT: Auto drives like a car, and in the pocket between its base and its own
   * reload table it could circle for the rest of a match, never reaching the spot (an empty marker, ~280 s lost). Not
   * getting closer for TABLE_STALL_S, it drives the last stretch point by point, turning on the spot whenever it is more
   * than DRIVE.preciseTurnDeg off (still a car: never sliding), until it gets there.
   */
  private tableBest = Infinity; private tableSince = 0; private precise = false;
  moving = false;
  /** What the AI is aiming at (Semi-Auto / Auto), for the aim line. */
  autoTarget: Pt | null = null;
  /**
   * v0.3.99 SEMI-AUTO, GDM's auto-aim (aimTargets.ts): the camera, told by the game each frame like the stick --
   * `pickYaw` the way it looks when it follows her (first person, shoulder: GDM main.ts `cameraFollows ? rig.viewYaw`),
   * else null (she picks by the way her gun is turned); `firstView` first person.
   */
  pickYaw: number | null = null;
  firstView = false;
  /** v0.3.99 SEMI-AUTO: she is aimed at her pick (GDM bodyTurn.ts `aimed`); false: no aim, no shots, arms down */
  frontAimed = false;
  /** v0.3.99 the way she goes over the ground this step, null standing (GDM playerMotion.ts `heading`) */
  moveHeading: number | null = null;
  /**
   * v0.3.99 SEMI-AUTO: GDM's BodyTurn in the sim (simBodyTurn.ts, GDM's input/bodyTurn.ts as-is), stepped each Semi step
   * with what she looks at (her pick) and the way she goes. Only Semi's decisions read it: the pick's way in third
   * person (its `shoulders`: GDM main.ts `turn.shoulders`) and whether she is aimed (its `aimed`). Her DRAWN head and
   * body are TOTL's own (characters/bodyTurn.ts), not this. Outside Semi it is kept standing the way she faces.
   */
  readonly turn = new SimBodyTurn();
  /**
   * v0.3.99 SIDE-STEPPING (GDM main.ts `sideStepping`: her facing held and the stick's move sideways): moved by hand,
   * going across the way she faces (nearer her side than ahead or back of her). Her vitals feel it as SIDE_EFFORT.
   */
  sideStepping = false;
  /** v0.3.99 how fast she really went over the ground last step, m/s (GDM `motion.speed`): her vitals and their card */
  groundSpeed = 0;

  /**
   * v0.3.23 lerp: the walking input actually used, easing toward the stick /
   * AI's wish (speed-up and slow-down instead of instant start and dead stop).
   */
  private vel: Pt = { x: 0, y: 0 };
  /**
   * v0.3.98 GDM's PACE (input/pace.ts, unchanged): moved by hand (Manual, Semi), how far the MOVE stick is pushed sets
   * her pace -- WALK, JOG, RUN, SPRINT -- and her speed follows it as GDM's does. `carrying` (how far along she is) and
   * `ceiling` (the top pace chosen) are set by the game each frame.
   */
  readonly pace = new Pace();
  /** the stick's last way, to tell a turn right round (GDM main.ts `lastMoveX/Y`: she loses a pace) */
  private lastMove: Pt = { x: 0, y: 0 };
  /**
   * v0.3.99 GDM'S VITALS (src/vitals/heroineVitals.ts, unchanged): her heart, breathing, stamina, health, food, water...
   * Stepped every sim step for everyone, played or not (GDM steps both characters), from how fast she really went and
   * whether she fired (`stepVitals`, Match.fixedStep). Moved by hand (Manual, Semi), what they allow -- her stamina, her
   * pool, her share of full speed, her breathing -- goes to her pace (GDM main.ts `pace.step(dt, push, limits)`, from
   * the last step's reading). Made for her character by Match (`vitalsBodyOf`).
   */
  vitals: HeroineVitals = new HeroineVitals(vitalsBodyOf(''));
  /**
   * v0.3.100 GDM's NEEDS (sim/bodyNeeds.ts): what she is eating or drinking still to go in (GDM kit `eating`); seconds left
   * squatting for the bathroom and whether it is her bowels too (`bathroomLeft`, `bathroomBowels`); she can hold it no
   * longer (`mustGoNow`: she goes as soon as nothing is running); how far she is bent over winded (`windedWeight`, 0..1);
   * what she carries (a snack, a bottle, a canteen); when an enemy shot last stopped on her body (`hitAt`, match seconds)
   * and the threat she felt last step; the water at her feet and how long since she was in it; the AI's needs routine and
   * what it sends her to her reload table for (`tableNeed`).
   */
  eating: Eating = { food: 0, water: 0, seconds: 0 };
  bathroomLeft = 0;
  bathroomBowels = false;
  mustGoNow = false;
  windedWeight = 0;
  carried: Record<CarriedItem, number> = { ...CARRIED_START };
  hitAt = -Infinity;
  threat = 0;
  waterDepthNow = 0;
  wetFor = Infinity;
  needs: NeedsState = freshNeeds();
  tableNeed: 'water' | 'food' | null = null;
  private fireQueued: Pt | null = null;
  /**
   * v0.3.29: what the AI shoots at when it drives this commander (Semi / Auto).
   * In Auto the coach picks it unless `modeLocked` (the player chose one).
   */
  targetMode: TargetMode = CONFIG.targeting.defaultMode;
  modeLocked = false;
  private dashQueued = false;
  /**
   * v0.3.53 THE GUN TURNS BEFORE IT FIRES (Joshua's option 2): the gun's own heading turns toward the facing on the same
   * smooth curve the character is drawn with (turnSmoother.ts: a full 360° in 3 s, short turns quicker), and a shot
   * leaves only once the gun is within AIM_READY of where it goes. Deterministic (the sim's fixed step).
   */
  gunFacing = 0;
  private readonly gun = new TurnSmoother();
  /** how long a shot has waited for the gun to come round (a waiting shot gives up after AIM_WAIT) */
  private aimWait = 0;

  constructor(readonly entity: Entity, handheld: string = STARTING_WEAPON, defs?: Record<string, WeaponStats>) {
    this.weapon = new Weapon(handheld, defs);
    this.weapon.needsTable = true;   // v0.3.75: refilled at a reload table (sim/reloadTables.ts)
    this.mover = newMover(entity.x, entity.y, entity.r, entity.team);
  }

  /**
   * v0.3.75: a character saved before the reload tables comes back without its table state or route, and with its gun
   * refilling itself: given them here (snapshot.ts calls this on load).
   */
  /**
   * v0.3.81 AUTO DRIVES LIKE A CAR (Joshua: "Head steers left to right, and it can go only forward and backwards and no
   * more sliding... rotation on the spot and minor rotation while moving"; Auto only, manual stays free): her body's
   * heading (radians, as `facing`). She moves only along it, forward or back; it turns at most DRIVE.turnDegPerSec.
   * Null until her first Auto step (taken from her facing then).
   */
  heading: number | null = null;
  /**
   * v0.3.85 HER DRAWN GUN'S BARREL (Joshua: "I saw the paint gun shooting at the opponent's turret before it was actually
   * aiming at it... it needs their own ray cast"): the muzzle of the gun in her hands and the way its barrel points, flat
   * on the field (game units), told by the renderer every frame (humanUnits.ts), with the match time it was told. Auto
   * fires only once a ray down that barrel hits its target (barrelOn). Null: nothing drawn (tests, robots, loading).
   */
  barrel: { x: number; y: number; dx: number; dy: number; at: number } | null = null;
  /** v0.3.85 how long Auto has been ready to fire with the barrel not yet on its target (s) */
  private barrelWait = 0;
  /**
   * v0.3.91 HER BODY seen from above (bodies.ts: torso, and belly in front when pregnant), told by the renderer from her
   * look; walls, solids, other people and shots all meet this shape.
   */
  body: BodyShape = { ...BODY_DEFAULT };
  /** v0.3.91 how long Auto's shot has been blocked by a person or pillar on its way (s), and shots it held back */
  private blockedFor = 0;
  static blockedHeld = 0;
  /** v0.3.91 getting unstuck: where it was a second ago, and a sidestep under way */
  private progress = { x: 0, y: 0, t: 0 };
  private unstick: { t: number; x: number; y: number } | null = null;
  /** (tests, dev readout) times it had to get itself unstuck */
  unstuck = 0;
  /**
   * v0.3.92 THE HQ TOWER (sim/tower.ts): where she is (the ground, on a trip up or down, or seated at the console) and
   * where she wants to be. `sit` 0..1 (sitting down or standing up), for the renderer.
   */
  tw: TowerState = freshTowerState();
  /** v0.3.93 ROLE: Ground Commander or Tower Operator (Match.setRole); where they head (tw.want) follows it */
  role: Role = 'ground';
  sit = 0;
  /** v0.3.92 Auto at the launcher: the tile it is painting, and where that is */
  private towerTile = -1;
  towerAim: Pt | null = null;
  /** v0.3.81 seconds left driving on along a wall she just turned to (DRIVE.alongWallSec) */
  private alongWall = 0;
  /** (how far her heading already turned this step) */
  private turned = 0;
  private turnBudget = 0;
  /** v0.3.84 backing up now, and how far she has backed up in one go (units) */
  private backing = false;
  private reversed = 0;
  /** v0.3.82 how fast she is going now (0 standing .. 1 full speed) */
  get speedNow(): number { return Math.hypot(this.vel.x, this.vel.y); }

  afterRestore(): void {
    const me = this as unknown as { table?: Commander['table'] };
    if (this.heading === undefined) this.heading = null;
    if (this.lane === undefined) this.lane = null;
    if (this.characterId === undefined) this.characterId = '';
    this.barrel = null; this.barrelWait = 0;
    if (!this.body) this.body = { ...BODY_DEFAULT };
    if (!this.tw) this.tw = freshTowerState();
    if (!this.role) this.role = this.tw.at !== 'ground' || this.tw.want === 'tower' ? 'tower' : 'ground'; this.sit ??= 0; this.towerTile ??= -1; this.towerAim ??= null;
    this.blockedFor ??= 0; if (!this.progress) this.progress = { x: this.entity.x, y: this.entity.y, t: 0 }; this.unstick ??= null; this.unstuck ??= 0;
    this.alongWall ??= 0; this.turned ??= 0; this.turnBudget ??= 0; this.backing ??= false; this.reversed ??= 0;
    if (!me.table) me.table = { phase: 'none', at: null, t: 0, hint: null };
    if (this.route === undefined) this.route = null;
    const mp = this as unknown as { pace?: Pace }; if (!mp.pace) mp.pace = new Pace(); this.lastMove ??= { x: 0, y: 0 };   // (v0.3.98)
    if (!this.vitals) this.vitals = new HeroineVitals(vitalsBodyOf(this.characterId));   // (v0.3.99: a save from before her vitals)
    // (v0.3.99 Semi's auto-aim and the vitals' inputs: a save from before them)
    this.pickYaw ??= null; this.firstView ??= false; this.frontAimed ??= false; this.moveHeading ??= null;
    this.sideStepping ??= false; this.groundSpeed ??= 0;
    // (v0.3.100 GDM's needs: a save from before them)
    this.eating ??= { food: 0, water: 0, seconds: 0 }; this.bathroomLeft ??= 0; this.bathroomBowels ??= false; this.mustGoNow ??= false;
    this.windedWeight ??= 0; this.carried ??= { ...CARRIED_START }; this.hitAt ??= -Infinity; if (this.hitAt === null) this.hitAt = -Infinity; this.threat ??= 0;
    this.waterDepthNow ??= 0; this.wetFor ??= Infinity; if (this.wetFor === null) this.wetFor = Infinity; this.needs ??= freshNeeds(); this.tableNeed ??= null;
    const mt = this as unknown as { turn?: SimBodyTurn }; if (!mt.turn) { mt.turn = new SimBodyTurn(); mt.turn.reset(this.entity.facing || 0); }
    if (!Number.isFinite(this.routeBest)) this.routeBest = Infinity;
    if (!Number.isFinite(this.tableBest)) this.tableBest = Infinity;
    this.routeAge ??= 0; this.routeFor ??= 0; this.routeStall ??= 0;
    this.weapon.needsTable = true;
    if (this.weapon.reloading) this.weapon.reloadLeft = 0;   // (an old self-reload under way: from now on a table refills it)
  }

  get team(): TeamId { return this.entity.team; }

  /** Ask to fire in a direction (or the way you're facing). Runs next step. */
  fire(dirX?: number, dirY?: number): boolean {
    // (v0.3.75: not while at a reload table; v0.3.92 seated in the tower: the launcher, its own magazine)
    if (this.tw.at === 'trip') return false;
    if (this.tw.at !== 'seated' && (!this.weapon.canFire() || this.table.phase === 'using')) return false;
    // (v0.3.99 WINDED, GDM main.ts `stanceNoAim`: no firing at all, a tap neither -- GDM's tap still fired one burst)
    if (this.tw.at !== 'seated' && this.pace.holdLeft > 0) return false;
    // (v0.3.100 squatting for the bathroom, GDM main.ts `stanceNoAim`: she does not aim or fire)
    if (this.bathroomLeft > 0) return false;
    let x = dirX ?? 0, y = dirY ?? 0;
    if (dirX === undefined || Math.hypot(x, y) < 1e-6) {
      const f = this.entity.facing || 0;
      x = Math.sin(f); y = -Math.cos(f);
    }
    const len = Math.hypot(x, y);
    this.fireQueued = { x: x / len, y: y / len };
    return true;
  }

  dash(): void { this.dashQueued = true; }

  /** v0.3.55: a new control mode starts clean — no walking, aim, queued shot or dash left over from the last one. */
  clearInput(): void { this.moveX = 0; this.moveY = 0; this.aim = null; this.fireQueued = null; this.aimWait = 0; this.dashQueued = false; }

  /** v0.3.29: which way Auto last went round a piece of equipment (+1 / -1), and for how long more. */
  private steerSide = 1;
  private steerHold = 0;
  /**
   * v0.3.29 Auto navigation around fixed equipment: if the way ahead is
   * blocked by gear, turn (in 22.5° steps) to the nearest free heading — the
   * same side as last time for a moment, so it walks round instead of dithering.
   */
  private steerAround(m: Match, mx: number, my: number, dt: number, goal?: number): [number, number] {
    this.steerHold -= dt;
    const l = Math.hypot(mx, my);
    if (l < 0.05) return [mx, my];
    const c = this.entity, T = CONFIG.grid.tile;
    // (v0.3.75: never looking past where it is going — a reload table's spot is right beside the table)
    const look = Math.min(c.r + T * 1.2, goal ?? Infinity);
    // (v0.3.75: + the fixed tables; v0.3.91: + the HQ pillars and the other competitors' bodies)
    const blocked = (x: number, y: number, pad: number) => m.equipment.blockedAt(x, y, pad) || m.tableBlockedAt(x, y, pad) || m.solidAt(x, y, Math.min(pad, this.body.r + 2), this);
    const free = (a: number) => {
      const dx = Math.cos(a), dy = Math.sin(a);
      return !blocked(c.x + dx * look, c.y + dy * look, c.r * 0.7) && !blocked(c.x + dx * look * 0.5, c.y + dy * look * 0.5, c.r * 0.7);
    };
    const a0 = Math.atan2(my, mx);
    if (free(a0)) return [mx, my];
    const step = Math.PI / 8;
    for (let k = 1; k <= 6; k++)
      for (const side of [this.steerSide, -this.steerSide]) {
        if (side !== this.steerSide && this.steerHold > 0) continue;   // keep going round the same way
        const a = a0 + side * k * step;
        if (free(a)) {
          if (side !== this.steerSide) this.steerSide = side;
          this.steerHold = 1;
          return [Math.cos(a) * l, Math.sin(a) * l];
        }
      }
    return [mx, my];
  }

  /** v0.3.92 walking toward (x, y) by a route round everything (the same way Auto goes to a table); `id` names it */
  private walkTo(m: Match, x: number, y: number, id: number, dt: number): [number, number] {
    const c = this.entity, T = CONFIG.grid.tile, d = Math.hypot(x - c.x, y - c.y);
    this.routeAge += dt;
    if (d < this.routeBest - T * 0.5) { this.routeBest = d; this.routeStall = 0; } else this.routeStall += dt;
    if (!this.route || this.routeAge > 1 || this.routeStall > 0.6 || this.routeFor !== id) {
      const g = CONFIG.grid;
      this.route = routeTo(m.grid, (cl, rw) => {
        const i = m.grid.index(cl, rw), cx = g.originX + (cl + 0.5) * T, cy = g.originY + (rw + 0.5) * T;
        return !!m.equipment.occupied[i] || !!m.tableAt(cl, rw) || (!!m.locked[i] && m.locked[i] !== c.team) || m.solids.some(s => cx >= s.l && cx <= s.r && cy >= s.t && cy <= s.b);
      }, c.x, c.y, x, y);
      this.routeAge = 0; this.routeFor = id; this.routeStall = 0; this.routeBest = d;
    }
    let wx = x, wy = y;
    if (this.route && this.route.length) {
      while (this.route.length > 1 && Math.hypot(this.route[0].x - c.x, this.route[0].y - c.y) < T * 0.9) this.route.shift();
      const p = this.route[0]; wx = p.x; wy = p.y;
    }
    const dx = wx - c.x, dy = wy - c.y, l = Math.hypot(dx, dy) || 1, sp = Math.min(1, d / (T * 0.8) + 0.25);
    return [(dx / l) * sp, (dy / l) * sp];
  }

  /**
   * v0.3.92 IN THE TOWER: on a trip (the scripted ride: sim/tower.ts tripPose) or seated at the launcher. False on the
   * ground (the step goes on as usual).
   */
  private towerStep(m: Match, dt: number): boolean {
    const tw = this.tw, c = this.entity;
    // (v0.3.93: where they head follows their role; v0.3.100 GDM `mustGoNow` "whatever she is doing, she lets go": she
    //  comes down for the bathroom, and goes back up after)
    tw.want = this.role === 'tower' && !this.mustGoNow && this.bathroomLeft <= 0 ? 'tower' : 'ground';
    if (tw.at === 'ground') { c.z = 0; this.sit = 0; return false; }
    const T = m.towerOf(c.team), me = m.commanders.indexOf(this);
    this.vel.x = 0; this.vel.y = 0; this.autoTarget = null; this.table.phase = 'none'; this.table.at = null;
    if (tw.at === 'trip') {
      tw.t += dt;
      const p = tripPose(tw.dir, tw.t), w = T.world(p.lx, p.lz);
      const dx = w.x - c.x, dy = w.y - c.y;
      this.moving = Math.hypot(dx, dy) > 0.05;
      if (this.moving) c.facing = Math.atan2(dx, -dy);
      else if (p.step === 'up' || p.step === 'down' || p.step === 'sit' || p.step === 'stand') c.facing = p.step === 'sit' || p.step === 'stand' ? T.seatFacing : wrapA(T.seatFacing);
      c.x = w.x; c.y = w.y; c.z = p.z; this.mover.x = c.x; this.mover.y = c.y; m.spatial.update(c);
      T.lift.y = p.lift; T.lift.doors = p.doors; T.lift.rider = me;
      this.sit = p.sit; this.heading = c.facing ?? 0;
      this.gunFacing = this.gun.step(dt, c.facing || 0);
      if (p.done) {
        T.lift.rider = -1;
        if (tw.dir === 'up') { tw.at = 'seated'; T.launcher.operator = me; }
        else { tw.at = 'ground'; c.z = 0; this.sit = 0; m.keepInArena(c); this.mover.x = c.x; this.mover.y = c.y; }
      }
      return true;
    }
    // seated
    this.sit = 1; this.moving = false; c.facing = T.seatFacing; this.heading = c.facing;
    T.launcher.operator = me;
    if (tw.want === 'ground') {
      if (T.liftReadyAt(roomFloor())) { T.lift.rider = me; T.launcher.operator = -1; tw.at = 'trip'; tw.dir = 'down'; tw.t = 0; }
      return true;
    }
    this.operateLauncher(m, T, me, dt);
    return true;
  }

  /** v0.3.92 THE ROOFTOP LAUNCHER: Manual aims it with the joystick (turn, nearer / farther) or the aim, and fires it; Semi and Auto paint the field with it */
  private operateLauncher(m: Match, T: Tower, me: number, dt: number): void {
    const w = T.weapon, L = T.launcher, G = CONFIG.grid.tile;
    w.tick(dt, m.instantReload);
    const ctr = T.world(TOWER_LOCAL.launcher.x, TOWER_LOCAL.launcher.z), most = w.stats.range * G;
    if (this.control === 'manual') {
      if (this.aim && Math.hypot(this.aim.x, this.aim.y) > 1e-6) L.yaw = Math.atan2(this.aim.x, -this.aim.y);
      L.yaw = wrapA(L.yaw + this.moveX * TOWER.turnDegPerSec * Math.PI / 180 * dt);
      L.dist = Math.max(2 * G, Math.min(most, L.dist - this.moveY * TOWER.aimTilesPerSec * G * dt));
      if (this.fireQueued) {
        const d = this.fireQueued; this.fireQueued = null;
        if (Math.hypot(d.x, d.y) > 1e-6) L.yaw = Math.atan2(d.x, -d.y);
        if (w.canFire()) this.launch(m, T, me);
      }
      this.towerAim = { x: ctr.x + Math.sin(L.yaw) * L.dist, y: ctr.y - Math.cos(L.yaw) * L.dist };
      return;
    }
    this.fireQueued = null;
    // Semi / Auto: a tile to paint (the next one near the last, now and then a new stretch of the front), the launcher
    // turned to it, fired when it points there
    const ok = (i: number) => i >= 0 && m.grid.owner[i] !== this.team && !m.locked[i];
    if (!ok(this.towerTile)) {
      const last = this.towerAim;
      let i = last && m.rand() < 0.75 ? m.nearestEnemyTileIndex(this.team, last.x, last.y) : -1;
      if (i < 0) i = m.randomFrontTile(this.team, ctr.x, ctr.y, 999);
      if (i < 0) i = m.nearestEnemyTileIndex(this.team, ctr.x, ctr.y);
      this.towerTile = i;
    }
    if (this.towerTile < 0) return;
    const p = m.tileCenter(this.towerTile);
    this.towerAim = p;
    const want = Math.atan2(p.x - ctr.x, -(p.y - ctr.y)), e = wrapA(want - L.yaw), turn = TOWER.aiTurnDegPerSec * Math.PI / 180 * dt;
    L.yaw = wrapA(L.yaw + Math.max(-turn, Math.min(turn, e)));
    L.dist = Math.min(most, Math.hypot(p.x - ctr.x, p.y - ctr.y));
    if (Math.abs(e) <= TOWER.aiFireWithinDeg * Math.PI / 180 && w.canFire()) this.launch(m, T, me);
  }
  /** v0.3.92 one shot from the launcher's own muzzle to its aim point (its travel time kept; it comes down there) */
  private launch(m: Match, T: Tower, me: number): void {
    const w = T.weapon, L = T.launcher, mz = T.muzzle(), ctr = T.world(TOWER_LOCAL.launcher.x, TOWER_LOCAL.launcher.z);
    const tx = ctr.x + Math.sin(L.yaw) * L.dist, ty = ctr.y - Math.cos(L.yaw) * L.dist;
    const dx = tx - mz.x, dy = ty - mz.y, land = Math.hypot(dx, dy);
    if (land < 1) return;
    m.spawnShot(this.team, mz.x, mz.y, dx, dy, w.stats, 0, land, me);
    m.projectiles[m.projectiles.length - 1].high = launcherHeight();
    w.consume(false, m.instantReload, m.rand);
  }
  /** v0.3.92 the weapon in use now: the launcher's when seated in the tower, else her own */
  activeWeapon(m: Match): Weapon { return this.tw.at === 'seated' ? m.towerOf(this.team).weapon : this.weapon; }

  /** v0.3.91 someone else is using this table */
  tableBusy(m: Match, t: ReloadTable): boolean {
    return m.commanders.some(o => o !== this && o.table.phase === 'using' && !!o.table.at && o.table.at.id === t.id);
  }
  /** v0.3.91 where to wait for a busy table: beside it, past its end (the side in the room and free) */
  waitSpot(m: Match, t: ReloadTable): { x: number; y: number } {
    const T = CONFIG.grid.tile, g = CONFIG.grid, rx = Math.cos(t.facing), ry = Math.sin(t.facing);
    const half = (Math.abs(Math.sin(t.facing)) > 0.5 ? t.h : t.w) * T / 2, d = half + TABLE_WAIT.past;
    for (const s of [1, -1]) {
      const x = t.spot.x + rx * d * s, y = t.spot.y + ry * d * s;
      const inRoom = x > g.originX + T && x < g.originX + (g.cols - 1) * T && y > g.originY + T && y < g.originY + (g.rows - 1) * T;
      if (inRoom && !m.equipment.blockedAt(x, y, this.body.r) && !m.tableBlockedAt(x, y, this.body.r)) return { x, y };
    }
    return { x: t.spot.x - Math.sin(t.facing) * T * 2.5, y: t.spot.y + Math.cos(t.facing) * T * 2.5 };   // (behind the spot)
  }
  /** v0.3.91 where her shots start: her drawn gun's muzzle (fresh), else her middle */
  muzzle(m: Match): { x: number; y: number } {
    const b = this.barrel, c = this.entity;
    return b && m.elapsed - b.at <= BARREL.freshFor && Math.hypot(b.x - c.x, b.y - c.y) < 40 ? { x: b.x, y: b.y } : { x: c.x, y: c.y };
  }
  /** v0.3.91 a sidestep to the freer side of `way` (TOTL angle) for STUCK.sidestepSec */
  private startSidestep(m: Match, way: number): void {
    const c = this.entity, T = CONFIG.grid.tile;
    let best: number | null = null;
    for (const s of [this.steerSide, -this.steerSide]) {
      const a = way + s * Math.PI / 2, x = c.x + Math.sin(a) * T * 1.5, y = c.y - Math.cos(a) * T * 1.5;
      if (!m.solidAt(x, y, this.body.r, this) && !m.equipment.blockedAt(x, y, this.body.r) && !m.tableBlockedAt(x, y, this.body.r)) { best = a; break; }
    }
    const a = best ?? way + Math.PI;   // (both sides shut: back out)
    this.unstick = { t: STUCK.sidestepSec, x: Math.sin(a), y: -Math.cos(a) };
    this.route = null; this.unstuck++;
  }
  private getUnstuck(m: Match, mx: number, my: number, ml: number, dt: number): [number, number] {
    const c = this.entity, pr = this.progress;
    if (this.unstick) {
      this.unstick.t -= dt;
      const u = this.unstick;
      if (u.t <= 0) this.unstick = null;
      pr.x = c.x; pr.y = c.y; pr.t = 0;
      return [u.x, u.y];
    }
    if (ml < 0.3 || this.table.phase === 'using') { pr.x = c.x; pr.y = c.y; pr.t = 0; return [mx, my]; }
    pr.t += dt;
    if (pr.t >= STUCK.window) {
      if (Math.hypot(c.x - pr.x, c.y - pr.y) < STUCK.minMoveTiles * CONFIG.grid.tile) this.startSidestep(m, Math.atan2(mx, -my));
      pr.x = c.x; pr.y = c.y; pr.t = 0;
    }
    return [mx, my];
  }

  /** v0.3.75 at a reload table: true while the routine runs (nothing else this frame: no walking, no shooting) */
  private useTable(m: Match, dt: number): boolean {
    const tb = this.table, w = this.weapon, c = this.entity, mv = this.mover;
    const standing = (t: ReloadTable | null) => !!t && (t.fixed || (!!m.equipment.get(t.id) && !m.equipment.get(t.id)!.gone));
    if (tb.phase === 'using') {
      if (!standing(tb.at)) { tb.phase = 'none'; tb.at = null; tb.t = 0; return false; }   // (a card table shot down under her)
      const t = tb.at!;
      tb.t += dt * routineRate(w.stats.reloadTime);   // (v0.3.132 the routine's clock: its steps take the marker's reload time)
      // she steps onto the spot and turns to the table
      const k = 1 - Math.exp(-8 * dt);
      c.x += (t.spot.x - c.x) * k; c.y += (t.spot.y - c.y) * k;
      mv.x = c.x; mv.y = c.y; m.spatial.update(c);
      c.facing = t.facing; this.heading = t.facing;   // (v0.3.81: her body turned to the table)
      this.gunFacing = this.gun.step(dt, c.facing);
      this.vel.x = 0; this.vel.y = 0; this.moving = false;
      this.fireQueued = null; this.aimWait = 0; this.autoTarget = null;
      w.tick(dt, m.instantReload);
      if (tb.t >= ROUTINE_TOTAL || m.instantReload) { w.refill(); tb.phase = 'none'; tb.at = null; tb.t = 0; }
      return true;
    }
    const mag = w.magazine;
    if (mag <= 0 || !w.needsTable) { tb.phase = 'none'; tb.hint = null; return false; }
    const tables = m.tablesFor(c.team);
    // the player's marker: the nearest table while the gun is low (a fifth or less)
    tb.hint = w.ammo <= mag * 0.2 ? nearestTable(tables, c.x, c.y) : null;
    // at a table's spot with the gun under half: the routine starts (a fuller gun walks on by)
    // (v0.3.100 or a bot come for water or food: GDM NeedsRoutine's station, the owner's reload table)
    if (w.ammo < mag * TABLES.startBelow || (this.tableNeed && this.control === 'auto')) {
      for (const t of tables) if (Math.hypot(t.spot.x - c.x, t.spot.y - c.y) <= TABLES.useRadius && !this.tableBusy(m, t)) {
        tb.phase = 'using'; tb.at = t; tb.t = 0; tb.hint = null;
        atTable(this);   // (v0.3.100 the table's food and water: what she carries refilled; a bot's water or food)
        return this.useTable(m, 0);
      }
    }
    // Auto goes to one: empty (the nearest), or one close by with the gun under half
    if (this.control === 'auto') {
      if (tb.phase === 'going' && standing(tb.at) && (w.ammo < mag || this.tableNeed)) return false;   // (keeps its table)
      // (v0.3.87 2v2: a table a teammate is going to or using is left to them while another is free)
      const taken = new Set(m.commanders.filter(o => o !== this && o.entity.team === c.team && o.table.phase !== 'none' && o.table.at).map(o => o.table.at));
      let free = tables.filter(t => !taken.has(t));
      // (and one in its own lane while there is one)
      const lane = this.lane;
      if (lane) { const own = free.filter(t => { const col = (t.spot.x - CONFIG.grid.originX) / CONFIG.grid.tile; return col >= lane[0] && col <= lane[1]; }); if (own.length) free = own; }
      const near = nearestTable(free.length ? free : tables, c.x, c.y);
      const close = !!near && Math.hypot(near.spot.x - c.x, near.spot.y - c.y) <= TABLES.aiDetourTiles * CONFIG.grid.tile;
      if (near && (w.ammo <= 0 || (close && w.ammo < mag * TABLES.startBelow) || this.tableNeed)) { tb.phase = 'going'; tb.at = near; return false; }
    }
    tb.phase = 'none'; tb.at = null;
    return false;
  }

  /**
   * v0.3.81 her wanted movement (Auto's) turned into a car's: she turns her heading toward the way she wants to go (or,
   * the way back is near, backs up toward it), at most DRIVE.turnDegPerSec; more than DRIVE.turnOnSpotDeg off, she
   * stands and turns on the spot; less, she goes along her heading, slower the more she is still turning. With a target
   * in reach and a loaded gun she turns to it STANDING (Joshua: "better to stop moving, rotate while standing still")
   * and only walks on along the line to it (forward or back), firing once she faces it.
   */
  /** v0.3.85 a ray down her drawn barrel (out to her gun's reach) hits this target: its own hit shape for gear, the tile
   *  for paint, her body for a rescue. True when no barrel is told (nothing drawn: the old check alone). */
  private barrelOn(m: Match, t: Pt): boolean {
    const b = this.barrel;
    if (!b || m.elapsed - b.at > BARREL.freshFor) return true;
    const reach = (this.weapon.stats.range + 1) * CONFIG.grid.tile, ex = b.x + b.dx * reach, ey = b.y + b.dy * reach;
    const uid = this.ai.targetUid, eq = uid ? m.equipment.get(uid) : undefined;
    if (eq) return segmentHitsShape(eq, b.x, b.y, ex, ey, BARREL.padTiles * CONFIG.grid.tile) !== null;
    // (a tile or a body: within its half width of the ray, ahead of the muzzle)
    const px = t.x - b.x, py = t.y - b.y, along = px * b.dx + py * b.dy;
    if (along <= 0) return false;
    return Math.abs(px * b.dy - py * b.dx) <= (0.5 + BARREL.padTiles) * CONFIG.grid.tile;
  }

  private drive(mx: number, my: number, dt: number): [number, number] {
    const c = this.entity, w = this.weapon, t = this.autoTarget;
    const h = (this.heading ??= c.facing || 0);
    this.turned = 0;
    const turnMost = turnRate(this.speedNow) * dt;
    this.turnBudget = turnMost;
    const ml = Math.hypot(mx, my);
    const want = ml > 0.05 ? Math.atan2(mx, -my) : null;
    let goal: number | null = null, sign = 1;
    const engage = !!t && Math.hypot(t.x - c.x, t.y - c.y) > 1 && w.ammo > 0
      && Math.hypot(t.x - c.x, t.y - c.y) <= (w.stats.range + 0.5) * CONFIG.grid.tile;
    if (engage) goal = Math.atan2(t!.x - c.x, -(t!.y - c.y));
    else if (want !== null) {
      const e = wrapA(want - h);
      // (v0.3.83: on the way to a reload table it always turns and walks there forward)
      // (v0.3.84, Joshua: "she walked back too far a few times after reloading. I would say two steps back before
      //  forward": she backs up at most DRIVE.reverseMostTiles in one go, then turns and walks forward)
      const backed = this.reversed < DRIVE.reverseMostTiles * CONFIG.grid.tile;
      if (Math.abs(e) > DRIVE.reverseFromDeg * Math.PI / 180 && this.table.phase !== 'going' && backed) { goal = wrapA(want + Math.PI); sign = -1; } else goal = want;
    }
    // (just turned along a wall: she keeps that heading a moment and drives on along it, or she turned back into it)
    if (this.alongWall > 0 && !this.precise) { this.alongWall -= dt; if (!engage && want !== null) { const k = ml * (sign < 0 ? DRIVE.reverseSpeed : 1); return [Math.sin(h) * sign * k, -Math.cos(h) * sign * k]; } }
    if (goal !== null) { const e = wrapA(goal - h), d = Math.max(-turnMost, Math.min(turnMost, e)); this.heading = wrapA(h + d); this.turned = Math.abs(d); }
    const hd = this.heading!;
    this.backing = sign < 0 && !engage;
    if (want === null) return [0, 0];
    // which way along her heading she wants to go, and how much of it
    const along = wrapA(want - hd);
    if (engage) {
      // (facing the target: she may walk on toward it or back from it, never across)
      const cone = DRIVE.engageWalkDeg * Math.PI / 180;
      if (Math.abs(wrapA(goal! - hd)) > cone) return [0, 0];
      if (Math.abs(along) <= cone) sign = 1;
      else if (Math.abs(wrapA(along - Math.PI)) <= cone && this.reversed < DRIVE.reverseMostTiles * CONFIG.grid.tile) sign = -1;   // (two steps back at most)
      else return [0, 0];
      this.backing = sign < 0;
    } else if (Math.abs(wrapA(goal! - hd)) > (this.precise ? DRIVE.preciseTurnDeg : DRIVE.turnOnSpotDeg) * Math.PI / 180) return [0, 0];   // (turning on the spot)
    const off = sign > 0 ? along : wrapA(along - Math.PI);
    const k = ml * Math.max(0, Math.cos(off)) * (sign < 0 ? DRIVE.reverseSpeed : 1);
    return [Math.sin(hd) * sign * k, -Math.cos(hd) * sign * k];
  }

  /**
   * v0.3.99 HER VITALS, ONE STEP (GDM main.ts "5b. Her vitals" / "9. THEIR VITALS"): what she just did moves them on --
   * her real ground speed (GDM playerMotion: the pace's speed, never more than she really travelled), whether she fired,
   * and seated at the tower's console (GDM: `seated`). Level ground, no threat, no water: TOTL has none of those yet.
   */
  stepVitals(dt: number, fired: boolean, m?: Match): void {
    if (dt <= 0) return;
    const e = this.entity, travelled = Math.hypot(e.x - (e.px ?? e.x), e.y - (e.py ?? e.y)) / U / dt;
    this.groundSpeed = Math.min(this.pace.speed, travelled);
    // (v0.3.99 GDM main.ts: `motion.speed * (sideStepping ? SIDE_EFFORT : 1)`: a metre sideways is more work)
    const speed = this.groundSpeed * (this.sideStepping ? SIDE_EFFORT : 1);
    // v0.3.100 GDM main.ts 5b in full (sim/bodyNeeds.ts): threat, eating, the bathroom, wet and ground, then her vitals
    if (m) stepBodyNeeds(m, this, dt, fired, speed, m.player === this);
    else this.vitals.step(dt, { speed, firing: fired, seated: this.tw.at === 'seated' });
    // v0.3.100 WINDED, BENT OVER (GDM main.ts `windedWeight`): from her pace's winded hold, every mode
    this.windedWeight = windedWeightOf(this.pace);
  }

  /** v0.3.100 SQUATTING FOR THE BATHROOM (GDM main.ts: `pace.speedMost = 0; stanceNoAim = true`): she stays where she is,
   *  no aim, no fire, her pace still stepping (as busy) */
  private squatStep(dt: number): void {
    this.busyStep(dt);
    this.vel.x = 0; this.vel.y = 0; this.moving = false;
    this.fireQueued = null; this.aimWait = 0; this.autoTarget = null;
    this.mover.x = this.entity.x; this.mover.y = this.entity.y;
  }

  /** v0.3.99 BUSY (the tower, a reload table): GDM main.ts `pace.step(dt, 0, limits)` while busy -- no push, but her pace
   *  steps, so a winded hold runs down; Semi's BodyTurn kept standing the way she faces */
  private busyStep(dt: number): void {
    this.pace.step(dt, 0, this.vitals.reading);
    this.frontAimed = false; this.turn.reset(this.entity.facing || 0);
  }

  step(m: Match, dt: number): void {
    const c = this.entity, cc = CONFIG.commander, mv = this.mover;
    this.sideStepping = false; this.moveHeading = null;
    // ---- 0) v0.3.92 the HQ tower: riding its lift or seated at its launcher (nothing else this step)
    // (v0.3.99 BUSY, GDM main.ts `pace.step(dt, 0, limits)`: her pace still steps, so a winded hold runs down)
    if (this.towerStep(m, dt)) { this.busyStep(dt); return; }
    // ---- 0a) v0.3.100 squatting for the bathroom (GDM): nothing else this step
    if (this.bathroomLeft > 0) { this.squatStep(dt); return; }
    // ---- 0b) v0.3.75 the reload table (on the way to the tower: only one already under way)
    if (this.tw.want === 'tower' && this.table.phase === 'going') { this.table.phase = 'none'; this.table.at = null; }
    if ((this.tw.want !== 'tower' || this.table.phase === 'using') && this.useTable(m, dt)) { this.busyStep(dt); return; }

    // ---- 1) who drives
    const ai = this.control !== 'manual';
    const semi = this.control === 'semi';   // (v0.3.99: Semi's target is GDM's pick, made after she moves: below)
    let mx = this.moveX, my = this.moveY;
    if (!semi) this.frontAimed = false;
    if (ai) {
      if (!semi) {
        m.shotFrom = this;   // (v0.3.91: its target choice looks for people and pillars in the way)
        const out = this.ai.think(m, this, dt, this.control === 'auto');
        m.shotFrom = null;
        if (this.control === 'auto') { mx = out.moveX; my = out.moveY; [mx, my] = this.steerAround(m, mx, my, dt); }
        this.autoTarget = out.target;
      }
      // v0.3.75: Auto with an empty (or low, near a table) gun walks to its reload table instead
      const goTable = this.table.phase === 'going' && this.control === 'auto' ? this.table.at : null;
      // (v0.3.91: a table someone is using: it waits beside it, out of their way, until it is free)
      const go = goTable && this.tableBusy(m, goTable) && Math.hypot(goTable.spot.x - c.x, goTable.spot.y - c.y) < CONFIG.grid.tile * 4
        ? { ...goTable, spot: this.waitSpot(m, goTable) } : goTable;
      if (go) {
        // the route there (planned again every second, or at once if it stops getting closer)
        const T = CONFIG.grid.tile, dGoal = Math.hypot(go.spot.x - c.x, go.spot.y - c.y);
        this.routeAge += dt;
        if (dGoal < this.routeBest - T * 0.5) { this.routeBest = dGoal; this.routeStall = 0; } else this.routeStall += dt;
        if (dGoal < this.tableBest - T * 0.5) { this.tableBest = dGoal; this.tableSince = 0; } else if ((this.tableSince += dt) > TABLE_STALL_S) this.precise = true;
        if (!this.route || this.routeAge > 1 || this.routeStall > 0.6 || this.routeFor !== go.id) {
          this.route = routeTo(m.grid, (cl, rw) => {
            const i = m.grid.index(cl, rw);
            return !!m.equipment.occupied[i] || !!m.tableAt(cl, rw) || m.solidCell(cl, rw) || (!!m.locked[i] && m.locked[i] !== c.team);
          }, c.x, c.y, go.spot.x, go.spot.y);
          this.routeAge = 0; this.routeFor = go.id; this.routeStall = 0; this.routeBest = dGoal;
        }
        // head for the furthest of the next few route points (smooth, not tile by tile)
        let wx = go.spot.x, wy = go.spot.y;
        if (this.route && this.route.length) {
          while (this.route.length > 1 && Math.hypot(this.route[0].x - c.x, this.route[0].y - c.y) < T * 0.9) this.route.shift();
          // (v0.3.91: a point further on reached first: the ones before it are behind her)
          for (let k = Math.min(2, this.route.length - 2); k >= 1; k--) if (Math.hypot(this.route[k].x - c.x, this.route[k].y - c.y) < T * 0.9) { this.route.splice(0, k + 1); break; }
          // (v0.3.81 Auto drives like a car: the very next point, or it cut a table's corner nose-first and stuck there)
          const p = this.route[Math.min(this.control === 'auto' && DRIVE.on ? 0 : 2, this.route.length - 1)]; wx = p.x; wy = p.y;
        }
        const dx = wx - c.x, dy = wy - c.y, d = Math.hypot(dx, dy) || 1;
        const sp = Math.min(1, dGoal / (2 * T));   // (slows into the spot)
        // (the route already goes round things: steering on top of it pushed her back and forth at a table's corner)
        if (this.route) { mx = (dx / d) * sp; my = (dy / d) * sp; } else [mx, my] = this.steerAround(m, (dx / d) * sp, (dy / d) * sp, dt, d);
        this.autoTarget = null;
      } else { this.route = null; this.tableBest = Infinity; this.tableSince = 0; this.precise = false; }
    } else { this.autoTarget = null; this.ai.reset(); }
    // v0.3.92 on the way up the tower (Auto or by hand: the button): to its lift's call spot; there, it rides up when
    //   the lift is free (it is fetched down if it is up)
    if (this.tw.want === 'tower') {
      const T = m.towerOf(c.team), call = T.world(TOWER_LOCAL.call.x, TOWER_LOCAL.call.z);
      const d = Math.hypot(call.x - c.x, call.y - c.y);
      this.autoTarget = null;
      if (d <= TOWER.callRadius) {
        mx = 0; my = 0;
        if (T.liftReadyAt(0)) { T.lift.rider = m.commanders.indexOf(this); this.tw.at = 'trip'; this.tw.dir = 'up'; this.tw.t = 0; this.route = null; this.busyStep(dt); return; }
      } else [mx, my] = this.walkTo(m, call.x, call.y, -100, dt);
    }
    let ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; ml = 1; }
    const driving = this.control === 'auto' && DRIVE.on;
    if (driving) { [mx, my] = this.drive(mx, my, dt); ml = Math.hypot(mx, my); }
    // v0.3.91 GETTING UNSTUCK (Auto): told to walk (after its steering: standing to turn or aim doesn't count) but
    //   hardly moving for a second (pinned between a pillar, a table and someone), it sidesteps to whichever side is
    //   free for a moment and plans its way again
    if (this.control === 'auto') { [mx, my] = this.getUnstuck(m, mx, my, ml, dt); ml = Math.hypot(mx, my); }
    // v0.3.98 MOVED BY HAND: GDM's pace (main.ts "2. Move the heroine"): the push sets her pace, the stick's way steers;
    //   her speed is the pace's (it speeds up and slows down itself), so the lerp below is not used
    const byHand = this.control !== 'auto';
    let paceSpeed = 0;
    // v0.3.98 AUTO'S PACE (Joshua, 2026-12-12: "depends on how far they need to travel... can go up to sprint"): GDM's
    //   pace as a full push builds it -- a walk at once, then up a pace every 0.6 s -- up to the top pace for how far it
    //   has to go (AUTO_PACE, tiles); its own slowing into a spot (its push under 1) still slows it
    if (!byHand) {
      const T = CONFIG.grid.tile, far = (this.route && this.route.length ? Math.hypot(this.route[this.route.length - 1].x - c.x, this.route[this.route.length - 1].y - c.y) : this.ai.moveDist) / T;
      this.pace.ceiling = far >= AUTO_PACE.sprint ? 4 : far >= AUTO_PACE.run ? 3 : far >= AUTO_PACE.jog ? 2 : 1;
      // (and it slows in time to stop where it is going: GDM's slowing, 9 m/s each second, from where it must start)
      const stopIn = Math.sqrt(2 * PACE_TUNING.slowDown * far * T / U);
      this.pace.step(dt, ml > 0.05 && this.pace.speed <= stopIn ? 1 : 0, this.vitals.reading);   // (v0.3.99 GDM main.ts: what her body allows)
      paceSpeed = this.pace.speed * U;
    }
    if (byHand) {
      const push = Math.min(1, ml);
      if (push > PACE_TUNING.ringsFrom[0]) {
        const x = mx / push, y = my / push;
        if (x * this.lastMove.x + y * this.lastMove.y < -0.5) this.pace.turnedBack();
        this.lastMove.x = x; this.lastMove.y = y;
      }
      this.pace.step(dt, push, this.vitals.reading);   // (v0.3.99 GDM: what her body allows, as of the last step)
      paceSpeed = this.pace.speed * U;   // (metres a second to world units)
      // (her way: the stick's; standing on a push in the centre ring, still her way, for the pace to stop her along it)
      if (ml > 1e-6) { mx /= ml; my /= ml; ml = 1; }
      else if (this.pace.speed > 0 && Math.hypot(this.lastMove.x, this.lastMove.y) > 0) { mx = this.lastMove.x; my = this.lastMove.y; ml = 1; }
    }
    // v0.3.132 the marker's weight: her speed times its moveMult (MARKER_MOBILITY)
    if (MARKER_MOBILITY.on && this.tw.at !== 'seated') paceSpeed *= this.weapon.stats.moveMult ?? 1;
    // v0.3.99 WINDED (GDM main.ts: the player's `stanceNoAim` while `pace.holdLeft > 0`; the others' `noAim` while
    //   `windedWeight > 0`): no aiming and no firing, any mode; what she picks and the way she faces go on
    const winded = this.pace.holdLeft > 0;

    // ---- 1b) v0.3.23 lerp: ease toward the wanted movement. Speeding up uses
    // accelTime, slowing down / stopping uses stopTime (seconds to ~95%;
    // 0 = instant). Exponential easing, so it's frame-rate independent.
    // (v0.3.98: Auto only, for its way -- its speed is GDM's pace; moved by hand, the pace does both)
    if (!byHand) {
      const v = this.vel;
      if (c.x !== mv.x || c.y !== mv.y) { v.x = 0; v.y = 0; }   // dev tools moved us: start from standing
      const speeding = ml > Math.hypot(v.x, v.y) - 1e-6;
      const time = speeding ? TUNING.accelTime : TUNING.stopTime;
      const k = time > 0 ? 1 - Math.exp(-3 * dt / time) : 1;
      v.x += (mx - v.x) * k; v.y += (my - v.y) * k;
      if (ml < 0.05 && Math.hypot(v.x, v.y) < 0.05) { v.x = 0; v.y = 0; }
      // (v0.3.81 driving: what is left of her speed goes along her heading only, never across it)
      if (driving && this.heading !== null) { const hx = Math.sin(this.heading), hy = -Math.cos(this.heading), a0 = v.x * hx + v.y * hy, a = this.backing ? a0 : Math.max(0, a0); v.x = hx * a; v.y = hy * a; }   // (v0.3.98: never backwards unless backing up)
      mx = v.x; my = v.y; ml = Math.hypot(mx, my);
    }

    // ---- 2) walk
    if (this.dashQueued) {
      this.dashQueued = false;
      const f = c.facing || 0;
      tryDash(mv, m.collisionMode, ml > 0.05 ? mx : Math.sin(f), ml > 0.05 ? my : -Math.cos(f));
    }
    mv.x = c.x; mv.y = c.y; // dev tools may move the commander directly
    const fromX = c.x, fromY = c.y;   // (v0.3.99 where this step starts: the way she goes, below)
    // (v0.3.75: on the way to a table with an empty gun, the dev Strict mode's enemy paint only slows her: never stuck)
    const strict = m.collisionMode === 'strict' || m.collisionMode === 'dash';
    const mode = strict && this.weapon.needsTable && this.weapon.ammo <= 0 ? 'soft' : m.collisionMode;
    const res = stepMover(mv, mode, m.grid, m.locked, mx, my, paceSpeed, dt);
    this.moving = res.moved;
    if (res.moved) {
      const sx = c.x, sy = c.y;
      c.x = mv.x; c.y = mv.y;
      m.keepInArena(c);
      // v0.3.81 driving: a wall, paint, gear or the room's edge that slides her sideways (off her heading) stops her
      // instead, and she turns toward the way it leads (a car nosing along a wall), then drives on along it
      if (driving && this.heading !== null && Math.hypot(c.x - sx, c.y - sy) > 1e-6) {
        const off = wrapA(Math.atan2(c.x - sx, -(c.y - sy)) - this.heading);
        const e = Math.abs(off) <= Math.PI / 2 ? off : wrapA(off - Math.PI);
        if (Math.abs(e) > DRIVE.slideTurnDeg * Math.PI / 180) {
          // (her body turns toward the way she was pushed, as a car's nose follows a wall)
          const turn = Math.max(0, this.turnBudget - this.turned);   // (what is left of this step's turn)
          this.heading = wrapA(this.heading + Math.max(-turn, Math.min(turn, e)));
          if (Math.abs(e) > DRIVE.slideMostDeg * Math.PI / 180) { c.x = sx; c.y = sy; m.keepInArena(c); this.vel.x = 0; this.vel.y = 0; this.moving = false; this.alongWall = DRIVE.alongWallSec; }
        }
      }
      if (driving && this.backing && this.moving) this.reversed += Math.hypot(c.x - sx, c.y - sy);   // (v0.3.84 how far backed up)
      // (v0.3.99: the count starts again only once she has really walked forward -- not the moment she turns to, which
      //  let her stop, turn a step and back up another two steps)
      if (driving && !this.backing && this.moving) this.reversed = 0;
      mv.x = c.x; mv.y = c.y;
      m.spatial.update(c);
    }

    // v0.3.99 SEMI-AUTO, GDM's AUTO-AIM (aimTargets.ts; GDM main.ts 2b and bodyTurn.ts): the way she goes (GDM
    //   playerMotion.ts `heading`: the way she really went if she got a fifth of the step asked, else the stick's way;
    //   null standing), the target most in front of the camera (first person, shoulder) or of her gun, and whether it
    //   is within her reach of the way she goes; not aimed: no target, no shots, her arms down (humanUnits.ts)
    if (byHand && paceSpeed > 0.01 * U && ml > 1e-6) {
      const asked = paceSpeed * dt, went = Math.hypot(c.x - fromX, c.y - fromY);
      this.moveHeading = went > asked * 0.2 ? Math.atan2(c.x - fromX, -(c.y - fromY)) : Math.atan2(mx, -my);
    }
    // (v0.3.99 GDM main.ts 2b, then bodyTurn.ts: the pick by the camera's way (first person, shoulder) or her SHOULDERS'
    //  (the sim's own BodyTurn, `turn`), her BodyTurn stepped with it as the look, and its `aimed` her aimed: one flag for
    //  her aim, her shots and her arms. Paint under her feet (`grace`) is answered at once, aimed or not: TOTL's rule)
    let semiLook: Pt | null = null;
    if (semi && this.tw.want !== 'tower') {
      m.shotFrom = this;
      const grace = this.ai.pickFront(m, this, this.pickYaw ?? this.turn.shoulders);
      m.shotFrom = null;
      const p = this.ai.target;
      const look = p && Math.hypot(p.x - c.x, p.y - c.y) > 1e-6 ? Math.atan2(p.x - c.x, -(p.y - c.y)) : null;
      this.turn.step(dt, { view: this.firstView ? 'first' : 'third', look, move: this.moveHeading });
      this.frontAimed = !!p && (grace || this.turn.aimed);
      this.autoTarget = this.frontAimed && !winded ? p : null;
      // (where she turns to, as before: her pick while aimed or standing -- her head comes round to it -- else nothing)
      semiLook = p && (this.frontAimed || this.moveHeading === null) ? p : null;
    } else { if (semi) this.frontAimed = false; this.turn.reset(c.facing || 0); }

    // facing: manual aim → AI target → walking direction
    const t = this.autoTarget, faceAt = semi ? semiLook : t;
    if (!ai && this.aim) c.facing = Math.atan2(this.aim.x, -this.aim.y);
    else if (driving) c.facing = this.heading ?? c.facing;   // (v0.3.81: Auto faces the way its body is turned)
    else if (ai && faceAt && Math.hypot(faceAt.x - c.x, faceAt.y - c.y) > 1) c.facing = Math.atan2(faceAt.x - c.x, -(faceAt.y - c.y));
    else if (this.moving) {
      // v0.3.64: the AI with nothing to aim at keeps facing where it was, until it walks more than 90° away from it
      //   (it snapped to its walking direction whenever a target dropped, then back: her facing jumped)
      const walk = Math.atan2(mx, -my);
      if (!ai || Math.abs(wrapA(walk - (c.facing || 0))) > Math.PI / 2) c.facing = walk;
    }
    // v0.3.99 SIDE-STEPPING (GDM main.ts: the four moves, sideways when the stick is more across than ahead or back of the
    //   way she faces): moved by hand, the way she goes nearer her side than her front or back
    if (byHand && this.moveHeading !== null) {
      const off = Math.abs(wrapA(this.moveHeading - (c.facing || 0)));
      this.sideStepping = off > Math.PI / 4 && off < Math.PI * 3 / 4;
    }

    // v0.3.53: the gun comes round to the facing
    this.gunFacing = this.gun.step(dt, c.facing || 0);
    const ready = (x: number, y: number) => !AIM_BEFORE_FIRE.on || Math.abs(wrapA(Math.atan2(x, -y) - this.gunFacing)) <= AIM_READY;

    // ---- 3) weapon timers: fire interval + magazine reload (auto-reload when empty)
    const w = this.weapon;
    w.tick(dt, m.instantReload);

    // ---- 4) AI pulls the trigger when ready — and only when the target is in
    // the gun's effective range (v0.3.25: no wasted shots that fall short)
    const inReach = !!t && Math.hypot(t.x - c.x, t.y - c.y) <= (w.stats.range + 0.5) * CONFIG.grid.tile;
    const facingTarget = !driving || !t || Math.abs(wrapA(Math.atan2(t.x - c.x, -(t.y - c.y)) - (this.heading ?? 0))) <= DRIVE.fireWithinDeg * Math.PI / 180;
    const aimed = ai && !winded && t && inReach && facingTarget && w.canFire() && !this.fireQueued && ready(t.x - c.x, t.y - c.y);
    // v0.3.85 and the gun in her hands is pointing at it: a ray down its barrel hits the target (her head looking at it
    // is not enough); waiting longer than BARREL.waitMost (the drawn gun can't get there), she fires as before
    const onTarget = !aimed || this.barrelOn(m, t!);
    if (aimed && !onTarget) this.barrelWait += dt; else if (!aimed) this.barrelWait = 0;
    // v0.3.91 and nobody (nor a pillar) between her gun and its target: held back, it soon picks another target, and
    //   still blocked it steps aside (no shooting through a teammate's back)
    const o = this.muzzle(m), blocked = aimed && onTarget && m.bodyBlock(o.x, o.y, t!.x, t!.y, m.commanders.indexOf(this)) !== null;
    if (blocked) {
      this.blockedFor += dt; Commander.blockedHeld++;
      if (this.blockedFor > SHOT_BLOCK.retargetAfter) this.ai.retarget();
      if (this.blockedFor > SHOT_BLOCK.stepAsideAfter && !this.unstick) this.startSidestep(m, Math.atan2(t!.x - c.x, -(t!.y - c.y)));
    } else if (!aimed || onTarget) this.blockedFor = 0;
    if (aimed && !blocked && (onTarget || this.barrelWait > BARREL.waitMost)) {
      if (!onTarget) BARREL.gaveUp++;
      this.barrelWait = 0;
      const dx = t.x - c.x, dy = t.y - c.y;
      this.fire(Math.hypot(dx, dy) > 1 ? dx : undefined, Math.hypot(dx, dy) > 1 ? dy : undefined);
      this.ai.recordShot();   // v0.3.43: counts toward the player's shot share
    }

    if (winded) { this.fireQueued = null; this.aimWait = 0; }   // (v0.3.99 winded: not a shot, a tap neither)
    if (this.fireQueued && w.canFire()) {
      const d = this.fireQueued;
      c.facing = Math.atan2(d.x, -d.y);
      if (ready(d.x, d.y)) {
        const o = this.muzzle(m);   // (v0.3.91: from her gun's muzzle when it is drawn)
        m.spawnShot(c.team, o.x, o.y, d.x, d.y, w.stats, 0, 0, m.commanders.indexOf(this));
        w.consume(m.nearBase(c.team, c.x, c.y, cc.baseReloadRangeTiles), m.instantReload, m.rand);
        this.fireQueued = null; this.aimWait = 0;
      } else if ((this.aimWait += dt) > AIM_WAIT) { this.fireQueued = null; this.aimWait = 0; }   // (held while the gun turns)
      return;
    }
    this.fireQueued = null; this.aimWait = 0;
  }
}

/**
 * v0.3.81 AUTO'S CAR STEERING: more than `turnOnSpotDeg` to turn, she stands and turns (its turn speed: `turnRate`);
 * the way she wants more than `reverseFromDeg` behind her, she backs up (at `reverseSpeed` of her speed); with a target
 * she turns to it standing, walks on only within `engageWalkDeg` of the line to it, fires within `fireWithinDeg`. Pushed
 * off her heading by a wall, gear or the room's edge, her body turns toward the way she is pushed (past `slideTurnDeg`);
 * pushed more than `slideMostDeg` across it, she stops and turns instead, then drives on along it for `alongWallSec`.
 * She backs up at most `reverseMostTiles` in one go (about two steps: 1.4 m), then turns and walks forward.
 * `on` false: the old free movement (the older sim tests, tests/setup.ts).
 */
/**
 * v0.3.99 A CHARACTER'S OWN BODY FOR HER VITALS (GDM main.ts): a woman as Blaze is made, `{ age: 28 }` (her weeks set from
 * her look as she plays: humanUnits.ts); a man as John is, JOHN_BODY `{ age: 32, weeks: 0, male: true }` with his own
 * lungs and heart (`lungsOfSave` of the builder's male body: TOTL keeps no saved lungs, so his sex's defaults).
 * No character (tests, robots): a woman's.
 */
export function vitalsBodyOf(characterId: string): HeroineBody {
  const male = PROFILE_DEFAULTS[characterId as CharacterId]?.base === 'male';
  return male ? { age: 32, weeks: 0, male: true, ...lungsOfSave({ model: 'male-base' }) } : { age: 28, weeks: 0 };
}

/** v0.3.99 GDM main.ts SIDE_EFFORT: a metre sideways costs this many times a metre forward (her vitals' speed) */
export const SIDE_EFFORT = 1.25;
/** v0.3.98 Auto's top pace by how far it has to go, tiles: from `jog` a jog, `run` a run, `sprint` a sprint (else a walk). GAME TUNING. */
export const AUTO_PACE = { jog: 4, run: 10, sprint: 20 };
/** v0.3.130 GAME TUNING: seconds of not getting closer to its table before Auto walks the last stretch straight */
export const TABLE_STALL_S = 3;
/**
 * v0.3.132 GAME TUNING (Joshua, Trello 03.12): a marker's weight on her movement -- her own speed times its moveMult
 * (config.ts: Rifle 0.95, Mini Gun 0.85, Launcher 0.9) while she carries it; off, every marker moves as the Rapid Gun.
 * No stamina, strength or body-weight model on top (a later idea).
 */
export const MARKER_MOBILITY = { on: false };   // (v0.3.132 off: Joshua kept his original base stats, which have no movement column)
export const DRIVE = { on: true, turnOnSpotDeg: 45, /** v0.3.130 stuck short of its table: it turns on the spot whenever more than this off (no wide arcs) */ preciseTurnDeg: 8, reverseFromDeg: 135, reverseSpeed: 0.6, engageWalkDeg: 30, fireWithinDeg: 10, slideTurnDeg: 3, slideMostDeg: 30, alongWallSec: 0.5, reverseMostTiles: 3.5 };

/**
 * v0.3.82 (Joshua: "faster forward or backwards speeds the wider the arch... idle or really slow speeds, really fast
 * turning"): Auto's turn speed (radians a second) by its speed now (0 standing .. 1 full): TUNING's turnStand at 0,
 * turnWalk at half, turnFull at full, straight lines between (Developer menu → Tuning).
 */
export function turnRate(speed: number): number {
  const s = Math.max(0, Math.min(1, speed));
  const deg = s <= 0.5 ? TUNING.turnStand + (TUNING.turnWalk - TUNING.turnStand) * (s / 0.5) : TUNING.turnWalk + (TUNING.turnFull - TUNING.turnWalk) * ((s - 0.5) / 0.5);
  return deg * Math.PI / 180;
}

/**
 * v0.3.85 Auto fires only when a ray down her drawn barrel hits its target: the barrel's report counts for `freshFor` s;
 * a little slack round the target (`padTiles`); if the drawn gun can't get onto it within `waitMost` s she fires as
 * before (`gaveUp` counts those, Developer readout / tests).
 */
/** v0.3.91 GAME TUNING: a shot blocked by a person or pillar (s): pick another target after, step aside after */
export const SHOT_BLOCK = { retargetAfter: 0.35, stepAsideAfter: 1.2 };
/** v0.3.91 GAME TUNING: stuck = wanting to walk but moving less than minMoveTiles in `window` s; then a sidestep */
export const STUCK = { window: 1.0, minMoveTiles: 0.15, sidestepSec: 0.7 };
/** v0.3.91 GAME TUNING: waiting for a busy reload table, this far past its end (room units, ~0.4 m) */
export const TABLE_WAIT = { past: 14 };
export const BARREL = { freshFor: 0.3, padTiles: 0.15, waitMost: 1.5, gaveUp: 0 };

/** v0.3.53: a shot leaves once the gun is within this of its direction (radians, 10°), and waits at most AIM_WAIT s. */
export const AIM_READY = 10 * Math.PI / 180;
const AIM_WAIT = 1.6;
/** The rule on (the game); the older sim tests switch it off (tests/setup.ts) and gunTurn.test.ts tests it. */
export const AIM_BEFORE_FIRE = { on: true };
const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
