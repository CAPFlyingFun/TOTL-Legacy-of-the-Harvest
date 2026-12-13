// THE HOMESTEAD SHOWER'S GLASS AND ITS DOOR (v0.2.202; Joshua, 2026-12-11: "I can't walk into the shower as something is
// still preventing me from walking in the middle of it"; then "maybe we could add a curved or flat door in the front so
// it's 3 solid sides with a door that can open and close?").
//
// WHY: the shower was ONE solid box, its whole footprint, as a bed or a wardrobe is (homeBlocks.ts `isSolid`): the glass
// was drawn open at its front, but the box was not. Only the one USING it (the SHOWER button, or their mind choosing a
// shower) was let into it, near its middle (homeBlocks.ts LET_IN); walked up to with the stick, it stopped them 30 cm
// short of its front (a body is kept BODY_RADIUS off anything solid).
//
// NOW: its glass is its walls, all round but its way in, and a curved glass DOOR closes the way in: a door of glass slats
// that slides ALONG the shower's own rounded outline, round its east corner onto its east side (it cannot slide straight
// sideways: the corners curve back, and a flat door would stand out past the shower). It opens by itself, as the house's
// doors do, for anyone stepping up to it from outside or walking out from inside (homesteadScene.ts `update`).
//
// Pure numbers, no three.js: the layout makes the glass's boxes from it (homesteadLayout.ts, the shower's `shapes`), the
// scene draws the glass and the door and moves the door (homesteadScene.ts). All in the shower's own frame: x across its
// front (east), z from its middle toward its front (south), metres.

/** The shower's glass and door, GAME TUNING (metres). */
export const SHOWER_GLASS = {
  /** the glass stands this far in from the footprint's edge (as it was drawn before) */
  inset: 0.03,
  /** its corners' radius, on the glass */
  round: 0.35,
  /** the door slides this far outside the glass (clear of it: the glass is 12 mm thick) */
  doorOut: 0.02,
  /**
   * THE WAY IN: the glass is open across the front out to this far either side of the middle (on its curved corners):
   * 0.80 m. A body is kept 0.30 m off the glass (homeBlocks.ts BODY_RADIUS), so it has 0.10 m to spare on each side
   * walking straight in (at 0.68 m, as the glass was drawn before, 0.04 m: hard to hit with a stick).
   */
  wayIn: 0.4,
  /** the door, shut, reaches this far past the way in on each side, over the glass (no gap at its edges) */
  overlap: 0.03,
  /** the glass's foot and top (the tray's ring under it, the rail over it) */
  glassFrom: 0.08,
  glassTo: 2.08,
  /** the door's foot and top (it hangs from the rail) */
  doorFrom: 0.09,
  doorTo: 2.06,
  /** how thick the glass is drawn, and how thick its boxes are for walking into (thicker: no step can pass through) */
  thick: 0.012,
  collide: 0.04,
  /** a curve is drawn in chords no longer than this many radians (and walked into in chords twice as long) */
  drawStep: Math.PI / 16,
} as const;

/** A point on an outline, and its way along it (the way `s` grows). */
export interface OutlinePoint { x: number; z: number; tx: number; tz: number }

/** A segment in the shower's frame: from (x0, z0) to (x1, z1). */
export type Chord = readonly [number, number, number, number];

/**
 * A ROUNDED OBLONG, walked round by `s` metres from the middle of its front (local (0, +hz)), first toward +x (east):
 * the front's east half, the front-east corner, the east side, the back-east corner, the back, the back-west corner,
 * the west side, the front-west corner, the front's west half. Its corners' middles are the same for every outline of
 * one shower (the glass's, the door's further out): only their radius grows.
 */
export class Outline {
  /** half its straight front and back, and half its straight sides */
  readonly a: number;
  readonly b: number;
  /** a quarter of a corner's length */
  readonly q: number;
  /** all the way round */
  readonly perimeter: number;
  /** where each of its nine stretches begins along it */
  private readonly starts: number[];

  constructor(readonly hx: number, readonly hz: number, readonly r: number) {
    this.a = hx - r;
    this.b = hz - r;
    this.q = (r * Math.PI) / 2;
    const lengths = [this.a, this.q, 2 * this.b, this.q, 2 * this.a, this.q, 2 * this.b, this.q, this.a];
    this.starts = [];
    let s = 0;
    for (const l of lengths) { this.starts.push(s); s += l; }
    this.perimeter = s;
  }

