/* =====================================================================
   TileGrid — who owns each of the 60 x 128 territory tiles.
   Typed arrays = one compact block of memory (1 byte per tile) instead
   of 7,680 objects. Index: i = row * cols + col.
   ===================================================================== */
import { TEAM, type TeamId } from './config';

export class TileGrid {
  readonly size: number;
  readonly owner: Uint8Array;
  readonly hp: Uint8Array;
  /** Running totals: [neutral, orange, lettuce]. Never recounted. */
  readonly counts: [number, number, number];
  /** Bumps on every change; renderers compare it to know when to redraw. */
  revision = 0;

  private dirtyMark: Uint8Array;
  private dirtyList: number[] = [];
  private allDirty = true;

  constructor(readonly cols: number, readonly rows: number) {
    this.size = cols * rows;
    this.owner = new Uint8Array(this.size);
    this.hp = new Uint8Array(this.size);
    this.counts = [this.size, 0, 0];
    this.dirtyMark = new Uint8Array(this.size);
  }

  index(col: number, row: number): number { return row * this.cols + col; }
  inBounds(col: number, row: number): boolean { return col >= 0 && row >= 0 && col < this.cols && row < this.rows; }
  ownerAt(col: number, row: number): number { return this.inBounds(col, row) ? this.owner[this.index(col, row)] : -1; }

  /** Change one tile; keeps counts and the dirty list up to date. */
  setTile(i: number, team: TeamId, hp: number): void {
    const old = this.owner[i] as TeamId;
    if (old !== team) {
      this.counts[old]--;
      this.counts[team]++;
      this.owner[i] = team;
    } else if (this.hp[i] === hp) {
      return;
    }
    this.hp[i] = hp;
    this.revision++;
    if (!this.allDirty && !this.dirtyMark[i]) {
      this.dirtyMark[i] = 1;
      this.dirtyList.push(i);
      if (this.dirtyList.length > this.size / 4) this.markAllDirty();
    }
  }

  setCell(col: number, row: number, team: TeamId, hp: number): void {
    if (this.inBounds(col, row)) this.setTile(this.index(col, row), team, hp);
  }

  /** Match start: left half Orange, right half Lettuce. */
  fillStartSplit(startHp: number): void {
    const half = this.cols / 2;
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        this.setTile(this.index(c, r), c < half ? TEAM.ORANGE : TEAM.LETTUCE, startHp);
    this.markAllDirty();
  }

  /** Share of the WHOLE grid per team, 0..1. */
  shares() {
    return {
      orange: this.counts[TEAM.ORANGE] / this.size,
      lettuce: this.counts[TEAM.LETTUCE] / this.size,
      neutral: this.counts[TEAM.NEUTRAL] / this.size
    };
  }

  /** Slow full recount, used by tests and the dev menu to prove the totals. */
  verifyCounts(): boolean {
    const c = [0, 0, 0];
    for (let i = 0; i < this.size; i++) c[this.owner[i]]++;
    return c[0] === this.counts[0] && c[1] === this.counts[1] && c[2] === this.counts[2];
  }

  markAllDirty(): void {
    this.allDirty = true;
    this.dirtyList.length = 0;
    this.dirtyMark.fill(0);
    this.revision++;
  }

  /** Renderer pulls changed tiles: cb(all, list). Returns true if anything changed. */
  consumeDirty(cb: (all: boolean, list: number[] | null) => void): boolean {
    if (this.allDirty) { this.allDirty = false; cb(true, null); return true; }
    if (!this.dirtyList.length) return false;
    const list = this.dirtyList;
    cb(false, list);
    for (const i of list) this.dirtyMark[i] = 0;
    this.dirtyList = [];
    return true;
  }
}
