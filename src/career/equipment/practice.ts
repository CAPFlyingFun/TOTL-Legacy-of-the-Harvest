/* =====================================================================
   career/equipment/practice.ts — ONE MINI PAINT PRACTICE ATTEMPT, AS A SIMULATION (v0.3.130, Trello 03.12 §7).

   Headless and deterministic: the Homestead's training (homestead/career/trainingModule.ts) draws it and feeds it the
   player's shots and steps. Uses the arena's own rules:
     • the marker's own fixed fire interval and (upgraded) magazine; an empty magazine refills at the station's refill
       stand in the arena's reload-table routine time (reloadTables.ts ROUTINE_TOTAL) — never a reloadTime of its own
     • its paint power: effective ATK (with the career's Global Paint ATK) × its condition, given out in whole units with
       the fraction carried (the same accumulator as a League match: sim/match.ts wornAtk)
     • the COVERAGE PAD is a real TileGrid painted by the arena's own projectile code (sim/combat.ts advanceProjectile:
       ATK pierces tile by tile, splash hits the neighbours at full ATK), 6 × 6 neutral 1-HP tiles in the middle of a
       floor that lets shots through
     • PRECISION and TIMED RUN targets are discs (metres): a shot paints the first target on its line within the marker's
       range (a weaker, non-painting shot paints nothing)
   No wear, no League money: the result (training.ts Attempt) is the record and the one-time achievements.
   ===================================================================== */
import { CONFIG, TEAM, WEAPONS } from '../../sim/config';
import { TileGrid } from '../../sim/grid';
import { advanceProjectile, wearStep, type Projectile } from '../../sim/combat';
import { reloadSeconds } from '../../sim/reloadTables';
import { EQUIPMENT, type MarkerType } from './equipmentConfig';
import { TILE_M, coveragePar, precisionDistances, rangeM, type Attempt, type CourseId } from './training';

/** room units a metre (the arena's scale) */
const U = 36.5;

export interface PracticeMarker { type: MarkerType; magazine: number; level: number; conditionBp: number; paintAtkLevel: number }
/** v0.3.132 a target takes 1 HP of paint (`paintC`, hundredths): a 0.5 shot is half of it, a Scatter pellet a tenth */
export interface Target { x: number; z: number; r: number; painted: boolean; paintC?: number }

/** The Coverage Pad's floor: tiles round it let shots pass (the pad's tiles are the middle 6 × 6). */
const FLOOR = 40, PAD = EQUIPMENT.training.coverage.size, PAD0 = (FLOOR - PAD) / 2;

export class Practice {
  readonly course: CourseId;
  readonly m: PracticeMarker;
  /** seconds since the start */
  t = 0;
  started = false;
  finished = false;
  ammo: number;
  shots = 0;
  /** refilling at the stand: seconds left (0: not refilling) */
  refill = 0;
  private cooldown = 0;
  private carry = 5000;
  readonly targets: Target[] = [];
  /** the Coverage Pad (null for the other stations) */
  pad: TileGrid | null = null;
  private locked: Uint8Array | null = null;
  /** timed run / course: gates passed in order (the last one is the finish) */
  readonly gates: { x: number; z: number; r: number }[] = [];
  gatesPassed = 0;

  /**
   * `layout`: where things are, in metres local to the station (the shooter stands at 0,0 facing −z): the precision
   * targets come out along −z at the marker's distances; a run's gates and targets are given by the hall's layout.
   */
  constructor(course: CourseId, m: PracticeMarker, layout: { targets?: { x: number; z: number }[]; gates?: { x: number; z: number }[] } = {}) {
    this.course = course; this.m = m;
    this.ammo = m.magazine;
    if (course === 'precision') {
      const d = precisionDistances(m.type);
      d.forEach((dist, i) => this.targets.push({ x: (i % 2 ? 0.6 : -0.6) * Math.min(1, dist / 4), z: -dist, r: 0.3, painted: false }));
    } else if (course === 'coverage') {
      const g = new TileGrid(FLOOR, FLOOR), locked = new Uint8Array(g.size);
      for (let r = 0; r < FLOOR; r++) for (let c = 0; c < FLOOR; c++) {
        const i = g.index(c, r), onPad = c >= PAD0 && c < PAD0 + PAD && r >= PAD0 && r < PAD0 + PAD;
        if (onPad) g.setTile(i, TEAM.NEUTRAL, 1); else locked[i] = TEAM.ORANGE;   // (the floor: lets the shooter's shots through)
      }
      this.pad = g;
      this.locked = locked;
    } else {
      for (const p of layout.targets ?? []) this.targets.push({ x: p.x, z: p.z, r: 0.35, painted: false });
      for (const p of layout.gates ?? []) this.gates.push({ x: p.x, z: p.z, r: 1.2 });
    }
  }

  private get stats() { return WEAPONS[this.m.type]; }
  get shotLimit(): number { return this.course === 'precision' ? EQUIPMENT.training.precision.shots : Infinity; }
  get padLeft(): number {
    if (!this.pad) return 0;
    let n = 0;
    for (let r = PAD0; r < PAD0 + PAD; r++) for (let c = PAD0; c < PAD0 + PAD; c++) if (this.pad.owner[this.pad.index(c, r)] !== TEAM.ORANGE) n++;
    return n;
  }
  get hits(): number { return this.targets.filter((t) => t.painted).length; }
  get par(): number { return coveragePar(this.m.type, this.m.paintAtkLevel); }

