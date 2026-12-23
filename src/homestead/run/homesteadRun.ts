/* =====================================================================
   homestead/run/homesteadRun.ts — THE HOMESTEAD, RUNNING (TOTL Homestead, GDM agent, 2026-12-13).

   Joshua: "begin porting the work you've developed specifically for TOTL into the actual game... Connect this
   environment to the Career menu's New Game and Continue functionality."

   Opened by the Career (career/careerScreen.ts `startCareer` → homestead.ts), for one save slot:
     THE PLACE      GDM's Homestead Lab (world/homestead/: the Rev B house, its furniture, doors, shower, collisions,
                    see-through walls and roof) and the 1 km² Layout A farm round it (world/farm/: orchards or lettuce,
                    greenhouses, garage, workshop, reservoir, roads, fence, the land beyond), Team Orange or Team Lettuce
                    (Lettuce turned half round), the career's farm name on the gate sign, GDM's sky and clock.
     THE STERLINGS  TOTL's own Nathan and Aurora (characters/humanCharacter.ts, their profiles' looks), each a HomeBody
                    (homeBody.ts): their walk, pace, vitals, sitting and lying.
     THEIR MINDS    GDM's mind (mind/): the one not played lives by it (autonomous: eats, drinks, the bathroom, sleeps,
                    pastimes, talks); the one played does what the prompt asks through it (mind.ts `doNow`).
     THE VIEW       first or third person (homeCamera.ts), the strategy view over the farm (camera/strategyCamera.ts).
     THE SCREEN     stage.ts: TOTL's MOVE stick, TOTL's vitals card, the prompt, the food panel, thought bubbles;
                    v0.3.103 laid out by the Homestead's own Edit HUD layout (Settings → Edit HUD).
     KEPT           per career slot (homesteadSave.ts); their vitals by name, as TOTL's matches keep them.

   THE PICTURE IN TWO SCALES: the world is built in metres (GDM's), the characters live in TOTL's room units
   (UNITS_PER_METRE a metre: humanCharacter.ts works in them). Each frame the world is drawn with the camera in metres,
   then the characters with the same camera scaled to units (its position and its near and far planes times U: the
   same picture, and the same depth, so walls still hide them), then the world's glass and water over them.
   ===================================================================== */
import * as THREE from 'three';
import type { Game } from '../../game';
import type { HumanCharacter } from '../../characters/humanCharacter';
import type { HumanLibrary } from '../../characters/library';
import { UNITS_PER_METRE, teamPalette } from '../../characters/humanMath';
import { CAM_NAMES, CAM_STYLES, type CamStyle } from '../../render/cameraStyles';
import { PROFILE_DEFAULTS, firstName, loadProfiles, onProfilesSaved, type CharacterId } from '../../characters/profiles';
import { appearanceOfProfile } from '../../characters/appearance/appearance';
import { openAppearanceEditor } from '../../ui/appearanceEditor';
import { HeroineVitals } from '../../vitals/heroineVitals';
import { VitalsPanel } from '../../vitals/vitalsPanel';
import { cameraFov, visual, saveVisual } from '../../ui/visualSettings';
import { FoodPanel } from '../../vitals/food/foodPanel';
import { needsFromReading } from '../../vitals/food/mindBridge';
import { MoveStick } from '../../ui/moveStick';
import { HudEditor } from '../../ui/hudEditor';
import { onVitalsOptions, type HudVitalsOptions, type VitalsStatKey } from '../../ui/hudLayout';
import { tagHidden } from '../../ui/vitalsHide';
import { GameClock, NORMAL_SPEED } from '../../sim/gameClock';
import { loadVitals, saveVitals } from '../../ui/vitalsCarry';
import { vitalsBodyOf } from '../../sim/commander';
import { TEAM } from '../../sim/config';
import { bellyFront } from '../../sim/bodies';
import { shell } from '../../shell/shellApi';
import type { CareerSave } from '../../career/saves';
import { createHomesteadScene, type HomesteadScene } from '../world/homestead/homesteadScene';
import { createFarmScene, type FarmScene } from '../world/farm/farmScene';
import { environmentAt, makeEnvironment } from '../world/island/proceduralSky';
import { StrategyCamera, FREE_CAMERA } from '../camera/strategyCamera';
import { ThoughtBubble } from '../ui/thoughtBubble';
import { Mind, Society, MARY_PROFILE, JOHN_PROFILE, interactionsNear, nearestInteraction, offersOf, distanceToThing, type Interaction } from '../mind';
import type { SmartObject } from '../mind/types';
import { CharacterCards, type MeterKey } from '../ui/characterCards';
import { HomeWorld } from '../world/home/homeWorld';
import { HomeMindBody } from '../world/home/homeMindBody';
import { BODY_RADIUS, PEOPLE_APART, PLAYER_APART } from '../world/home/homeBlocks';
import { HomesteadLife } from './homesteadLife';
import { HomeBody, totlFacing } from './homeBody';
import { HomeCamera } from './homeCamera';
import { HomeLive } from './homeLive';
import { LIVE_CHARACTER } from '../../render/humanUnits';
import { HomesteadStage } from './stage';
import { readHomestead, writeHomestead, type FarmTeam, type HomesteadSave } from './homesteadSave';
import { CareerLink, type FarmJobAsk } from '../career/careerLink';
import { DetailDirector } from '../../characters/detail/detailDirector';
import { PLACES, RailDrawer, mk, placeOf, railButton, railItem, type PlaceId, type RailApi } from '../ui/rail';
import { GARAGE, WORKSHOP, sectionBox } from '../world/farm/farmLayout';
import { FIRST_FIELD } from '../../career/chapterConfig';
import { WORKSHOP_SPOTS } from '../world/farm/workshopInterior';
import { at as homeAt } from '../world/homestead/homesteadLayout';
import { equipmentOf } from '../../career/equipment/equipmentShop';
import { newOutfitVisit } from '../../characters/outfits/outfitCatalog';

const U = UNITS_PER_METRE;
/** The world's glass, water and other see-through things are drawn on this layer, after the characters. */
const SEE_THROUGH_LAYER = 2;
/** GAME TUNING: saved this often while it runs, seconds (and on leaving, and when the app is hidden). */
const SAVE_EVERY = 20;
/**
 * v0.3.114 GAME TUNING (GDM bodyTurn.ts TURN.reach and fastHeroine.ts's neck; the arena's HEAD_UP_MOST, HEAD_DOWN_MOST):
 * how far a head turns from the body, each side (radians), and tips up and down (degrees).
 */
const NECK = { side: 90 * Math.PI / 180, upDeg: 55, downDeg: 75 } as const;
/**
 * v0.3.114 GDM main.ts, AT HOME DOING WHAT THEY ASKED FOR: their head turns to the thing this near it (the walk left,
 * metres); first person the view eases there over ASKED_VIEW_SECONDS; walking over, the view looks a little down
 * (FIRST_PERSON_WALK_PITCH, radians, + up as GDM's); at the thing, down to it, at most FIRST_PERSON_BUSY_PITCH_MOST; their
 * head tips up or down to it over ACTION_PITCH_SECONDS.
 */
const ASKED_LOOK_NEAR = 1.8, ASKED_VIEW_SECONDS = 0.35;
/** metres: nearer than this to the middle of what they work at, the head does not look at it (it is under their feet) */
const LOOK_AT_LEAST = 0.5;
const FIRST_PERSON_WALK_PITCH = -0.14, FIRST_PERSON_BUSY_PITCH_MOST = 1.4, ACTION_PITCH_SECONDS = 0.3;
/** GDM main.ts: where on each kind of thing they look, metres over the floor (the fridge's handle, the sink's basin...) */
const THING_LOOK_HEIGHT: Record<string, number> = {
  fridge: 1.15, sink: 0.85, cabinet: 1.05, counter: 0.9, stove: 0.9, toilet: 0.42, shower: 1.0, bed: 0.55,
  sofa: 0.45, armchair: 0.45, diningChair: 0.45, deskChair: 0.45, diningTable: 0.75, desk: 0.75, screen: 1.1,
  wardrobe: 1.2, window: 1.3, floorSpot: 0.05, nightstand: 0.6,
};
/** GDM main.ts: the things sat or lain on (turning to sit, they look ahead), and a chair in use looked at by its back */
const SEATS = new Set(['toilet', 'bed', 'sofa', 'armchair', 'diningChair', 'deskChair']);
const CHAIR_LOOK_HEIGHT = 0.85;
/** v0.3.113 GAME TUNING: the Free camera's one-finger drag, radians a pixel (across a phone, about 150 degrees round) */
const FREE_TOUCH = { turnPerPixel: 0.006, tiltPerPixel: 0.005 } as const;
/** GAME TUNING (GDM main.ts LOCK_*): the MOVE stick's lock lets go when she makes no headway for this long. */
const LOCK = { startSeconds: 1.5, stuckSpeed: 0.3, stuckSeconds: 0.8 } as const;
/** GDM v0.2.207: a tap on someone reaches this far round their body line, metres, and never less than this many pixels. */
const TAP_BODY_HALF = 0.3, TAP_REACH_PX = 28;
/** The longest a frame counts for, seconds (test pages: `?hs_step=`). */
const STEP_MOST = (() => { const v = Number(new URLSearchParams(location.search).get('hs_step')); return v > 0 && v <= 0.5 ? v : 0.1; })();

/** One of the two at home: their body, their mind and their thoughts. */
/** v0.3.120 each card's picture is drawn about this often (seconds), one picture a frame at most (v0.3.122: 12 a second, was 0.3 s) */
const PORTRAIT_EVERY = 1 / 12;
/** v0.3.123 the portrait models' detail (percent): light, their sharp set keeping the face, bust and hands at 100 % (detail/bodyDetail.ts) */
const PORTRAIT_DETAIL = 10;
/** v0.3.122 a new portrait model's first updates, before its first picture (a second and a half at 30 a second) */
const PORTRAIT_SETTLE_STEPS = 45;
/** v0.3.123 GDM main.ts LIVE_NEAR: her live body awake within this many metres of the one played (asleep past it + 0.5) */
const LIVE_NEAR = 12;
/** v0.3.120 how long a portrait's blink stays shut (seconds) */
const PORTRAIT_BLINK = 0.14;

interface Person {
  readonly id: CharacterId;
  readonly name: string;
  readonly body: HomeBody;
  readonly mind: Mind;
  readonly mb: HomeMindBody;
  readonly bubble: ThoughtBubble;
  /** what their hands and body do at what their mind has them doing: props and bites, exercise, the duvet, the shower */
  readonly life: HomesteadLife;
  /** their own camera, kept for when they are played again (GDM v0.2.134) */
  cam: { yaw: number; pitch: number } | null;
}

/** v0.3.131 a trip out on the farm starts here: the yard, just inside its south gate (world metres) */
const TRIP_YARD = { x: 0, z: 17.5 };

export class HomesteadRun {
  private stage: HomesteadStage | null = null;
  private slot = 1;
  private career: CareerSave | null = null;
  private team: FarmTeam = 'orange';
  private open = false;
  private raf = 0;
  private last = 0;
  private building: Promise<void> | null = null;

  // the world
  private worldScene: THREE.Scene | null = null;
  private charScene: THREE.Scene | null = null;
  private lab: HomesteadScene | null = null;
  private farm: FarmScene | null = null;
  private readonly hemi = new THREE.HemisphereLight(0xcfe0ff, 0x1a2740, 1.7);
  private readonly key = new THREE.DirectionalLight(0xffffff, 1.5);
  private readonly hemiU = new THREE.HemisphereLight(0xcfe0ff, 0x1a2740, 1.7);
  private readonly keyU = new THREE.DirectionalLight(0xffffff, 1.5);
  private readonly env = makeEnvironment();
  /** the haze's colour now (the picture is cleared to it) */
  private readonly haze = new THREE.Color(0x9fc6df);
  /** v0.3.123 the renderer's clear colour before a frame (put back after it) */
  private readonly clearWas = new THREE.Color();
  private clock = new GameClock(8, NORMAL_SPEED);
  /** v0.3.119 THE CAREER (money, crops, bots, story, League: homestead/career/careerLink.ts), made when a career opens */
  private careerLink: CareerLink | null = null;
  /** v0.3.123 who is drawn at which detail (GDM's rules: detail/detailDirector.ts) */
  private readonly detail = new DetailDirector();
  /**
   * v0.3.122 THE FARM'S JOBS (a bed planted or harvested, asked from its card: farmBeds.ts), in the order asked: each
   * given to someone free; one that is stopped (an urgent need, the player taking over) goes back to wait for whoever is
   * free next -- the other one, or the same one once done (ChatGPT's note, Joshua 2026-12-15: paused or reassigned,
   * never lost). Nothing is charged or harvested until it is finished (farmBeds.ts).
   */
  private farmJobs: { ask: FarmJobAsk; worker: Person | null; arrived: boolean; since: number }[] = [];
  /** (someone who just dropped a job, or couldn't get there: not given one again until then, performance.now ms) */
  private farmRest = new Map<string, number>();
  // the people
  private people: Person[] = [];
  /** v0.3.103 Aurora's live body, borrowed from the one opened at launch (homeLive.ts); null when she isn't pregnant */
  private live: HomeLive | null = null;
  private playing: Person | null = null;
  private world: HomeWorld | null = null;
  private society: Society | null = null;
  // the view and the controls
  private cam: HomeCamera | null = null;
  private readonly camU = new THREE.PerspectiveCamera();
  private strategy: StrategyCamera | null = null;
  /** v0.3.112 THE FREE CAMERA (both on Auto: pan, tilt, zoom over the house -- strategyCamera.ts FREE_CAMERA) */
  private readonly free = new StrategyCamera(FREE_CAMERA);
  /** v0.3.112 a character's stats asked for from their card's menu (shown under the cards), and its panel */
  private statsFor: Person | null = null;
  private statsPanel: VitalsPanel | null = null;
  private statsLook: { style: HudVitalsOptions['style']; units: HudVitalsOptions['units'] } = { style: 'list', units: 'both' };
  private stick: MoveStick | null = null;
  private vitalsPanel: VitalsPanel | null = null;
  private food: FoodPanel | null = null;
  private foodAt: { object: NonNullable<Interaction['object']>; slot: NonNullable<Interaction['slot']>; x: number; z: number } | null = null;
  private choices: Interaction[] = [];
  private choiceAt = 0;
  private choiceKey = '';
  private readonly lockRun = { for: 0, stuck: 0 };
  private saveTimer = 0;
  /** (v0.3.109 Joshua: "Remove manual and auto from the thoughts ... a little ℹ️ button on the cards that give the same
   *  information but on ask": hidden to start; a card's ℹ️, a tap on someone, or T shows theirs) */
  private thoughts: 'on' | 'compact' | 'off' = 'off';
  /** v0.3.108 AUTO (Joshua: "turns both characters into AI so you can watch them on their own"): the one played lives by
   *  their mind too (the camera still follows them); the MOVE stick, the AUTO button or their bubble's chip takes them back */
  private auto = false;
  /** v0.3.109 THE CHARACTER CARDS: who is selected (a tap on the floor or a thing then asks them), their live pictures */
  private cards: CharacterCards | null = null;
  private readonly selected = new Set<string>();
  private portraitClock = 0;
  private readonly portraitStates = new Map<string, { next: number; blinkAt: number; blinkOpen: number; seed: number; drawnAt: number }>();
  /** v0.3.122 each person's own portrait model, in its own small scene (lights of its own), and the target it is drawn into */
  private readonly portraitModels = new Map<string, { ch: HumanCharacter; x: number; key: string; ready: boolean }>();
  private portraitScene: THREE.Scene | null = null;
  private portraitKey: THREE.DirectionalLight | null = null;
  private portraitRT: THREE.WebGLRenderTarget | null = null;
  /** v0.3.122 pictures read back and not yet landed (tests, the Developer readout) */
  private portraitReads = 0;
  /** v0.3.122 portrait models made (tests: once each, again only when a look changes) */
  private portraitMade = 0;
  private HumanCharacterClass: typeof import('../../characters/humanCharacter').HumanCharacter | null = null;
  private cardsIn = 0;
  /** (the first frames: everyone's picture taken behind the loading screen, their heads shown even in first person) */
  private portraitWarm = 0;
  private readonly portraitCam = new THREE.PerspectiveCamera(26, 1, 1, 400);
  /** v0.3.109 a meter's tip shown (whose, which, until when: real seconds), and each one's levels over the last minute
   *  of real time (game seconds, level) for how fast it is going */
  private meterTip: { name: string; key: MeterKey; until: number } | null = null;
  private readonly levels = new Map<string, { t: number; v: Record<MeterKey, number> }[]>();
  private levelsAt = 0;
  private readonly flips = new Map<string, boolean>();
  private seeThrough: 'auto' | 'roof' | 'cutaway' = 'auto';
  private stats = { fps: 60, frames: 0, t: 0, draws: 0, tris: 0, frameMs: 0, portraitMs: 0 };
  private showReadout = false;
  private readonly onHidden = (): void => { if (document.hidden && this.open) this.save(); };
  /** their round shadows' one shape and look (let go on leaving) */
  private shadow: { geometry: THREE.BufferGeometry; material: THREE.MeshBasicMaterial } | null = null;
  /** v0.3.103 Edit HUD for the Homestead's own layout, and the vitals card's hidden stats from it */
  private hudEditor: HudEditor | null = null;
  private vitalsHidden = new Set<VitalsStatKey>();
  private hudTimer = 0;
  private readonly onResize = (): void => {
    clearTimeout(this.hudTimer);
    this.hudTimer = window.setTimeout(() => { if (this.open && !this.hudEditor?.open) HudEditor.applySaved('homestead'); }, 120);
  };
  /** v0.3.103 whose look the 🎨 editor opens on; its listener while the Homestead is open; the editor's closer */
  private offProfiles: (() => void) | null = null;
  private closeEditor: (() => void) | null = null;

