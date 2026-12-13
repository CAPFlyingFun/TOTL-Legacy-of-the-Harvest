// ============================================================================
// homeCover.ts -- UNDER THE DUVET (home life, step 3; Joshua, 2026-11-26: "Let's prioritize making John and Mary feel
// alive"; v0.2.179 left them lying on top of the duvet). A COVER over a sleeper: a soft sheet laid over the bed on their
// half (a double bed's, or all of a single), from its foot up to their shoulders, LIFTED OVER THEIR BODY AS IT LIES: its
// height at each place is the highest point of their skin under it there and a little more, smoothed as cloth falls,
// never under their skin. Its top edge is turned down (a band of its lining showing, lying on it and rolling only a few
// cm over the bed's edge), and its open side hangs down the bed's side.
//
//   LYING DOWN  as they sit on the bed's edge it is shown TURNED BACK to their thighs; once they lie, it is DRAWN UP to
//               their shoulders (EASED: COVER.drawSeconds).
//   ASLEEP      it follows them: their skin is sampled again now and then (more often while they turn over), and the
//               sheet rises AT ONCE where they rise under it (never through them) and settles slowly.
//   GETTING UP  it is thrown back first, then gone as they stand (the bed's own duvet is under it all along).
//
// THEIR SKIN, SAMPLED: points spread evenly over their drawn skin, posed as it is now (the body's `skinSample`, one in
// each 1.5 cm cube of them; every Nth point by number, `skinPoints`, when a body has no even sample: it left gaps of
// several cm along her shins and over her bump, and the duvet came through her there), into a fine grid over the bed in
// the bed's own frame (x across, z toward its foot), each cell its highest point. DRAPED (`drape`): each cell at least
// as high as any cell near it less COVER.drape times the way between, so the duvet falls off their body at a slope as
// cloth does, not down the steep side of her back to the bed (the turned-down band stood up beside her shoulder like a
// wall). Each sheet point then stands over the highest of the draped cells round it (so no point of their skin is above
// the sheet between its points), plus COVER.clear.
// ============================================================================
import * as THREE from 'three';
import type { SmartObject } from '../../mind/types';
import { DUVET_TOP } from './homeBlocks';

/** GAME TUNING (metres, seconds). */
export const COVER = {
  /** the sheet stands this far over their skin, and over the bed's own duvet where nothing is under it */
  clear: 0.02, over: 0.012,
  /** a double bed's cover reaches this far past its middle into the other half (curled on her side at 200 %, her knee
   *  came through at 0.2) */
  overlap: 0.35,
  /** the grid their skin is sampled into, metres a cell; the sheet's own points, across and along (about 5 cm apart: a
   *  sheet point stands over the highest skin within `reach` cells of it, which must span the gap to the next point, or
   *  a shin or a forearm between two points came through) */
  cell: 0.03, across: 20, along: 44, reach: 2,
  /** their skin is sampled this far past the bed's foot too (feet that reach past it lift the hanging end) */
  pastFoot: 0.3,
  /** its open side hangs to this far under the duvet's top, down the bed's side (from however high the sheet is beside
   *  it: it hung only this far below the sheet, and over a big belly near the edge its hem floated 20 cm over the bed);
   *  its foot this far down the foot end */
  sideDrop: 0.24, footDrop: 0.16,
  /** how steeply it falls off their body: metres down for each metre out (2: about 63 degrees from level) */
  drape: 2,
  /** turned back, its top edge this far toward the foot from their hips; drawn up, this far toward the foot from their neck */
  backFromHips: 0.28, upFromNeck: 0.14,
  /** its turned-down band: this deep; at the open side it rolls only this far down over the edge, hugging the sheet's
   *  side (Joshua, 2026-12-12: hung half way down the side with the sheet, over a big belly near the edge it stood as a
   *  white board 30 cm tall beside her shoulder) */
  band: 0.22, bandRoll: 0.04,
  /** drawn up or turned back over this long */
  drawSeconds: 1.6, throwSeconds: 0.7,
  /** their skin sampled again every so often: lying still, and while they turn over or lie down */
  sampleStill: 2.0, sampleMoving: 0.1,
  /** a sheet point falls back toward the bed this fast where they no longer lift it (m/s); it rises at once */
  settle: 0.25,
} as const;

