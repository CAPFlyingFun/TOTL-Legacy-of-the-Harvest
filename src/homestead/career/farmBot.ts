/* =====================================================================
   homestead/career/farmBot.ts — THE FARMING BOTS IN THE PLOT (v0.3.119, Chapter 1; Trello C1.2 Farm Gameplay).

   Each bot the career owns (EconomyState.bots) is drawn in the plot: a compact hovering utility bot with a dock spot
   by the beds. It SHOWS the work the economy's simulation does; it NEVER does it (economy.ts `advance` harvests, sells
   and replants, every half second, live and offline alike):
     • a bed it tends coming ready (90 % grown, or ready and waiting its turnaround): it hovers over, faces the bed and
       scans along it (a cyan beam sweeping the plants), waiting there;
     • the economy's 'production' event (a harvest it brought in): it does the harvest — a faster sweep, its arm out, a
       green flash — then goes back to its dock or on to the next bed;
     • otherwise now and then it looks over one of its growing beds, then docks again.
   It moves along the corridor between the beds (never through a bed's frame) and walks through nobody: no collisions
   (it is not in the walls or the walk grid), and the characters are never blocked by it.

   ITS LOOK is a PLACEHOLDER behind one function, `makeFarmBotPlaceholder()` (HD Retro Sci-Fi: a rounded cream shell,
   graphite base and visor, neon cyan and orange accents), so the Environment agent's final `makeFarmBot` can replace it
   by returning the same FarmBotModel. Its geometries and materials are made once and shared by every bot.
   ===================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CareerContext } from './careerLink';
import { bedOf, growth, isReady, type BedId, type BotState, type ProductionReport } from '../../career/economy';
import type { BedPlace } from './farmBeds';

// ---- THE MODEL (a placeholder: makeFarmBot replaces it later) -----------------------------------------------------------

/** What the bots' code needs of a bot's model (the Environment agent's final one returns the same). */
export interface FarmBotModel {
  /** add to the scene; its origin on the ground under the bot, its front toward +z */
  readonly root: THREE.Object3D;
  /** the hovering body (bobbed and tilted; the root stays on the ground) */
  readonly body: THREE.Object3D;
  /** the work arm, swung out while harvesting (rotation.x) */
  readonly arm: THREE.Object3D;
  /** where the scan beam comes from (an empty in the body) */
  readonly emitter: THREE.Object3D;
  /** the thruster's glow under it (its scale pulses) */
  readonly thruster: THREE.Object3D;
  dispose(): void;
}

/** GAME TUNING (the placeholder's measure): the body's middle hovers this high (metres). */
export const BOT_HOVER = 0.42;

interface BotKit {
  readonly cream: THREE.MeshStandardMaterial;
  readonly graphite: THREE.MeshStandardMaterial;
  readonly cyan: THREE.MeshStandardMaterial;
  readonly orange: THREE.MeshStandardMaterial;
  readonly glow: THREE.MeshBasicMaterial;
  readonly geo: Record<'bodyCream' | 'bodyGraphite' | 'bodyCyan' | 'bodyOrange' | 'armGraphite' | 'armCyan' | 'glow', THREE.BufferGeometry>;
}
let kit: BotKit | null = null;
let kitUsers = 0;

/** Pieces placed and merged (only position and normal kept, so they merge). */
function merged(parts: [THREE.BufferGeometry, number, number, number, number?, number?, number?][]): THREE.BufferGeometry {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const out = parts.map(([g, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name);
    n.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    return n;
  });
  const g = mergeGeometries(out, false)!;
  for (const p of out) p.dispose();
  return g;
}

