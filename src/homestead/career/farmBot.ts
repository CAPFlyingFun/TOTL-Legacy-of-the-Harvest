/* =====================================================================
   homestead/career/farmBot.ts — THE FARMING BOTS IN THE PLOT (v0.3.119, Chapter 1; Trello C1.2 Farm Gameplay).

   Each bot the career owns (EconomyState.bots) is drawn in the plot: a compact hovering utility bot. v0.3.124 (Trello
   03.10, the shared workforce): it SHOWS exactly what the economy's simulation has it doing (economy.ts `advance`, live
   and offline alike), never deciding anything itself:
     • on its way (its flight in the economy: from, to, when it left and arrives): it rises over the planters and flies
       there, facing its way;
     • at a job: it hovers over its planter at its own place along it (a crew shares the length), scanning the plants
       (a cyan beam sweeping them; harvesting: faster, its arm out, a green flash);
     • free: back at its dock (planterLayout.ts dockSpot), bobbing.
   It is not in the walls or the walk grid: the characters are never blocked by it.

   ITS LOOK is a PLACEHOLDER behind one function, `makeFarmBotPlaceholder()` (HD Retro Sci-Fi: a rounded cream shell,
   graphite base and visor, neon cyan and orange accents), so the Environment agent's final `makeFarmBot` can replace it
   by returning the same FarmBotModel. Its geometries and materials are made once and shared by every bot.
   ===================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CareerContext } from './careerLink';
import { botAt, type BotState, type ProductionReport } from '../../career/economy';
import type { BedPlace } from './farmBeds';
import { axes } from './planterLayout';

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

// ---- WHERE THEY ARE (pure: tests) -----------------------------------------------------------------------------------------

/** GAME TUNING (metres): a working bot's root over the ground (over the tallest crops), and its cruising height between jobs. */
export const WORK_Y = 0.85, CRUISE_Y = 1.25;
/** GAME TUNING: how fast it turns (rad/s) and eases up or down (1/s); a harvest's green flash (seconds). */
export const BOT_TURN = 5, BOT_CLIMB = 4, FLASH_SECONDS = 2.4;

/** A crew member's place along a planter (planter-local x): the length shared out among the crew. */
export function crewSlot(index: number, crew: number, w: number): number {
  const n = Math.max(1, crew);
  return -w / 2 + ((index + 0.5) / n) * w;
}

// ---- THE BOTS IN THE PLOT ---------------------------------------------------------------------------------------------------

class BotActor {
  readonly model: FarmBotModel;
  readonly beam: THREE.Mesh;
  x = 0; z = 0; y = 0; yaw = Math.PI;
  /** what it was shown doing last frame */
  doing: 'dock' | 'fly' | 'work' = 'dock';
  place: BedPlace | null = null;
  kind: 'harvest' | 'plant' | null = null;
  flash = 0;
  t = 0;

  constructor(readonly id: string, beamGeo: THREE.BufferGeometry, beamMat: THREE.Material) {
    this.model = makeFarmBotPlaceholder();
    this.model.root.name = `farm ${id}`;
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.visible = false;
    this.beam.renderOrder = 5;
    this.beam.name = `${id} scan beam`;
  }

  dispose(): void {
    this.beam.removeFromParent();
    this.model.dispose();
  }
}

/** Every bot the career owns, in the plot, shown as the economy has it. */
export class FarmBots {
  private readonly group = new THREE.Group();
  private readonly actors = new Map<string, BotActor>();
  private readonly beamGeo: THREE.ConeGeometry;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private places: readonly BedPlace[] = [];
  private time = 0;

  constructor(private readonly ctx: CareerContext) {
    this.group.name = 'career farm bots';
    // (the scan beam: a thin cone, its tip at the emitter, 1 m long down +z: scaled to its length and pointed each frame)
    this.beamGeo = new THREE.ConeGeometry(0.09, 1, 14, 1, true);
    this.beamGeo.rotateX(-Math.PI / 2);
    this.beamGeo.translate(0, 0, 0.5);
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0x5ff5e6, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    ctx.world.add(this.group);
    this.sync();
  }

  /** The planters as they stand now (the farm tells it whenever they change). */
  setPlaces(places: readonly BedPlace[]): void { this.places = places; }

  /** The bots drawn as the economy has them (one each, in the order bought). */
  sync(): void {
    const eco = this.ctx.economy;
    for (const b of eco.bots) {
      if (this.actors.has(b.id)) continue;
      const a = new BotActor(b.id, this.beamGeo, this.beamMat);
      const p = botAt(b, Date.now());
      a.x = p.x; a.z = p.z;
      this.actors.set(b.id, a);
      this.group.add(a.model.root, a.beam);
    }
    for (const [id, a] of this.actors) if (!eco.bots.some((b) => b.id === id)) { a.dispose(); this.actors.delete(id); }
  }

  /** The economy's production: each bot that helped a harvest shows it with a green flash. */
  production(report: ProductionReport): void {
    for (const h of report.harvests) for (const id of h.bots ?? []) { const a = this.actors.get(id); if (a) a.flash = FLASH_SECONDS; }
  }