/** What the cover needs of the one under it. */
export interface CoverBody {
  /** every `every`th point of their drawn skin, posed as now, world metres (x, y, z), into `out`; how many */
  skinPoints?(out: Float32Array, every: number): number;
  /** their drawn skin at points spread evenly over them, world (x, y, z), into `out`; with `out` null, how many */
  skinSample?(out: Float32Array | null): number;
  /** their neck's place now, world */
  neck(out: THREE.Vector3): THREE.Vector3;
  /**
   * Their shoes (not points of their skin: pieces of their outfit): each a round lump, world [x, y, z, radius] of its
   * top, so the sheet lies over them too (their toes came through the foot of it).
   */
  shoes?(): readonly (readonly [number, number, number, number])[];
}

const smooth = (t: number): number => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** The band's rows from its top edge toward the foot (8: about 3 cm apart, as close as the sheet's own rows, so the
 *  sheet never bulges up through the band between two of them). */
const BAND_ROWS = 8;

export class Cover {
  readonly group = new THREE.Group();
  private readonly sheet: THREE.Mesh;
  private readonly band: THREE.Mesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly lining: THREE.MeshStandardMaterial;
  /** the bed's frame: its middle and turn; the covered part across it (x0..x1, its open side at `open`) and along it */
  private readonly c: number;
  private readonly s: number;
  private readonly x0: number;
  private readonly x1: number;
  private readonly open: number;
  private readonly zHead: number;
  private readonly lift: number;
  private readonly zFoot: number;
  /** the sampled skin's highest point in each cell (bed frame), -Infinity where none */
  private readonly field: Float32Array;
  /** the same, DRAPED: no cell lower than a cell near it less COVER.drape times the way between (`drape`) */
  private readonly draped: Float32Array;
  private readonly nx: number;
  private readonly nz: number;
  /** each sheet point's height now (eased) */
  private readonly heights: Float32Array;
  /** each sheet point as laid this frame, across the bed (its frame) and its height: the band lies on them */
  private readonly sheetX: Float32Array;
  private readonly sheetY: Float32Array;
  private points = new Float32Array(3 * 12000);
  private sampleIn = 0;
  /** 0 turned back .. 1 drawn up to their shoulders */
  drawn = 0;
  private drawnUp = false;
  /** where their hips and neck are along the bed (its frame), for the edge */
  private hipsZ = 0;
  private neckZ = 0;
  /** (for the tests: the last measure, how far their skin stood under the sheet at its nearest, metres) */
  lastGap = NaN;
  private readonly v = new THREE.Vector3();

