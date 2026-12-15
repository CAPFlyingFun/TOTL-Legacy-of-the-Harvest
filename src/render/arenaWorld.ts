// ============================================================================
// arenaWorld.ts -- the arena's SKY and the STADIUM round it (v0.3.123).
//
// Joshua, 2026-12-15: "use GDM's procedural skies, and create a procedural crowd stand around the whole things, but
// create it in a futuristic cyberpunk/sci-fi theme. Kind of like Star Wars and Trek with large architectures." His
// answers: the sky follows the time (day/night), during a match always x1 (a game minute a real minute); the stands
// start as architecture and lights (crowds later, perhaps picture billboards moving about); all the time, every mode
// and camera.
//
// THE SKY: GDM's procedural sky as the Homestead has it (homestead/world/island/proceduralSky.ts, unchanged), at the
// match clock's hour (sim/match.ts `clock`, x1). Its sun by day and moon by night light the arena (battlefield.ts
// takes `light`), with the arena's own daytime light kept exactly at midday (the floor's colours were made in it),
// and STADIUM FLOODLIGHTS that come up as night falls so the floor always reads.
//
// THE STADIUM, all made by code, built once, in a handful of draw calls (every piece of one material merged into one
// mesh): four banks of tiered stands round the room, each tier's front edge lit (Orange's end orange, Lettuce's green,
// the long sides cyan); a high rear wall with ribs and a lit canopy over each bank; four great corner towers with
// lit bands and masts; and a far skyline of tall spires with lit seams, all round. The lights are unlit colours, so
// they glow at night and stay bright by day; the metal is lit by the sky.
//
// Units are the arena's (CONFIG.room: 1024 x 1920, about 36.5 a metre). Nothing here is ever touched by the match.
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../sim/config';
import { createProceduralSky, environmentAt, makeEnvironment, type Environment, type ProceduralSky } from '../homestead/world/island/proceduralSky';

/** THE STADIUM'S SIZES (arena units; about 36.5 a metre). */
export const STADIUM = {
  /** the gap between the room's edge and the first tier */
  gap: 70,
  /** the tiers: how many, each one's depth and rise */
  tiers: 14, tierDepth: 46, tierRise: 34,
  /** the rear wall over the top tier, and the canopy over each bank (how far it reaches in, how thick) */
  wallOver: 260, canopyIn: 420, canopyThick: 26,
  /** the corner towers: their width and height */
  towerW: 420, towerH: 1900,
  /** the far skyline: how many spires, between which distances from the middle, and how tall */
  spires: 46, spireNear: 3600, spireFar: 5600, spireLow: 900, spireHigh: 3600,
} as const;

/** THE LIGHT: the arena's own daytime light (as it always was) against the sky's at midday, and the floodlights at night. */
const LIGHT = {
  /** the arena's daytime sun and sky light (battlefield.ts before v0.3.123) */
  sun: 2.0, hemi: 1.1,
  /** the sky's at full day (proceduralSky.ts DAY stop): the arena's are these times the sky's */
  skySun: 1.5, skyHemi: 1.7,
  /** the stadium floodlights' fill at full night */
  flood: 1.15,
} as const;

/** The colours of the stadium (glows are unlit). */
const COLOUR = {
  metal: 0x1b2a3c, panel: 0x2a3f57, dark: 0x0c1520,
  orange: 0xff8a1e, lettuce: 0x5cff6a, cyan: 0x38d9fa, white: 0xdff6ff, amber: 0xffc35a,
} as const;

/** The lights the arena takes from the sky each frame. */
export interface ArenaLight {
  sunDir: THREE.Vector3;
  sunColour: THREE.Color; sunIntensity: number;
  hemiSky: THREE.Color; hemiGround: THREE.Color; hemiIntensity: number;
  /** the floodlights' fill now (0 by day) */
  flood: number;
}

