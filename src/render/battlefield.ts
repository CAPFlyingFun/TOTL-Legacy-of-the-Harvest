/* =====================================================================
   Battlefield — the Three.js scene for one match.
   Reads a Match every frame and mirrors it in 3D. Never changes game
   state. One scene + one renderer, shared by both camera views.

   Draw-call budget (v0.3.0): room ~9, territory 1, each base ~10,
   commander ~11. Showcase models add ~9 per model.
   v0.3.30 (EXPERIMENTAL, dev menu → View → Human characters): the
   commanders can be drawn as Mary and John (humanUnits.ts); the robot
   models stay, shown whenever the humans are off or not loaded.
   ===================================================================== */
import * as THREE from 'three';
import { poseTower, towerFeet, seatBackOf } from './towerModel';
import { CONFIG, TEAM, type TeamId } from '../sim/config';
import { traceShot, type Projectile } from '../sim/combat';
import type { Match, Entity } from '../sim/match';
import type { Commander } from '../sim/commander';
import { CameraRig, type ViewMode } from './cameraRig';
import { SeeThrough } from './seeThrough';
import { TerritoryLayer } from './territory';
import { buildRoom } from './room';
import { ModelLibrary, animateUnit, BASE_FLOOR_H, BASE_ROOF_Y, BASE_ROOF_T, type UnitKind } from './models';
import { CombatEffects, type ShotLook } from './effects';
import { EquipmentView } from './equipmentView';
import { HumanUnits } from './humanUnits';
import { CombatOverlay } from './combatOverlay';
import { IndicatorRings, ammoRingColor, ammoRingProgress } from './indicatorRings';
import { RING_PX, TierMemory, type Rect } from './indicatorDetail';
import { visual } from '../ui/visualSettings';
import { UNITS_PER_METRE } from '../characters/humanMath';
import { PreBattleStage, type PreDesign } from './preBattle';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OverlaySprites } from './overlaySprites';
import { ReloadTablesView } from './reloadTablesView';
import { own, release } from './release';
import { sound } from '../audio/sound';
import { hearMatch, distanceLevel } from '../audio/matchSounds';
import { routineStep } from '../sim/reloadTables';
import { ArenaWorld } from './arenaWorld';

const SCRATCH = new THREE.Vector3();
const MUZZLE = new THREE.Vector3();

/** Rotate angle `from` toward `to` along the short way, easing at `rate` per second. */
export function turnToward(from: number, to: number, dt: number, rate: number): number {
  let d = to - from;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return from + d * (1 - Math.exp(-rate * dt));
}

/*
 * v0.3.46 (Option D): characters no longer have an overhead ammo bar or a
 * team-coloured ground ring. Every shooter (characters, turrets, cannons)
 * gets ONE ammo / reload ring on the floor (indicatorRings.ts), equipment
 * gets one compact HP bar (combatOverlay.ts).
 */
const CHAR_RING_R = 22;   // world units, around the feet

/** Room coordinates (x, y) → Three.js world (x, 0, z). */
const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, y);

export type Quality = 'Low' | 'Medium' | 'High' | 'Ultra';

export class Battlefield {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  readonly territory = new TerritoryLayer();
  readonly models = new ModelLibrary();
  readonly effects = new CombatEffects();
  /** v0.3.27: deployed turrets / shield walls and the placement preview. */
  readonly equipmentView = new EquipmentView();
  /** v0.3.75 the reload tables, and the player's 🍊 / 🥬 way to one */
  readonly tablesView = new ReloadTablesView();
  /** v0.3.30: the commanders as human characters (experimental; off by default) */
  readonly humans = new HumanUnits(import.meta.env.BASE_URL);
  /** v0.3.31: screen-space HP bars and cumulative floating numbers (HTML over the canvas). */
  readonly overlay: CombatOverlay;
  /** The equipment whose panel is open (its bar shows HP numbers). */
  selectedUid = 0;
  /** v0.3.46: the competitor whose panel is open (index in match.commanders, -1 = none). */
  selectedComp = -1;
  /** v0.3.46: ammo / reload rings on the floor (one draw call). */
  readonly rings = new IndicatorRings();
  private ringTiers = new TierMemory();
  private safeRects: Rect[] = [];
  private safeAge = -1e9;
  private right = new THREE.Vector3();
  private tp = new THREE.Vector3();
  /** Aim to show this frame (set by the game), in room coords. */
  aim: { x: number; y: number } | null = null;
  private match: Match | null = null;
  private matchLayer = new THREE.Group();
  private commander: THREE.Group | null = null;
  private showcase: THREE.Group | null = null;
  private brush: THREE.Mesh;
  private clock = 0;
  private shownFacing: number | null = null;
  private others: { cm: Commander; obj: THREE.Group; bar: THREE.Group; fill: THREE.Mesh; facing: number }[] = [];
  private quality: Quality = 'High';
  stats = { drawCalls: 0, triangles: 0, frameMs: 0 };
  /** v0.3.59 the pre-battle screen's 3D: the competitors on the chosen picture (preBattle.ts) */
  readonly pre: PreBattleStage;
  private canvasHome: { parent: Node; next: Node | null } | null = null;
  /**
   * v0.3.59: the pre-battle screen on (the canvas moved over the loading screen, full screen, drawing the picture) or
   * off (the canvas back in the arena, its own size again).
   */
  presentOn(design: PreDesign, cinematic: boolean): void {
    if (this.pre.on) return;
    const c = this.canvas;
    this.canvasHome = { parent: c.parentNode!, next: c.nextSibling };
    c.classList.add('pre-canvas');
    document.body.appendChild(c);
    this.pre.begin(design, cinematic);
  }
  presentOff(): void {
    if (!this.pre.on && !this.canvasHome) return;
    this.pre.end();
    const c = this.canvas, home = this.canvasHome;
    c.classList.remove('pre-canvas', 'on');
    if (home) home.parent.insertBefore(c, home.next && home.next.parentNode === home.parent ? home.next : null);
    this.canvasHome = null;
    this.humans.presenting = false;
    this.rig.changed = true;
  }