  /** The point `s` metres round (any s: it wraps), and its way along the outline, into `out`. */
  at(s: number, out: OutlinePoint = { x: 0, z: 0, tx: 1, tz: 0 }): OutlinePoint {
    const P = this.perimeter;
    s = ((s % P) + P) % P;
    let i = this.starts.length - 1;
    while (i > 0 && s < this.starts[i]) i--;
    const t = s - this.starts[i], { a, b, r, hx, hz } = this;
    // (a corner: its middle and where on it, phi turning from +z toward +x and on round)
    const corner = (cx: number, cz: number, phi0: number): OutlinePoint => {
      const phi = phi0 + t / r;
      out.x = cx + r * Math.sin(phi); out.z = cz + r * Math.cos(phi);
      out.tx = Math.cos(phi); out.tz = -Math.sin(phi);
      return out;
    };
    const line = (x: number, z: number, tx: number, tz: number): OutlinePoint => {
      out.x = x + tx * t; out.z = z + tz * t; out.tx = tx; out.tz = tz;
      return out;
    };
    switch (i) {
      case 0: return line(0, hz, 1, 0);
      case 1: return corner(a, b, 0);
      case 2: return line(hx, b, 0, -1);
      case 3: return corner(a, -b, Math.PI / 2);
      case 4: return line(a, -hz, -1, 0);
      case 5: return corner(-a, -b, Math.PI);
      case 6: return line(-hx, -b, 0, 1);
      case 7: return corner(-a, b, (3 * Math.PI) / 2);
      default: return line(-a, hz, 1, 0);
    }
  }

  /** How far round, from the front's middle toward the east, the outline reaches x = `x` on its front-east corner. */
  sAtFrontX(x: number): number {
    if (x <= this.a) return x;
    const phi = Math.asin(Math.min(1, (x - this.a) / this.r));
    return this.a + this.r * phi;
  }

  /**
   * The outline from `from` to `to` (round toward +s; `to` may be past the perimeter), as straight chords: each straight
   * stretch one chord, each corner in chords of no more than `step` radians.
   */
  chords(from: number, to: number, step: number): Chord[] {
    // (where to cut: the ends, every stretch's start between them, and inside a corner every `step`)
    const cuts = [from];
    const P = this.perimeter, most = this.r * step;
    for (let lap = Math.floor(from / P) * P; lap < to; lap += P) {
      for (let i = 0; i < this.starts.length; i++) {
        const st = lap + this.starts[i];
        const len = (i + 1 < this.starts.length ? this.starts[i + 1] : P) - this.starts[i];
        const isCorner = i % 2 === 1;
        if (st > from && st < to) cuts.push(st);
        if (isCorner) for (let k = 1; k * most < len; k++) { const c = st + k * most; if (c > from && c < to) cuts.push(c); }
      }
    }
    cuts.push(to);
    cuts.sort((p, q) => p - q);
    const out: Chord[] = [];
    const p = { x: 0, z: 0, tx: 1, tz: 0 }, q = { x: 0, z: 0, tx: 1, tz: 0 };
    for (let k = 0; k + 1 < cuts.length; k++) {
      if (cuts[k + 1] - cuts[k] < 1e-4) continue;
      this.at(cuts[k], p); this.at(cuts[k + 1], q);
      out.push([p.x, p.z, q.x, q.z]);
    }
    return out;
  }
}

/** The shower's two outlines (its glass, and its door further out) for a footprint `w` across by `d` deep. */
export function showerOutlines(w: number, d: number): { glass: Outline; door: Outline } {
  const G = SHOWER_GLASS;
  const glass = new Outline(w / 2 - G.inset, d / 2 - G.inset, G.round);
  const door = new Outline(glass.hx + G.doorOut, glass.hz + G.doorOut, G.round + G.doorOut);
  return { glass, door };
}

/** The way in on the glass's outline: from -edge to +edge round its front (the glass stands everywhere else). */
export function wayInEdge(glass: Outline): number {
  return glass.sAtFrontX(SHOWER_GLASS.wayIn);
}

/**
 * THE DOOR on its own outline: shut, it covers from -half to +half round the front (the way in, at the same corner angle
 * as on the glass, and SHOWER_GLASS.overlap more each side); open, it has slid `travel` round toward the east, so its
 * west end, its handle's edge, stands just past the way in's east edge.
 */
export function doorSpan(glass: Outline, door: Outline): { half: number; travel: number } {
  const edge = wayInEdge(glass);
  // (the same angle round the corner on the door's bigger corner)
  const onDoor = edge <= glass.a ? edge : door.a + (edge - glass.a) * (door.r / glass.r);
  const half = onDoor + SHOWER_GLASS.overlap;
  return { half, travel: 2 * half - SHOWER_GLASS.overlap };
}

/** The glass's chords, for walking into: everywhere but the way in. */
export function glassChords(w: number, d: number): Chord[] {
  const { glass } = showerOutlines(w, d), edge = wayInEdge(glass);
  return glass.chords(edge, glass.perimeter - edge, SHOWER_GLASS.drawStep * 2);
}

/** The way in's chords, on the glass's line, for walking into the door while it is shut. */
export function doorwayChords(w: number, d: number): Chord[] {
  const { glass } = showerOutlines(w, d), edge = wayInEdge(glass);
  return glass.chords(-edge, edge, SHOWER_GLASS.drawStep * 2);
}