function makeKit(): BotKit {
  const cream = new THREE.MeshStandardMaterial({ color: 0xeee6d2, roughness: 0.45, metalness: 0.05 });
  const graphite = new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.4, metalness: 0.6 });
  const cyan = new THREE.MeshStandardMaterial({ color: 0x0b2b2a, emissive: 0x3ff2dc, emissiveIntensity: 1.6, roughness: 0.3 });
  const orange = new THREE.MeshStandardMaterial({ color: 0x2b1405, emissive: 0xff8a1e, emissiveIntensity: 1.5, roughness: 0.3 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x5ff5e6, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  // (bot-local metres, the body's middle at 0: a rounded shell 0.38 wide, a graphite head with a cyan visor on top)
  const geo = {
    bodyCream: merged([
      [new RoundedBoxGeometry(0.38, 0.28, 0.34, 3, 0.1), 0, 0, 0],
      [new THREE.SphereGeometry(0.05, 10, 8), 0.215, 0.02, 0],
      [new THREE.SphereGeometry(0.05, 10, 8), -0.215, 0.02, 0],
    ]),
    bodyGraphite: merged([
      [new RoundedBoxGeometry(0.27, 0.15, 0.25, 3, 0.06), 0, 0.2, -0.01],
      [new THREE.CylinderGeometry(0.15, 0.18, 0.07, 18), 0, -0.17, 0],
      [new THREE.BoxGeometry(0.2, 0.12, 0.06), 0, 0.0, -0.19],   // (the hopper on its back)
      [new THREE.CylinderGeometry(0.008, 0.008, 0.14, 5), 0.08, 0.33, -0.05],   // (the antenna)
      [new THREE.CylinderGeometry(0.035, 0.035, 0.06, 10), 0.235, 0.02, 0, 0, 0, Math.PI / 2],
      [new THREE.CylinderGeometry(0.035, 0.035, 0.06, 10), -0.235, 0.02, 0, 0, 0, Math.PI / 2],
    ]),
    bodyCyan: merged([
      [new RoundedBoxGeometry(0.21, 0.045, 0.02, 2, 0.01), 0, 0.205, 0.115],   // (the visor)
      [new THREE.BoxGeometry(0.39, 0.018, 0.35), 0, -0.065, 0],               // (the belt line)
      [new THREE.SphereGeometry(0.018, 8, 6), 0.08, 0.41, -0.05],               // (the antenna's light)
    ]),
    bodyOrange: merged([
      [new THREE.TorusGeometry(0.155, 0.012, 6, 24), 0, -0.21, 0, Math.PI / 2],   // (the thruster ring)
      [new THREE.BoxGeometry(0.05, 0.05, 0.012), 0.11, 0.04, 0.172],               // (a status light on its front)
    ]),
    // (the arm: from its shoulder at 0, reaching forward and down; its tool a cyan emitter)
    armGraphite: merged([
      [new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8), 0, 0, 0.1, Math.PI / 2],
      [new THREE.SphereGeometry(0.032, 10, 8), 0, 0, 0],
      [new THREE.BoxGeometry(0.07, 0.04, 0.06), 0, -0.01, 0.21],
    ]),
    armCyan: merged([[new THREE.CylinderGeometry(0.02, 0.026, 0.02, 10), 0, -0.035, 0.21]]),
    glow: (() => { const g = new THREE.CircleGeometry(0.16, 20); g.rotateX(Math.PI / 2); return g; })(),
  };
  return { cream, graphite, cyan, orange, glow, geo };
}

/**
 * A FARMING BOT'S PLACEHOLDER LOOK (procedural, HD Retro Sci-Fi): compact and rounded, cream and graphite, neon cyan and
 * orange, hovering on a thruster ring. Every bot shares its geometries and materials; `dispose` lets them go with the
 * last bot. The Environment agent's final `makeFarmBot` takes its place by returning a FarmBotModel.
 */
export function makeFarmBotPlaceholder(): FarmBotModel {
  if (!kit) kit = makeKit();
  kitUsers++;
  const k = kit;
  const root = new THREE.Group();
  root.name = 'farm bot';
  const body = new THREE.Group();
  body.position.y = BOT_HOVER;
  root.add(body);
  for (const [g, m] of [[k.geo.bodyCream, k.cream], [k.geo.bodyGraphite, k.graphite], [k.geo.bodyCyan, k.cyan], [k.geo.bodyOrange, k.orange]] as const) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = false;
    body.add(mesh);
  }
  const arm = new THREE.Group();
  arm.position.set(0.17, -0.04, 0.12);
  arm.add(new THREE.Mesh(k.geo.armGraphite, k.graphite), new THREE.Mesh(k.geo.armCyan, k.cyan));
  body.add(arm);
  const emitter = new THREE.Object3D();
  emitter.position.set(0, 0.2, 0.13);
  body.add(emitter);
  const thruster = new THREE.Mesh(k.geo.glow, k.glow);
  thruster.position.y = BOT_HOVER - 0.215;
  thruster.renderOrder = 4;
  root.add(thruster);
  let gone = false;
  return {
    root, body, arm, emitter, thruster,
    dispose(): void {
      if (gone) return;
      gone = true;
      root.removeFromParent();
      if (--kitUsers <= 0 && kit) {
        for (const g of Object.values(kit.geo)) g.dispose();
        for (const m of [kit.cream, kit.graphite, kit.cyan, kit.orange, kit.glow]) m.dispose();
        kit = null; kitUsers = 0;
      }
    },
  };
}