  /**
   * v0.3.121 THE SHARED LIVE BODY, OPENED AT STARTUP (Joshua: "Initialize the shared live CCBS body... Wait until the live
   * model is fully initialized and ready, not just downloaded"): opened when she will be live (the player family's woman,
   * Aurora, pregnant -- or a pregnant player look in matches), as v0.3.78 did 1.5 s after launch; resolves true once her
   * Character Builder room has her body and outfit in and the cloth settled (ccbsRoom.ts, PocketForge's ready), false when
   * no live body is wanted or it could not open. Kept running between matches afterwards (liveSession.ts).
   */
  async warmLive(onStage?: (stage: string) => void): Promise<boolean> {
    try {
      const want = await this.liveWant();
      if (!want) return false;
      const ls = await import('../characters/live/liveSession');
      await ls.warmLiveBody(this.renderer, want.belly, true, onStage);
      return true;
    } catch { return false; }   // (a match opens it again)
  }
  /** v0.3.121 will a live body be opened at startup (and at which belly), or null */
  async liveWant(): Promise<{ belly: number } | null> {
    const [hs, pr] = await Promise.all([import('../characters/humanSettings'), import('../characters/profiles')]);
    const h = hs.loadHumanSettings(), me = h.player;
    // (v0.3.103: the live one is the player family's woman, Aurora, in matches and the Homestead alike)
    const aurora = pr.loadProfiles()['sterling-aurora'].appearance;
    return aurora.pregnant ? { belly: aurora.belly } : h.on && hs.HAS_BELLY[me.character] && me.pregnant ? { belly: me.belly } : null;
  }