  constructor(private readonly game: Game) {
    this.key.position.set(-4, 10, 6);
    this.keyU.position.set(-4, 10, 6);
  }

  get isOpen(): boolean { return this.open; }

  // ---- opening and closing -------------------------------------------------------------------------------------------

  /** Opens the Homestead for this career slot (New Game or Continue). */
  async openFor(slot: number, career: CareerSave): Promise<void> {
    if (this.open || this.building) return;
    this.slot = slot; this.career = career;
    newOutfitVisit();   // (v0.3.129 coming home is a visit: 'random each visit' picks her home outfit again)
    const saved = readHomestead(slot, career.created);
    this.team = saved?.team ?? 'orange';
    const stage = (this.stage ??= new HomesteadStage({
      back: () => this.leave(),
      settings: () => this.toggleSettings(),
      strategy: () => this.mapButton(),
      view: () => this.toggleView(),
      viewList: () => this.camList(),
      swap: () => this.swap(),
      auto: () => this.setAuto(!this.auto),
      use: () => this.use(),
      more: () => { if (this.choices.length > 1) this.choiceAt = (this.choiceAt + 1) % this.choices.length; },
      bathroom: () => this.goToToilet(),
      key: (k) => this.onKey(k),
      clearRoute: () => this.clearRoute(true),
    }));
    stage.open(this.game.field.canvas);
    stage.setLoading('Opening the farm…');
    this.building = this.build(saved).catch((e) => {
      console.error('[homestead] could not open', e);
      stage.setLoading(`The Homestead could not open: ${(e as Error)?.message ?? e}`);
      window.setTimeout(() => this.leave(), 3500);
    }).finally(() => { this.building = null; });
    await this.building;
  }

  /** Back to the Career menu, everything kept. */
  leave(): void {
    if (this.open) this.save();
    this.open = false;
    this.careerLink?.close(); this.careerLink = null;
    this.clearRoute(false); this.beaconOff();
    this.stage?.clearDrawers();
    this.offProfiles?.(); this.offProfiles = null;
    this.closeEditor?.(); this.closeEditor = null;
    cancelAnimationFrame(this.raf);
    removeEventListener('visibilitychange', this.onHidden);
    removeEventListener('resize', this.onResize);
    this.disposeAll();
    this.stage?.close();
    if (shell().currentScreen() === 'career-home') shell().navigate('career');
  }