  frame(dt: number, now: number): void {
    this.time += dt;
    const eco = this.ctx.economy;
    for (const b of eco.bots) {
      const a = this.actors.get(b.id);
      if (a) this.show(a, b, now, dt);
    }
  }

  /** One bot, where and as the economy has it now. */
  private show(a: BotActor, b: BotState, now: number, dt: number): void {
    const eco = this.ctx.economy, m = a.model;
    const job = b.job ? eco.jobs.find((j) => j.id === b.job) : undefined;
    const place = job ? this.places.find((p) => p.id === job.planter) ?? null : null;
    const flying = now < b.arriveAt;
    let tx: number, tz: number, ty: number, face: number | null = null;
    const at = botAt(b, now);
    if (place && job) {
      // (its own place along the planter: the crew shares the length; on the way, eased toward it from the planter's middle)
      const crew = eco.bots.filter((o) => o.job === job.id), i = Math.max(0, crew.indexOf(b));
      const ax = axes(place.yaw), along = crewSlot(i, crew.length, place.w - 0.4);
      const k = flying ? Math.max(0, Math.min(1, (now - b.leftAt) / Math.max(1, b.arriveAt - b.leftAt))) : 1;
      tx = at.x + ax.ux * along * k; tz = at.z + ax.uz * along * k;
      a.place = place; a.kind = job.kind;
      if (!flying) face = place.yaw + Math.PI / 2;
    } else { tx = at.x; tz = at.z; a.place = null; a.kind = null; }
    // (height: cruising between places, working over its planter, resting at its dock)
    const span = Math.hypot(b.toX - b.fromX, b.toZ - b.fromZ);
    if (flying && span > 1.2) ty = CRUISE_Y;
    else ty = place ? WORK_Y : 0;
    a.doing = flying ? 'fly' : place ? 'work' : 'dock';
    const dx = tx - a.x, dz = tz - a.z;
    if (Math.hypot(dx, dz) > 0.01 && a.doing !== 'work') face = Math.atan2(dx, dz);
    a.x = tx; a.z = tz;
    a.y += (ty - a.y) * Math.min(1, dt * BOT_CLIMB);
    if (face === null) face = a.doing === 'dock' ? Math.PI : a.yaw;
    let turn = face - a.yaw;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    a.yaw += Math.sign(turn) * Math.min(Math.abs(turn), BOT_TURN * dt);
    a.t += dt;
    a.flash = Math.max(0, a.flash - dt);
    const working = a.doing === 'work' && !!a.place;
    const harvesting = working && a.kind === 'harvest';
    // (working: a little slide along its share of the planter as the beam sweeps)
    const slide = working && a.place ? Math.sin(a.t * (harvesting ? 2.4 : 1.2)) * 0.25 : 0;
    const sx = working && a.place ? axes(a.place.yaw).ux * slide : 0, sz = working && a.place ? axes(a.place.yaw).uz * slide : 0;
    m.root.position.set(a.x + sx, a.y, a.z + sz);
    m.root.rotation.y = a.yaw;
    m.body.position.y = BOT_HOVER + Math.sin(this.time * 2.6 + a.x) * 0.025;
    m.body.rotation.z = a.doing === 'fly' ? 0 : Math.sin(this.time * 1.3) * 0.04;
    m.body.rotation.x = a.doing === 'fly' ? 0.12 : working ? 0.35 : 0;
    const armOut = harvesting ? 1 : working ? 0.45 : 0;
    m.arm.rotation.x += ((armOut ? -0.9 * armOut + Math.sin(a.t * 7) * 0.25 * armOut : 0.9) - m.arm.rotation.x) * Math.min(1, dt * 8);
    const pulse = 1 + Math.sin(this.time * 9) * 0.12 + (a.doing === 'fly' ? 0.25 : 0);
    m.thruster.scale.set(pulse, 1, pulse);
    // THE BEAM: from its emitter down onto the plants under it, sweeping
    a.beam.visible = working || a.flash > 0;
    if (a.beam.visible) {
      m.root.updateMatrixWorld(true);
      const from = new THREE.Vector3();
      m.emitter.getWorldPosition(from);
      const p = a.place, ax = p ? axes(p.yaw) : { vx: 0, vz: 1 };
      const across = p ? Math.sin(a.t * 1.7) * (p.d / 2 - 0.15) : 0;
      const to = new THREE.Vector3(a.x + sx + ax.vx * across + Math.sin(a.t * 3.1) * 0.15, 0.45, a.z + sz + ax.vz * across);
      a.beam.position.copy(from);
      a.beam.lookAt(to);
      const wide = harvesting || a.flash > 0 ? 1.4 : 1;
      a.beam.scale.set(wide, wide, from.distanceTo(to));
      (a.beam.material as THREE.MeshBasicMaterial).color.setHex(a.flash > 0 && (a.flash % 0.6) < 0.3 ? 0x9dff6a : 0x5ff5e6);
    }
  }

  /** For the browser check and the lead: each bot's place and what it is doing. */
  debug(): { id: string; x: number; z: number; y: number; doing: string; bed: string | null }[] {
    return [...this.actors.values()].map((a) => ({ id: a.id, x: +a.x.toFixed(2), z: +a.z.toFixed(2), y: +a.y.toFixed(2), doing: a.doing, bed: a.place?.id ?? null }));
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