// ---- WHERE THEY GO (pure: tests) ------------------------------------------------------------------------------------------

/** GAME TUNING: a bot goes to a bed it tends once the crop is this far grown (and waits there, scanning, until harvested). */
export const GO_AT = 0.9;
/** GAME TUNING: how far from a bed's long side a bot hovers to work it (metres). */
export const WORK_OFF = 0.45;
/** GAME TUNING: how fast a bot hovers (m/s) and turns (rad/s). */
export const BOT_SPEED = 1.3, BOT_TURN = 5;
/** GAME TUNING: how long the harvest animation and an idle look-over take (seconds); a look-over every so often. */
export const HARVEST_SECONDS = 2.6, LOOK_SECONDS = 3.5, LOOK_EVERY = [22, 40] as const;

/** The corridor the bots move along: between the first two beds (bed-1 north, bed-2 south of it, PLOT.beds). */
export function corridorZ(places: readonly BedPlace[]): number {
  const a = places[0], b = places[1];
  return a && b ? (Math.min(a.z1, b.z1) + Math.max(a.z0, b.z0)) / 2 : (a?.z ?? 0) + 1;
}

/** Where a bot hovers to work a bed: beside its long side toward the corridor, its x along the bed. */
export function workSpot(p: BedPlace, corridor: number, along = 0.5): { x: number; z: number; faceZ: number } {
  const z = p.z < corridor ? p.z1 + WORK_OFF : p.z0 - WORK_OFF;
  return { x: p.x0 + 0.4 + (p.w - 0.8) * along, z, faceZ: p.z };
}

/** The dock spots by the beds (one a bot, in the order bought): each side of the path, in the corridor's lane. */
export function dockSpot(i: number, places: readonly BedPlace[]): { x: number; z: number } {
  const c = corridorZ(places);
  // (just west and east of the path, between the beds' inner ends and the path's bollards)
  const west = Math.max(...places.filter((p) => p.x < 0).map((p) => p.x1), -3) + 1.1;
  const east = Math.min(...places.filter((p) => p.x > 0).map((p) => p.x0), 3) - 1.1;
  const rows = [0, 0.9, -0.9, 1.8];
  return { x: i % 2 ? east : west, z: c + rows[Math.floor(i / 2) % rows.length] };
}

/** What a bot should do now with its beds (no harvest queued): go to the readiest bed coming ready, or none. */
export function bedToWatch(beds: readonly { id: BedId; crop: unknown; g: number; ready: boolean }[]): BedId | null {
  let best: { id: BedId; g: number } | null = null;
  for (const b of beds) {
    if (!b.crop) continue;
    const g = b.ready ? 2 : b.g;
    if (g >= GO_AT && (!best || g > best.g)) best = { id: b.id, g };
  }
  return best?.id ?? null;
}

// ---- THE BOTS IN THE PLOT ---------------------------------------------------------------------------------------------------

type Doing = 'dock' | 'go' | 'watch' | 'harvest' | 'look';

class BotActor {
  readonly model: FarmBotModel;
  readonly beam: THREE.Mesh;
  x: number; z: number; yaw = Math.PI;
  doing: Doing = 'dock';
  /** where it is going: its waypoints (along the corridor), then what it does there */
  private route: { x: number; z: number }[] = [];
  private then: Doing = 'dock';
  bed: BedPlace | null = null;
  /** seconds into what it is doing */
  t = 0;
  harvests: BedId[] = [];
  nextLook: number;
  private flash = 0;

  constructor(readonly id: string, public dock: { x: number; z: number }, beamGeo: THREE.BufferGeometry, beamMat: THREE.Material, seed: number) {
    this.model = makeFarmBotPlaceholder();
    this.model.root.name = `farm ${id}`;
    this.x = dock.x; this.z = dock.z;
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.visible = false;
    this.beam.renderOrder = 5;
    this.beam.name = `${id} scan beam`;
    this.nextLook = LOOK_EVERY[0] * 0.5 + (seed % 7);
  }

  /** Go somewhere along the corridor, then do `then` there. */
  goTo(to: { x: number; z: number }, corridor: number, then: Doing, bed: BedPlace | null): void {
    this.route = [];
    if (Math.abs(this.z - corridor) > 0.05) this.route.push({ x: this.x, z: corridor });
    this.route.push({ x: to.x, z: corridor }, { x: to.x, z: to.z });
    this.then = then; this.bed = bed; this.doing = 'go'; this.t = 0;
  }

