/* =====================================================================
   Perlin noise (v0.3.23) — "smooth randomness".

   Plain random numbers jump about: 0.91, 0.07, 0.55 … Perlin noise
   changes SMOOTHLY: values close together (in space or in time) are
   close too, so anything driven by it drifts and curves naturally
   instead of twitching. Games use it for terrain, clouds and camera
   shake; the AI uses it for three things:

     • the "drift" painting pattern (patterns.ts): a slowly moving map of
       hot spots over the arena — the AI works whichever stretch of the
       front is "hot" right now, then drifts to another
     • walking (ai.ts): a gentle sway in the walking direction, so it
       walks in curves instead of dead-straight lines
     • aim (ai.ts): a slight wobble so shots don't land in perfect
       machine patterns

   SEEDED: the same seed always gives the same noise, so a match with the
   same seed plays out exactly the same (tests rely on that).
   Classic 3D gradient noise (Ken Perlin's improved noise). Output about
   -1..1, 0 on whole-number grid points.
   ===================================================================== */

export class Perlin {
  /** 512-entry permutation table (256 shuffled, repeated). */
  private readonly p = new Uint8Array(512);

  constructor(seed: number) {
    // shuffle 0..255 with a tiny seeded generator (mulberry32)
    let a = seed >>> 0;
    const rnd = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255];
  }

  /** Noise at (x, y, z), about -1..1. Use z as time for a field that slowly changes. */
  noise3(x: number, y: number, z: number): number {
    const p = this.p;
    // which unit cube we're in, and where inside it
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    // smooth the in-cube position (6t^5 - 15t^4 + 10t^3): no visible grid creases
    const u = fade(x), v = fade(y), w = fade(z);
    // hash the 8 cube corners
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z;
    const B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    // blend the corners' gradients
    return lerp(w,
      lerp(v, lerp(u, grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z)),
              lerp(u, grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z))),
      lerp(v, lerp(u, grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1)),
              lerp(u, grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1))));
  }

  /** 1D noise along time (handy for sway / wobble). `lane` keeps different uses apart. */
  noise1(t: number, lane = 0): number { return this.noise3(t, lane * 17.31 + 0.5, lane * 5.77 + 0.5); }
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (t: number, a: number, b: number) => a + t * (b - a);
/** Dot product of the corner's pseudo-random gradient with the offset to it. */
function grad(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15, u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}
