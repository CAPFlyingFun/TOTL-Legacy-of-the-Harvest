/* =====================================================================
   Weapon — reusable magazine + firing logic (v0.3.13).
   One Weapon per shooter: every commander's handheld Rapid Gun now; the bot,
   turrets, cannons and minions later. Stats come from the MATCH'S locked
   copy of the equipment table (v0.3.29: definitions can't change during a
   competition; the dev menu edits that copy too so tuning stays live).

   Two separate timers:
     • fire interval — short wait between shots (shorter near your base)
     • magazine reload — longer wait to refill an empty magazine
   Rules:
     • each shot uses 1 round; reserve ammo is unlimited
     • empty magazine → reloads automatically (every control mode) — v0.3.75: not
       a character's gun (needsTable): that one is refilled at a reload table
     • you can reload early (Manual: R key / tap the ammo counter)
     • can't fire while reloading; moving and aiming still work
     • standing at your base does NOT refill the magazine
   ===================================================================== */
import { WEAPONS, type WeaponStats } from './config';

export class Weapon {
  /** Rounds left in the magazine. */
  ammo: number;
  /** Seconds until the next shot is allowed (fire interval). */
  cooldown = 0;
  /** The wait picked after the last shot (for the dev readout). */
  lastInterval = 0;
  /** Seconds of magazine reload left (0 = not reloading). */
  reloadLeft = 0;
  /**
   * v0.3.75: refilled only at a RELOAD TABLE (sim/reloadTables.ts — characters' guns): empty, it stays empty (no
   * automatic reload, no early reload by hand) until `refill()`. Turrets and cannons keep their own reload.
   */
  needsTable = false;

  constructor(readonly id: string, private readonly table: Record<string, WeaponStats> = WEAPONS) {
    this.ammo = this.stats.magazine;
  }

  /** Live stats (dev menu can change them mid-match). */
  get stats(): WeaponStats { return this.table[this.id]; }
  get magazine(): number { return this.stats.magazine; }
  get unlimited(): boolean { return this.stats.magazine <= 0; }
  get reloading(): boolean { return this.reloadLeft > 0; }
  /** 0..1 while reloading, 1 otherwise. */
  get reloadProgress(): number {
    const t = this.stats.reloadTime;
    return this.reloading && t > 0 ? 1 - this.reloadLeft / t : 1;
  }

  canFire(): boolean { return !this.reloading && this.cooldown <= 0 && (this.unlimited || this.ammo > 0); }

  /** Advance timers. instant = dev "instant reload" (no waits at all). */
  tick(dt: number, instant = false): void {
    if (instant) { this.cooldown = 0; if (this.reloading || this.ammo <= 0) this.finishReload(); return; }
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.reloading) {
      this.reloadLeft = Math.max(0, this.reloadLeft - dt);
      if (this.reloadLeft <= 0) this.finishReload();
    } else if (!this.unlimited && this.ammo <= 0 && !this.needsTable) this.startReload();
    if (!this.unlimited && this.ammo > this.magazine) this.ammo = this.magazine; // magazine shrunk in dev menu
  }

  /**
   * Use one round. Call only after canFire(). `rand` (0..1) picks this shot's
   * wait: the fire interval spread by fireJitter in 11 even steps
   * (0.5 s, jitter 0.5 → one of 0.25, 0.30 … 0.75 s; averages 0.5 s).
   */
  consume(nearBase: boolean, instant = false, rand: () => number = Math.random): void {
    const s = this.stats;
    if (!this.unlimited) this.ammo--;
    const base = nearBase ? Math.min(s.fireInterval, s.fireIntervalAtBase) : s.fireInterval;
    const steps = 10, k = Math.min(steps, Math.floor(rand() * (steps + 1)));   // 0..10
    const mult = s.fireJitter > 0 ? 1 - s.fireJitter + (2 * s.fireJitter * k) / steps : 1;
    this.cooldown = instant ? 0 : Math.round(base * mult * 1000) / 1000;
    this.lastInterval = this.cooldown;
    if (!this.unlimited && this.ammo <= 0) { if (instant) this.finishReload(); else if (!this.needsTable) this.startReload(); }
  }

  /** Begin a magazine reload (auto when empty, or early by hand). */
  startReload(): boolean {
    if (this.unlimited || this.reloading || this.ammo >= this.magazine || this.needsTable) return false;
    if (this.stats.reloadTime <= 0) { this.finishReload(); return true; }
    this.reloadLeft = this.stats.reloadTime;
    return true;
  }

  private finishReload(): void { this.reloadLeft = 0; this.ammo = this.magazine; }
  /** v0.3.75: filled at a reload table */
  refill(): void { this.finishReload(); }
}