  /** One frame: moved, turned, bobbed, its arm and beam as it is doing. */
  step(dt: number, time: number): void {
    const m = this.model;
    let faceYaw = this.yaw;
    if (this.doing === 'go') {
      const w = this.route[0];
      if (!w) { this.doing = this.then; this.t = 0; }
      else {
        const dx = w.x - this.x, dz = w.z - this.z, d = Math.hypot(dx, dz), stepLen = BOT_SPEED * dt;
        if (d <= stepLen) { this.x = w.x; this.z = w.z; this.route.shift(); }
        else { this.x += (dx / d) * stepLen; this.z += (dz / d) * stepLen; }
        if (d > 0.02) faceYaw = Math.atan2(dx, dz);
      }
    } else {
      this.t += dt;
      // (at a bed: facing it; docked: facing north, up the path to the house)
      faceYaw = this.bed && this.doing !== 'dock' ? Math.atan2(0, this.bed.z - this.z) : Math.PI;
    }
    // (turned toward where it goes or what it works, smoothly)
    let turn = faceYaw - this.yaw;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), BOT_TURN * dt);
    // WORKING: sliding along the bed while the beam sweeps it (the harvest faster, the arm out)
    const working = this.doing === 'watch' || this.doing === 'harvest' || this.doing === 'look';
    let slide = 0;
    if (working && this.bed) {
      const speed = this.doing === 'harvest' ? 2.4 : 0.9;
      slide = Math.sin(this.t * speed) * (this.bed.w / 2 - 0.5);
    }
    const wx = this.x + slide;
    m.root.position.set(wx, 0, this.z);
    m.root.rotation.y = this.yaw;
    m.body.position.y = BOT_HOVER + Math.sin(time * 2.6 + this.x) * 0.025;
    m.body.rotation.z = this.doing === 'go' ? 0 : Math.sin(time * 1.3) * 0.04;
    m.body.rotation.x = this.doing === 'go' ? 0.12 : working ? 0.1 : 0;
    const armOut = this.doing === 'harvest' ? 1 : this.doing === 'watch' || this.doing === 'look' ? 0.35 : 0;
    m.arm.rotation.x += ((armOut ? -0.9 * armOut + Math.sin(this.t * 7) * 0.25 * armOut : 0.9) - m.arm.rotation.x) * Math.min(1, dt * 8);
    const pulse = 1 + Math.sin(time * 9) * 0.12 + (this.doing === 'go' ? 0.25 : 0);
    m.thruster.scale.set(pulse, 1, pulse);
    // THE BEAM: from its emitter to a point on the bed's plants, sweeping across
    this.beam.visible = working && !!this.bed;
    if (this.beam.visible && this.bed) {
      m.root.updateMatrixWorld(true);
      const from = new THREE.Vector3();
      m.emitter.getWorldPosition(from);
      const to = new THREE.Vector3(wx + Math.sin(this.t * 3.1) * 0.25, 0.45, this.bed.z + Math.sin(this.t * 1.7) * (this.bed.d / 2 - 0.15));
      this.beam.position.copy(from);
      this.beam.lookAt(to);
      this.beam.scale.set(this.doing === 'harvest' ? 1.4 : 1, this.doing === 'harvest' ? 1.4 : 1, from.distanceTo(to));
      (this.beam.material as THREE.MeshBasicMaterial).color.setHex(this.flash > 0 ? 0x9dff6a : 0x5ff5e6);
    }
    if (this.doing === 'harvest') this.flash = (this.t % 0.9) < 0.25 ? 1 : 0;
    else this.flash = 0;
  }

  /** Done with what it is doing at a bed (a harvest's time, a look-over's)? */
  done(): boolean {
    return (this.doing === 'harvest' && this.t >= HARVEST_SECONDS) || (this.doing === 'look' && this.t >= LOOK_SECONDS);
  }

  dispose(): void {
    this.beam.removeFromParent();
    this.model.dispose();
  }
}

/** Every bot the career owns, in the plot. */
export class FarmBots {
  private readonly group = new THREE.Group();
  private readonly actors = new Map<string, BotActor>();
  private readonly corridor: number;
  private readonly beamGeo: THREE.ConeGeometry;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private time = 0;

  constructor(private readonly ctx: CareerContext, private readonly places: readonly BedPlace[]) {
    this.group.name = 'career farm bots';
    this.corridor = corridorZ(places);
    // (the scan beam: a thin cone, its tip at the emitter, 1 m long down +z: scaled to its length and pointed each frame)
    this.beamGeo = new THREE.ConeGeometry(0.09, 1, 14, 1, true);
    this.beamGeo.rotateX(-Math.PI / 2);
    this.beamGeo.translate(0, 0, 0.5);
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0x5ff5e6, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    ctx.world.add(this.group);
    this.sync();
  }