  /**
   * @param bed   the bed (homeLayout.ts): its middle, facing (its foot end the way it faces) and size
   * @param side  which half they lie on (+1 its +x half, -1 its -x half), or 0 for all of a single bed
   * @param colour its duvet's own colour (homeScene.ts)
   */
  constructor(private readonly bed: SmartObject, side: -1 | 0 | 1, colour: number) {
    this.c = Math.cos(bed.facing); this.s = Math.sin(bed.facing);
    // (its half of a double bed and COVER.overlap past the middle into the other: a sleeper curled on their side reaches
    //  over the middle; the two covers lie a few millimetres apart there, `lift`)
    const half = bed.size.w / 2 - 0.01;
    this.x0 = side === 0 ? -half : side > 0 ? -COVER.overlap : -half;
    this.x1 = side === 0 ? half : side > 0 ? half : COVER.overlap;
    this.lift = side < 0 ? 0.006 : 0;
    // (its open side, the one that hangs down: away from the middle of a double bed; both sides on a single)
    this.open = side === 0 ? 0 : side;
    this.zHead = -bed.size.d / 2 + 0.02; this.zFoot = bed.size.d / 2 - 0.02;
    this.nx = Math.ceil((this.x1 - this.x0) / COVER.cell) + 1;
    this.nz = Math.ceil((this.zFoot + COVER.pastFoot - this.zHead) / COVER.cell) + 1;
    this.field = new Float32Array(this.nx * this.nz);
    this.draped = new Float32Array(this.nx * this.nz);
    const cols = COVER.across + (side === 0 ? 4 : 2), rows = COVER.along;
    this.heights = new Float32Array(cols * rows).fill(DUVET_TOP + COVER.over);
    this.sheetX = new Float32Array(cols * rows);
    this.sheetY = new Float32Array(cols * rows);
    this.material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, side: THREE.DoubleSide });
    this.lining = new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.9, side: THREE.DoubleSide });
    this.sheet = new THREE.Mesh(grid(cols, rows), this.material);
    this.band = new THREE.Mesh(grid(cols, BAND_ROWS), this.lining);
    for (const m of [this.sheet, this.band]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    this.group.name = `cover ${bed.id}`;
    this.group.visible = false;
  }

  /**
   * One frame: `lying` how far they are lying (0 sitting on the edge .. 1 lying), whether they are getting up, turning
   * over; `body` their skin and neck; `hips` where their hips lie (world).
   */
  update(dt: number, show: boolean, lying: number, gettingUp: boolean, moving: boolean, body: CoverBody, hips: { x: number; z: number }): void {
    this.group.visible = show;
    if (!show) { this.drawn = 0; this.sampleIn = 0; this.drawnUp = false; return; }
    // (drawn up once they lie, and kept so, turning over too, until they get up; thrown back as they get up)
    if (lying >= 1) this.drawnUp = true;
    if (gettingUp) this.drawnUp = false;
    const want = gettingUp ? 0 : this.drawnUp ? 1 : 0;
    this.drawn = want > this.drawn ? Math.min(1, this.drawn + dt / COVER.drawSeconds) : Math.max(0, this.drawn - dt / COVER.throwSeconds);
    // (their skin again, now and then)
    this.sampleIn -= dt;
    if (this.sampleIn <= 0) {
      this.sampleIn = moving || lying < 1 || gettingUp ? COVER.sampleMoving : COVER.sampleStill;
      this.sample(body);
    }
    this.hipsZ = this.local(hips.x, hips.z).z;
    body.neck(this.v);
    this.neckZ = this.local(this.v.x, this.v.z).z;
    this.lay(dt);
  }

  /** Into the bed's frame: x across it, z toward its foot (homeMindBody.ts `bedPlan` turns the same way). */
  private local(x: number, z: number): { x: number; z: number } {
    const dx = x - this.bed.at.x, dz = z - this.bed.at.z;
    return { x: dx * this.c - dz * this.s, z: dx * this.s + dz * this.c };
  }

  /** Back to the world from the bed's frame. */
  private world(lx: number, lz: number, out: THREE.Vector3, y: number): THREE.Vector3 {
    return out.set(this.bed.at.x + lx * this.c + lz * this.s, y, this.bed.at.z - lx * this.s + lz * this.c);
  }

  /** Their skin into the field: each cell its highest point; then draped. */
  private sample(body: CoverBody): void {
    this.field.fill(-Infinity);
    let count = 0;
    if (body.skinSample) {
      // (spread evenly over them: as many as there are, the buffer grown to fit once)
      const n = body.skinSample(null);
      if (this.points.length < n * 3) this.points = new Float32Array(n * 3);
      count = body.skinSample(this.points);
    } else if (body.skinPoints) {
      const n = body.skinPoints(this.points, 0);
      const every = Math.max(1, Math.ceil(n / (this.points.length / 3)));
      count = every > 1 ? body.skinPoints(this.points, every) : n;
    }
    const p = this.points;
    for (let i = 0; i < count; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      const l = this.local(x, z);
      const ix = Math.round((l.x - this.x0) / COVER.cell), iz = Math.round((l.z - this.zHead) / COVER.cell);
      if (ix < 0 || ix >= this.nx || iz < 0 || iz >= this.nz) continue;
      const k = iz * this.nx + ix;
      if (y > this.field[k]) this.field[k] = y;
    }
    // (their shoes: each a lump, every cell within its radius at least its top)
    for (const [x, y, z, r] of body.shoes?.() ?? []) {
      const l = this.local(x, z);
      const reach = Math.ceil(r / COVER.cell);
      const cx = Math.round((l.x - this.x0) / COVER.cell), cz = Math.round((l.z - this.zHead) / COVER.cell);
      for (let j = cz - reach; j <= cz + reach; j++) for (let i = cx - reach; i <= cx + reach; i++) {
        if (i < 0 || i >= this.nx || j < 0 || j >= this.nz) continue;
        if ((i - cx) ** 2 + (j - cz) ** 2 > reach * reach) continue;
        const k = j * this.nx + i;
        if (y > this.field[k]) this.field[k] = y;
      }
    }
    this.drape();
  }

  /**
   * THE FIELD DRAPED: each cell at least as high as any cell near it less COVER.drape times the way between them, so
   * the duvet falls off their body at a slope as cloth does (a cone round every high point). Two sweeps over the grid,
   * forward and back, each cell taking the best of the neighbours already swept (a chamfer: the way between cells
   * counted a cell or the diagonal of one at a time).
   */
  private drape(): void {
    const d = this.draped, nx = this.nx, nz = this.nz;
    d.set(this.field);
    const step = COVER.drape * COVER.cell, diag = step * Math.SQRT2;
    const take = (k: number, from: number, by: number): void => { const v = d[from] - by; if (v > d[k]) d[k] = v; };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i > 0) take(k, k - 1, step);
      if (j > 0) {
        take(k, k - nx, step);
        if (i > 0) take(k, k - nx - 1, diag);
        if (i < nx - 1) take(k, k - nx + 1, diag);
      }
    }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      if (i < nx - 1) take(k, k + 1, step);
      if (j < nz - 1) {
        take(k, k + nx, step);
        if (i < nx - 1) take(k, k + nx + 1, diag);
        if (i > 0) take(k, k + nx - 1, diag);
      }
    }
  }

  /** The highest of their skin, draped, within `r` cells of a place on the bed (bed frame), -Infinity where none. */
  private under(lx: number, lz: number, r = 2): number {
    const ix = Math.round((lx - this.x0) / COVER.cell), iz = Math.round((lz - this.zHead) / COVER.cell);
    let most = -Infinity;
    for (let j = Math.max(0, iz - r); j <= Math.min(this.nz - 1, iz + r); j++) {
      for (let i = Math.max(0, ix - r); i <= Math.min(this.nx - 1, ix + r); i++) most = Math.max(most, this.draped[j * this.nx + i]);
    }
    return most;
  }

  /** The sheet and its turned-down band laid where they are now. */
  private lay(dt: number): void {
    const cols = COVER.across + (this.open === 0 ? 4 : 2), rows = COVER.along;
    const base = DUVET_TOP + COVER.over + this.lift;
    // (its top edge: from turned back, short of their hips, to drawn up under their neck)
    const top = THREE.MathUtils.lerp(this.hipsZ + COVER.backFromHips, this.neckZ + COVER.upFromNeck, smooth(this.drawn));
    const zTop = Math.max(this.zHead + 0.05, Math.min(this.zFoot - COVER.band, top));
    // (the target heights: over their skin, then smoothed as cloth lies, never under their skin)
    const target = new Float32Array(cols * rows);
    const xs = (i: number): { x: number; drop: number } => {
      // (the columns: the hanging side(s) first and last, then across the top)
      const inner = COVER.across;
      // (the hanging points just OUTSIDE the bed's edge: on its edge they pulled the sheet down over a sleeper lying there)
      if (this.open === 0) {
        if (i === 0) return { x: this.x0 - 0.045, drop: 1 };
        if (i === 1) return { x: this.x0 - 0.03, drop: 0.45 };
        if (i === cols - 2) return { x: this.x1 + 0.03, drop: 0.45 };
        if (i === cols - 1) return { x: this.x1 + 0.045, drop: 1 };
        return { x: this.x0 + ((this.x1 - this.x0) * (i - 2)) / (inner - 1), drop: 0 };
      }
      const k = this.open > 0 ? i : cols - 1 - i;   // (k counts from the middle of the bed out to the open side)
      const inside = this.open > 0 ? this.x0 : this.x1, outside = this.open > 0 ? this.x1 : this.x0, sgn = this.open > 0 ? 1 : -1;
      if (k === cols - 2) return { x: outside + sgn * 0.03, drop: 0.45 };
      if (k === cols - 1) return { x: outside + sgn * 0.045, drop: 1 };
      return { x: inside + ((outside - inside) * k) / (inner - 1), drop: 0 };
    };
    for (let j = 0; j < rows; j++) {
      const z = zTop + ((this.zFoot - zTop) * j) / (rows - 1);
      for (let i = 0; i < cols; i++) {
        const { x, drop } = xs(i);
        const skin = drop > 0 ? -Infinity : this.under(x, z);
        target[j * cols + i] = drop > 0 ? -1 - drop : Math.max(base, skin + COVER.clear);
      }
    }
    // (smoothed three times over its neighbours, as cloth spans a hollow; then never under their skin)
    for (let pass = 0; pass < 3; pass++) {
      const was = target.slice();
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        if (was[k] < 0) continue;
        let sum = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const jj = j + dj, ii = i + di;
          if (jj < 0 || jj >= rows || ii < 0 || ii >= cols || was[jj * cols + ii] < 0) continue;
          sum += was[jj * cols + ii]; n++;
        }
        target[k] = sum / n;
      }
    }
    for (let j = 0; j < rows; j++) {
      const z = zTop + ((this.zFoot - zTop) * j) / (rows - 1);
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i, { x, drop } = xs(i);
        if (drop > 0) continue;
        target[k] = Math.max(target[k], this.under(x, z, COVER.reach) + COVER.clear, base);
      }
    }
    // (eased: up at once, down slowly)
    for (let k = 0; k < target.length; k++) {
      if (target[k] < 0) { this.heights[k] = target[k]; continue; }
      const h = this.heights[k] < 0 ? base : this.heights[k];
      this.heights[k] = target[k] >= h ? target[k] : Math.max(target[k], h - COVER.settle * dt);
    }
    // ITS FOOT OVER THEIR FEET (Joshua, 2026-12-12: her sneakers showed at the foot of it, lying on her back with her
    // toes up 8-10 cm from the end): where their feet (or shoes) stand near the end of the bed, its foot falls PAST the
    // end, from over them at its drape slope down to where it hangs, instead of straight down in front of their soles
    let footPush = 0;
    for (let i = 0; i < cols; i++) {
      const { x, drop } = xs(i);
      if (drop > 0) continue;
      const nearEnd = Math.max(this.under(x, this.zFoot, 3), this.under(x, this.zFoot + COVER.pastFoot / 2, Math.ceil(COVER.pastFoot / 2 / COVER.cell)));
      const hang = base - COVER.footDrop;
      if (nearEnd + COVER.clear > base) footPush = Math.max(footPush, (nearEnd + COVER.clear - hang) / COVER.drape);
    }
    // THE SHEET'S POINTS: across the bed at their heights; the hanging side down the bed's side; its foot down the end.
    // Each point's place across the bed (`sx`) and height (`sy`) is kept for the band, which lies on them.
    const pos = this.sheet.geometry.getAttribute('position') as THREE.BufferAttribute;
    const sx = this.sheetX, sy = this.sheetY;
    for (let j = 0; j < rows; j++) {
      const z = zTop + ((this.zFoot - zTop) * j) / (rows - 1);
      const foot = j === rows - 1;
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i, { x, drop } = xs(i);
        // (a hanging point: the side falls from the sheet at the bed's edge beside it down the bed's side, to
        //  COVER.sideDrop under the duvet's top however high the sheet at the edge is)
        const edgeH = this.heights[j * cols + edgeCol(i, cols)];
        const top = Math.max(base, edgeH > 0 ? edgeH : base);
        let y = drop > 0 ? top - drop * (top - (base - COVER.sideDrop)) : this.heights[k];
        let zz = z;
        // (its foot hangs down the end: past it, as far as `footPush`, where their feet stand near or past the end)
        if (foot) { zz = this.zFoot + 0.02 + footPush; y = Math.min(y, base) - COVER.footDrop; }
        sx[k] = x; sy[k] = y;
        this.world(x, zz, this.v, y);
        pos.setXYZ(k, this.v.x, this.v.y, this.v.z);
      }
    }
    pos.needsUpdate = true;
    this.sheet.geometry.computeVertexNormals();
    // THE TURNED-DOWN BAND: its lining, lying ON the sheet from its top edge toward the foot (its rows read the sheet's
    // height between the sheet's own rows, as its triangles lie), and at the open side ROLLING OVER THE EDGE only
    // COVER.bandRoll down the sheet's side, hugging it (it hung half way down with the sheet: a white board beside her
    // shoulder where she lies near the edge)
    const bpos = this.band.geometry.getAttribute('position') as THREE.BufferAttribute;
    const lastRow = rows - 2;   // (the foot row hangs down the end: the band never reaches it)
    for (let jb = 0; jb < BAND_ROWS; jb++) {
      const z = zTop + (COVER.band * jb) / (BAND_ROWS - 1);
      const fr = Math.min(lastRow, ((z - zTop) / (this.zFoot - zTop)) * (rows - 1));
      const r0 = Math.min(lastRow - 1, Math.floor(fr)), t = fr - r0;
      const at = (i: number): { x: number; y: number } => {
        const a = r0 * cols + i, b = (r0 + 1) * cols + i;
        return { x: sx[a] + (sx[b] - sx[a]) * t, y: sy[a] + (sy[b] - sy[a]) * t };
      };
      for (let i = 0; i < cols; i++) {
        const { drop } = xs(i);
        let x: number, y: number;
        if (drop <= 0) {
          ({ x, y } = at(i));
          y += 0.008;
        } else {
          // (down the sheet's side from the bed's edge: its edge point, then the hanging point near it, then the one
          //  furthest out; the band's two hanging points half and all of COVER.bandRoll down it, 6 mm outside it)
          const e = edgeCol(i, cols), out = i < e ? -1 : 1;
          const p0 = at(e), p1 = at(e + out), p2 = at(e + 2 * out);
          const depth = COVER.bandRoll * (drop < 1 ? 0.5 : 1);
          ({ x, y } = downSide(p0, p1, p2, depth));
          x += out * 0.006; y += 0.008 * (1 - depth / COVER.bandRoll);
        }
        this.world(x, z, this.v, y);
        bpos.setXYZ(jb * cols + i, this.v.x, this.v.y, this.v.z);
      }
    }
    bpos.needsUpdate = true;
    this.band.geometry.computeVertexNormals();
  }

  /**
   * FOR THE TESTS: their skin against the sheet, every one of its points under it (between its top edge and past the
   * bed's foot, across its covered part): how far the lowest stands under the sheet's surface there (metres; negative: a
   * point through it), and how many came through. The sheet's height between its points is read as its triangles lie
   * (the two triangles of each square).
   */
  measure(body: CoverBody): number {
    return this.measureAll(body).least;
  }

  measureAll(body: CoverBody): { least: number; through: number; under: number; at: { across: number; fromHead: number; y: number } | null } {
    if (!body.skinPoints || !this.group.visible) return { least: NaN, through: 0, under: 0, at: null };
    const all = new Float32Array(body.skinPoints(this.points, 0) * 3);
    const n = body.skinPoints(all, 1);
    const pos = this.sheet.geometry.getAttribute('position') as THREE.BufferAttribute;
    const cols = COVER.across + (this.open === 0 ? 4 : 2), rows = COVER.along;
    // (the sheet's points into the bed's frame)
    const lx = new Float32Array(cols * rows), lz = new Float32Array(cols * rows), h = new Float32Array(cols * rows);
    for (let k = 0; k < cols * rows; k++) { const l = this.local(pos.getX(k), pos.getZ(k)); lx[k] = l.x; lz[k] = l.z; h[k] = pos.getY(k); }
    // (its inner columns: the ones over the bed, in order across it)
    const inner: number[] = [];
    for (let i = 0; i < cols; i++) if (lx[i] >= Math.min(this.x0, this.x1) - 1e-3 && lx[i] <= Math.max(this.x0, this.x1) + 1e-3) inner.push(i);
    if (this.open < 0) inner.sort((a, b) => lx[a] - lx[b]);
    const xLo = lx[inner[0]], xHi = lx[inner[inner.length - 1]], zLo = lz[inner[0]], zHi = lz[(rows - 2) * cols + inner[0]];
    let least = Infinity, through = 0, under = 0;
    let at: { across: number; fromHead: number; y: number } | null = null;
    for (let p = 0; p < n; p++) {
      const l = this.local(all[p * 3], all[p * 3 + 2]);
      if (l.x < xLo || l.x > xHi || l.z < zLo || l.z > zHi) continue;
      // (which square of the sheet, and where in it: the sheet's height there on its triangle)
      const fx = ((l.x - xLo) / (xHi - xLo)) * (inner.length - 1), fz = ((l.z - zLo) / (zHi - zLo)) * (rows - 2);
      const i = Math.min(inner.length - 2, Math.floor(fx)), j = Math.min(rows - 3, Math.floor(fz));
      const u = fx - i, v = fz - j;
      const ka = j * cols + inner[i], kb = j * cols + inner[i + 1], kc = (j + 1) * cols + inner[i], kd = (j + 1) * cols + inner[i + 1];
      // (grid(): triangles a-c-b and b-c-d, a its corner at the square's start)
      const sheetY = u + v <= 1 ? h[ka] + (h[kb] - h[ka]) * u + (h[kc] - h[ka]) * v : h[kd] + (h[kc] - h[kd]) * (1 - u) + (h[kb] - h[kd]) * (1 - v);
      const gap = sheetY - all[p * 3 + 1];
      under++;
      if (gap < 0) through++;
      if (gap < least) { least = gap; at = { across: +l.x.toFixed(3), fromHead: +(l.z - this.zHead).toFixed(3), y: +all[p * 3 + 1].toFixed(3) }; }
    }
    this.lastGap = least;
    return { least, through, under, at };
  }

  dispose(): void {
    this.group.removeFromParent();
    this.sheet.geometry.dispose(); this.band.geometry.dispose();
    this.material.dispose(); this.lining.dispose();
  }
}