  start(): void { this.started = true; this.t = 0; }

  step(dt: number): void {
    if (!this.started || this.finished) return;
    this.t += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.refill > 0 && (this.refill -= dt) <= 0) { this.refill = 0; this.ammo = this.m.magazine; }
  }

  /** At the refill stand: the table routine, then a full magazine. */
  startRefill(): void { if (this.refill <= 0 && this.ammo < this.m.magazine) this.refill = reloadSeconds(this.stats.reloadTime); }

  canFire(): boolean { return this.started && !this.finished && this.ammo > 0 && this.cooldown <= 0 && this.refill <= 0 && this.shots < this.shotLimit; }

  /** One shot's (or pellet's) paint, worn as in a match (Match.wornAtk: in steps of one paint unit, the rest carried). */
  private power(): number {
    const w = this.stats, atk = Math.max(0, Math.round((w.atk + this.m.paintAtkLevel - 1) * 100) / 100);
    if (this.m.conditionBp >= 10000) return atk;
    const A = Math.round(atk * 100), Q = wearStep(A);
    if (!this.carryStarted) { this.carryStarted = true; this.carry = Q * 5000; }
    this.carry += A * this.m.conditionBp;
    const steps = Math.floor(this.carry / (Q * 10000));
    this.carry -= steps * Q * 10000;
    return (steps * Q) / 100;
  }
  private carryStarted = false;

  /**
   * Fire from (x, z) toward (dx, dz) (metres, the station's own frame). Returns what it painted: a target index, the
   * pad tiles flipped, or nothing. Ends the attempt when its goal is met (or precision's 30 shots are used).
   * v0.3.132 a Scatter round is its 12 pellets fanned across its spread (each paints on its own: the first target it meets
   * is the round's), a Launcher round bursts its square on the pad.
   */
  fire(x: number, z: number, dx: number, dz: number): { target: number; flipped: number } | null {
    if (!this.canFire()) return null;
    const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    this.ammo--; this.shots++; this.cooldown = this.stats.fireInterval;
    const range = rangeM(this.m.type), w = this.stats;
    const n = Math.max(1, Math.floor(w.pellets ?? 1)), spread = n > 1 ? (w.spreadDeg ?? 0) * Math.PI / 180 : 0;
    let target = -1, flipped = 0;
    for (let k = 0; k < n; k++) {
      const a = n > 1 ? -spread / 2 + (spread * k) / (n - 1) : 0, ca = Math.cos(a), sa = Math.sin(a);
      const ux = dx * ca - dz * sa, uz = dx * sa + dz * ca, power = this.power();
      if (power <= 0) continue;
      if (this.pad && this.locked) {
        // (metres → the pad grid's room units: the pad's middle at the station's origin, x across, z = rows)
        const g = CONFIG.grid, mid = (FLOOR / 2) * g.tile;
        const p: Projectile = {
          team: TEAM.ORANGE, x: g.originX + mid + x * U, y: g.originY + mid + z * U, dx: ux, dy: uz, speed: 1, power, atk: power,
          splash: w.splash, damage: power, src: 0, traveled: 0, maxRange: range * U, lastCell: -1, alive: true,
          ...(w.area ? { area: w.area } : {}),
        } as Projectile;
        const hit = advanceProjectile(p, range * U, this.pad, this.locked, { atk: 1, tileHp: 1 });
        flipped += hit?.flipped ?? 0;
      } else {
        // the first unpainted target the line meets within range
        let best = Infinity, got = -1;
        this.targets.forEach((t, i) => {
          if (t.painted) return;
          const along = (t.x - x) * ux + (t.z - z) * uz;
          if (along < 0 || along > range) return;
          const off = Math.abs((t.x - x) * uz - (t.z - z) * ux);
          if (off <= t.r && along < best) { best = along; got = i; }
        });
        if (got >= 0) {
          const t = this.targets[got];
          t.paintC = (t.paintC ?? 0) + Math.round(power * 100);
          if (t.paintC >= 100) { t.painted = true; if (target < 0) target = got; }
        }
      }
    }
    this.checkDone();
    return { target, flipped };
  }

  /** Timed run / course: the runner is at (x, z) — gates are passed in order. */
  moveTo(x: number, z: number): void {
    if (!this.started || this.finished || this.gatesPassed >= this.gates.length) return;
    const g = this.gates[this.gatesPassed];
    if (Math.hypot(g.x - x, g.z - z) <= g.r) { this.gatesPassed++; this.checkDone(); }
  }

  private checkDone(): void {
    if (this.course === 'precision') this.finished = this.hits === this.targets.length || this.shots >= this.shotLimit;
    else if (this.course === 'coverage') this.finished = this.padLeft === 0;
    else this.finished = this.gates.length > 0 && this.gatesPassed >= this.gates.length;
  }

  /** Give up / time out: finished as it stands. */
  stop(): void { this.finished = true; }

  /** The attempt, for the records and achievements. */
  result(): Attempt {
    const base = { course: this.course, marker: this.m.type, seconds: +this.t.toFixed(2), level: this.m.level, condition: this.m.conditionBp, paintAtkLevel: this.m.paintAtkLevel };
    if (this.course === 'precision') return { ...base, hits: this.hits };
    if (this.course === 'coverage') return { ...base, ...(this.padLeft === 0 ? { shots: this.shots } : {}) };
    return { ...base, missed: this.targets.length - this.hits };
  }
}

/** For tests: the pad's size in metres. */
export const padMetres = (): number => PAD * TILE_M;
