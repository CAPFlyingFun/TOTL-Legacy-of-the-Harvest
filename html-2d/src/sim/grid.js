/* =====================================================================
   TileGrid — who owns each of the 60 x 128 territory tiles.
   ---------------------------------------------------------------------
   Why typed arrays?  7,680 tiles stored as plain objects would create
   7,680 JavaScript objects for the phone to track. A Uint8Array is one
   compact block of memory: 1 byte per tile, very fast to read/write.

   owner[i]  = team id (0 neutral, 1 orange, 2 lettuce)
   hp[i]     = tile HP (used by the ATK piercing rules in Step 3)

   Tile index:  i = row * cols + col
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.TileGrid = class TileGrid {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.size = cols * rows;
    this.owner = new Uint8Array(this.size);
    this.hp = new Uint8Array(this.size);

    // Running totals per team, so the score bar never has to count all
    // 7,680 tiles again. counts[0] neutral, [1] orange, [2] lettuce.
    this.counts = [this.size, 0, 0];

    // Dirty tracking: the renderer only repaints tiles that changed.
    this._dirtyMark = new Uint8Array(this.size);
    this._dirtyList = [];
    this._allDirty = true;

    // Increases every time any tile changes (handy for "did anything change?").
    this.revision = 0;
  }

  index(col, row) { return row * this.cols + col; }
  inBounds(col, row) { return col >= 0 && row >= 0 && col < this.cols && row < this.rows; }
  ownerAt(col, row) { return this.inBounds(col, row) ? this.owner[this.index(col, row)] : -1; }

  /* Change one tile. Keeps team counts and dirty list up to date. */
  setTile(i, team, hp) {
    const old = this.owner[i];
    if (old !== team) {
      this.counts[old]--;
      this.counts[team]++;
      this.owner[i] = team;
    } else if (this.hp[i] === hp) {
      return; // nothing actually changed
    }
    this.hp[i] = hp;
    this.revision++;
    if (!this._allDirty && !this._dirtyMark[i]) {
      this._dirtyMark[i] = 1;
      this._dirtyList.push(i);
      // Huge batch? Cheaper to just repaint everything once.
      if (this._dirtyList.length > this.size / 4) this.markAllDirty();
    }
  }

  setCell(col, row, team, hp) {
    if (this.inBounds(col, row)) this.setTile(this.index(col, row), team, hp);
  }

  /* Starting layout: left half Orange, right half Lettuce. */
  fillStartSplit(startHp) {
    const half = this.cols / 2;
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        this.setTile(this.index(c, r), c < half ? TOVL.TEAM.ORANGE : TOVL.TEAM.LETTUCE, startHp);
    this.markAllDirty();
  }

  /* Share of the WHOLE grid each team owns, as 0..1 fractions. */
  shares() {
    return {
      orange: this.counts[TOVL.TEAM.ORANGE] / this.size,
      lettuce: this.counts[TOVL.TEAM.LETTUCE] / this.size,
      neutral: this.counts[TOVL.TEAM.NEUTRAL] / this.size
    };
  }

  /* Safety check used by the dev menu: recount every tile the slow way
     and confirm the running totals are correct. */
  verifyCounts() {
    const c = [0, 0, 0];
    for (let i = 0; i < this.size; i++) c[this.owner[i]]++;
    return c[0] === this.counts[0] && c[1] === this.counts[1] && c[2] === this.counts[2];
  }

  markAllDirty() {
    this._allDirty = true;
    this._dirtyList.length = 0;
    this._dirtyMark.fill(0);
    this.revision++;
  }

  /* Renderer calls this: gives it the changed tiles, then clears the list.
     callback(all: boolean, list: number[]) */
  consumeDirty(callback) {
    if (this._allDirty) {
      this._allDirty = false;
      callback(true, null);
      return true;
    }
    if (!this._dirtyList.length) return false;
    const list = this._dirtyList;
    callback(false, list);
    for (let k = 0; k < list.length; k++) this._dirtyMark[list[k]] = 0;
    this._dirtyList = [];
    return true;
  }
};