/** A tiny seeded random (the same skyline every time). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Pieces of one material, merged into one mesh at the end. */
class Pieces {
  readonly list: THREE.BufferGeometry[] = [];
  /** a box of size (w, h, d) whose BOTTOM middle is at (x, y, z), turned `yaw` round the up axis */
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0): void {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    if (yaw) g.rotateY(yaw);
    g.translate(x, y, z);
    this.list.push(g.index ? g.toNonIndexed() : g);
  }
  mesh(material: THREE.Material, name: string): THREE.Mesh | null {
    if (!this.list.length) return null;
    const merged = mergeGeometries(this.list, false);
    for (const g of this.list) g.dispose();
    if (!merged) return null;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, material);
    m.name = name;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  }
}

/** The arena's sky and stadium. Add `group` and `sky.mesh` to the scene; `update` every frame with the match's hour. */
export class ArenaWorld {
  readonly group = new THREE.Group();
  readonly env: Environment = makeEnvironment();
  readonly light: ArenaLight = {
    sunDir: new THREE.Vector3(), sunColour: new THREE.Color(), sunIntensity: LIGHT.sun,
    hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), hemiIntensity: LIGHT.hemi, flood: 0,
  };
  private readonly sky: ProceduralSky = createProceduralSky();
  private readonly materials: THREE.Material[] = [];

  constructor() {
    this.group.name = 'stadium';
    this.sky.mesh.layers.set(0);
    this.build();
  }

  /** The sky's mesh (drawn first, round the camera). Shown only with the 3D (perspective) camera. */
  get skyMesh(): THREE.Mesh { return this.sky.mesh; }

  /** Each frame: the sky and the light at the match's hour; `dt` real seconds (its clouds drift). */
  update(hour: number, dt: number): void {
    const env = environmentAt(this.env, hour, 'clear', true, 0);
    this.sky.update(env, dt);
    const L = this.light;
    L.sunDir.copy(env.keyDir);
    L.sunColour.copy(env.keyColour);
    L.sunIntensity = env.keyIntensity * (LIGHT.sun / LIGHT.skySun);
    L.hemiSky.copy(env.hemiSky);
    L.hemiGround.copy(env.hemiGround);
    L.hemiIntensity = env.hemiIntensity * (LIGHT.hemi / LIGHT.skyHemi);
    L.flood = LIGHT.flood * env.night;
  }

  dispose(): void {
    this.sky.dispose();
    this.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (const m of this.materials) m.dispose();
    this.group.removeFromParent();
  }

  // ---- the stadium -------------------------------------------------------------------------------------------------

  private build(): void {
    const S = STADIUM, room = CONFIG.room;
    const metal = new Pieces(), panel = new Pieces(), dark = new Pieces();
    const glow: Record<'orange' | 'lettuce' | 'cyan' | 'white' | 'amber', Pieces> = {
      orange: new Pieces(), lettuce: new Pieces(), cyan: new Pieces(), white: new Pieces(), amber: new Pieces(),
    };
    const W = room.width, H = room.height;
    const depth = S.tiers * S.tierDepth, top = S.tiers * S.tierRise;

    // THE FOUR BANKS: (the room's edge it faces, its length along that edge, the way outward, its lights)
    //  (Lettuce's base is at the top, small z; Orange's at the bottom, large z)
    const banks: { cx: number; cz: number; len: number; yaw: number; light: keyof typeof glow }[] = [
      { cx: W / 2, cz: -S.gap, len: W, yaw: 0, light: 'lettuce' },               // Lettuce's end (outward: -z)
      { cx: W / 2, cz: H + S.gap, len: W, yaw: Math.PI, light: 'orange' },       // Orange's end (outward: +z)
      { cx: -S.gap, cz: H / 2, len: H, yaw: Math.PI / 2, light: 'cyan' },        // the west side (outward: -x)
      { cx: W + S.gap, cz: H / 2, len: H, yaw: -Math.PI / 2, light: 'cyan' },    // the east side (outward: +x)
    ];
    for (const b of banks) {
      // the bank's own frame: `along` its length, `out` away from the room
      const out = new THREE.Vector2(-Math.sin(b.yaw), -Math.cos(b.yaw));
      const along = new THREE.Vector2(Math.cos(b.yaw), -Math.sin(b.yaw));
      const at = (a: number, o: number) => ({ x: b.cx + along.x * a + out.x * o, z: b.cz + along.y * a + out.y * o });
      // (each tier a block from the ground up to its seat, set back one depth further than the last)
      for (let i = 0; i < S.tiers; i++) {
        const o = (i + 0.5) * S.tierDepth, h = (i + 1) * S.tierRise, p = at(0, o);
        (i % 2 ? metal : panel).box(p.x, -1, p.z, b.len, h, S.tierDepth, b.yaw);
        // the tier's front edge lit: every tier, the team's (or cyan) colour, a thin bright line
        const e = at(0, i * S.tierDepth + 2);
        glow[i % 4 === 3 ? 'white' : b.light].box(e.x, h - 3, e.z, b.len, 3, 3, b.yaw);
      }
      // the stairways: darker aisles down the bank, lit at their foot
      const aisles = Math.max(3, Math.round(b.len / 260));
      for (let k = 0; k <= aisles; k++) {
        const a = -b.len / 2 + (k / aisles) * b.len;
        for (let i = 0; i < S.tiers; i++) { const p = at(a, (i + 0.5) * S.tierDepth); dark.box(p.x, (i + 1) * S.tierRise, p.z, 22, 2, S.tierDepth, b.yaw); }
        const f = at(a, 6); glow.amber.box(f.x, S.tierRise, f.z, 26, 4, 4, b.yaw);
      }
      // the rear wall over the top tier, with ribs, and the canopy reaching back in over the bank
      const back = at(0, depth + 18);
      metal.box(back.x, -1, back.z, b.len + 60, top + S.wallOver, 36, b.yaw);
      const ribs = Math.max(4, Math.round(b.len / 150));
      for (let k = 0; k <= ribs; k++) {
        const r = at(-b.len / 2 + (k / ribs) * b.len, depth + 46);
        panel.box(r.x, -1, r.z, 28, top + S.wallOver + 80, 40, b.yaw);
        if (k % 2 === 0) { const g2 = at(-b.len / 2 + (k / ribs) * b.len, depth - 2); glow.cyan.box(g2.x, top + 30, g2.z, 6, S.wallOver - 50, 4, b.yaw); }
      }
      const cy = top + S.wallOver + 40, c = at(0, depth + 30 - S.canopyIn / 2);
      metal.box(c.x, cy, c.z, b.len + 80, S.canopyThick, S.canopyIn, b.yaw);
      // (the canopy's front edge lit underneath, and a light band along the wall's top)
      const ce = at(0, depth + 30 - S.canopyIn + 4);
      glow[b.light].box(ce.x, cy - 5, ce.z, b.len + 80, 5, 6, b.yaw);
      const wt = at(0, depth - 2);
      glow.white.box(wt.x, top + S.wallOver - 22, wt.z, b.len + 40, 4, 4, b.yaw);
      // (great screens on the long sides' walls, dark glass framed in light, for the crowd's pictures later)
      if (b.len > W) {
        for (const a of [-b.len / 4, b.len / 4]) {
          const sc = at(a, depth - 4);
          dark.box(sc.x, top + 60, sc.z, 420, 170, 6, b.yaw);
          glow.cyan.box(sc.x, top + 56, sc.z, 428, 4, 8, b.yaw);
          glow.cyan.box(sc.x, top + 230, sc.z, 428, 4, 8, b.yaw);
        }
      }
    }

    // THE CORNER TOWERS: square, stepped in as they rise, lit bands round them, a mast and a beacon on top
    const reach = S.gap + depth + 60;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const x = sx < 0 ? -reach + S.towerW / 2 - 120 : W + reach - S.towerW / 2 + 120;
      const z = sz < 0 ? -reach + S.towerW / 2 - 120 : H + reach - S.towerW / 2 + 120;
      const team = sz < 0 ? 'lettuce' : 'orange';
      // (the corner between two banks filled: a block as high as the stands, a lit edge on top)
      const fill = S.gap + depth, fx = sx < 0 ? -fill / 2 : W + fill / 2, fz = sz < 0 ? -fill / 2 : H + fill / 2;
      metal.box(fx, -1, fz, fill, top, fill);
      glow[team].box(fx, top - 2, fz, fill + 4, 4, fill + 4);
      let w = S.towerW, y = -1;
      const steps = [0.42, 0.3, 0.18, 0.1];
      for (let i = 0; i < steps.length; i++) {
        const h = S.towerH * steps[i];
        (i % 2 ? panel : metal).box(x, y, z, w, h, w);
        // a lit band round the top of each step, and lit seams up its faces
        glow[team].box(x, y + h - 14, z, w + 6, 8, w + 6);
        for (const f of [-1, 1]) {
          glow.cyan.box(x + f * (w / 2 + 2), y + 20, z, 4, h - 50, 6);
          glow.cyan.box(x, y + 20, z + f * (w / 2 + 2), 6, h - 50, 4);
        }
        y += h; w *= 0.72;
      }
      dark.box(x, y, z, 18, 420, 18);
      glow.white.box(x, y + 420, z, 34, 34, 34);
    }

    // THE FAR SKYLINE: tall spires all round, some with a second, narrower block on top and lit seams
    const rand = seeded(1031);
    const mid = new THREE.Vector2(W / 2, H / 2);
    for (let i = 0; i < S.spires; i++) {
      const a = (i / S.spires) * Math.PI * 2 + rand() * 0.08;
      const r = S.spireNear + rand() * (S.spireFar - S.spireNear);
      const x = mid.x + Math.cos(a) * r, z = mid.y + Math.sin(a) * r * 1.15;
      const h = S.spireLow + Math.pow(rand(), 1.6) * (S.spireHigh - S.spireLow);
      const w = 160 + rand() * 280, d = 160 + rand() * 280, yaw = rand() * Math.PI;
      (i % 3 ? metal : dark).box(x, -1, z, w, h, d, yaw);
      const lit = (['cyan', 'white', 'amber', 'cyan', 'orange', 'lettuce'] as const)[i % 6];
      // a few lit floors up it, and a lit crown
      const floors = 3 + Math.floor(rand() * 5);
      for (let k = 1; k <= floors; k++) glow[lit === 'orange' || lit === 'lettuce' ? 'cyan' : lit].box(x, (h * k) / (floors + 1), z, w + 4, 6, d + 4, yaw);
      glow[lit].box(x, h - 30, z, w + 8, 14, d + 8, yaw);
      if (rand() < 0.55) {
        const h2 = h * (0.25 + rand() * 0.35);
        panel.box(x, h, z, w * 0.45, h2, d * 0.45, yaw);
        glow.white.box(x, h + h2, z, 14, 160, 14, yaw);
      }
    }
    // (the ground: one solid piece under everything out past the skyline, just below the room's floor -- v0.3.123
    //  Joshua: "is the sky coming through the floor of the stands?" it was: a ring with a hole left the gap between the
    //  room and the first tier open to the sky)
    const ground = new THREE.Mesh(new THREE.CircleGeometry(S.spireFar * 1.4, 48).rotateX(-Math.PI / 2), this.mat(new THREE.MeshStandardMaterial({ color: 0x0e1824, roughness: 0.95, metalness: 0.05 })));
    ground.position.set(W / 2, -6, H / 2);
    ground.name = 'stadium-ground';
    this.group.add(ground);

    // one mesh per material
    const lit = (c: number, rough: number, metalness: number) => this.mat(new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness }));
    const add = (m: THREE.Mesh | null) => { if (m) this.group.add(m); };
    add(metal.mesh(lit(COLOUR.metal, 0.6, 0.45), 'stadium-metal'));
    add(panel.mesh(lit(COLOUR.panel, 0.5, 0.4), 'stadium-panel'));
    add(dark.mesh(lit(COLOUR.dark, 0.35, 0.2), 'stadium-dark'));
    for (const k of Object.keys(glow) as (keyof typeof glow)[]) add(glow[k].mesh(this.mat(new THREE.MeshBasicMaterial({ color: COLOUR[k] })), `stadium-glow-${k}`));
    this.group.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  }

  private mat<T extends THREE.Material>(m: T): T { this.materials.push(m); return m; }
}