/**
 * The column at the bed's edge beside a hanging column: the sheet's columns are its hanging ones (two at each open
 * side: on the low side columns 0 and 1, on the high side the last two) and the ones over the bed between them, so the
 * edge is column 2 on the low side and the third from the end on the high side (an open side has both of its hanging
 * columns on one end only: the other end is the bed's middle).
 */
function edgeCol(i: number, cols: number): number {
  return i < cols / 2 ? 2 : cols - 3;
}

/**
 * The point `depth` metres down the sheet's side, from the bed's edge (p0) through its two hanging points (p1, p2; in the
 * bed's frame: x across it, y up), as the sheet's own triangles lie; at p2 if the side is shorter.
 */
function downSide(p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, depth: number): { x: number; y: number } {
  const want = p0.y - depth;
  const on = (a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } => {
    const f = a.y - b.y > 1e-6 ? (a.y - want) / (a.y - b.y) : 1;
    return { x: a.x + (b.x - a.x) * f, y: want };
  };
  if (p1.y <= want) return on(p0, p1);
  if (p2.y <= want) return on(p1, p2);
  return { x: p2.x, y: p2.y };
}

/** A grid of `cols` x `rows` points, two triangles a square (its points placed each frame). */
function grid(cols: number, rows: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3));
  const index: number[] = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  g.setIndex(index);
  return g;
}