  /** v0.3.123 the arena's sky and stadium, and the lights it sets */
  readonly world = new ArenaWorld();
  private skyLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private flood!: THREE.AmbientLight;
  /** v0.3.123 each frame: the sky, sun, moon and floodlights at the match's hour (x1); the sky only with the 3D camera */
  private stepWorld(dt: number): void {
    const m = this.match;
    if (!m) return;
    this.world.update(m.clock.hour, dt);
    const L = this.world.light, room = CONFIG.room;
    this.skyLight.color.copy(L.hemiSky); this.skyLight.groundColor.copy(L.hemiGround); this.skyLight.intensity = L.hemiIntensity;
    this.sunLight.color.copy(L.sunColour); this.sunLight.intensity = L.sunIntensity;
    this.sunLight.position.set(room.width / 2 + L.sunDir.x * 1500, L.sunDir.y * 1500, room.height / 2 + L.sunDir.z * 1500);
    this.flood.intensity = L.flood;
    this.world.skyMesh.visible = this.rig.camera instanceof THREE.PerspectiveCamera;
  }

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.humans.renderer = this.renderer;   // v0.3.56: the live body compiles its (never drawn) materials with it
    // v0.3.78 (Joshua): her live body opened at launch (when you play a pregnant woman), kept for every match --
    //   v0.3.121 by the startup loading sequence (pwa/boot.ts warmLive below), which waits until she is ready
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x081523);
    this.overlay = new CombatOverlay(canvas.parentElement ?? document.body, canvas);
    this.renderer.info.autoReset = false;   // (v0.3.58: reset once a frame, the picture takes three passes)
    this.overlay.gl = true;

    const room = CONFIG.room;
    this.rig = new CameraRig(room.width, room.height);

    // Reflections for metal parts: a small studio environment, generated ONCE at
    // startup (no per-frame cost). Without it, metallic armour renders almost black.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();
    this.pre = new PreBattleStage(this.scene.environment);

    // Lighting: cheap hemisphere fill + one sun. No shadow maps (blob shadows instead).
    const sky = new THREE.HemisphereLight(0xcfe6ff, 0x1c2b3a, 1.1);
    sky.layers.enableAll();   // (v0.3.58: the lights light both passes: the world and the characters)
    this.scene.add(sky);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
    sun.layers.enableAll();
    sun.position.set(-500, 1200, 400);
    this.scene.add(sun, sun.target);
    sun.target.position.set(room.width / 2, 0, room.height / 2);
    // v0.3.123 the sky and the stadium (arenaWorld.ts): the sun by day, the moon by night at the match's hour, and the
    //   floodlights' fill at night; the lights above are set from it each frame
    this.skyLight = sky; this.sunLight = sun;
    this.flood = new THREE.AmbientLight(0xe8f0ff, 0);
    this.flood.layers.enableAll();
    this.scene.add(this.flood, this.world.group, this.world.skyMesh);

    this.room = buildRoom();
    this.scene.add(this.room, this.territory.mesh, this.matchLayer, this.effects.group, this.equipmentView.group, this.tablesView.group, this.rings.mesh);

    // Dev paint-brush outline
    this.brush = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false })
    );
    this.brush.renderOrder = 10;
    this.brush.visible = false;
    this.scene.add(this.brush);
  }

  /** Match the canvas size and pixel density to its box on screen. */
  resize(): boolean {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const dprCap = { Low: 1, Medium: 1.5, High: 2, Ultra: 3 }[this.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    if (this.renderer.getPixelRatio() !== dpr) this.renderer.setPixelRatio(dpr);
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== Math.round(r.width) || size.y !== Math.round(r.height)) {
      this.renderer.setSize(Math.round(r.width), Math.round(r.height), false);
      this.rig.changed = true;
    }
    this.rig.setViewport(r.width, r.height);
    return true;
  }

  setQuality(q: Quality): void { if (q !== this.quality) { this.quality = q; this.rig.changed = true; } }
  setColorblind(on: boolean): void { this.territory.setColorblind(on); }
  setView(mode: ViewMode): void { this.rig.setMode(mode); }

  /* ---- v0.3.44 base canopy: step up onto the floor, fade the roof over your character ---- */
  private baseRoofs: { b: Entity; roof: THREE.Object3D; op: number; tower?: boolean }[] = [];
  /** v0.3.92 a competitor sitting (or sitting down / standing up) in her tower: the seat's top, the joystick, the console, and how far the seat is slid back for her */
  private seatOf(cm: Commander): { w: number; top: number; stick: THREE.Vector3; console: THREE.Vector3; back: number; facing: number } | null {
    if (cm.sit <= 0 || !this.match) return null;
    const v = this.towerViews.find(t => t.team === cm.team);
    if (!v) return null;
    v.obj.updateMatrixWorld(true);
    const seat = v.obj.getObjectByName('seat'), stick = v.obj.getObjectByName('joystick');
    if (!seat || !stick) return null;
    const top = seat.getWorldPosition(new THREE.Vector3()).y + seat.userData.height;
    // (v0.3.94 her right hand on the side stick's knob, her left on the left armrest)
    const knob = stick.localToWorld(new THREE.Vector3(0, 6.6, 0));
    const rest = v.obj.getObjectByName('restL');
    const con = rest ? rest.getWorldPosition(new THREE.Vector3()) : knob.clone();
    return { w: cm.sit, top, stick: knob, console: con, back: seatBackOf(this.humans.lookOf(cm)), facing: this.match.towerOf(cm.team).seatFacing };
  }
  /** v0.3.92 move each tower's lift, doors, launcher and seat (its operator's seat slid back for her belly) */
  private poseTowers(): void {
    const m = this.match;
    if (!m) return;
    for (const v of this.towerViews) {
      const T = m.towerOf(v.team as 1 | 2);
      const op = T.launcher.operator >= 0 ? m.commanders[T.launcher.operator] : m.commanders.find(c => c.team === v.team && c.tw.at !== 'ground');
      poseTower(v.obj, T.lift.y, T.lift.doors, T.launcher.yaw, T.frame.m, op ? seatBackOf(this.humans.lookOf(op)) : 0, T.launcher.dist);
    }
  }
  /** v0.3.92 each HQ's tower (its lift, doors, launcher and seat are moved each frame) */
  private towerViews: { team: number; obj: THREE.Object3D }[] = [];
  /** v0.3.54: anything solid between the 3D camera and your character goes see-through (seeThrough.ts) */
  readonly seeThrough = new SeeThrough();
  private room!: THREE.Object3D;
  private baseGroups: THREE.Object3D[] = [];
  private readonly seePts: THREE.Vector3[] = [];
  private lifts = new Map<Entity, number>();
  /** Is (x, y) on this base's floor? */
  private onBase(b: Entity, x: number, y: number): boolean {
    const g = CONFIG.grid, l = g.originX + b.col! * g.tile, t = g.originY + b.row! * g.tile;
    return x >= l && x <= l + b.w! * g.tile && y >= t && y <= t + b.h! * g.tile;
  }
  /** How high a character stands (0 on the ground, the floor's height on a base) — eased so it steps up, not snaps. */
  private liftOf(e: Entity, x: number, y: number, dt: number): number {
    // v0.3.92 in the tower: the cab's floor while she rides (or steps in / out), else the room's floor; no easing (the
    //   ride itself is smooth, and her feet stay on the cab's floor)
    const cm = e.kind === 'commander' && this.match ? this.match.commanders.find(c => c.entity === e) : undefined;
    if (cm && cm.tw.at !== 'ground') { const h = towerFeet(cm, this.match!.towerOf(cm.team), x, y); this.lifts.set(e, h); return h; }
    const want = this.match && this.match.bases.some(b => this.onBase(b, x, y)) ? BASE_FLOOR_H : 0;
    const was = this.lifts.get(e) ?? want;
    const now = was + (want - was) * Math.min(1, dt * 14);
    this.lifts.set(e, now);
    return now;
  }
  /**
   * Roofs go see-through while your character is under them (so you can see yourself).
   * v0.3.47: also while a roof stands between the camera and either competitor
   * (like the leaves and buildings in Anthill Airways) — Settings → General →
   * See-through roofs: when it hides a character (default) · only under it · off.
   * Only the roof fades; pillars and floor stay solid.
   */
  private fadeRoofs(px: number, py: number, dt: number): void {
    const mode = visual.roofs, m = this.match;
    for (const r of this.baseRoofs) {
      let see = mode !== 'off' && this.onBase(r.b, px, py) && (!r.tower || (!!m && m.player.tw.at !== 'ground'));
      // (v0.3.92 the tower's roof: over your character up in the tower; or hiding anyone up there from the camera)
      if (!see && r.tower && mode === 'hidden' && m) see = m.commanders.some(cm => cm.tw.at !== 'ground' && cm.team === r.b.team);
      if (!see && !r.tower && mode === 'hidden' && m) see = m.commanders.some(cm => {
        const dp = m.drawPos(cm.entity), lift = this.lifts.get(cm.entity) ?? 0;
        return this.roofHides(r.b, dp.x, lift, dp.y);
      });
      const want = see ? 0.22 : 1;
      r.op += (want - r.op) * Math.min(1, dt * 8);
      for (const mat of r.roof.userData.mats as THREE.Material[]) { mat.opacity = r.op; mat.depthWrite = r.op > 0.99; }
    }
  }

  private roofBox = new THREE.Box3();
  private ray = new THREE.Ray();
  private camPos = new THREE.Vector3();
  private hit = new THREE.Vector3();
  private pt = new THREE.Vector3();
  /** v0.3.47: is any of a character's feet / chest / head hidden behind this base's roof from the camera? */
  roofHides(b: Entity, x: number, lift: number, y: number): boolean {
    const g = CONFIG.grid, l = g.originX + b.col! * g.tile, t = g.originY + b.row! * g.tile;
    this.roofBox.min.set(l - 3, BASE_ROOF_Y, t - 3);
    this.roofBox.max.set(l + b.w! * g.tile + 3, BASE_ROOF_Y + BASE_ROOF_T + 6, t + b.h! * g.tile + 3);   // + the badge / rim
    const cam = this.rig.camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
    cam.getWorldPosition(this.camPos);
    for (const h of [4, 36, 64]) {
      this.pt.set(x, lift + h, y);
      if ((cam as THREE.OrthographicCamera).isOrthographicCamera) {
        // straight-down view: the ray goes back along the view direction
        cam.getWorldDirection(this.ray.direction).negate();
        this.ray.origin.copy(this.pt);
        if (this.ray.intersectBox(this.roofBox, this.hit)) return true;
      } else {
        this.ray.origin.copy(this.pt);
        this.ray.direction.copy(this.camPos).sub(this.pt);
        const dist = this.ray.direction.length();
        this.ray.direction.divideScalar(dist || 1);
        if (this.ray.intersectBox(this.roofBox, this.hit) && this.hit.distanceTo(this.pt) < dist) return true;
      }
    }
    return false;
  }

  /** Build 3D objects for a new match (bases + commander). */
  setMatch(match: Match | null): void {
    this.match = match;
    this.territory.setGrid(match ? match.grid : null);
    // v0.3.104 the last match's own 3D given back to the graphics chip (render/release.ts): its HQs, the competitors'
    //   HP bars (the dev showcase's models are the library's, kept)
    for (const o of this.matchLayer.children) if (o !== this.showcase) release(o);
    for (const o of this.others) release(o.bar);
    this.matchLayer.clear();
    this.commander = null;
    this.others = [];
    this.shownFacing = null;
    this.effects.clear();
    this.equipmentView.clear();
    this.tablesView.setMatch(match);
    this.overlay.setMatch(match);
    if (!match) { this.humans.setMatch(null, this.matchLayer); return; }

    this.baseRoofs = [];
    this.towerViews = [];
    this.baseGroups = [];
    this.seeThrough.clear();
    this.lifts.clear();
    for (const b of match.bases) {
      const base = this.models.createBase(b.team, b.w!, b.h!);
      base.position.copy(toWorld(b.x, b.y));
      this.matchLayer.add(base);
      this.baseGroups.push(base);
      const roof = base.getObjectByName('roof');
      if (roof) this.baseRoofs.push({ b, roof, op: 1 });
      // v0.3.92 the tower's roof fades too, over your character in the tower (or hidden behind it)
      const troof = base.getObjectByName('towerRoof');
      if (troof) this.baseRoofs.push({ b, roof: troof, op: 1, tower: true });
      const tw = base.getObjectByName('tower');
      if (tw) this.towerViews.push({ team: b.team, obj: tw });
    }

    const c = match.commander;
    this.commander = this.models.createUnit('commander', c.team, { ring: false });   // v0.3.29: one ground ring (effects)
    this.matchLayer.add(this.commander);
    // v0.3.46: no overhead bar on characters

    // v0.3.18: every other commander (the Lettuce bot) gets its own model + HP bar
    this.others = [];
    for (const cm of match.commanders) {
      // (v0.3.88: every competitor gets one, yours too, hidden while you control it: switching moves `commander` on)
      const obj = this.models.createUnit('commander', cm.team, { ring: false });
      const hb = this.makeHpBar();   // kept off the scene (v0.3.46)
      this.matchLayer.add(obj);
      this.others.push({ cm, obj, bar: hb.group, fill: hb.fill, facing: cm.entity.facing || 0 });
    }
    if (this.showcase) this.matchLayer.add(this.showcase);
    this.humans.setMatch(match, this.matchLayer);
    this.rig.changed = true;
  }

  private makeHpBar(color = 0xa1ef64): { group: THREE.Group; fill: THREE.Mesh } {
    const g = new THREE.Group();
    const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 5), new THREE.MeshBasicMaterial({ color: 0x101c23, depthTest: false }));
    const fillGeo = new THREE.PlaneGeometry(40, 4);
    fillGeo.translate(20, 0, 0); // grow from the left edge
    const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color, depthTest: false }));
    fill.position.set(-20, 0, 0.1);
    back.renderOrder = 20; fill.renderOrder = 21;
    g.add(back, fill);
    own(g, back.geometry, back.material as THREE.Material, fillGeo, fill.material as THREE.Material);   // (v0.3.104 let go with its match)
    return { group: g, fill };
  }

  /** Dev: line up every model so they can be inspected in both views. */
  setShowcase(on: boolean): void {
    if (this.showcase) { this.matchLayer.remove(this.showcase); this.showcase = null; }
    if (!on) { this.rig.changed = true; return; }
    const g = new THREE.Group();
    const kinds: UnitKind[] = ['commander', 'infantry', 'buzz-saw'];
    const cx = CONFIG.room.width / 2, z0 = CONFIG.room.height * 0.42;
    [TEAM.ORANGE, TEAM.LETTUCE].forEach((team, row) => kinds.forEach((kind, i) => {
      const u = this.models.createUnit(kind, team, { ring: kind === 'commander' });
      u.position.set(cx + (i - 1) * 130 + (row ? 0 : 0), 0, z0 + row * 130);
      u.rotation.y = Math.PI * 0.85;
      g.add(u);
    }));
    this.showcase = g;
    this.matchLayer.add(g);
    this.rig.changed = true;
  }
  get showcaseOn(): boolean { return !!this.showcase; }

  setBrush(p: { x: number; y: number; radius: number; team: number } | null): void {
    this.brush.visible = !!p;
    if (p) {
      this.brush.position.copy(toWorld(p.x, p.y, 3));
      this.brush.scale.setScalar(p.radius);
      (this.brush.material as THREE.MeshBasicMaterial).color.setHex(p.team === 1 ? 0xffb94a : p.team === 2 ? 0x9ae955 : 0xc4d5e2);
    }
    this.rig.changed = true;
  }

  /** World point (room x, height, room y) → pixel on the arena canvas, or null if behind the camera. */
  /**
   * v0.3.33: where a new shot is DRAWN from and how far it goes before it
   * comes down — the muzzle of whoever fired it (human's weapon, turret or
   * cannon barrel; a robot's gun height otherwise) and the end of its path as
   * the simulation will play it (traceShot, or a shell's landing point).
   * Visual only: the simulated projectile is not touched.
   */
  private shotLook(p: Projectile): ShotLook | null {
    const m = this.match;
    if (!m) return null;
    const sx = p.x - p.dx * p.traveled, sy = p.y - p.dy * p.traveled;
    // v0.3.92 from the tower's rooftop launcher: from its muzzle, up high, down along its line to where it lands
    if (p.high) {
      // (v0.3.94: drawn from the barrel's real tip, the launcher tipped toward its aim)
      const v = this.towerViews.find(t => t.team === p.team), mz = v?.obj.getObjectByName('launcherMuzzle');
      if (mz) { const w = mz.getWorldPosition(new THREE.Vector3()); return { ox: w.x, oy: w.z, oh: w.y, sx, sy, end: p.maxRange }; }
      return { ox: sx, oy: sy, oh: p.high, sx, sy, end: p.maxRange };
    }
    let mz: THREE.Vector3 | null = null;
    if (p.src) mz = this.equipmentView.muzzleOf(p.src, MUZZLE);
    else if (p.by !== undefined && p.by >= 0 && m.commanders[p.by]) mz = this.humans.muzzleOf(m.commanders[p.by], MUZZLE);
    const ox = mz ? mz.x : sx + p.dx * 16, oy = mz ? mz.z : sy + p.dy * 16, oh = mz ? mz.y : 32;
    let end = p.maxRange;
    if (!p.lob) {
      const stop = traceShot(sx, sy, p.dx, p.dy, p.team as TeamId, p.atk, m.grid, m.locked, p.maxRange, m.equipment.teamAt);
      end = Math.max(8, Math.hypot(stop.x - sx, stop.y - sy));
    }
    return { ox, oy, oh, sx, sy, end };
  }

  /**
   * v0.3.46: how big one arena tile looks on screen (CSS px) at a world spot,
   * measured along the camera's own right-hand direction (works at any yaw,
   * tilt, zoom and in 2D). Decides each indicator's detail tier.
   */
  tilePx(x: number, h: number, y: number): number {
    this.right.setFromMatrixColumn(this.rig.camera.matrixWorld, 0).normalize();
    const T = CONFIG.grid.tile;
    const a = this.toScreen(x, h, y);
    this.tp.set(x, h, y).addScaledVector(this.right, T);
    const b = this.toScreen(this.tp.x, this.tp.y, this.tp.z);
    return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  }

  /** v0.3.46: arena toolbar and labels (overlay coords) — bars never sit under them. Re-measured twice a second. */
  private safeAreas(_dt: number): Rect[] {
    const now = performance.now();   // real time: the toolbar can change while the match is paused
    if (now - this.safeAge < 500) return this.safeRects;
    this.safeAge = now;
    const wrap = this.overlay.root.parentElement;
    if (!wrap || typeof wrap.querySelectorAll !== 'function') return this.safeRects = [];
    const w = wrap.getBoundingClientRect(), out: Rect[] = [];
    for (const el of Array.from(wrap.querySelectorAll<HTMLElement>('.map-tools button, #arena-label'))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      out.push({ x: r.left - w.left - 2, y: r.top - w.top - 2, w: r.width + 4, h: r.height + 4 });
    }
    return this.safeRects = out;
  }

  /** v0.3.46: one floor ring per shooter + the dashed ring on the selected thing. */
  private updateRings(_dt: number): void {
    const m = this.match, R = this.rings;
    R.begin();
    if (!m || m.phase !== 'running') { R.end(); return; }
    const T = CONFIG.grid.tile, keep = new Set<string | number>();
    const tierAt = (key: string | number, x: number, h: number, y: number) => {
      const px = this.tilePx(x, h, y);
      keep.add(key);
      return { tier: visual.adaptive ? this.ringTiers.get(key, px) : 1, ppu: Math.max(1e-3, px / T) };
    };
    for (const e of m.equipment.list) {
      if (e.gone) continue;
      const sel = e.uid === this.selectedUid;
      const r = Math.max(e.w, e.h) * T / 2 * Math.SQRT2 + 3;   // just outside the footprint's corners
      const { tier, ppu } = tierAt(e.uid, e.x, 0, e.y);
      if (e.weapon && visual.rings && (visual.oppIndicators || e.team === m.you || sel)) {
        const a = ammoRingProgress(e.weapon);
        R.add({ x: e.x, y: e.y, h: 0, r, progress: a.progress, color: ammoRingColor(a.progress, a.reloading), strokePx: RING_PX[tier], pxPerUnit: ppu });
      }
      if (sel) R.add({ x: e.x, y: e.y, h: 0, r: r + (RING_PX[tier] + 5) / ppu, progress: 1, color: 0xffffff, strokePx: 1.8, pxPerUnit: ppu, dashed: true });
    }
    m.commanders.forEach((cm, i) => {
      const en = cm.entity, dp = m.drawPos(en), h = this.lifts.get(en) ?? 0;
      const { tier, ppu } = tierAt(`c${i}`, dp.x, h, dp.y);
      if (visual.rings && (visual.oppIndicators || cm.team === m.you || this.selectedComp === i)) {
        const a = ammoRingProgress(cm.weapon);
        R.add({ x: dp.x, y: dp.y, h, r: CHAR_RING_R, progress: a.progress, color: ammoRingColor(a.progress, a.reloading), strokePx: RING_PX[tier] + 0.4, pxPerUnit: ppu });
      }
      if (this.selectedComp === i) R.add({ x: dp.x, y: dp.y, h, r: CHAR_RING_R + (RING_PX[tier] + 5) / ppu, progress: 1, color: 0xffffff, strokePx: 1.8, pxPerUnit: ppu, dashed: true });
    });
    this.ringTiers.forget(keep);
    R.end();
  }

  toScreen(x: number, h: number, y: number): { x: number; y: number } | null {
    const v = SCRATCH.set(x, h, y).project(this.rig.camera);   // v0.3.31: no allocation (called for every bar / number each frame)
    if (v.z > 1) return null;
    // v0.3.53: nothing for what is behind the camera or well off the picture (the close cameras: a bar was pinned to an edge)
    if (this.rig.onCharacter && (Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.15 || v.z < -1)) return null;
    return { x: (v.x + 1) / 2 * this.rig.viewW, y: (1 - v.y) / 2 * this.rig.viewH };
  }

  private readonly subjectHead = new THREE.Vector3();
  private readonly subjectEye = new THREE.Vector3();
  /** v0.3.58: the HP bars, % and floating numbers, drawn inside the 3D picture (overlaySprites.ts) */
  readonly sprites = new OverlaySprites();
  /**
   * v0.3.58 THE PICTURE IN THREE PASSES (characters in front of every bar and number): the world (layer 0); the bars and
   * numbers over it; then the characters (layer 1) against the world's depth, so walls still hide them and they cover
   * whatever bar or number is behind them.
   */
  private draw(): void {
    const r = this.renderer, cam = this.rig.camera;
    for (const o of this.characterRoots()) o.traverse(n => { if (n.layers.mask !== 2) n.layers.set(1); });
    r.info.reset();
    r.autoClear = false;
    r.clear();
    cam.layers.set(0);
    r.render(this.scene, cam);
    const ox = this.canvas.offsetLeft, oy = this.canvas.offsetTop;
    this.sprites.setSize(this.rig.viewW, this.rig.viewH, r.getPixelRatio());
    this.sprites.sync((function* (list) { for (const s of list) yield { ...s, x: s.x - ox, y: s.y - oy }; })(this.overlay.sprites()));
    if (this.sprites.shown) r.render(this.sprites.scene, this.sprites.camera);
    cam.layers.set(1);
    r.render(this.scene, cam);
    cam.layers.set(0);
  }
  /** what counts as a character: the humans, and the robot commanders while they're drawn */
  private characterRoots(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [...this.humans.roots()];
    if (this.commander) out.push(this.commander);
    for (const o of this.others) out.push(o.obj);
    return out;
  }
  /** v0.3.58: who led last frame (for the cinematic camera's "the lead changed hands"). */
  private leader = 0;
  /** v0.3.58: the cinematic camera hears what is worth a cut: equipment destroyed, a big hit, the lead changing hands. */
  private noteForFilm(): void {
    const m = this.match;
    if (!m || this.rig.style !== 'cinematic' || !this.rig.onCharacter) return;
    const cam = this.rig.styleCam;
    for (const ev of m.equipment.events) if (ev.type === 'down') cam.note({ kind: 'down', x: ev.e.x, z: ev.e.y });
    for (const ev of m.events) if (ev.type === 'impact' && (ev.splash > 0 || ev.flipped >= 8 || !!ev.area)) cam.note({ kind: 'impact', x: ev.x, z: ev.y });
    const p = m.percents(), lead = Math.sign(p.orange - p.lettuce);
    if (lead && this.leader && lead !== this.leader) cam.note({ kind: 'lead', x: this.rig.worldW / 2, z: this.rig.worldH / 2 });
    if (lead) this.leader = lead;
  }
  /** v0.3.72 your gun was reloading last frame (its empty click as a reload starts) */
  private wasReloading = false;
  /** v0.3.75 each character's reload-table step last frame (its sounds play as a step starts) */
  private tableStep: string[] = [];
  /** v0.3.72 THE MATCH'S SOUNDS (audio/matchSounds.ts): this frame's shots, impacts and units, heard from where you are. */
  private hear(): void {
    const m = this.match;
    if (!m || !sound.inMatch) { this.wasReloading = false; return; }
    const me = m.player, tile = CONFIG.grid.tile, at = me.entity;
    for (const h of hearMatch(m.events, m.equipment.events, { x: at.x, y: at.y, team: me.team, index: m.commanders.indexOf(me), tile, kindOf: (uid) => m.equipment.get(uid)?.kind }))
      sound.play(h.id, h.level);
    // your gun ran dry: the empty click (v0.3.75: as it hits 0 — it is refilled at a reload table now, not by itself)
    const dry = me.weapon.reloading || (!me.weapon.unlimited && me.weapon.ammo <= 0);
    if (dry && !this.wasReloading) sound.play('rapid-gun-empty');
    this.wasReloading = dry;
    // v0.3.75 the reload table: the gun seated on the drain holder, then on the fill holder (anyone, by distance)
    m.commanders.forEach((c, k) => {
      const step = c.table.phase === 'using' ? routineStep(c.table.t).step : 'none', was = this.tableStep[k];
      if (step !== was) {
        const tb = c.table.at, l = tb ? (c === me ? 1 : distanceLevel(tb.x - at.x, tb.y - at.y, tile)) : 1;
        if (step === 'drain') sound.play('table-drain', l);
        else if (step === 'fill') sound.play('table-fill', l);
      }
      this.tableStep[k] = step;
    });
    // (scout-move is made and waiting: scouts can't be placed yet — 'card' status in sim/config.ts)
  }
  /** Draw one frame. dt in seconds. */
  render(dt: number): void {
    if (!this.match || !this.resize()) return;
    const t0 = performance.now();
    this.clock += dt;
    this.stepWorld(dt);   // v0.3.123

    this.territory.sync();
    this.territory.setDetail(CONFIG.grid.tile * this.rig.scale);
    this.noteForFilm();   // v0.3.58: what the cinematic camera might cut to (before the events are drained)
    this.hear();          // v0.3.72: the match's sounds (before the events are drained)
    this.overlay.equipEvents(this.match.equipment.events);   // v0.3.31: damage numbers (before the view drains them)
    this.equipmentView.events(this.match.equipment.events);
    this.equipmentView.sync(this.match.equipment.list, dt, this.rig.camera.quaternion);
    this.tablesView.sync(this.match, dt, (uid) => this.equipmentView.objectOf(uid));   // v0.3.75

    const m = this.match, c = m.commander;
    // v0.3.23: draw where the commander is between sim steps (smooth at 60+ fps)
    const cp = m.drawPos(c);
    if (this.commander) {
      // v0.3.14: turn smoothly instead of snapping (quick left/right target
      // switches were dizzying). Visual only; shots still go exactly where aimed.
      this.shownFacing = turnToward(this.shownFacing ?? (c.facing || 0), c.facing || 0, dt, 12);
      this.commander.position.set(cp.x, this.liftOf(c, cp.x, cp.y, dt), cp.y);
      this.commander.rotation.y = Math.PI - this.shownFacing;
      this.commander.userData.walk = m.moving;
      animateUnit(this.commander, this.clock);
    }

    // combat effects
    for (const ev of m.events) if (ev.type === 'impact') { this.effects.impact(ev.x, ev.y, ev.team, ev.splash); if (ev.area) this.effects.burst(ev.area, ev.team); }   // (v0.3.132 a Launcher burst: its square)
    this.overlay.matchEvents(m.events);          // v0.3.31: energy + tile-damage numbers
    m.events.length = 0;
    this.effects.setScreenScale(this.rig.scale);
    this.effects.syncProjectiles(m.projectiles, p => this.shotLook(p));
    const ready = m.reload <= 0;
    // (v0.3.92 seated in the tower: the reticle where the rooftop launcher aims, its dotted line from under the launcher)
    const seatedAim = m.player.tw.at === 'seated' ? m.player.towerAim : null;
    if (seatedAim) { const T = m.towerOf(m.player.team); this.effects.setAim(T.muzzle(), seatedAim, c.team, T.weapon.canFire()); }
    else this.effects.setAim(this.aim ? cp : null, this.aim ? m.predict(this.aim.x, this.aim.y) : null, c.team, ready, m.player.weapon.stats.area ?? 0);
    // v0.3.46: the old shader rings are replaced by the floor rings below
    this.effects.setAmmoRing(cp.x, cp.y, 0, 0, false);
    this.effects.setExtraAmmoRings([]);
    this.fadeRoofs(cp.x, cp.y, dt);
    this.poseTowers();   // v0.3.92
    this.effects.update(dt);
    // other commanders (the bot): same smoothing, model and HP bar
    for (const o of this.others) {
      if (o.cm === m.player) { o.obj.visible = false; continue; }   // (yours is `commander`)
      const e = o.cm.entity, ep = m.drawPos(e);
      o.facing = turnToward(o.facing, e.facing || 0, dt, 12);
      const lift = this.liftOf(e, ep.x, ep.y, dt);
      o.obj.position.set(ep.x, lift, ep.y);
      o.obj.rotation.y = Math.PI - o.facing;
      o.obj.userData.walk = o.cm.moving;
      animateUnit(o.obj, this.clock);
    }
    this.showcase?.children.forEach(u => animateUnit(u, this.clock));

    // v0.3.30: the human characters (when on and loaded) take the robots' place
    this.humans.presenting = this.pre.on;   // v0.3.59
    this.humans.sync(dt, this.rig.camera, this.rig.viewW, this.rig.viewH, cm => this.lifts.get(cm.entity) ?? 0, !document.hidden, cm => this.seatOf(cm));
    const robots = !this.humans.active;
    if (this.commander) this.commander.visible = robots;
    for (const o of this.others) o.obj.visible = robots && o.cm !== m.player;

    // v0.3.53 camera styles: the 3D camera put on your character now that she is posed (her head is where it is drawn)
    if (this.rig.onCharacter) {
      this.rig.styleSmooth = visual.camSmooth;
      const pl = m.player, ch = this.humans.characterOf(pl), lift = this.lifts.get(c) ?? 0;
      this.humans.firstPerson = this.rig.style === 'first' ? pl : null;
      const head = ch ? ch.headWorld(this.subjectHead) : null;
      // v0.3.97 first person: her head bows to where you look (next frame's pose), the camera at her eyes
      if (ch) ch.lookDownDeg = this.rig.style === 'first' ? this.rig.pitch : 0;
      const eye = ch && this.rig.style === 'first' ? ch.eyeWorld(this.subjectEye) : null;
      // v0.3.58: the others, for the cinematic director (the opponent first)
      const others = this.rig.style === 'cinematic' ? m.commanders.filter(o => o !== pl).map(o => {
        const e = o.entity, dp = m.drawPos(e), och = this.humans.characterOf(o);
        return { x: dp.x, z: dp.y, ground: this.lifts.get(e) ?? 0, facing: och ? och.facing : (e.facing || 0), aim: e.facing || 0, head: null };
      }) : [];
      this.rig.updateStyle(dt, { x: cp.x, z: cp.y, ground: lift, facing: ch ? ch.facing : (this.shownFacing ?? c.facing ?? 0), aim: ch?.aimYaw ?? (c.facing || 0), head, eye }, { others });
    } else this.humans.firstPerson = null;
    // v0.3.54: what stands between the 3D camera and her (or that the camera is right up against) goes see-through
    if (this.rig.mode === 'tactical') {
      // (every competitor: her feet, middle and head)
      const U = UNITS_PER_METRE;
      m.commanders.forEach((cm, i) => {
        const e = cm.entity, dp = i === 0 ? cp : m.drawPos(e), lift = this.lifts.get(e) ?? 0;
        while (this.seePts.length < (i + 1) * 3) this.seePts.push(new THREE.Vector3());
        this.seePts[i * 3].set(dp.x, lift + 0.15 * U, dp.y); this.seePts[i * 3 + 1].set(dp.x, lift + 1.0 * U, dp.y); this.seePts[i * 3 + 2].set(dp.x, lift + 1.6 * U, dp.y);
      });
      this.seePts.length = m.commanders.length * 3;
      this.seeThrough.update(dt, this.rig.camera, [this.room, ...this.baseGroups, ...this.equipmentView.solids()], this.seePts,
        this.rig.onCharacter ? 0.45 * U : 0, visual.roofs !== 'off' && this.rig.style !== 'first');
    } else this.seeThrough.update(dt, this.rig.camera, [], [], 0, false);
    this.updateRings(dt);
    const wrap = this.overlay.root;
    this.overlay.update(this.match.paused ? 0 : dt, (x, h, y) =>   // frozen while paused
       this.toScreen(x, h, y), this.canvas.offsetLeft, this.canvas.offsetTop, this.selectedUid, {
      tilePx: (x, h, y) => this.tilePx(x, h, y),
      bounds: e => this.equipmentView.boundsOf(e.kind, e.w, e.h),
      safe: this.safeAreas(dt),
      width: wrap.clientWidth || this.rig.viewW, height: wrap.clientHeight || this.rig.viewH
    });
    // v0.3.59: the pre-battle screen draws in the world's place while it shows (preBattle.ts)
    if (!(this.pre.on && this.pre.draw(this.renderer, this.humans.presentList(), dt))) this.draw();
    this.rig.changed = false;
    this.stats.drawCalls = this.renderer.info.render.calls;
    this.stats.triangles = this.renderer.info.render.triangles;
    this.stats.frameMs = performance.now() - t0;
  }
}