  /** The bots drawn as the economy has them (one each, in the order bought). */
  sync(): void {
    const eco = this.ctx.economy;
    eco.bots.forEach((b, i) => {
      if (this.actors.has(b.id)) return;
      const a = new BotActor(b.id, dockSpot(i, this.places), this.beamGeo, this.beamMat, i * 5 + 3);
      this.actors.set(b.id, a);
      this.group.add(a.model.root, a.beam);
    });
    for (const [id, a] of this.actors) if (!eco.bots.some((b) => b.id === id)) { a.dispose(); this.actors.delete(id); }
  }

  /** The economy's production: each harvest a bot brought in, shown by that bot at that bed. */
  production(report: ProductionReport): void {
    for (const h of report.harvests) {
      if (!h.byBot) continue;
      const bot = this.ctx.economy.bots.find((b) => b.beds.includes(h.bed));
      const a = bot && this.actors.get(bot.id);
      if (a && !a.harvests.includes(h.bed)) a.harvests.push(h.bed);
    }
  }

  frame(dt: number, now: number): void {
    this.time += dt;
    const eco = this.ctx.economy;
    for (const b of eco.bots) {
      const a = this.actors.get(b.id);
      if (!a) continue;
      this.decide(a, b, now, dt);
      a.step(dt, this.time);
    }
  }

  /** What a bot does next: a harvest queued first, then a bed coming ready, a look-over now and then, else its dock. */
  private decide(a: BotActor, bot: BotState, now: number, dt: number): void {
    if (a.doing === 'go') return;
    const busy = a.doing === 'harvest' || a.doing === 'look';
    if (busy && !a.done()) return;
    const place = (id: BedId): BedPlace => this.places.find((p) => p.id === id)!;
    // (a harvest just finished: that bed's job done)
    if (a.doing === 'harvest' && a.bed) a.harvests = a.harvests.filter((id) => id !== a.bed!.id);
    // 1. a harvest the economy did: show it at that bed
    const job = a.harvests[0];
    if (job) {
      const p = place(job);
      if (a.bed?.id === job && a.doing !== 'dock') { a.doing = 'harvest'; a.t = 0; return; }
      const s = workSpot(p, this.corridor);
      a.goTo(s, this.corridor, 'harvest', p);
      return;
    }
    // 2. a bed it tends coming ready: go and watch it (waiting there until its harvest comes)
    const watch = bedToWatch(bot.beds.map((id) => { const bed = bedOf(this.ctx.economy, id); return { id, crop: bed.crop, g: growth(bed, now), ready: isReady(bed, now) }; }));
    if (watch) {
      if (a.bed?.id === watch && (a.doing === 'watch')) return;
      a.goTo(workSpot(place(watch), this.corridor), this.corridor, 'watch', place(watch));
      return;
    }
    // 3. now and then a look over a growing bed
    a.nextLook -= dt;
    const growing = bot.beds.filter((id) => bedOf(this.ctx.economy, id).crop);
    if (a.doing === 'dock' && a.nextLook <= 0 && growing.length) {
      a.nextLook = LOOK_EVERY[0] + ((now / 1000) % (LOOK_EVERY[1] - LOOK_EVERY[0]));
      const p = place(growing[Math.floor((now / 1000) % growing.length)]);
      a.goTo(workSpot(p, this.corridor, 0.3 + ((now / 7000) % 0.4)), this.corridor, 'look', p);
      return;
    }
    // 4. home to its dock
    if (a.doing !== 'dock' || Math.hypot(a.x - a.dock.x, a.z - a.dock.z) > 0.05) {
      if (a.doing === 'dock' && !a.bed) return;
      a.goTo(a.dock, this.corridor, 'dock', null);
    }
  }

  /** For the browser check and the lead: each bot's place and what it is doing. */
  debug(): { id: string; x: number; z: number; doing: string; bed: string | null }[] {
    return [...this.actors.values()].map((a) => ({ id: a.id, x: a.x, z: a.z, doing: a.doing, bed: a.bed?.id ?? null }));
  }

  dispose(): void {
    for (const a of this.actors.values()) a.dispose();
    this.actors.clear();
    this.group.removeFromParent();
    this.group.clear();
    this.beamGeo.dispose();
    this.beamMat.dispose();
  }
}