  private async build(saved: HomesteadSave | null): Promise<void> {
    const stage = this.stage!, renderer = this.game.field.renderer;
    const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0));
    const base = import.meta.env.BASE_URL;
    // THE PLACE: the house, then the farm round it
    const world = new THREE.Scene();
    // (no scene background: three.js clears the picture for a colour background on EVERY render call, which would wipe
    //  the characters' pass; the haze colour is cleared to by hand once a frame instead: `render`)
    world.background = null;
    world.fog = new THREE.Fog(0x9fc6df, 180, 2600);
    world.add(this.hemi, this.key, this.key.target);
    const lab = await createHomesteadScene(renderer, base, (t) => stage.setLoading(t));
    world.add(lab.group);
    await breathe();
    stage.setLoading('The farm round it…');
    const farm = await createFarmScene(lab.materials, this.team, (t) => stage.setLoading(`The farm: ${t}…`));
    farm.setName(this.career?.name ?? '');
    world.add(farm.group);
    // (the world's glass and water drawn after the characters: their own layer. Not the sky, which is drawn first of
    //  all with no depth: drawn after, it covered everything)
    world.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      const list = Array.isArray(m) ? m : [m];
      if (list.some((x) => x.transparent) && list.every((x) => x.depthTest !== false)) o.layers.set(SEE_THROUGH_LAYER);
    });
    this.worldScene = world; this.lab = lab; this.farm = farm;
    // THE CHARACTERS' SCENE (TOTL's room units): their own lights (set each frame from the sky's), the arena's reflections
    const chars = new THREE.Scene();
    chars.add(this.hemiU, this.keyU, this.keyU.target);
    chars.environment = this.game.field.scene.environment;
    chars.environmentIntensity = 0.35;
    this.charScene = chars;
    // v0.3.122 the portraits' own little scene: soft light from the front and above, the same reflections
    { const ps = new THREE.Scene(), key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(0.6, 1.2, 2).multiplyScalar(10 * U);
      ps.add(new THREE.HemisphereLight(0xdbe8ff, 0x2a3446, 1.6), key, key.target);
      ps.environment = chars.environment; ps.environmentIntensity = 0.35;
      this.portraitScene = ps; this.portraitKey = key; }
    await breathe();

    // THE STERLINGS: TOTL's own models (the arena's library: loaded once, shared)
    stage.setLoading('Nathan and Aurora…');
    const { HumanLibrary } = await import('../../characters/library');
    const { HumanCharacter } = await import('../../characters/humanCharacter');
    this.HumanCharacterClass = HumanCharacter;
    const lib: HumanLibrary = (this.game.field.humans.library ??= new HumanLibrary(base));
    const profiles = loadProfiles();
    // (v0.3.103 the player family's woman is the live one, as in a match: drawn as the live version when pregnant)
    const liveOf = (id: CharacterId): boolean => id === LIVE_CHARACTER && (profiles[id] ?? PROFILE_DEFAULTS[id]).base === 'female' && !!(profiles[id] ?? PROFILE_DEFAULTS[id]).appearance.pregnant;
    await Promise.all([lib.load('mary'), lib.load('john'), ...(liveOf(LIVE_CHARACTER) ? [lib.load('mary', true)] : [])]);
    // (v0.3.103: the team's own palette, as the arena's: each character's appearance is on its own materials,
    //  characters/appearance/characterLook.ts)
    const palette = teamPalette(this.team === 'lettuce' ? TEAM.LETTUCE : TEAM.ORANGE);
    const shadow = { geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material: blobMaterial() };
    this.shadow = shadow;
    this.world = new HomeWorld(lab.layout);
    if (saved?.larder) this.world.load(saved.larder);
    this.society = new Society();
    const made: Person[] = [];
    for (const [id, actor, gdmProfile] of [['sterling-aurora', 'mary', MARY_PROFILE], ['sterling-nathan', 'john', JOHN_PROFILE]] as const) {
      const p = profiles[id] ?? PROFILE_DEFAULTS[id];
      const female = p.base === 'female';
      // (v0.3.103: the profile's appearance, the same one the arena reads; Aurora pregnant on the live version)
      const asset = lib.get(actor, liveOf(id))!;
      const ch: HumanCharacter = new HumanCharacter(asset, { palette, pregnant: female && p.appearance.pregnant, belly: female ? p.appearance.belly : 0, weapon: 'rapidGun', appearance: appearanceOfProfile(p), place: 'home' }, shadow);
      if (ch.liveSkin) this.live = new HomeLive(renderer, ch, p.appearance.belly, p.appearance.pregnant);
      ch.bodyContact = true;
      chars.add(ch.root);
      const name = firstName(p);
      const vitals = loadVitals(name) ?? new HeroineVitals(vitalsBodyOf(id));
      const walls = lab.walkerWalls();
      walls.walkOut = Infinity;   // (on the farm: past the house's lawn as far as its fence)
      const farmWalls = { move: (x: number, z: number, sx: number, sz: number, out: { x: number; z: number }) => { walls.move(x, z, sx, sz, out); farm.constrain(x, z, out); return out; } };
      const start = saved?.people[actor] ?? lab.starts[actor] ?? { x: 0, z: 0, yaw: 0 };
      walls.radius = BODY_RADIUS + ch.size.radius;   // (v0.3.103: as wide as their build)
      const body = new HomeBody(name, actor, ch, vitals, walls, female, lab.layout, farmWalls, start);
      body.bellyFront = female ? bellyFrontOf(p.appearance.pregnant, p.appearance.belly) : 0.15;
      const mb = new HomeMindBody(body.hooks(actor, () => 'mixed'), lab.layout, lab.nav, lab.chairs);
      const mind = new Mind({ ...gdmProfile, name: p.name }, mb, this.world, this.society, { mode: 'autonomous' });
      if (saved?.minds[actor]) mind.load(saved.minds[actor]);
      const bubble = new ThoughtBubble(stage.ui);
      const life = new HomesteadLife(body, mind, mb, lab.layout, world);
      made.push({ id, name, body, mind, mb, bubble, life, cam: null });
      this.game.vitalsHud.training.attach(name, vitals);
    }
    this.people = made;
    // v0.3.109 their character cards (a tap selects; the chip switches Manual / Auto)
    this.selected.clear();
    this.levels.clear(); this.meterTip = null;
    this.cards = new CharacterCards(stage.cardsHost, made.map((m) => m.name), {
      // (v0.3.131 the Side Rail's portraits: a tap selects them and opens their drawer; see portraitTap)
      select: (n) => this.portraitTap(n),
      mode: (n) => this.modeTap(n),
      menu: (n) => this.portraitTap(n),
      meter: (n, k) => {
        if (this.meterTip) this.cards?.tip(this.meterTip.name, null);
        this.meterTip = { name: n, key: k, until: performance.now() + 3000 };
        this.cardsIn = 0;
      },
    });
    this.makeRailDrawers();
    // (each is solid to the other, standing; her belly too: GDM v0.2.181/182)
    for (const me of made) {
      me.body.walls.people = () => {
        const out: { x: number; z: number; apart: number; yieldTo: boolean; passing: boolean }[] = [];
        for (const o of made) {
          if (o === me || o.body.sitShare() > 0 || o.body.lieShare() > 0) continue;
          const passing = (o === this.playing && o.body.motion.speed > 0.2) || o.mb.going;
          // (v0.3.103: kept apart by their builds' widths too)
          const wider = me.body.ch.size.radius + o.body.ch.size.radius;
          out.push({ x: o.body.motion.x, z: o.body.motion.z, apart: (me === this.playing ? PLAYER_APART : PEOPLE_APART) + wider, yieldTo: o === this.playing, passing });
        }
        return out;
      };
      me.body.walls.belly = () => me.body.sitShare() <= 0 && me.body.bellyFront > me.body.walls.radius ? { ahead: me.body.bellyFront, yaw: me.body.yaw } : null;
    }
    // v0.3.103 ONE LOOK EVERYWHERE: a look changed anywhere (the 🎨 editor, Settings → My Characters) is theirs here too
    this.offProfiles?.();
    this.offProfiles = onProfilesSaved(() => this.followLooks());
    this.playing = made.find((m) => m.body.actor === (saved?.played ?? 'mary')) ?? made[0];
    // (v0.3.109 Joshua: "since it will be automatic on start": both start on Auto, either orientation; the AUTO
    //  button, a card's or a bubble's chip, or the stick takes one back)
    this.auto = true;
    this.playing.mind.setMode(this.auto ? 'autonomous' : 'manual');
    stage.autoButton.classList.toggle('is-on', this.auto);
    stage.setAutoLook(this.auto);

    // THE CLOCK, THE VIEW, THE CONTROLS
    this.clock = new GameClock(8, NORMAL_SPEED);
    if (saved?.clock) this.clock.load(saved.clock);
    const cam = (this.cam = new HomeCamera(innerWidth / Math.max(1, innerHeight)));
    cam.groundAt = farm.heightAt;
    cam.keepClear = (from, to) => farm.keepClear(from, to);
    cam.mode = saved?.view?.mode ?? 'first';
    if (saved?.view) cam.zoom = saved.view.zoom;
    // v0.3.104 the camera style chosen last (and each one's tilt and zoom); a save from before: first person or Follow
    cam.loadStyles(saved?.view?.styles ?? { style: cam.mode === 'first' ? 'first' : 'follow' });
    cam.yaw = this.playing.body.yaw; cam.pitch = 0.12;
    // (v0.3.112 on Auto from the start: the Free camera, over the one followed)
    if (this.auto) this.free.open(this.playing.body.motion.x, this.playing.body.motion.z, cam.yaw);
    this.strategy = new StrategyCamera();
    this.strategy.groundAt = farm.heightAt;
    this.free.groundAt = farm.heightAt;
    if (!this.stick) this.stick = new MoveStick(stage.moveHolder);
    if (!this.vitalsPanel) {
      const panel = (this.vitalsPanel = new VitalsPanel());
      stage.vitalsSlot.appendChild(panel.element);
      // v0.3.103 the card's style, Basics / All, units and hidden stats: the Homestead's HUD layout's (Edit HUD), as the
      // arena's card takes the arena's; its rows marked again whenever it writes (ui/vitalsHide.ts)
      onVitalsOptions((v) => this.vitalsOptions(v), 'homestead');
      if (typeof MutationObserver !== 'undefined')
        new MutationObserver(() => tagHidden(panel.element, this.vitalsHidden)).observe(panel.element, { subtree: true, childList: true, characterData: true });
    }
    if (!this.food) {
      this.food = new FoodPanel(stage.ui, (item) => {
        const at = this.foodAt;
        this.foodAt = null;
        if (at) this.doAsked({ word: item.name.toUpperCase(), activity: 'eatItem', object: at.object, slot: at.slot, item });
      }, () => { this.foodAt = null; });
    }
    this.viewLabel();
    // v0.3.104 (Joshua: "at first load he was jittery and appeared to be glitching but fixed itself"): their looks put
    // on (colours, a hairstyle's file) and her kept shape laid on BEHIND the loading screen, then every program they
    // may draw with made at once -- nothing rebuilt or compiled in the Homestead's first seconds (at most 8 s waited)
    stage.setLoading('Getting everyone ready…');
    const ready = Promise.all([...made.map((p) => p.body.ch.dressing), this.live?.shaped ?? Promise.resolve()]);
    await Promise.race([ready, new Promise((r) => setTimeout(r, 8000))]);
    try {
      this.copyUnits(cam.camera);
      const restore = made.map((p) => p.body.ch.showAllForCompile());
      await renderer.compileAsync(chars, this.camU);
      for (const r of restore) r();
    } catch (e) { console.warn('[homestead] warming the characters', e); }
    // (v0.3.122 each card's portrait model made and dressed -- its hair in -- behind the loading screen, at most a few seconds)
    try {
      const made = this.people.map((p) => this.portraitModel(p)).filter((m): m is NonNullable<typeof m> => !!m);
      await Promise.race([Promise.all(made.map((m) => m.ch.dressing.catch(() => {}))), new Promise((ok) => setTimeout(ok, 5000))]);
      for (const m of made) m.ready = true;
      if (this.portraitScene) await renderer.compileAsync(this.portraitScene, this.portraitCam);
    } catch (e) { console.warn('[homestead] portrait models', e); }
    // (v0.3.109 the loading screen stays up two frames more: everyone's card picture taken, heads shown)
    this.portraitWarm = 2;
    this.showReadout = /[?&]hs_readout=1/.test(location.search);
    this.open = true;
    // v0.3.119 THE CAREER'S OWN PARTS (careerLink.ts): its economy caught up, its modules opened
    if (this.career) {
      const link = new CareerLink(this.slot, this.career, {
        team: this.team, ui: stage.ui, world: this.worldScene!, rail: this.railApi(),
        playerAt: () => ({ x: this.playing?.body.motion.x ?? 0, z: this.playing?.body.motion.z ?? 0 }),
        strategyOn: () => !!this.strategy?.on,
        camera: () => this.cam!.camera,
        notice: (text, seconds) => this.stage?.showNotice(text, seconds),
        saveNow: () => this.save(),
        farmJob: (ask) => { if (!this.people.length) return false; this.farmJobs.push({ ask, worker: null, arrived: false, since: performance.now() }); this.assignFarmJobs(); return true; },
        // (v0.3.130 Mini Paint practice: the one played armed, in the outfit chosen for it, and back)
        practiceBody: (on) => {
          const b = this.playing?.body;
          if (!b) return;
          const ch = b.ch, look = ch.currentLook, a = look.appearance;
          if (on) {
            if (this.auto) this.setAuto(false);   // (practice is played by hand)
            // (turned toward the station, the camera with her)
            if (on.face !== undefined) { b.yaw = on.face; if (this.cam) this.cam.yaw = on.face; }
            b.practice = { aimYaw: b.yaw, shot: false };
            ch.setLook({ weapon: on.weapon, place: on.place, ...(a ? { appearance: { ...a } } : {}) });
          } else {
            b.practice = null;
            ch.setLook({ weapon: 'rapidGun', place: 'home', ...(a ? { appearance: { ...a } } : {}) });
          }
        },
        practiceAim: (yaw, shot) => { const b = this.playing?.body; if (b?.practice) { b.practice.aimYaw = yaw; if (shot) b.practice.shot = true; b.yaw = yaw; } },
        playerYaw: () => this.playing?.body.yaw ?? 0,
        playerId: () => this.playing?.id ?? null,
      });
      this.careerLink = link;
      await link.open();
    }
    addEventListener('visibilitychange', this.onHidden);
    // v0.3.103 the controls where the Homestead's HUD layout puts them (at its defaults: where its CSS does), again on a turn
    HudEditor.applySaved('homestead');
    addEventListener('resize', this.onResize);
    stage.showNotice(`${this.career?.name ?? 'The Homestead'} · now playing ${this.playing.name}`, 2.4);
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
    // (for test pages: the running Homestead)
    (window as unknown as Record<string, unknown>).totlHomestead = this;
  }

  /** Lets go of everything made for this visit (the characters' models stay in the arena's library). */
  private disposeAll(): void {
    this.live?.close(); this.live = null;   // (v0.3.103: her live body given back, never left borrowed)
    for (const m of this.portraitModels.values()) { m.ch.root.removeFromParent(); m.ch.dispose(); }
    this.portraitModels.clear(); this.portraitRT?.dispose(); this.portraitRT = null; this.portraitScene = null;
    for (const p of this.people) { p.bubble.hide(); p.life.dispose(); p.body.dispose(); }
    this.stage?.ui.querySelectorAll('.gd-thought').forEach((e) => e.remove());
    this.people = []; this.playing = null; this.world = null; this.society = null;
    this.food?.close(); this.foodAt = null;
    if (this.lab) {
      const done = new Set<unknown>();
      this.lab.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry && !done.has(m.geometry)) { done.add(m.geometry); m.geometry.dispose(); }
        for (const x of (Array.isArray(m.material) ? m.material : m.material ? [m.material] : [])) {
          if (done.has(x)) continue;
          done.add(x);
          for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture && !done.has(v)) { done.add(v); (v as THREE.Texture).dispose(); }
          x.dispose();
        }
      });
      this.lab.materials.dispose();
    }
    this.farm?.dispose();
    if (this.shadow) { this.shadow.geometry.dispose(); this.shadow.material.map?.dispose(); this.shadow.material.dispose(); this.shadow = null; }
    this.lab = null; this.farm = null; this.worldScene = null; this.charScene = null;
    this.strategy = null;
  }

  /** Everything kept for this slot; their vitals by name (as matches keep them). */
  save(): void {
    if (!this.career || !this.cam || !this.world) return;
    const s: HomesteadSave = {
      version: 1, team: this.team, played: (this.playing?.body.actor ?? 'mary'), auto: this.auto,
      clock: this.clock.save(),
      people: Object.fromEntries(this.people.map((p) => [p.body.actor, { x: p.body.motion.x, z: p.body.motion.z, yaw: p.body.yaw }])),
      minds: Object.fromEntries(this.people.map((p) => [p.body.actor, p.mind.save()])),
      larder: this.world.save(),
      view: { mode: this.cam.mode, zoom: this.cam.zoom, styles: this.cam.styleState },
      saved: new Date().toISOString(), career: this.career.created,
    };
    writeHomestead(this.slot, s);
    this.careerLink?.save();
    for (const p of this.people) saveVitals(p.name, p.body.vitals);
  }

  // ---- the player's buttons ------------------------------------------------------------------------------------------

  /** v0.3.104 CAM tapped: the next of the arena's ten cameras (held: the list, `pickView`). */
  private toggleView(): void {
    const cam = this.cam; if (!cam || this.strategy?.on) return;
    // (v0.3.112 on Auto, CAM goes between the Free camera and the one followed's camera)
    if (this.auto) {
      if (this.free.on) this.watch(this.playing!, cam.style);
      else this.freeOn();
      return;
    }
    this.thirdForLying = false;
    this.viewFreed = false;
    cam.cycle(1, this.headYaw());
    this.viewLabel();
    this.stage!.showNotice(`${CAM_NAMES[cam.style]} camera`, 1.2);
  }
  /** v0.3.104 a camera chosen from CAM's list. */
  private pickView(style: CamStyle): void {
    const cam = this.cam; if (!cam || this.strategy?.on) return;
    this.freeOff();
    this.thirdForLying = false;
    this.viewFreed = false;
    cam.setStyle(style, this.headYaw());
    this.viewLabel();
  }
  /**
   * v0.3.114 GDM main.ts `thingLook`, WORD FOR WORD: where their head looks, and which way their body keeps, while their
   * mind has them do something at home -- walking, the way they walk (body and head), and once the walk left is under
   * ASKED_LOOK_NEAR, their head turns to the thing; there, squared up to it (`holdYaw`), looking at it (`at`, the point on
   * it) or, at a seat or bed, ahead; where the mind looks (the screen), there. Null: their mind has them do nothing.
   */
  private thingLook(p: Person, at: THREE.Vector3): { yaw: number; hold: number | null; atOn: boolean } | null {
    const mb = p.mb, mind = p.mind;
    if (!mind.activity && !mb.leaving) return null;
    // (where they are: seated or lying, where their eyes are -- TOTL keeps their place where they stood to sit, beside
    //  the seat -- else where they stand)
    const eyeNow = p.body.sitShare() > 0 || p.body.lieShare() > 0 ? p.body.ch.eyeWorld(this.v5) : null;
    const m = eyeNow ? { x: eyeNow.x / U, z: eyeNow.z / U } : p.body.motion;
    const chair = mb.chairNow;
    const thing = chair?.object ?? mind.thing;
    const place = chair?.at ?? thing?.at ?? null;
    if (thing && place) at.set(place.x, p.body.ground + (chair ? CHAIR_LOOK_HEIGHT : THING_LOOK_HEIGHT[thing.type] ?? 0.8), place.z);
    const toThing = place ? Math.atan2(place.x - m.x, place.z - m.z) : null;
    const walkTo = mb.walkTo;
    // (their hands at work, home life: at the food in their hand or on the plate, standing or seated -- v0.3.115)
    if (!walkTo && p.life.lookPoint(at)) return { yaw: Math.atan2(at.x - m.x, at.z - m.z), hold: mb.holdYaw, atOn: true };
    if (walkTo && mb.faceWalking !== null) return { yaw: toThing ?? mb.faceWalking, hold: mb.faceWalking, atOn: toThing !== null };
    if (walkTo) {
      const hold = Math.atan2(walkTo.x - m.x, walkTo.z - m.z);
      return toThing !== null && mb.walkLeft() < ASKED_LOOK_NEAR ? { yaw: toThing, hold, atOn: true } : { yaw: hold, hold, atOn: false };
    }
    if (mb.lookYaw !== null) return { yaw: mb.lookYaw, hold: mb.holdYaw, atOn: !!thing && !SEATS.has(thing.type) };
    if (!thing || SEATS.has(thing.type) || toThing === null) return { yaw: mb.holdYaw ?? p.body.facing(), hold: mb.holdYaw, atOn: false };
    // STANDING ON IT (an exercise mat: the spot is where they stand to work): the way to its middle is a few centimetres'
    // worth of nothing, and pointed their head to one side for the whole 15 to 30 minutes of the work (v0.3.116, Joshua:
    // "why is her head stuck to the side?"). Ahead, then, like a seat.
    if (place && Math.hypot(place.x - m.x, place.z - m.z) < LOOK_AT_LEAST) return { yaw: mb.holdYaw ?? p.body.facing(), hold: mb.holdYaw, atOn: false };
    return { yaw: toThing, hold: mb.holdYaw, atOn: true };
  }

  /**
   * v0.3.114 GDM main.ts `actionPitchWant` at home: how far their head (first person, the view) looks DOWN at what they
   * do, radians (+ down, the Homestead camera's way): at the thing, down to it from their eyes; walking over, a little.
   */
  private actionPitch(p: Person, asked: { atOn: boolean } | null, at: THREE.Vector3): number {
    if (!asked) return 0;
    if (asked.atOn) {
      const eye = p.body.ch.eyeWorld(this.v5) ? this.v5.divideScalar(U) : null;
      if (!eye) return 0;
      return -Math.max(-FIRST_PERSON_BUSY_PITCH_MOST, Math.atan2(at.y - eye.y, Math.max(0.3, Math.hypot(at.x - eye.x, at.z - eye.z))));
    }
    return p.mb.walkTo ? -FIRST_PERSON_WALK_PITCH : 0;
  }

  /** v0.3.114 first person's view kept within their neck's reach of their body (`NECK`): the drag stops there */
  private keepInNeck(cam: HomeCamera, base: number): void {
    const off = Math.atan2(Math.sin(cam.yaw - base), Math.cos(cam.yaw - base));
    if (Math.abs(off) > NECK.side) cam.yaw = base + Math.sign(off) * NECK.side;
    cam.pitch = THREE.MathUtils.clamp(cam.pitch, -NECK.upDeg * Math.PI / 180, NECK.downDeg * Math.PI / 180);
  }

  /**
   * v0.3.111 THE WAY THE PLAYED ONE'S HEAD FACES, as drawn (GDM compass yaw): from the crown of their head to their eyes,
   * along the ground (seated, lying, turned to look -- whatever their body does); else the way their body faces.
   */
  private headYaw(): number | undefined {
    const b = this.playing?.body;
    if (!b) return undefined;
    const head = b.ch.headWorld(new THREE.Vector3()), eye = b.ch.eyeWorld(new THREE.Vector3());
    if (head && eye) {
      const x = eye.x - head.x, z = eye.z - head.z;
      if (Math.hypot(x, z) > 0.5) return Math.atan2(x, z);
    }
    return b.facing();
  }

  /** v0.3.104 the CAM button: "CAM" and the style on, as the arena's */
  private viewLabel(): void {
    const cam = this.cam, b = this.stage?.viewButton;
    if (!cam || !b) return;
    b.replaceChildren('CAM', Object.assign(document.createElement('small'), { textContent: this.free.on ? 'Free' : CAM_NAMES[cam.style] }));
  }

  // ---- v0.3.131 THE SIDE RAIL: the character and map drawers, finding places, the route ---------------------------------

  /** What the HUD offers the career's modules (homestead/ui/rail.ts). */
  private railApi(): RailApi {
    const stage = this.stage!;
    return {
      drawerHost: stage.drawerHost, walletSlot: stage.walletSlot,
      register: (id, e) => stage.register(id, e),
      open: (id, tab) => stage.drawer(id, tab),
      toggle: (id, tab) => stage.toggle(id, tab),
      closeAll: () => stage.closeAll(),
      objective: (t, sub) => stage.objective(t, sub),
      flashObjective: () => stage.flashObjective(),
      locate: (p) => this.locate(p),
      goTo: (p) => this.goTo(p),
      toast: (t, sec) => stage.toast(t, sec),
    };
  }

  private charDrawer: RailDrawer | null = null;
  private charFor: Person | null = null;
  private charT = 0;
  private mapDrawer: RailDrawer | null = null;

  /** The character and map drawers (each visit: the people are new). */
  private makeRailDrawers(): void {
    const stage = this.stage!;
    this.charDrawer?.dispose(); this.mapDrawer?.dispose();
    this.charDrawer = new RailDrawer(stage.drawerHost, 'Character', '', [
      { id: 'needs', label: 'Needs' }, { id: 'activity', label: 'Activity' }, { id: 'look', label: 'Look & view' },
    ], (body, tab) => this.characterBody(body, tab), () => { this.cards?.markOpen(null); });
    stage.register('character', this.charDrawer);
    this.mapDrawer = new RailDrawer(stage.drawerHost, 'Navigation', 'Farm map', [], (body) => this.mapBody(body));
    stage.register('map', {
      open: () => { if (!this.strategy?.on) this.toggleStrategy(); this.mapDrawer!.open(); },
      close: () => this.mapDrawer!.close(),
      isOpen: () => this.mapDrawer!.isOpen(),
    });
  }

  /** MAP (and M): the strategy view with the places to find; again: back to the view before. */
  private mapButton(): void {
    const stage = this.stage; if (!stage) return;
    if (this.strategy?.on) { this.mapDrawer?.close(); this.toggleStrategy(); stage.syncDock(); return; }
    stage.drawer('map');
  }

  /**
   * A PORTRAIT TAPPED (the top bar): selects them (alone) and opens their drawer; tapped again with the drawer open, the
   * drawer closes and they stay selected (a tap on the floor or on a thing then gives them a task); once more, let go.
   */
  private portraitTap(name: string): void {
    const p = this.people.find((q) => q.name === name), stage = this.stage, d = this.charDrawer;
    if (!p || !stage || !d) return;
    stage.hideTaskMenu();
    this.cardsIn = 0;
    if (d.isOpen() && this.charFor === p) {
      d.close(); stage.syncDock();
      stage.toast(`${p.name} selected: tap the floor or a thing to give a task`, 2.4);
      return;
    }
    if (!d.isOpen() && this.selected.has(name) && this.selected.size === 1) { this.selected.clear(); return; }
    this.selected.clear(); this.selected.add(name);
    this.charFor = p;
    d.setTitle('Character', p.name);
    stage.drawer('character');
    this.cards?.markOpen(p.name);
  }

  /** The character drawer's tab. */
  private characterBody(body: HTMLElement, tab: string): void {
    const p = this.charFor;
    if (!p) return;
    const played = p === this.playing && !this.auto;
    const doing = played && !p.mind.activity ? (p.body.motion.speed > 0.2 ? 'Walking' : 'Standing') : p.mind.doing;
    const doingText = doing.charAt(0).toUpperCase() + doing.slice(1);
    const head = mk('div', 'hs-box', body);
    const row = mk('div', 'hs-row-between', head);
    const words = mk('div', '', row);
    mk('strong', '', words, p.name);
    mk('div', 'hs-muted', words, doingText);
    mk('span', `hs-tag${played ? ' is-amber' : ''}`, row, played ? 'MANUAL' : 'AUTO');
    if (tab === 'needs') {
      const n = needsFromReading(p.body.vitals.reading);
      const rows: [MeterKey, string, number, boolean][] = [['food', '🍽 Food', n.food, false], ['water', '💧 Water', n.water, false], ['bath', '🚽 Bathroom', n.bathroom, true], ['energy', '🔋 Energy', n.energy, false]];
      for (const [key, label, v, high] of rows) {
        // (the bathroom shown as the others are, how comfortable: 100% none needed; its urge in the line under it)
        const pc = Math.round(Math.max(0, Math.min(1, v)) * 100), shown = high ? 100 - pc : pc;
        const m = mk('div', `hs-meter-row${shown < 20 ? ' is-low' : ''}`, body);
        mk('span', 'hs-ml', m, label);
        mk('span', 'hs-mb', m).appendChild(mk('i', '')).style.width = `${shown}%`;
        mk('b', '', m, `${shown}%`);
        const eta = this.meterText(p, key).replace(/^\d+% - /, '');
        mk('div', 'hs-eta', body, high ? `Urge ${pc}% · ${eta}` : eta);
      }
      const acts = mk('div', 'hs-acts', body);
      if (played) railButton(acts, '🤖 Back to Auto', () => { this.setAuto(true); this.charDrawer?.refresh(); });
      else railButton(acts, '🎮 Take control', () => { if (p !== this.playing) this.swapTo(p); this.setAuto(false); this.charDrawer?.refresh(); }, 'gold');
      railButton(acts, '◎ Follow', () => { this.charDrawer?.close(); this.watch(p, 'follow'); }, 'flat');
      railButton(body, this.statsFor === p ? '📊 Hide full stats' : '📊 Full stats on screen', () => {
        this.statsFor = this.statsFor === p ? null : p;
        if (this.statsFor && !this.auto) this.stage?.toast('Full stats show on Auto; by hand the vitals card is on screen', 2.4);
        this.charDrawer?.refresh();
      }, 'flat').classList.add('hs-wide');
      return;
    }
    if (tab === 'activity') {
      const cur = railItem(body, '📋', 'Right now', doingText);
      railButton(cur.side, '◎ Locate', () => { this.charDrawer?.close(); this.locateAt(p.body.motion.x, p.body.motion.z, p.name); }, 'flat');
      mk('h3', '', body, 'Send them to a place');
      for (const pl of PLACES) {
        const it = railItem(body, pl.icon, pl.name, pl.blurb);
        railButton(it.side, 'Go', () => { this.charDrawer?.close(); this.goTo(pl.id, [p]); });
      }
      mk('p', 'hs-muted', body, `Tip: with ${p.name} selected, tap the floor to walk there, or a thing to use it.`);
      const both = railButton(body, '👥 Select both (give them a task together)', () => {
        for (const q of this.people) this.selected.add(q.name);
        this.charDrawer?.close();
        this.stage?.toast('Both selected: tap the floor or a thing', 2.2);
      }, 'flat');
      both.classList.add('hs-wide');
      return;
    }
    // LOOK & VIEW
    railButton(body, '🎨 Edit their look', () => { this.charDrawer?.close(); this.openAppearance(p.id); }, 'gold').classList.add('hs-wide');
    railButton(body, this.thoughtsShown(p) ? '💭 Hide their thoughts' : '💭 Show their thoughts', () => { this.flip([p], false); this.charDrawer?.refresh(); }, 'flat').classList.add('hs-wide');
    mk('h3', '', body, 'Watch with a camera');
    const grid = mk('div', 'hs-cam-grid', body);
    for (const st of CAM_STYLES) railButton(grid, CAM_NAMES[st], () => { this.charDrawer?.close(); this.watch(p, st); }, 'flat');
  }

  /** The map drawer: every place, with Locate and Go there. */
  private mapBody(body: HTMLElement): void {
    mk('p', '', body, 'Locate shows a place on the map with a beacon. Go there sends the selected character (or the one you play).');
    for (const pl of PLACES) {
      const box = mk('div', 'hs-box', body);
      mk('strong', '', box, `${pl.icon} ${pl.name}`);
      mk('div', 'hs-muted', box, pl.blurb);
      const acts = mk('div', 'hs-acts', box);
      railButton(acts, '◎ Locate', () => { this.mapDrawer?.close(); this.locate(pl.id); }, 'flat');
      railButton(acts, '↗ Go there', () => { this.mapDrawer?.close(); this.goTo(pl.id); });
    }
  }

  /**
   * Where a place is: what the map shows (`look`), where one walks to (`walk`), and for a place out on the farm the
   * farm's own ways there (`via`, metres): out of the yard's south gate down the access path to the farm road, along it,
   * and up the workshop's (or the garage's) access path to its big door (Layout A's roads, farmLayout.ts).
   */
  private placeSpot(id: PlaceId): { look: { x: number; z: number }; walk: { x: number; z: number }; via?: { x: number; z: number }[] } {
    switch (id) {
      case 'homestead': { const a = homeAt(8, 5), w = homeAt(8, 12.2); return { look: a, walk: w }; }
      case 'planters': { const a = homeAt(8, 17); return { look: a, walk: a }; }
      case 'workshop': {
        const open = this.careerLink ? equipmentOf(this.careerLink.economy).workshopOpen : false;
        const door = WORKSHOP_SPOTS.doorOutside, walk = open ? WORKSHOP_SPOTS.walkway : door;
        const via = [{ x: 0, z: 200 }, { x: door.x, z: 200 }, { x: door.x, z: door.z }, ...(open ? [WORKSHOP_SPOTS.doorInside, WORKSHOP_SPOTS.walkwayStart, walk] : [])];
        return { look: { x: WORKSHOP.x, z: WORKSHOP.z }, walk, via };
      }
      case 'field': {
        // (v0.3.133 Chapter 2's first field: the middle of its section; found on the map, not walked to)
        const b = sectionBox(FIRST_FIELD.column, FIRST_FIELD.row), c = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
        return { look: c, walk: c };
      }
      case 'garage': {
        const walk = { x: GARAGE.x, z: GARAGE.z + GARAGE.d / 2 + 2.5 };
        return { look: { x: GARAGE.x, z: GARAGE.z }, walk, via: [{ x: 0, z: 200 }, { x: walk.x, z: 200 }, walk] };
      }
    }
  }

  /** LOCATE: the map view over the place, a beacon on it. */
  private locate(id: PlaceId): void {
    const sp = this.placeSpot(id);
    this.locateAt(sp.look.x, sp.look.z, placeOf(id).name, sp.walk);
  }
  private locateAt(x: number, z: number, name: string, mark = { x, z }): void {
    const s = this.strategy; if (!s) return;
    if (!s.on) this.toggleStrategy();
    s.focus.set(x, z);
    this.beaconAt(mark.x, mark.z);
    this.stage?.toast(`📍 ${name}`, 2);
  }

  // (the beacon: a gold ring on the ground and a tall soft beam, for BEACON_SECONDS)
  private beacon: THREE.Group | null = null;
  private beaconLeft = 0;
  private beaconAt(x: number, z: number): void {
    const scene = this.worldScene; if (!scene) return;
    if (!this.beacon) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.4, 40), new THREE.MeshBasicMaterial({ color: 0xffc96a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; ring.renderOrder = 5;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x8be8ef, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.y = 15;
      g.add(ring, beam);
      g.name = 'totl-beacon';
      this.beacon = g;
    }
    const g = this.beacon;
    g.position.set(x, this.farm?.heightAt(x, z) ?? 0, z);
    if (!g.parent) scene.add(g);
    this.beaconLeft = 12;
  }
  private beaconFrame(dt: number): void {
    const g = this.beacon; if (!g || !g.parent) return;
    this.beaconLeft -= dt;
    if (this.beaconLeft <= 0) { this.beaconOff(); return; }
    const k = 1 + 0.12 * Math.sin(performance.now() / 180);
    g.children[0].scale.set(k, k, k);
  }
  private beaconOff(): void {
    const g = this.beacon; if (!g) return;
    g.removeFromParent();
    for (const m of g.children as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.beacon = null;
  }

  /**
   * GO THERE: the selected character(s), else the one played, walk to the place; the route bar follows the first. Round
   * the house and the yard their mind walks them (doorways, people, furniture); a place out on the farm is a TRIP: out to
   * the yard's gate by their mind, then along the farm's roads (`via`), the body walking as it walks to anything.
   */
  private route: { who: Person; name: string; spot: { x: number; z: number }; since: number } | null = null;
  private trip: { who: Person; points: { x: number; z: number }[]; i: number; phase: 'yard' | 'road'; still: number; since: number } | null = null;
  private goTo(id: PlaceId, who?: Person[]): void {
    const sp = this.placeSpot(id), name = placeOf(id).name;
    let list = who ?? (this.chosen().length ? this.chosen() : this.playing ? [this.playing] : []);
    if (!list.length) return;
    this.endTrip();
    if (sp.via) {
      // (out on the farm: one walks, the first chosen)
      list = [list[0]];
      const p = list[0], m = p.body.motion, here = { x: m.x, z: m.z };
      const inYard = this.world?.travel(here, TRIP_YARD) != null;
      if (inYard) {
        if (p === this.playing && p.mind.asked) this.stopAsked();
        if (!p.mind.doNow({ word: 'WALK HERE', activity: 'wander', spot: TRIP_YARD })) { this.stage?.showNotice(`${p.name} can't head there right now`, 1.8); return; }
        this.trip = { who: p, points: sp.via, i: 0, phase: 'yard', still: 0, since: performance.now() };
      } else {
        // (already out on the farm: from the nearest point of the way on)
        let i = 0, best = Infinity;
        sp.via.forEach((q, k) => { const d = Math.hypot(q.x - here.x, q.z - here.z); if (d < best) { best = d; i = k; } });
        p.mind.stopNow(); p.mb.release();
        this.trip = { who: p, points: sp.via, i, phase: 'road', still: 0, since: performance.now() };
      }
    } else {
      list.forEach((p, k) => {
        const spot = { x: sp.walk.x + (k ? 0.7 : 0), z: sp.walk.z };
        if (p === this.playing && p.mind.asked) this.stopAsked();
        if (!p.mind.doNow({ word: 'WALK HERE', activity: 'wander', spot })) this.stage?.showNotice(`${p.name} can't head there right now`, 1.8);
      });
    }
    this.route = { who: list[0], name, spot: sp.walk, since: performance.now() };
    this.beaconAt(sp.walk.x, sp.walk.z);
    this.stage?.setRoute(`${list.map((p) => p.name).join(' & ')} walking to ${name}`);
    this.stage?.toast(`Walking to ${name}`, 1.6);
  }
  /**
   * A TRIP's frame for this person: true while the trip walks them (their mind and its walk wait); false when their mind
   * has them (on the way to the yard's gate, or no trip).
   */
  private tripFor(p: Person, dt: number): boolean {
    const t = this.trip;
    if (!t || t.who !== p) return false;
    const m = p.body.motion;
    if (t.phase === 'yard') {
      if (Math.hypot(m.x - TRIP_YARD.x, m.z - TRIP_YARD.z) < 2.2) { p.mind.stopNow(); p.mb.release(); t.phase = 'road'; t.still = 0; }
      else {
        if (!(p.mind.activity === 'wander' && p.mind.choice?.asked) && performance.now() - t.since > 1500) this.clearRoute(false);
        return false;
      }
    }
    if (p.body.sitShare() > 0 || p.body.lieShare() > 0) return false;
    let pt = t.points[t.i];
    if (Math.hypot(pt.x - m.x, pt.z - m.z) < 1.2) {
      t.i++;
      if (t.i >= t.points.length) { p.mb.walkTo = null; this.trip = null; return false; }
      pt = t.points[t.i]; t.still = 0;
    }
    // (stuck against something for a while: the trip is given up)
    t.still = m.speed < 0.15 ? t.still + dt : 0;
    if (t.still > 4) { this.stage?.toast(`${p.name} couldn't find the way: walk them on with the stick`, 2.6); this.clearRoute(true); return false; }
    p.mb.walkTo = pt;
    return true;
  }
  private endTrip(): void {
    const t = this.trip;
    this.trip = null;
    if (t) t.who.mb.walkTo = null;
  }
  private routeFrame(): void {
    const r = this.route; if (!r) return;
    const b = r.who.body.motion, d = Math.hypot(b.x - r.spot.x, b.z - r.spot.z);
    if (d < 2.2 && !(this.trip && this.trip.who === r.who)) { this.stage?.toast(`${r.who.name} arrived at ${r.name}`, 2); this.clearRoute(false); return; }
    // (their walk let go -- taken over, or something more urgent -- after the first moment: the bar goes)
    const going = (this.trip && this.trip.who === r.who) || (r.who.mind.activity === 'wander' && !!r.who.mind.choice?.asked);
    if (!going && performance.now() - r.since > 1500) this.clearRoute(false);
  }
  /** The route bar gone (`stop`: their walk stopped too). */
  private clearRoute(stop: boolean): void {
    const r = this.route;
    this.route = null;
    this.endTrip();
    this.stage?.setRoute(null);
    if (stop && r) { r.who.mind.stopNow(); r.who.mb.release(); this.beaconOff(); }
  }

  private strategyFromFirst = false;
  /** v0.3.111 the action the first-person view last followed (a new one takes the view back) */
  private viewAct = '';
  private toggleStrategy(): void {
    const s = this.strategy, cam = this.cam, me = this.playing;
    if (!s || !cam || !me) return;
    if (!s.on && this.free.on) this.freeOff();
    if (!s.on) {
      this.strategyFromFirst = cam.mode === 'first';
      cam.mode = 'third';
      s.open(me.body.motion.x, me.body.motion.z, this.team === 'lettuce' ? 0 : Math.PI);
    } else {
      s.close();
      if (this.strategyFromFirst) cam.mode = 'first';
      if (this.auto) this.free.open(me.body.motion.x, me.body.motion.z, cam.yaw);   // (v0.3.112 back to the Free camera)
    }
    this.stage!.strategyButton.classList.toggle('is-on', s.on);
    this.viewLabel();
  }

  /** 🔄: the other one is played; the one left lives by their mind (GDM `swapCharacter`). */
  private swap(): void {
    const to = this.people.find((p) => p !== this.playing);
    if (to) this.swapTo(to);
  }
  private swapTo(to: Person): void {
    const from = this.playing, cam = this.cam;
    if (!from || !cam || to === from) return;
    this.detail.reset();
    from.cam = { yaw: cam.yaw, pitch: cam.pitch };
    from.mind.setMode('autonomous');
    // (v0.3.108 on AUTO both stay on their own: the camera just follows the other one)
    to.mind.setMode(this.auto ? 'autonomous' : 'manual');
    if (!this.auto) to.mb.release();
    this.playing = to;
    this.food?.close(); this.foodAt = null;
    if (to.cam) { cam.yaw = to.cam.yaw; cam.pitch = to.cam.pitch; } else { cam.yaw = to.body.facing(); cam.pitch = 0.12; }
    this.stage!.showNotice(`Now playing ${to.name}`, 1.6);
  }

  /**
   * v0.3.108 AUTO on: the one played lives by their mind too, so both are on their own (Joshua: "you can play the whole
   * game yourself, or let it automatically do everything"); off: you play them again (what their mind was doing is let
   * go, as when the player takes over: mind.ts setMode).
   */
  private setAuto(on: boolean, why = ''): void {
    const me = this.playing;
    if (!me || on === this.auto) return;
    this.auto = on;
    me.mind.setMode(on ? 'autonomous' : 'manual');
    if (!on) me.mb.release();
    if (this.stick) this.stick.autoRun = false;
    this.stage?.autoButton.classList.toggle('is-on', on);
    // (v0.3.109 on Auto the cards where the vitals card is; by hand the vitals card, nothing selected)
    this.stage?.setAutoLook(on);
    if (!on) { this.selected.clear(); this.statsFor = null; this.freeOff(); }
    // (v0.3.112 Joshua: "If you aren't controlling either character, we should make the available cameras generic like
    //  pan, tilt, zoom": on Auto, the Free camera; a card's 🎥 Watch puts a camera on one of them)
    else if (!this.strategy?.on) this.freeOn();
    this.stage?.showNotice(on ? '🤖 Auto: both live on their own' : `🎮 Manual: you play ${me.name}${why}`, 1.8);
  }
  /** v0.3.108 their bubble's chip: 🤖 Auto -> you play them (the other is on their own); 🎮 Manual -> Auto */
  private modeTap(name: string): void {
    const p = this.people.find((q) => q.name === name);
    if (!p) return;
    if (p === this.playing) { this.setAuto(!this.auto); return; }
    if (!this.auto) { this.swap(); return; }
    this.swapTo(p);
    this.setAuto(false);
  }

  // ---- v0.3.112 the Free camera, Watch, and each card's menu --------------------------------------------------------

  /** The Free camera on, over the one followed, looking the way the view looked. */
  private freeOn(): void {
    const me = this.playing, cam = this.cam;
    if (!me || !cam || this.strategy?.on) return;
    if (!this.free.on) this.free.open(me.body.motion.x, me.body.motion.z, cam.yaw);
    this.viewLabel();
    this.stage?.showNotice('🎥 Free camera: 1 finger turns · 2 fingers pan · pinch zooms · twist turns', 2.4);
  }
  private freeOff(): void {
    if (!this.free.on) return;
    this.free.close();
    this.viewLabel();
  }
  /** 🎥 WATCH: a camera on someone (on Auto both stay on their own; the camera follows them). */
  private watch(p: Person, style: CamStyle): void {
    const cam = this.cam; if (!cam) return;
    if (this.strategy?.on) this.toggleStrategy();
    if (p !== this.playing) this.swapTo(p);
    this.freeOff();
    this.thirdForLying = false;
    this.viewFreed = false;
    cam.setStyle(style, this.headYaw());
    this.viewLabel();
    this.stage?.showNotice(`🎥 ${CAM_NAMES[style]} on ${p.name}`, 1.4);
  }
  /** CAM held: on Auto the Free camera and each camera on the one followed; by hand, the cameras on them. */
  private camList(): void {
    const cam = this.cam, me = this.playing; if (!cam || !me || !this.stage) return;
    const items = CAM_STYLES.map((st) => ({ id: st as string, name: this.auto ? `${CAM_NAMES[st]} · ${me.name}` : CAM_NAMES[st] }));
    if (this.auto) items.unshift({ id: 'free', name: '🎥 Free camera' });
    this.stage.showCamList(items, this.free.on ? 'free' : cam.style, (id) => {
      if (id === 'free') this.freeOn();
      else if (this.auto) this.watch(me, id as CamStyle);
      else this.pickView(id as CamStyle);
    });
  }
  /** v0.3.112 the stats asked for from a card: the vitals card's own panel, theirs, under the cards */
  private statsFrame(): void {
    const stage = this.stage, p = this.statsFor;
    const show = !!p && this.auto && !!stage;
    // (all their stats, as the big card shows them, in the card's own style and units)
    if (!this.statsPanel && show) { this.statsPanel = new VitalsPanel(); this.statsPanel.setShown('all'); this.statsPanel.setStyle(this.statsLook.style); this.statsPanel.setUnits(this.statsLook.units); stage!.statsHost.appendChild(this.statsPanel.element); }
    if (stage) stage.statsHost.hidden = !show;
    if (!show || !this.statsPanel) return;
    const b = p!.body;
    this.statsPanel.show(b.vitals.reading, { speed: b.motion.speed, week: null, kick: false, winded: b.pace.holdLeft > 0 });
    stage!.statsTitle.textContent = `📊 ${p!.name}`;
  }

  // ---- v0.3.109 the character cards: live pictures, selecting, and asking by a tap -----------------------------------

  /** The selected people (by their cards). */
  private chosen(): Person[] { return this.people.filter((p) => this.selected.has(p.name)); }

  /** The cards' words and bars, four times a second. */
  private cardsFrame(dt: number): void {
    const cards = this.cards;
    if (!cards) return;
    // (each one's levels every 2 real seconds, the last minute kept: how fast each is going)
    // (on the real clock: a slow frame's dt is capped)
    const nowMs = performance.now();
    if (nowMs - this.levelsAt >= 2000) {
      this.levelsAt = nowMs;
      for (const p of this.people) {
        const n = needsFromReading(p.body.vitals.reading), list = this.levels.get(p.name) ?? [];
        list.push({ t: this.clock.totalSeconds, v: { food: n.food, water: n.water, bath: n.bathroom, energy: n.energy } });
        if (list.length > 30) list.shift();
        this.levels.set(p.name, list);
      }
    }
    // (a meter's tip: 3 seconds, its words kept up to date while it shows)
    if (this.meterTip) {
      if (nowMs >= this.meterTip.until) { cards.tip(this.meterTip.name, null); this.meterTip = null; }
    }
    this.cardsIn -= dt;
    if (this.cardsIn > 0) return;
    this.cardsIn = 0.25;
    for (const p of this.people) {
      const r = p.body.vitals.reading, n = needsFromReading(r);
      const played = p === this.playing && !this.auto;
      const doing = played && !p.mind.activity ? (p.body.motion.speed > 0.2 ? 'Walking' : 'Standing') : p.mind.doing;
      cards.update(p.name, {
        doing: doing.charAt(0).toUpperCase() + doing.slice(1), auto: !played, selected: this.selected.has(p.name),
        food: n.food, water: n.water, bathroom: n.bathroom, energy: n.energy,
      });
      if (this.meterTip?.name === p.name) cards.tip(p.name, this.meterTip.key, this.meterText(p, this.meterTip.key));
    }
  }

  /**
   * v0.3.109 A METER'S TIP (Joshua: "26% - ETA (2h:27m)"): its level, and in game time how long until it runs out (food,
   * water, energy) or fills (the bathroom), at the pace of the last minute; filling (being eaten, drunk, slept) or
   * holding steady instead when it is not going that way.
   */
  private meterText(p: Person, key: MeterKey): string {
    const r = needsFromReading(p.body.vitals.reading);
    const now = { food: r.food, water: r.water, bath: r.bathroom, energy: r.energy }[key];
    const pc = `${Math.round(Math.max(0, Math.min(1, now)) * 100)}%`;
    const list = this.levels.get(p.name) ?? [];
    const first = list[0], last = list[list.length - 1];
    const span = first && last ? last.t - first.t : 0;
    if (span < 10) return `${pc} - ETA (…)`;
    const rate = (last.v[key] - first.v[key]) / span;           // (per game second)
    const toward = key === 'bath' ? rate : -rate;                 // (toward running out, or the bathroom toward full)
    if (toward <= 1e-7) return `${pc} - ${key === 'bath' ? (rate < -1e-7 ? 'emptying' : 'steady') : (rate > 1e-7 ? 'filling' : 'steady')}`;
    const secs = (key === 'bath' ? 1 - now : now) / toward;
    const m = Math.round(secs / 60), h = Math.floor(m / 60);
    return `${pc} - ETA (${h}h:${String(m % 60).padStart(2, '0')}m)`;
  }

  /**
   * v0.3.122 Each farm job waiting given to someone free (awake, not seeing to a need, not on another job), the nearest
   * first; and each one's arrival told to its card (they're at the bed, working).
   */
  private assignFarmJobs(): void {
    const now = performance.now();
    for (const j of this.farmJobs) {
      if (j.worker) {
        if (!j.arrived && j.worker.mind.activity === 'farm' && j.worker.mind.step?.kind === 'work') { j.arrived = true; j.ask.arrived(); }
        continue;
      }
      const taken = new Set(this.farmJobs.map((o) => o.worker).filter(Boolean));
      const free = this.people
        .filter((p) => !taken.has(p) && p.mind.canTakeJob && (this.farmRest.get(p.name) ?? 0) <= now)
        .sort((a, b) => Math.hypot(a.body.motion.x - j.ask.spot.x, a.body.motion.z - j.ask.spot.z) - Math.hypot(b.body.motion.x - j.ask.spot.x, b.body.motion.z - j.ask.spot.z));
      for (const p of free) {
        if (p === this.playing && p.mind.asked) this.stopAsked();
        const task = {
          what: j.ask.what, spot: j.ask.spot, at: j.ask.at, seconds: j.ask.seconds,
          finish: () => { this.farmJobs = this.farmJobs.filter((o) => o !== j); j.ask.finish(); },
          dropped: () => {
            // (stopped on the way or half done: back in the queue for whoever is free next; this one rests from it a while)
            if (!this.farmJobs.includes(j)) return;
            j.worker = null; j.arrived = false;
            this.farmRest.set(p.name, performance.now() + 15000);
            j.ask.assigned('');
          },
        };
        if (p.mind.doNow({ word: 'FARM', activity: 'farm', task })) {
          j.worker = p; j.arrived = false;
          j.ask.assigned(p.name);
          break;
        }
        this.farmRest.set(p.name, now + 5000);   // (can't get there now: tried again shortly)
      }
    }
  }

  /**
   * A card's LIVE PICTURE (Joshua: "real little profile pictures ... that automatically update like the pre-battle
   * loading game screen"): head and shoulders from in front.
   * v0.3.120 they look into the lens and idle on their own -- a slight sway, breathing, a blink now and then.
   * v0.3.122 THEIR OWN PORTRAIT MODELS (Joshua, 2026-12-15: "the small profile pictures and UI seem to lag slightly...
   *   use lightweight independent portrait models that share the character's appearance and assets without needing
   *   another live CCBS instance"). v0.3.120 drew the person into a corner of the game's canvas and copied it out with
   *   drawImage: on an iPhone that snapshots the WHOLE full-screen canvas and makes the page wait for the GPU, about six
   *   times a second -- the stutter in the pictures and the late button taps. Now:
   *     • each person has a second, light character (v0.3.123 its own runtime detail level, PORTRAIT_DETAIL: the same files, textures and appearance, no
   *       live body -- a pregnant Aurora's belly is her model's own shape keys) standing alone in a small portrait scene,
   *       playing its own idle and `portraitPose` (looking into the lens, sway, breathing), never what they are doing;
   *     • it is drawn into a small render target the card's size, read back WITHOUT waiting (readRenderTargetPixelsAsync:
   *       the pixels land a frame or two later) and put into the card; a blink drawn over it as before;
   *     • one picture a frame at most, each person about every PORTRAIT_EVERY seconds.
   */
  private portraitFrame(r: THREE.WebGLRenderer): void {
    const cards = this.cards;
    if (!cards || !this.people.length || !this.HumanCharacterClass) return;
    const t0 = performance.now();
    const dt = 1 / 60;
    this.portraitClock += dt;
    const now = this.portraitClock;
    const warm = this.portraitWarm > 0;
    let list: Person[];
    if (warm) list = this.people;
    else {
      // (whoever is most overdue: a blink starting or ending first, else the next in turn)
      let best: Person | null = null, bestDue = Infinity;
      for (const p of this.people) {
        const st = this.portraitState(p);
        const due = Math.min(st.next, st.blinkOpen > 0 ? st.blinkOpen : Infinity, st.blinkAt);
        if (due < bestDue) { bestDue = due; best = p; }
      }
      if (!best || bestDue > now) { this.stats.portraitMs = this.stats.portraitMs * 0.95 + (performance.now() - t0) * 0.05; return; }
      list = [best];
    }
    for (const p of list) {
      const st = this.portraitState(p);
      const since = Math.min(0.5, Math.max(dt, now - st.drawnAt));
      st.drawnAt = now;
      st.next = now + PORTRAIT_EVERY;
      let shut = false;
      if (st.blinkOpen > 0 && now >= st.blinkOpen) st.blinkOpen = 0;                         // (eyes open again)
      else if (now >= st.blinkAt) { shut = true; st.blinkOpen = now + PORTRAIT_BLINK; st.blinkAt = now + 2.5 + Math.random() * 4; }
      const face = cards.face(p.name);
      const model = this.portraitModel(p);
      if (!face || !model || !model.ready) continue;
      const ch = model.ch;
      // (their own idle, on the spot, at real speed; then their face to the lens, breathing and swaying)
      ch.update(this.portraitFrameIn(model.x, since));
      const head = ch.headWorld(new THREE.Vector3()), eye = ch.eyeWorld(new THREE.Vector3());
      if (!head) continue;
      let fx = 0, fz = 1;
      if (eye) { const ex = eye.x - head.x, ez = eye.z - head.z, l = Math.hypot(ex, ez); if (l > 0.5) { fx = ex / l; fz = ez / l; } }
      const target = head.clone().add(new THREE.Vector3(0, -0.08 * U, 0));
      const c = this.portraitCam;
      c.near = 0.05 * U; c.far = 6 * U; c.aspect = 1; c.updateProjectionMatrix();
      c.position.set(target.x + fx * 0.95 * U, target.y + 0.06 * U, target.z + fz * 0.95 * U);
      c.lookAt(target);
      c.updateMatrixWorld();
      c.layers.set(0);
      // (the key light from in front of them, up and to one side, wherever they face)
      const key = this.portraitKey;
      if (key) { key.position.set(c.position.x + fz * 0.6 * U, c.position.y + 1.2 * U, c.position.z - fx * 0.6 * U); key.target.position.copy(target); key.target.updateMatrixWorld(); }
      ch.portraitPose(c.position, now, st.seed);
      // (the irises on the picture now, for a blink drawn when its pixels land)
      const eyes = shut ? this.irisesOnPicture(ch, face.canvas.width, face.canvas.height) : null;
      const rt = this.portraitTarget(face.canvas.width, face.canvas.height);
      const was = r.getRenderTarget();
      r.setRenderTarget(rt);
      r.setClearColor(0x1d4361, 1);
      r.clear();
      r.render(this.portraitScene!, c);
      r.setRenderTarget(was);
      this.readPortrait(r, rt, face, eyes);
    }
    this.stats.portraitMs = this.stats.portraitMs * 0.95 + (performance.now() - t0) * 0.05;
  }

  /** v0.3.122 a person's portrait model (made, or made again when their look changed), standing apart in the portrait scene. */
  private portraitModel(p: Person): { ch: HumanCharacter; x: number; ready: boolean } | null {
    const src = p.body.ch, key = JSON.stringify(src.currentLook) + '|' + src.buildKey;
    let m = this.portraitModels.get(p.name);
    if (m && m.key === key) return m;
    const lib = this.game.field.humans.library, HC = this.HumanCharacterClass;
    const asset = lib?.get(p.body.actor, false);
    if (!asset || !HC || !this.shadow) return m ?? null;
    if (m) { m.ch.root.removeFromParent(); m.ch.dispose(); }
    // (each one well apart from the others: nobody else in their picture)
    const x = (this.portraitModels.size + (m ? 0 : 0)) * 40 * U;
    this.portraitMade++;
    const ch: HumanCharacter = new HC(asset, { ...src.currentLook }, this.shadow);
    this.portraitScene!.add(ch.root);
    const made = { ch, x: m?.x ?? x, key, ready: false };
    // (settled before its first picture: a new character turns to its facing and fades to its light model over its
    //  first second -- drawn straight away it showed the back of her head, or nothing; and never culled: the portrait
    //  camera is right on it)
    ch.root.traverse((o) => { o.frustumCulled = false; });
    for (let k = 0; k < PORTRAIT_SETTLE_STEPS; k++) ch.update(this.portraitFrameIn(made.x, 1 / 30));
    // (drawn once its look is on -- colours, then its hairstyle's file: until then the card keeps its last picture)
    void ch.dressing.then(() => { made.ready = true; }, () => { made.ready = true; });
    this.portraitModels.set(p.name, made);
    return made;
  }

  /** v0.3.122 a portrait model's frame: standing on its own spot, facing the same way, at its light detail (PORTRAIT_DETAIL, the camera right on it: its sharp set) */
  private portraitFrameIn(x: number, dt: number): import('../../characters/humanCharacter').HumanFrame {
    return { dt, x, y: 0, aim: 0, shot: false, reload: null, pixelsPerMetre: null, cameraMetres: 1, detail: PORTRAIT_DETAIL, ground: 0, unarmed: true, turnAtOnce: true };
  }

  /** v0.3.122 the small target a picture is drawn into (the card's own size; one, reused) */
  private portraitTarget(w: number, h: number): THREE.WebGLRenderTarget {
    let t = this.portraitRT;
    if (!t || t.width !== w || t.height !== h) {
      t?.dispose();
      t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true });
      t.texture.colorSpace = THREE.SRGBColorSpace;
      this.portraitRT = t;
    }
    return t;
  }

  /**
   * v0.3.122 its pixels into the card WITHOUT the page waiting for them (WebGL 2: they land a frame or two later); rows
   * turned the right way up, then the blink over them if one was due.
   */
  private readPortrait(r: THREE.WebGLRenderer, rt: THREE.WebGLRenderTarget, face: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }, eyes: { x: number; y: number }[] | null): void {
    const w = rt.width, h = rt.height, buf = new Uint8Array(w * h * 4);
    const put = () => {
      const img = face.ctx.createImageData(w, h), row = w * 4;
      for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row);
      face.ctx.putImageData(img, 0, 0);
      if (eyes) this.drawBlink(face, eyes);
    };
    if (r.capabilities.isWebGL2) {
      this.portraitReads++;
      r.readRenderTargetPixelsAsync(rt, 0, 0, w, h, buf).then(put, () => { /* (lost: the next picture comes soon) */ }).finally(() => { this.portraitReads--; });
    } else { r.readRenderTargetPixels(rt, 0, 0, w, h, buf); put(); }
  }

  /** v0.3.122 each iris where the portrait camera puts it on the picture (null when not measured or turned away) */
  private irisesOnPicture(ch: HumanCharacter, W: number, H: number): { x: number; y: number }[] | null {
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    if (!ch.irisesWorld(a, b)) return null;
    const cam = this.portraitCam;
    const px = (v: THREE.Vector3) => { const q = v.clone().project(cam); return { x: (q.x + 1) * 0.5 * W, y: (1 - q.y) * 0.5 * H }; };
    const pa = px(a), pb = px(b);
    return Math.hypot(pa.x - pb.x, pa.y - pb.y) < 2 ? null : [pa, pb];
  }

  /** v0.3.120 a person's portrait clock: when they are next drawn, when they next blink, their own wave offset */
  private portraitState(p: Person): { next: number; blinkAt: number; blinkOpen: number; seed: number; drawnAt: number } {
    let st = this.portraitStates.get(p.name);
    if (!st) {
      const seed = this.portraitStates.size + 1;
      st = { next: this.portraitClock + seed * 0.03, blinkAt: this.portraitClock + 1.5 + seed * 1.3, blinkOpen: 0, seed, drawnAt: this.portraitClock };
      this.portraitStates.set(p.name, st);
    }
    return st;
  }
  /**
   * v0.3.120 a blink, drawn on the picture: each eye closed over by an eyelid the colour of the skin just under it,
   * with a lash line (their eyes are painted on their skin, with no lids to move).
   */
  private drawBlink(face: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }, eyes: { x: number; y: number }[]): void {
    const H = face.canvas.height, ctx = face.ctx;
    const [pa, pb] = eyes, gap = Math.hypot(pa.x - pb.x, pa.y - pb.y);
    const rx = gap * 0.32, ry = gap * 0.2;
    for (const e of eyes) {
      let fill = 'rgb(200,150,120)';
      try {
        const d = ctx.getImageData(Math.round(e.x), Math.min(H - 1, Math.round(e.y + ry * 2.2)), 1, 1).data;
        fill = `rgb(${d[0]},${d[1]},${d[2]})`;
      } catch { /* (not readable) */ }
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.ellipse(e.x, e.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(40,25,20,0.75)'; ctx.lineWidth = Math.max(0.6, gap * 0.05);
      ctx.beginPath(); ctx.ellipse(e.x, e.y - ry * 0.1, rx * 0.95, ry * 0.55, 0, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
  }

  /** The floor point under a point of the screen (metres), or null (the sky). */
  private floorAt(x: number, y: number): { x: number; z: number } | null {
    const camera = this.cam!.camera, w = this.stage!.root.clientWidth, h = this.stage!.root.clientHeight;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y > -1e-3) return null;
    // (the ground's height where the ray meets it: a few steps toward it)
    let gy = this.playing?.body.ground ?? 0, px = o.x, pz = o.z;
    for (let k = 0; k < 4; k++) {
      const t = (gy - o.y) / d.y;
      if (t < 0) return null;
      px = o.x + d.x * t; pz = o.z + d.z * t;
      gy = this.farm?.heightAt(px, pz) ?? gy;
    }
    return { x: px, z: pz };
  }

  /** The thing under a point of the screen: the floor point there in (or just by) its box, else a thing drawn there. */
  private thingAt(x: number, y: number, floor: { x: number; z: number } | null): SmartObject | null {
    const w = this.world; if (!w) return null;
    const camera = this.cam!.camera, sw = this.stage!.root.clientWidth, sh = this.stage!.root.clientHeight;
    let best: SmartObject | null = null, bestD = Infinity;
    for (const o of w.objects()) {
      if (!offersOf(w, this.people[0]?.mind.id ?? 'mary', o, o.at).length && o.type !== 'fridge' && o.type !== 'cabinet') continue;
      // (on the floor: in its box, or a little way out)
      if (floor) { const d = distanceToThing(o, floor); if (d < 0.35 && d < bestD) { best = o; bestD = d; } }
      // (as drawn: its middle a little above the floor, on screen, within its own size there)
      const ground = this.farm?.heightAt(o.at.x, o.at.z) ?? 0;
      const v = new THREE.Vector3(o.at.x, ground + 0.6, o.at.z).applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -0.2) continue;
      const depth = -v.z;
      v.applyMatrix4(camera.projectionMatrix);
      const sx = (v.x + 1) / 2 * sw, sy = (1 - v.y) / 2 * sh;
      const reach = Math.max(26, (Math.max(o.size.w, o.size.d) / 2) * camera.projectionMatrix.elements[5] * sh / 2 / depth);
      const off = Math.hypot(x - sx, y - sy) / reach;
      if (off < 1 && 0.35 + off < bestD) { best = o; bestD = 0.35 + off; }
    }
    return best;
  }

  /**
   * v0.3.109 A TAP WITH A CARD SELECTED (Joshua: "like Sims on mobile where you tap to move or tap where you want the
   * character"): on the other person, TALK; on a thing, its menu (SIT, SLEEP, SHOWER, EAT A MEAL...); on the floor,
   * they walk there. Whoever is on Auto does it and then lives on; the one played does it and waits. True if it was used.
   */
  private assignTap(x: number, y: number): boolean {
    const who = this.chosen(), w = this.world, stage = this.stage!;
    if (!who.length || !w) return false;
    // THE OTHER PERSON: talk with them
    const person = this.personAt(x, y);
    if (person) {
      const talkers = who.filter((p) => p !== person);
      if (!talkers.length) return false;   // (a tap on the one selected: their thoughts, as before)
      stage.showTaskMenu(x, y, person.name, [{ word: `TALK TO ${person.name.split(' ')[0].toUpperCase()}`, go: () => {
        for (const p of talkers) this.ask(p, { word: 'TALK', activity: 'talk', with: person.mind.id, withName: person.name });
      } }]);
      return true;
    }
    const floor = this.floorAt(x, y);
    // A THING: what can be done with it
    const thing = this.thingAt(x, y, floor);
    if (thing) {
      const items: { word: string; go: () => void }[] = [];
      if (thing.type === 'fridge' || thing.type === 'cabinet') {
        // (v0.3.109 Joshua: "it should allow eating and drinking and will just cap at 100%": what is IN the fridge or the
        //  pantry, each a pick as from its own panel -- had when asked, hungry or not, and eaten at the table if it is a
        //  meal; the stomach's own limits cap it)
        const stock = w.items(thing.id).filter((e) => e.count > 0).slice(0, 8);
        for (const e of stock) {
          items.push({ word: `${e.item.emoji} ${e.item.name.toUpperCase()}`, go: () => {
            for (const p of who) {
              const slot = offersOf(w, p.mind.id, thing, { x: p.body.motion.x, z: p.body.motion.z })[0]?.slot ?? thing.slots[0];
              this.ask(p, { word: e.item.name.toUpperCase(), activity: 'eatItem', object: thing, slot, item: e.item });
            }
          } });
        }
        if (!stock.length) stage.showNotice(`The ${thing.name.toLowerCase()} is empty`, 1.6);
      }
      const at = (p: Person) => ({ x: p.body.motion.x, z: p.body.motion.z });
      for (const offer of offersOf(w, who[0].mind.id, thing, at(who[0]))) {
        items.push({ word: offer.word, go: () => {
          for (const p of who) {
            const mine = offersOf(w, p.mind.id, thing, at(p)).find((i) => i.word === offer.word);
            if (mine) this.ask(p, mine); else stage.showNotice(`${p.name}: no room at the ${thing.name.toLowerCase()}`, 1.6);
          }
        } });
      }
      if (items.length) { stage.showTaskMenu(x, y, `${thing.name} · ${who.map((p) => p.name).join(' & ')}`, items); return true; }
    }
    // THE FLOOR: walk there (two of them side by side)
    if (!floor) return false;
    who.forEach((p, k) => {
      const spot = { x: floor.x + (k ? 0.6 : 0), z: floor.z };
      this.ask(p, { word: 'WALK HERE', activity: 'wander', spot });
    });
    return true;
  }

  /** Ask someone to do one thing now (the one played is taken from the stick's hold first). */
  private ask(p: Person, i: Interaction): void {
    if (p === this.playing && p.mind.asked) this.stopAsked();
    if (!p.mind.doNow(i)) this.stage?.showNotice(`${p.name} can't ${i.word.toLowerCase()} there now`, 1.6);
    else this.stage?.showNotice(`${p.name}: ${i.word.toLowerCase()}`, 1.2);
  }

  /** The prompt: what they asked for, or STOP / GET UP while they do it; at the fridge or pantry, its panel. */
  private use(): void {
    const me = this.playing; if (!me || this.auto) return;
    if (this.food?.isOpen) { this.food.close(); this.foodAt = null; return; }
    if (me.mind.asked) { this.stopAsked(); return; }
    const choice = this.choices[this.choiceAt];
    if (!choice) return;
    if (choice.panel && choice.object && choice.slot && this.world) {
      this.foodAt = { object: choice.object, slot: choice.slot, x: me.body.motion.x, z: me.body.motion.z };
      this.food?.open(choice.panel, this.world.items(choice.object.id));
      return;
    }
    this.doAsked(choice);
  }
  private doAsked(choice: Interaction): void {
    const me = this.playing; if (!me) return;
    if (!me.mind.doNow(choice)) this.stage?.showNotice(`Can't ${choice.word.toLowerCase()} now`, 1.6);
  }
  private stopAsked(): void { const me = this.playing; if (!me) return; me.mind.stopNow(); me.mb.release(); }
  /** 🚽: the nearest toilet, as the prompt would (GDM's 🚽 at home). */
  private goToToilet(): void {
    const me = this.playing, w = this.world; if (!me || !w) return;
    if (this.auto) this.setAuto(false);   // (v0.3.108 asking them takes them back)
    const t = nearestInteraction(w, me.mind.id, { x: me.body.motion.x, z: me.body.motion.z }, 'toilet', 'USE TOILET', 'toilet');
    if (!t) { this.stage?.showNotice('No toilet free', 1.4); return; }
    if (me.mind.asked) this.stopAsked();
    this.doAsked(t);
  }

  private onKey(k: string): void {
    if (this.hudEditor?.open) return;
    if (k === 'escape') { if (!this.stage?.panel.hidden) this.toggleSettings(); else this.leave(); }
    else if (k === 'e' || k === 'enter') this.use();
    else if (k === 'v' || k === 'c') this.toggleView();
    else if (k === 'm') this.mapButton();
    else if (k === 'q' || k === 'tab') this.swap();
    else if (k === 't') this.thoughtKey = true;
    else if (k === 'r') this.showReadout = !this.showReadout;
  }
  private thoughtKey = false;
  /** first person, doing what they asked: the player has dragged the view (it no longer follows their look) */
  private viewFreed = false;
  /** first person was left for third while they lie down (back to first once they are up) */
  private thirdForLying = false;

  // ---- v0.3.103 the Homestead's HUD ------------------------------------------------------------------------------------

  /** The vitals card's options from the Homestead's layout (applied, or the editor's draft). */
  private vitalsOptions(v: HudVitalsOptions): void {
    const p = this.vitalsPanel; if (!p) return;
    p.setStyle(v.style); p.setShown(v.shown); p.setUnits(v.units);
    this.statsLook = { style: v.style, units: v.units };
    this.statsPanel?.setStyle(v.style); this.statsPanel?.setUnits(v.units);
    this.vitalsHidden = new Set(v.hidden);
    tagHidden(p.element, this.vitalsHidden);
  }
  /** Settings → Edit HUD: TOTL's HUD editor on the Homestead's own layout (the arena's untouched). */
  private openHudEditor(): void {
    const stage = this.stage; if (!stage || !this.open) return;
    this.hudEditor ??= new HudEditor({
      scene: 'homestead',
      ensureControls: () => stage.setHudEditing(true),
      onClose: (saved) => { stage.setHudEditing(false); if (saved) stage.showNotice('Homestead HUD saved', 1.6); },
    });
    if (!this.hudEditor.open) this.hudEditor.start();
  }

  // ---- the Homestead's settings --------------------------------------------------------------------------------------

  private toggleSettings(): void {
    const panel = this.stage!.panel;
    if (!panel.hidden) { panel.hidden = true; return; }
    this.fillSettings();
    panel.hidden = false;
  }
  private fillSettings(): void {
    const panel = this.stage!.panel;
    panel.replaceChildren();
    const h = document.createElement('h3'); h.textContent = `⚙ ${this.career?.name ?? 'Homestead'}`; panel.appendChild(h);
    const hud = document.createElement('div'); hud.className = 'hs-row';
    hud.innerHTML = '<span>HUD</span><div class="hs-choices"><button type="button" data-hs-hud>✥ Edit HUD</button></div><small>Move, size and fade the Homestead\'s controls and set its vitals card. Its own layout, portrait and landscape (the arena keeps its own).</small>';
    hud.querySelector('button')!.addEventListener('click', () => this.openHudEditor());
    panel.appendChild(hud);
    const row = (title: string, note: string, options: readonly [string, string][], now: string, pick: (v: string) => void) => {
      const r = document.createElement('div'); r.className = 'hs-row';
      const t = document.createElement('span'); t.textContent = title; r.appendChild(t);
      const c = document.createElement('div'); c.className = 'hs-choices';
      for (const [v, label] of options) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
        b.classList.toggle('is-on', v === now);
        b.addEventListener('click', () => { pick(v); this.fillSettings(); });
        c.appendChild(b);
      }
      r.appendChild(c);
      if (note) { const s = document.createElement('small'); s.textContent = note; r.appendChild(s); }
      panel.appendChild(r);
    };
    row('Farm team', 'Team Lettuce is the same farm turned half round, its crops lettuce.', [['orange', '🍊 Orange'], ['lettuce', '🥬 Lettuce']], this.team, (v) => this.setTeam(v as FarmTeam));
    row('Game speed', 'Game hours a real hour (6x: a day in 4 real hours).', [['1', '1x'], ['6', '6x'], ['30', '30x'], ['120', '120x']], String(this.clock.speed), (v) => { this.clock.speed = Number(v); });
    row('Thoughts', 'Hidden to start: a card\'s menu (tap their picture) → 💭 Thoughts, a tap on someone (T on a computer) shows or hides theirs. Show: over everyone not played.', [['on', 'Show'], ['compact', 'Compact'], ['off', 'Hide']], this.thoughts, (v) => { this.thoughts = v as typeof this.thoughts; this.flips.clear(); });
    row('See-through', 'Third person: what stands between the camera and them drawn faint, the roof faded inside.', [['auto', 'Auto'], ['cutaway', 'Cutaway'], ['roof', 'Roof on']], this.seeThrough, (v) => { this.seeThrough = v as typeof this.seeThrough; });
    row('Fridge and pantry', '', [['restock', 'Restock']], '', () => { this.world?.restock(); this.stage?.showNotice('Restocked', 1.2); });
    // v0.3.112 FIELD OF VIEW (Settings → Cameras has the sliders, 40-120°; the same two, kept on this device)
    const fovs: [string, string][] = [['50', '50°'], ['60', '60°'], ['75', '75°'], ['90', '90°'], ['105', '105°'], ['120', '120°']];
    row('Field of view: 1st person', 'Settings → Cameras has a slider for any angle from 40° to 120°.', fovs, String(visual.fovFirst), (v) => { visual.fovFirst = Number(v); saveVisual(); });
    row('Field of view: 3rd person', 'Follow, Shoulder, Orbit; the far cameras and the Free camera in step.', fovs, String(visual.fovThird), (v) => { visual.fovThird = Number(v); saveVisual(); });
    row('Readout', 'FPS, draws and triangles.', [['on', 'Show'], ['off', 'Hide']], this.showReadout ? 'on' : 'off', (v) => { this.showReadout = v === 'on'; });
    this.fillAppearance(panel, row);
  }

  /**
   * 🎨 APPEARANCE (v0.3.103): the one editor (ui/appearanceEditor.ts, Settings → My Characters' own), opened over the
   * Homestead on whoever is played. Each choice is kept in their profile; `followLooks` lays it on here.
   */
  private fillAppearance(panel: HTMLElement, row: (title: string, note: string, options: readonly [string, string][], now: string, pick: (v: string) => void) => void): void {
    row('🎨 Appearance', 'Hair, eyes, brows, skin, height, width and body shape: the same editor as Settings → My Characters, the same look everywhere.',
      [['open', '🎨 Appearance']], '', () => this.openAppearance());
    void panel;
  }
  /** The one appearance editor, over the Homestead, on whoever is played. */
  openAppearance(who?: string): void {
    this.closeEditor?.();
    if (this.stage) this.stage.panel.hidden = true;
    const first = (who ?? this.playing?.id ?? 'sterling-aurora') as CharacterId;
    this.closeEditor = openAppearanceEditor(() => this.followLooks(), first, () => { this.closeEditor = null; });
  }
  /**
   * Each one's look brought to their profile's: colours and hair laid on live; a new height, width or body shape makes
   * their character again (put where the old one stood: HomeBody `swapCharacter`).
   */
  private followLooks(): void {
    const lib = this.game.field.humans.library;
    const profiles = loadProfiles();
    for (const person of this.people) {
      const a = appearanceOfProfile(profiles[person.id]), ch = person.body.ch;
      if (ch.fitsBuild(a)) { if (JSON.stringify(a) !== JSON.stringify(ch.currentLook.appearance ?? null)) ch.setLook({ appearance: a }); continue; }
      if (!lib) continue;
      void import('../../characters/humanCharacter').then(({ HumanCharacter }) => {
        if (!this.open || !this.people.includes(person) || !this.shadow) return;
        // (her live version again if she was drawn on it: the live body follows her into her new build)
        const old = person.body.ch, wasLive = !!old.liveSkin;
        const asset = lib.get(person.body.actor, wasLive);
        if (!asset) return;
        const next = new HumanCharacter(asset, { ...old.currentLook, appearance: a }, this.shadow);
        person.body.walls.radius = BODY_RADIUS + next.size.radius;
        // (v0.3.103 merge: her live body let go by the old character before it is disposed, borrowed again for the new one,
        //  its kept shape the new build's: homeLive.ts)
        if (this.live && this.live.ch === old) { this.live.close(); this.live = null; }
        person.body.swapCharacter(next);
        if (next.liveSkin) this.live = new HomeLive(this.game.field.renderer, next, next.currentLook.belly, next.currentLook.pregnant);
      });
    }
  }
  /** 🍊 or 🥬: the farm's crops, lights, sign and section names, the Sterlings' colours (a new palette remakes them). */
  private async setTeam(team: FarmTeam): Promise<void> {
    if (team === this.team) return;
    this.team = team;
    this.farm?.setFaction(team);
    if (this.strategy?.on) this.strategy.heading = team === 'lettuce' ? 0 : Math.PI;
    const palette = teamPalette(team === 'lettuce' ? TEAM.LETTUCE : TEAM.ORANGE);
    // (v0.3.103: their own material copies are made again from the new palette, their appearance laid on them)
    for (const p of this.people) p.body.ch.setLook({ ...p.body.ch.currentLook, palette });
    this.save();
  }

  // ---- each frame ----------------------------------------------------------------------------------------------------

  private frame(now: number): void {
    if (!this.open) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    // (a frame counts for at most a tenth of a second: a stall is not a jump; test pages may allow more, `?hs_step=0.25`,
    //  as GDM's `?step_max=`: a software browser at 2 frames a second then plays at about real time)
    const realDt = Math.min(STEP_MOST, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (document.hidden) return;
    const t0 = performance.now();
    try { this.step(realDt); } catch (e) { console.error('[homestead] frame', e); }
    this.stats.frameMs = performance.now() - t0;
    // (frames a second, over each half second)
    this.stats.frames++; this.stats.t += realDt;
    if (this.stats.t >= 0.5) { this.stats.fps = this.stats.frames / this.stats.t; this.stats.frames = 0; this.stats.t = 0; }
  }

  private readonly v1 = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly v4 = new THREE.Vector3();
  private readonly v5 = new THREE.Vector3();
  /** v0.3.114 how far the one played looks down now, degrees (first person the view's; third person eased to the action) */
  private lookDownNow = 0;

  private step(dt: number): void {
    const stage = this.stage!, cam = this.cam!, lab = this.lab!, farm = this.farm!, me = this.playing!, strategy = this.strategy!;
    const input = stage.takeInput();
    this.careerLink?.frame(dt);
    if (this.farmJobs.length) this.assignFarmJobs();
    // v0.3.131 the Side Rail: its buttons lit for the drawer open, the route, the beacon, an open character drawer
    stage.syncDock();
    this.routeFrame();
    this.beaconFrame(dt);
    if (this.charDrawer?.isOpen() && (this.charT -= dt) <= 0) { this.charT = 1; if (this.charDrawer.tab === 'needs') this.charDrawer.refresh(); }
    // v0.3.103 her live body stepped before she is drawn (the match's FPS safety net with it)
    // v0.3.123 awake while she is the one played, or within LIVE_NEAR of the one played (asleep past LIVE_NEAR + 0.5)
    if (this.live) {
      const her = this.people.find((p) => p.body.ch === this.live!.ch), played = this.playing;
      if (her && played && her !== played) {
        const m = Math.hypot(her.body.motion.x - played.body.motion.x, her.body.motion.z - played.body.motion.z);
        this.live.awake = this.live.awake ? m <= LIVE_NEAR + 0.5 : m <= LIVE_NEAR;
      } else this.live.awake = true;
    }
    this.live?.step(dt);
    // THE CLOCK AND THE SKY (GDM main.ts `stepSky`): the sun by day, the moon by night; Team Lettuce's compass turned
    this.clock.advance(dt);
    environmentAt(this.env, this.clock.hour, 'clear', true, 0);
    if (this.team === 'lettuce') for (const d of [this.env.sunDir, this.env.moonDir, this.env.keyDir]) { d.x = -d.x; d.z = -d.z; }
    for (const [h, k] of [[this.hemi, this.key], [this.hemiU, this.keyU]] as const) {
      h.color.copy(this.env.hemiSky); h.groundColor.copy(this.env.hemiGround); h.intensity = this.env.hemiIntensity;
      k.color.copy(this.env.keyColour); k.intensity = this.env.keyIntensity;
    }
    lab.setEnvironment(this.env, dt);
    const ws = this.worldScene!;
    this.haze.copy(this.env.fog);
    ws.fog?.color.copy(this.env.fog);

    // THE VIEW, turned and pinched (the strategy view takes them while it is open)
    const stick = this.stick!, keys = stage.keys;
    const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const ky = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    let push = stick.sample(kx, ky);
    // v0.3.104 the drone (the arena's): the MOVE stick flies it while they stand (as in the arena), a pinch its height
    // (v0.3.112 the Free camera, as the strategy view: off them, steered by drag, pinch and the stick)
    const free = this.free, aerial = strategy.on || free.on;
    // (v0.3.113 no MOVE stick and pace ring while both are on Auto, whatever the camera: Joshua, "confusing with the
    //  speed selectors... I'd always hide the joystick if both are in auto regardless of camera"; touch steers the
    //  Free camera, and AUTO or a card's chip takes someone back)
    const stickShown = !this.auto;
    if ((stage.moveHolder.style.display !== 'none') !== stickShown) stage.moveHolder.style.display = stickShown ? '' : 'none';
    const droneOn = cam.styledNow && cam.style === 'drone' && !aerial;
    cam.styleCam.droneInput.x = droneOn ? push.x : 0; cam.styleCam.droneInput.y = droneOn ? -push.y : 0;
    if (droneOn) push = { ...push, x: 0, y: 0 };
    if (strategy.on) {
      strategy.steer(dt, cam.camera, stage.root.clientHeight, { dragX: input.dragX, dragY: input.dragY, pinch: input.pinch, moveX: push.x, moveY: -push.y, lookX: 0, lookY: 0 });
    } else if (free.on) {
      // (v0.3.113 the Free camera as games have it -- Joshua: "1 finger = Rotating, 2 fingers = Pan, 2 fingers twisting =
      //  Rotate": one finger turns it round and tilts it, two fingers pan it, pinch zooms, a twist turns it round)
      free.steer(dt, cam.camera, stage.root.clientHeight, {
        dragX: input.panX, dragY: input.panY, pinch: input.pinch, moveX: 0, moveY: 0, lookX: 0, lookY: 0,
        turn: -input.dragX * FREE_TOUCH.turnPerPixel + input.twist, tiltBy: input.dragY * FREE_TOUCH.tiltPerPixel,
      });
    } else {
      cam.drag(input.dragX, input.dragY);
      if (cam.mode === 'third') cam.pinch(input.pinch);
    }

    // THE ONE PLAYED
    const others = this.people.filter((p) => p !== me);
    const pushLen = aerial ? 0 : Math.min(1, Math.hypot(push.x, push.y));
    const mb = me.mb, body = me.body;
    // (the stick lets go of what they asked for; they get up first, held still until they are up)
    if (pushLen > 0.25 && me.mind.asked) this.stopAsked();
    // (v0.3.131 the stick lets go of a trip too)
    if (pushLen > 0.25 && this.route?.who === me) this.clearRoute(false);
    // (v0.3.108 on AUTO the stick takes them back)
    if (pushLen > 0.25 && this.auto) this.setAuto(false);
    const down = body.sitShare() > 0 || body.lieShare() > 0;
    if (!this.tripFor(me, dt)) {
      mb.frame(dt);
      me.mind.tick(dt, this.timeNow(), needsFromReading(body.vitals.reading));
    }
    body.pace.ceiling = stick.paceCap;
    body.pace.carrying = body.female ? Math.min(1, (body.ch.currentLook.belly ?? 0) / 150) : 0;
    if (this.auto || me.mind.asked || mb.walkTo || down) {
      // (doing what they asked: their mind walks them, as it walks the one not played)
      this.walkByMind(me, dt);
      // v0.3.114 DOING WHAT THEY ASKED FOR, OR ON AUTO -- GDM main.ts, word for word (`thingLook`, `askedFreed`,
      //   ASKED_VIEW_SECONDS, actionPitchWant): their head looks the way they walk, at the thing once the walk left is
      //   under ASKED_LOOK_NEAR, then at it (or ahead on a seat); their body keeps square to it (`hold`) and their head
      //   alone turns (`grip`). FIRST PERSON the camera is their head: the view eases there until the player turns it,
      //   from then it is theirs until the action is done, within their neck's reach. THIRD PERSON the camera never turns
      //   their head (Joshua: "only manual control in 3rd person"). Lying down, third person (GDM: "lying is not for
      //   first person yet"), back to first once they are up.
      const asked = this.thingLook(me, this.v3);
      const pitchWant = this.actionPitch(me, asked, this.v3);
      if (cam.mode === 'first' && (input.dragX || input.dragY)) this.viewFreed = true;
      // (v0.3.111 a new action -- on Auto one follows another -- and the view is theirs again)
      const act = me.mind.activity ?? '';
      if (act !== this.viewAct) { this.viewAct = act; this.viewFreed = false; }
      const hold = body.seatYaw() ?? asked?.hold ?? null;
      if (cam.mode === 'first' && !aerial) {
        if (!this.viewFreed) {
          const k = 1 - Math.exp(-dt / ASKED_VIEW_SECONDS), want = asked?.yaw ?? body.seatYaw() ?? body.yaw;
          cam.yaw += Math.atan2(Math.sin(want - cam.yaw), Math.cos(want - cam.yaw)) * k;
          cam.pitch += (pitchWant - cam.pitch) * k;
        }
        this.keepInNeck(cam, hold ?? body.bodyYaw());
        body.turn = { look: cam.yaw, hold, grip: true };
        this.lookDownNow = cam.pitch * 180 / Math.PI;
      } else {
        body.turn = asked ? { look: asked.yaw, hold, grip: true } : null;
        // (third person their head tips to what they do, eased: GDM ACTION_PITCH_SECONDS)
        this.lookDownNow += (pitchWant * 180 / Math.PI - this.lookDownNow) * (1 - Math.exp(-dt / ACTION_PITCH_SECONDS));
      }
      if (body.lieShare() > 0 && cam.mode === 'first') { cam.mode = 'third'; this.thirdForLying = true; }
    } else {
      this.viewFreed = false;
      if (this.thirdForLying && body.lieShare() <= 0 && body.sitShare() <= 0) { this.thirdForLying = false; cam.mode = 'first'; }
      body.pace.step(dt, pushLen, body.vitals.reading);
      body.motion.update(dt, push.x, -push.y, cam.yaw, body.pace.speed);
      // the lock lets go on a wall (GDM main.ts LOCK_*)
      if (stick.autoRun) {
        this.lockRun.for += dt;
        this.lockRun.stuck = this.lockRun.for > LOCK.startSeconds && body.motion.speed < LOCK.stuckSpeed ? this.lockRun.stuck + dt : 0;
        if (this.lockRun.stuck > LOCK.stuckSeconds || body.pace.holdLeft > 0) stick.autoRun = false;
      } else { this.lockRun.for = 0; this.lockRun.stuck = 0; }
      // which way they face: first person, where they look; third person, the way they go
      // v0.3.107 AS IN THE ARENA (game.ts aimDir, Manual; Joshua: "the shoulder cam isn't locked to his shoulder"): they
      //   face where the camera looks -- first person, Follow, Shoulder, Orbit, Top, Tactical, Drone -- and the stick
      //   walks them forward, sideways or back from it; Side L / R and Cinematic look AT them: they face their way
      const facesView = cam.mode === 'first' || !(cam.style === 'sideLeft' || cam.style === 'sideRight' || cam.style === 'cinematic');
      // v0.3.114 BY HAND, GDM main.ts `applyView` (Joshua: "port over all of the camera code ... only in manual control"):
      //   FIRST PERSON  their head looks where the camera looks, at once, and their body follows it (GDM bodyTurn.ts:
      //                 past 90 degrees body North is pulled round, and it comes round to match once the look stops;
      //                 moving, it goes the way they go within their head's reach of the look, backing up past 105);
      //                 up and down within their neck's reach;
      //   THIRD PERSON  standing, their head turns to where the camera looks and their body follows it round; moving,
      //                 THE BODY A TANK, THE CAMERA ITS TURRET (GDM `runningFree`): they turn and go the way the stick
      //                 sends them against the camera, their head leading; Side and Cinematic look AT them: their head
      //                 the way they face.
      const moving = pushLen > 0.05;
      if (cam.mode === 'first') cam.pitch = THREE.MathUtils.clamp(cam.pitch, -NECK.upDeg * Math.PI / 180, NECK.downDeg * Math.PI / 180);
      if (aerial) body.turn = null;
      else if (cam.mode === 'first' || (facesView && !moving)) body.turn = { look: cam.yaw, hold: null, grip: false };
      else body.turn = { look: null, hold: null, grip: false };
      if (facesView && !aerial && !(cam.mode === 'third' && moving)) body.yaw = cam.yaw;
      else if (body.motion.heading !== null && body.motion.speed > 0.05) body.yaw = body.motion.heading;
      this.lookDownNow = cam.mode === 'first' ? cam.pitch * 180 / Math.PI : 0;
      body.look = null;
      body.motion.nudge();
    }
    stick.setPace(body.pace.name, body.pace.ring);
    body.firstPerson = cam.mode === 'first' && !aerial && this.portraitWarm <= 0;
    // (first person, walking by the stick: their head and body look where the camera looks)
    const byStick = !(this.auto || me.mind.asked || mb.walkTo || down);
    if (body.firstPerson && byStick) body.look = cam.yaw;
    body.lookDown = aerial ? 0 : this.lookDownNow;

    // THE OTHER(S): their mind decides; their body walks, sits, lies
    for (const o of others) {
      if (!this.tripFor(o, dt)) {
        o.mb.frame(dt);
        o.mind.tick(dt, this.timeNow(), needsFromReading(o.body.vitals.reading));
      }
      this.walkByMind(o, dt);
      // (v0.3.114 the one standing by turns as GDM's does: `thingLook`, third person, head tipped to what they do)
      const oa = this.thingLook(o, this.v4);
      o.body.turn = oa ? { look: oa.yaw, hold: o.body.seatYaw() ?? oa.hold, grip: true } : null;
      o.body.lookDown = this.actionPitch(o, oa, this.v4) * 180 / Math.PI;
      o.body.firstPerson = false;
    }

    // THEIR VITALS (GDM main.ts 9: seated or lying they rest, asleep their sleep, exercise felt as a walk or jog)
    for (const p of this.people) {
      const v = p.body.vitals, m = p.body.motion;
      v.gameHoursPerSecond = this.clock.hoursPerRealSecond;
      const work = p.mb.workload > 0 ? 1.1 + ((p.mb.workload - 0.3) / 0.3) * (2.64 - 1.1) : 0;
      p.body.ground = farm.heightAt(m.x, m.z);
      v.step(dt, { speed: Math.max(m.speed, work), firing: false, ground: { x: m.x, z: m.z, y: p.body.ground }, seated: p.mb.seated, asleep: p.mb.asleep, sleepQuality: p.mb.sleepQuality });
      p.body.asleep = p.mb.asleep;
    }
    this.game.vitalsHud.training.frame(dt, me.name);

    // THE HOUSE: its doors open for whoever is near
    lab.update(dt, this.people.map((p) => ({ x: p.body.motion.x, z: p.body.motion.z })));

    // THE CAMERA (metres), then the bodies drawn for it, then the camera at the played one's eyes
    this.fit();
    const camera = cam.camera;
    this.copyUnits(camera);
    const viewH = stage.root.clientHeight;
    for (const p of this.people) p.life.step(dt);
    // v0.3.123 each one's detail (GDM's rules, detail/detailDirector.ts): the one played by Smart FPS, the other by how
    //  far from the one played
    { const played = this.playing, lv = this.detail.frame(dt * 1000);
      for (const p of this.people) p.body.detail = !played || p === played ? lv : this.detail.other(p, dt, Math.hypot(p.body.motion.x - played.body.motion.x, p.body.motion.z - played.body.motion.z)); }
    for (const p of this.people) p.body.draw(dt, this.camU, viewH);
    const eye = me.body.ch.eyeWorld(this.v1) ? this.v1.divideScalar(U) : null;
    const feet = this.v2.set(body.motion.x, body.ground, body.motion.z);
    if (strategy.on) strategy.place(dt, camera);
    else if (free.on) { camera.fov = cameraFov('far', camera.aspect); camera.near = 0.06; camera.updateProjectionMatrix(); free.place(dt, camera); }
    else if (cam.styledNow) {
      // v0.3.104 the arena's camera styles (homeCamera.ts placeStyled): head in units as drawn, the other for cinematic
      const head = me.body.ch.headWorld(new THREE.Vector3()), eyeU = me.body.ch.eyeWorld(new THREE.Vector3());
      cam.placeStyled(dt, { feet: feet.clone(), facing: body.facing(), head, eye: eyeU },
        others.map((o) => ({ feet: new THREE.Vector3(o.body.motion.x, o.body.ground, o.body.motion.z), facing: o.body.facing(), head: o.body.ch.headWorld(new THREE.Vector3()) })));
    } else {
      // (v0.3.114 first person: the way their head faces, as drawn this frame)
      const headLook = cam.mode === 'first' ? me.body.ch.headForward(this.v3) : null;
      cam.place(dt, eye, feet, headLook);
    }
    this.copyUnits(camera);
    // THE HOMESTEAD SEEN THROUGH (GDM v0.2.207): third person, what is between the camera and them faint, the roof faded
    const seen = cam.mode === 'third' && !aerial && this.seeThrough !== 'roof';
    lab.setOverhead(aerial ? (this.seeThrough === 'roof' ? 'roof' : 'cutaway') : this.seeThrough);
    if (free.on) {
      // (v0.3.118 THE FREE CAMERA SEES THROUGH TOO -- Joshua: "the walls ended up not being see through": tilted low, the
      //  walls between it and the spot it looks at drawn faint, as third person does for the one played)
      const spot = this.v1.set(free.focus.x, body.ground + 1.2, free.focus.y);
      lab.view(camera, { x: free.focus.x, z: free.focus.y }, { on: this.seeThrough !== 'roof', fromAbove: true, eye: spot, feetY: body.ground, dt });
    } else {
      const headEye = me.body.ch.headWorld(this.v1) ? this.v1.divideScalar(U) : feet.clone().setY(body.ground + 1.6);
      lab.view(camera, { x: body.motion.x, z: body.motion.z }, { on: seen, fromAbove: aerial, eye: headEye, feetY: body.ground, dt });
    }
    // (the one followed -- or the free camera's spot: the workshop's roof goes while they are inside it, from above)
    farm.update(camera, strategy.on, dt, free.on ? { x: free.focus.x, z: free.focus.y } : { x: body.motion.x, z: body.motion.z });
    // the key light over them, toward the sun or moon (the characters' too, in units)
    const kd = this.env.keyDir;
    this.key.position.set(body.motion.x + kd.x * 12, body.ground + kd.y * 12, body.motion.z + kd.z * 12);
    this.key.target.position.set(body.motion.x, body.ground, body.motion.z);
    this.keyU.position.copy(this.key.position).multiplyScalar(U);
    this.keyU.target.position.copy(this.key.target.position).multiplyScalar(U);
    this.key.target.updateMatrixWorld(); this.keyU.target.updateMatrixWorld();

    this.render();
    if (this.portraitWarm > 0 && --this.portraitWarm === 0) stage.setLoading(null);
    this.cardsFrame(dt);

    // THE SCREEN: thoughts, the card, the prompt, the bathroom
    this.thoughtsFrame(dt, input);
    const r = body.vitals.reading;
    this.vitalsPanel?.show(r, { speed: body.motion.speed, week: null, kick: (body.ch.kickSim?.kicking ?? 0) > 0, winded: body.pace.holdLeft > 0 });
    this.statsFrame();
    stage.setBathroom(r.bathroomUrge && !me.mind.asked ? r.bathroomUrge : null);
    // (it can wait no longer: they go now, whatever they are doing: GDM `mustGoNow`)
    if (r.bathroomEta !== null && r.bathroomEta <= 0 && me.mind.activity !== 'toilet') this.goToToilet();
    this.promptFrame();
    // (kept now and then)
    this.saveTimer += dt;
    if (this.saveTimer >= SAVE_EVERY) { this.saveTimer = 0; this.save(); }
    stage.setReadout(this.showReadout ? [
      `${this.stats.fps.toFixed(0)} fps · ${this.stats.frameMs.toFixed(1)} ms · ${this.stats.draws} draws · ${Math.round(this.stats.tris / 1000)}K`,
      `${this.clock.text} · ${this.team} · ${me.name} ${body.motion.x.toFixed(1)}, ${body.motion.z.toFixed(1)}`,
      this.live ? this.live.text : 'live: none (Aurora not pregnant)',
      // v0.3.123 each one's detail: level, set (sharp near the camera, plain far), triangles
      this.people.map((p) => { const d = p.body.ch.detailShown; return `${p.name} ${d.detail}% ${d.sharp ? 'sharp' : 'plain'} ${d.triangles !== null ? `${Math.round(d.triangles / 1000)}K` : '…'}`; }).join(' · ') + ` · smart ${this.detail.auto.rate.toFixed(0)} fps ${this.detail.auto.doing}`,
    ] : null);
  }

  /** Their mind's walk (homeMindBody.ts `walkTo`), at a walk or the chair's pace; their facing as their mind holds it. */
  private walkByMind(p: Person, dt: number): void {
    const b = p.body, mb = p.mb, m = b.motion;
    b.holdHint = mb.holdYaw;
    b.pace.ceiling = 1;
    b.pace.step(dt, 0, b.vitals.reading);
    const to = mb.walkTo;
    const down = b.sitShare() > 0 || b.lieShare() > 0;
    if (to && !down) {
      const away = Math.hypot(to.x - m.x, to.z - m.z), toward = Math.atan2(to.x - m.x, to.z - m.z);
      m.update(dt, 0, 1, toward, dt > 0 ? Math.min(b.pace.paceSpeed(0), mb.walkSpeed ?? Infinity, away / dt) : 0);
      b.yaw = mb.faceWalking ?? (m.heading !== null && m.speed > 0.05 ? m.heading : toward);
      b.look = null;
    } else {
      m.update(dt, 0, 0, b.yaw, 0);
      // (held square -- their back to a seat to sit, facing the sink: TOTL's body turns as one, head first, so the hold
      //  wins over a look; otherwise looking at what they are doing, or where their mind looks)
      if (mb.holdYaw !== null) { b.yaw = mb.holdYaw; b.look = null; }
      else {
        const thing = p.mind.thing;
        b.look = mb.lookYaw ?? (thing && !down ? Math.atan2(thing.at.x - m.x, thing.at.z - m.z) : null);
      }
    }
    if (!down) m.nudge();
  }

  private timeNow(): { day: number; hour: number; seconds: number } { return { day: this.clock.day, hour: this.clock.hour, seconds: this.clock.totalSeconds }; }

  /** The picture fitted to the screen (TOTL's quality setting caps its sharpness, as the arena's). */
  private fit(): void {
    const r = this.game.field.renderer, canvas = this.game.field.canvas, cam = this.cam!.camera;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const q = (shell().getSettings().quality as string) || 'High';
    const dpr = Math.min(window.devicePixelRatio || 1, ({ Low: 1, Medium: 1.5, High: 2, Ultra: 3 } as Record<string, number>)[q] ?? 2);
    if (r.getPixelRatio() !== dpr) r.setPixelRatio(dpr);
    const size = r.getSize(new THREE.Vector2());
    if (size.x !== Math.round(box.width) || size.y !== Math.round(box.height)) r.setSize(Math.round(box.width), Math.round(box.height), false);
    const aspect = box.width / box.height;
    if (Math.abs(cam.aspect - aspect) > 1e-4) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
  }

  /** The camera in units for the characters: the same view, its place and its near and far planes times U. */
  private copyUnits(camera: THREE.PerspectiveCamera): void {
    const c = this.camU;
    c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near * U; c.far = camera.far * U;
    c.position.copy(camera.position).multiplyScalar(U);
    c.quaternion.copy(camera.quaternion);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  /** The world (metres), the characters over it (units, the same depth), then the world's glass and water. */
  private render(): void {
    const r = this.game.field.renderer, camera = this.cam!.camera;
    r.info.reset();
    const auto = r.autoClear;
    // (v0.3.123 the screen's own clear colour kept and put back after: the arena shares this renderer, and its sky
    //  stayed the Homestead's haze -- Joshua: "why is the background in the arena now gray?")
    r.getClearColor(this.clearWas);
    const clearAlpha = r.getClearAlpha();
    r.autoClear = false;
    // v0.3.109 a card's live picture first (drawn into a corner of the canvas, copied out, then the frame over it)
    this.portraitFrame(r);
    r.setClearColor(this.haze, 1);
    r.clear();
    camera.layers.set(0);
    r.render(this.worldScene!, camera);
    this.camU.layers.set(0);
    r.render(this.charScene!, this.camU);
    camera.layers.set(SEE_THROUGH_LAYER);
    r.render(this.worldScene!, camera);
    camera.layers.set(0);
    r.autoClear = auto;
    r.setClearColor(this.clearWas, clearAlpha);
    this.stats.draws = r.info.render.calls;
    this.stats.tris = r.info.render.triangles;
  }

  // ---- the thoughts over them (GDM v0.2.207: shown over everyone not played; a tap or T shows or hides) ---------------

  private thoughtsShown(p: Person): boolean { return this.flips.get(p.name) ?? (this.thoughts !== 'off' && (p !== this.playing || this.auto)); }
  private thoughtsFrame(dt: number, input: ReturnType<HomesteadStage['takeInput']>): void {
    const camera = this.cam!.camera;
    // a tap on someone: theirs shown or hidden
    for (const t of input.taps) {
      // (v0.3.109 a card selected: the tap asks them -- the floor, a thing, the other person)
      if (this.selected.size && this.assignTap(t.x, t.y)) continue;
      const who = this.personAt(t.x, t.y);
      if (who) this.flip([who], false);
    }
    if (this.thoughtKey) {
      this.thoughtKey = false;
      const over = input.hover ? this.personAt(input.hover.x, input.hover.y) : null;
      this.flip(over ? [over] : this.people, !over);
    }
    for (const p of this.people) {
      if (!this.thoughtsShown(p) || this.strategy?.on) { p.bubble.hide(); continue; }
      p.bubble.setCompact(this.thoughts === 'compact');
      const at = p.body.headPoint(new THREE.Vector3());
      at.y += 0.3;
      p.bubble.update(dt, camera, at, () => this.thoughtWords(p));
    }
  }
  private flip(who: Person[], everyone: boolean): void {
    const show = everyone ? !this.people.some((p) => this.thoughtsShown(p)) : !this.thoughtsShown(who[0]);
    for (const p of everyone ? this.people : who) this.flips.set(p.name, show);
    this.stage?.showNotice(everyone ? `💭 Thoughts ${show ? 'shown' : 'hidden'} for everyone` : `💭 ${who[0].name}'s thoughts ${show ? 'shown' : 'hidden'}`, 1.6);
  }
  /** Who is under a point of the screen (their body a line from feet to eyes), or null. */
  private personAt(x: number, y: number): Person | null {
    const camera = this.cam!.camera, w = this.stage!.root.clientWidth, h = this.stage!.root.clientHeight;
    let best: Person | null = null, bestD = Infinity;
    for (const p of this.people) {
      const feet = new THREE.Vector3(p.body.motion.x, p.body.ground, p.body.motion.z);
      const head = p.body.headPoint(new THREE.Vector3());
      const toScreen = (v: THREE.Vector3) => { const c = v.clone().applyMatrix4(camera.matrixWorldInverse); if (c.z > -0.1) c.z = -0.1; const n = c.applyMatrix4(camera.projectionMatrix); return { x: (n.x + 1) / 2 * w, y: (1 - n.y) / 2 * h, depth: -v.clone().applyMatrix4(camera.matrixWorldInverse).z }; };
      const a = toScreen(feet), b = toScreen(head);
      if (a.depth <= 0 && b.depth <= 0) continue;
      const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2));
      const d = Math.hypot(x - (a.x + vx * t), y - (a.y + vy * t));
      const depth = Math.max(0.1, (a.depth + b.depth) / 2);
      const reach = Math.max(TAP_REACH_PX, TAP_BODY_HALF * camera.projectionMatrix.elements[5] * h / 2 / depth);
      if (d <= reach && depth < bestD) { best = p; bestD = depth; }
    }
    return best;
  }
  private thoughtWords(p: Person): readonly string[] {
    const mind = p.mind, d = mind.debug(), n = d.needs, pc = (v: number): string => `${Math.round(v * 100)}%`;
    if (this.thoughts === 'compact') {
      const doing = mind.doing.charAt(0).toUpperCase() + mind.doing.slice(1);
      const line = `${p.name} · ${doing}`;
      const n0 = (v: number): number => Math.round(v * 100);
      return [line.length > 32 ? `${line.slice(0, 31)}…` : line, `🍽️${n0(n.food)} 💧${n0(n.water)} 🚽${n0(n.bathroom)} 🔋${n0(n.energy)}${n.asleep ? ' 💤' : ''}${d.failed ? ' ✗' : ''}`];
    }
    const side = p.body.lyingSide;
    return [
      `🧠 ${p.name} · ${this.clock.text}`,
      `▶ ${mind.thought}`,
      p.body.lieShare() > 0 ? `🛌 ${Math.abs(side) < 0.05 ? 'on the back' : Math.abs(side) > 0.95 ? `on the ${side > 0 ? 'left' : 'right'} side` : 'turning over'}`
        : `🚶 ${d.nav}${d.destination ? ` → ${d.destination}` : ''}`,
      `⚖️ ${d.scores.slice(0, 3).map((x) => `${x.short} ${Math.round(x.score)}`).join(' · ')}`,
      `🍽️ ${pc(n.food)} 💧 ${pc(n.water)} 🚽 ${pc(n.bathroom)} 🔋 ${pc(n.energy)}${n.asleep ? ' 💤' : ''}`,
      ...(d.failed ? [`✗ ${d.failed.text} (${d.failed.when})`] : []),
    ];
  }

  // ---- the prompt (GDM main.ts: what the one played can do where they stand) -----------------------------------------

  private promptFrame(): void {
    const stage = this.stage!, me = this.playing!, w = this.world!;
    // (v0.3.108 on AUTO their mind does what is there to do: no prompt; the stick or AUTO takes them back first)
    if (this.strategy?.on || this.auto) { if (this.auto) { this.food?.close(); this.foodAt = null; } stage.setPrompt(null); return; }
    // (the food panel: closed if they walk away, kept up to date)
    if (this.food?.isOpen) {
      const at = this.foodAt;
      const away = !at || Math.hypot(me.body.motion.x - at.x, me.body.motion.z - at.z) > 1.2;
      if (away || me.mind.asked) { this.food.close(); this.foodAt = null; }
      else this.food.update(w.items(at.object.id));
    }
    if (this.food?.isOpen) { stage.setPrompt('CLOSE'); return; }
    if (me.mind.asked) { stage.setPrompt(me.body.lieShare() > 0 || me.body.sitShare() > 0 ? 'GET UP' : 'STOP'); return; }
    const others = this.people.filter((p) => p !== me).map((p) => ({ id: p.mind.id, name: p.name, position: { x: p.body.motion.x, z: p.body.motion.z }, asleep: p.mind.asleep }));
    const facing = this.cam!.mode === 'first' ? this.cam!.yaw : me.body.facing();
    this.choices = interactionsNear(w, me.mind.id, { x: me.body.motion.x, z: me.body.motion.z }, facing, others);
    const key = this.choices.map((c) => `${c.object?.id ?? c.with}:${c.word}`).join('|');
    if (key !== this.choiceKey) { this.choiceKey = key; this.choiceAt = 0; }
    if (!this.choices.length) { stage.setPrompt(null); return; }
    stage.setPrompt(this.choices[this.choiceAt].word, this.choices.length > 1 ? `${this.choiceAt + 1}/${this.choices.length}` : null);
  }
}

/** A soft round shadow under each of them (TOTL's own blob shadow: humanUnits.ts `blobMaterial`). */
function blobMaterial(): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}

/** How far her belly stands out in front of her middle, metres (TOTL's measured belly front: sim/bodies.ts `bellyFront`,
 *  0.081 / 0.236 / 0.295 / 0.353 m at 0 / 100 / 150 / 200 %); not pregnant, a flat front's. */
function bellyFrontOf(pregnant: boolean, belly: number): number {
  return pregnant ? bellyFront(belly) : bellyFront(0);
}

// (keeps the TOTL facing helper in the bundle for test pages)
export { totlFacing };
