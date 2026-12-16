/* =====================================================================
   HumanCharacter — one human on the field (Mary or John).
   ---------------------------------------------------------------------
   A VIEW of a character, never its rules: the game says where it is, which
   way it aims, its weapon and its reload; this only draws it. It never
   changes a speed, a collision radius or a weapon stat.

   Each copy owns: its skeleton copy (near model, and the far model's,
   which copies the near one's pose), its clip player, its belly and
   pregnancy shape weights, its palette's materials (shared with every copy
   wearing the same palette), its weapon model and its pose.

   Each frame (`update`), in this order:
     1. its speed and the way it moves, from where it was last frame
     2. legs and upper body: the legs go the way it moves (or backpedal),
        the upper body twists the rest of the way to the aim (humanMath.ts);
        v0.3.49 HEAD-LED (bodyTurn.ts, GDM's): head first, then shoulders,
        torso and feet, each a moment behind
     3. the movement clip for that speed (idle, walk, jog, run, sprint),
        played fast enough that the feet keep their place, from the clip set
        nearest her belly (Mary's at 0, 100, 200 %)
     4. the spine twisted to the aim
     5. the weapon placed by its hold (shoulder, hip, over the shoulder),
        with recoil, a low carry when sprinting, the reload's tilt
     6. both arms bent to the weapon's grips (two-bone IK), the hands turned
        to hold them, the fingers curled round them
     6b. v0.3.48 BODY CONTACT (bodyClear.ts): the arms kept 2 cm off her own
        body (breasts, belly, sides, legs, the other arm): the elbow swings
        round with the hand still on its grip, and if the hand itself would be
        in her, the gun is held a little further out (eased back in later)
     7. the far model given the same pose, if it is the one shown

   Units: the root is scaled so its inside is METRES (the GLB's); outside it
   is the battlefield's room units (UNITS_PER_METRE).
   ===================================================================== */
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HandRest, HumanAsset, HumanId } from './library';
import { HIP_HALF } from './library';
import { bellyWeights, bodyYaw, ease, LodChooser, nearestClipBelly, paceForSticky, reloadStage, STAND_BELOW, TIME_SCALE_RANGE, UNITS_PER_METRE, wrapAngle, type HumanPalette, type PaceName } from './humanMath';
import { routineStep } from '../sim/reloadTables';
import { gunOnHolder, TABLE_LOOK } from '../render/reloadTableModel';
import { weaponDef, type HandHold, type WeaponDef, type WeaponMaterials } from './weapons';
import { BodyClear, BODY_CLEAR, type BodyGroup } from './bodyClear';
import { BodyTurn } from './bodyTurn';
import { TurnSmoother } from './turnSmoother';
import { FootPlant } from './footPlant';
import { LiveSkin } from './live/liveSkin';
import { KickSim } from './live/kickSim';
import { SkinBreath, frameOf as wornFrameOf, type BreathVitals } from './live/skinBreath';
import { herWeek } from '@ccbs/sarahlab/baby';
import { readPregnancy } from '@ccbs/sarahlab/pregnancy';
import type { LiveShape } from './live/liveBody';
import { buildKeyOf, buildSize, hairWorn, outfitOf, RANDOM_OUTFIT, type Appearance, type OutfitPlace } from './appearance/appearance';
import { armedPiece } from './outfits/outfitRoles';
import { acquireOutfit, outfitBodyMaterial, readTable, releaseOutfit, toneUniforms, wearGear, type LoadedOutfit, type ToneUniforms, type WornGear } from './outfits/outfitWear';
import { outfitByFolder, outfitState, pickRandomOutfit } from './outfits/outfitCatalog';
import { buildOf, layBuild, type LaidBuild } from './appearance/characterBuild';
import { dressMaterials, ownCopy } from './appearance/characterLook';
import type { WornHair } from './appearance/characterHair';
import { keyOf, detailOfKey, PLAIN_KEY, SHARP_WITHIN, SHARP_LEAVE } from './detail/bodyDetail';

/** What the game tells a character each frame (room units; TOTL's facing angles: 0 = up the field). */
export interface HumanFrame {
  /** seconds since the last frame */
  readonly dt: number;
  /** where it is (room x, room y) */
  readonly x: number;
  readonly y: number;
  /** the way it aims (where its shots go): TOTL's `facing` */
  readonly aim: number;
  /** a shot was fired since the last frame */
  readonly shot: boolean;
  /** 0..1 while its weapon reloads (TOTL `weapon.reloadProgress`), null otherwise */
  readonly reload: number | null;
  /** how many screen pixels a metre of the character is (chooses near or far model); null: keep the near model */
  readonly pixelsPerMetre: number | null;
  /** v0.3.96 how far the camera is from her (metres; an overhead camera's the distance that would draw her this size):
   *  within HD_WITHIN her high-detail model. Unset or null: as `pixelsPerMetre` alone says */
  readonly cameraMetres?: number | null;
  /**
   * v0.3.123 THE DETAIL WANTED (percent: 100, 50, 30 ... 1; detail/detailLevels.ts DETAILS), worn as soon as its level
   * is made (detail/bodyDetail.ts): the sharp set while the camera is within SHARP_WITHIN (`cameraMetres`), the plain
   * set past SHARP_LEAVE. Unset: `detailWant` (100 until something sets it).
   */
  readonly detail?: number | null;
  /** v0.3.75 at a reload table: its centre (room units), the way she faces it, seconds into the routine */
  readonly table?: { x: number; y: number; facing: number; t: number } | null;
  /**
   * v0.3.92 SEATED in the HQ tower: `w` 0..1 (sitting down / standing up), the seat's top (world height), and where her
   * hands go: the joystick's knob (right) and the console's edge (left), world points. Null: standing.
   */
  readonly seat?: { w: number; top: number; stick: THREE.Vector3; console: THREE.Vector3 } | null;
  /** v0.3.92 the height of the floor she stands on (room units: a base floor, the lift's cab, the tower's room) */
  readonly ground?: number;
  /**
   * v0.3.99 SEMI-AUTO, GDM's auto-aim (sim/aimTargets.ts): false, she is not aimed at anything (no target, or it is
   * further round than her reach of the way she goes): her arms come down. True: aimed (standing in third person, her
   * arms come up once her head is within AIM_TURN.raiseWithin of `aim`). Unset: as before (Manual, Auto).
   */
  readonly aimed?: boolean;
  /**
   * v0.3.99 HER VITALS (GDM `heroine.setVitals(reading)`, vitals/heroineVitals.ts): her breath this instant (0 out .. 1
   * in), how deep a breath is (litres) and how many a minute -- her breathing follows them (kickSim.ts). Unset: her own
   * fixed breathing, as before (previews).
   */
  readonly vitals?: BreathVitals;
  /**
   * v0.3.100 WINDED (GDM `heroine.setWinded(weight)`, groundPose.ts WINDED): how far she is bent over, 0..1 (the sim's
   * `windedWeight`, eased in over WINDED_IN and out over the rise): her hips down, her body bent forward, her knees bent.
   */
  readonly winded?: number;
  /** v0.3.100 SQUATTING ON PURPOSE (GDM `heroine.squatFor`: the bathroom, where there is no toilet): down into the squat */
  readonly squat?: boolean;
  /**
   * TOTL HOMESTEAD (GDM agent, 2026-12-13): at home she carries no weapon -- it is not drawn, and her hands are left to
   * the clip (and to `after`). Unset: armed, as in a match.
   */
  /** v0.3.107 (Joshua: "he turns too wide and in GDM, can rotate a lot faster"; then "adjust the movements for both"):
   *  no smooth-turn layer (turnSmoother.ts, v0.3.50's 3 s for a full turn): the aim is followed at once and GDM's own
   *  head-led turning (bodyTurn.ts: body round at TURN.moveTurn, the head first) does the turning. Unset: on (home and
   *  arena alike); false: v0.3.50's smooth turn. */
  readonly turnAtOnce?: boolean;
  /**
   * v0.3.114 GDM'S TURNING, AS GDM's main.ts GIVES IT (bodyTurn.ts TurnInput): where her head looks (`look`, her compass
   * way as `aim` takes it; null: the way she faces, or goes), the way her body keeps (`hold`: a seat's, a thing's) and
   * whether her head alone turns (`grip`). Given, it turns her instead of `aim` (which still points her gun), and first
   * person her head -- the camera -- is where her head band is. Left out: turned by `aim`, as the arena.
   */
  readonly turn?: { readonly look: number | null; readonly hold?: number | null; readonly grip?: boolean } | null;
  readonly unarmed?: boolean;
  /**
   * TOTL HOMESTEAD (GDM agent, 2026-12-13): laid on LAST, after every pose of hers (her head held steady included) and
   * before her middle and far models copy her bones -- the Homestead's own poses (lying in bed, her hands on her thighs,
   * a glass to her mouth: src/homestead/body/). Unset: nothing.
   */
  readonly after?: (body: HumanCharacter) => void;
}

/** The character's look and body, each its own setting (Joshua, 2026-12-09: pregnancy is NOT the belly slider). */
export interface HumanLook {
  readonly palette: HumanPalette | string;
  /** pregnancy on or off (Mary): her navel pressed out by her womb, measured from the builder */
  readonly pregnant: boolean;
  /** her belly, 0-200 % (Mary; John has none) */
  readonly belly: number;
  /** TOTL weapon id (sim/config.ts): rapidGun, rifle, scatterGun, miniGun, paintLauncher */
  readonly weapon: string;
  /**
   * v0.3.103 THE CHARACTER'S APPEARANCE (characters/appearance/appearance.ts; its profile's `appearance.extra`): eyes,
   * brows, skin, hair style and colour live; height, width and body shape as it is MADE (a different build needs a new
   * character: `fitsBuild`). Unset: as the GLB was made, on the palette's shared materials (test looks, previews).
   */
  readonly appearance?: Appearance | null;
  /**
   * v0.3.129 WHERE SHE IS: 'home' (the Homestead: her home outfit, no belt or holsters) or 'combat' (the arena: her
   * combat outfit, in the team's colour). Absent: combat.
   */
  readonly place?: OutfitPlace;
}

const UP = new THREE.Vector3(0, 1, 0);
/** v0.3.48: how fast the gun comes back in once her hands are clear of her (metres a second), and an elbow's swing back (per second) */
const STANDOFF_BACK = 0.04, SWING_BACK = 1.5;
/** GAME TUNING v0.3.67: the gun's push out of her body waits this long (s) before easing back, and is followed this quickly (a second) */
const STANDOFF_WAIT = 0.6, STANDOFF_GLIDE = 10;
/** GAME TUNING v0.3.63: how quickly an elbow's swing clear of her body follows where it should be (a second) */
const SWING_EASE = 10;
/** GAME TUNING v0.3.68: an elbow's swing holds until the search wants it this many degrees elsewhere */
const SWING_DEAD = 6;
/** v0.3.48: the furthest out the gun is ever held for that (metres) */
const STANDOFF_MOST = 0.15;
/** a clip change fades over this long (seconds) */
const CLIP_FADE = 0.25;
/** sprinting with no shot for this long, the weapon is carried low (seconds) */
const LOW_CARRY_AFTER = 0.8;
/**
 * THE BLADED STANCE: a shooter's chest is turned a little to the right of the aim (left shoulder forward), so the
 * support hand reaches the foregrip (square on, a rifle's foregrip is out of a woman's reach: MEASURED 37 cm short on
 * Mary). Radians, TOTL facing (positive = clockwise from above = to the right). Standing, her feet turn most of it.
 */
const BLADE = (28 * Math.PI) / 180, BLADE_FEET = 0.7;
/** GAME TUNING v0.3.59 the pre-battle ready stance (metres, bounces a second) */
const READY = { width: 0.26, crouch: 0.035, bounce: 0.02, hz: 1 / 1.5 } as const;   // (v0.3.67: one up-and-down every 1.5 s, was 1.6 a second)

// ---- shared weapon models and materials (one per weapon id and palette colour) ----
const weaponMaterials = new Map<string, WeaponMaterials>();
function weaponMaterialsFor(accent: string): WeaponMaterials {
  let m = weaponMaterials.get(accent);
  if (!m) {
    m = {
      painted: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.45 }),
      body: new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.55, metalness: 0.35 }),
      colours: { body: new THREE.Color(0x23272e), metal: new THREE.Color(0x6a717b), accent: new THREE.Color(accent) },
    };
    weaponMaterials.set(accent, m);
  }
  return m;
}
const weaponTemplates = new Map<string, THREE.Group>();
function weaponModel(def: WeaponDef, accent: string): THREE.Group {
  const key = `${def.id}|${accent}`;
  let t = weaponTemplates.get(key);
  if (!t) { t = def.build(weaponMaterialsFor(accent)); weaponTemplates.set(key, t); }
  return t.clone(true);   // (the clone's meshes share the template's geometry and materials)
}

// ---- small helpers (reused objects: nothing is made per frame) ----
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _s = new THREE.Vector3();
function worldPos(o: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 { return out.setFromMatrixPosition(o.matrixWorld); }
/** v0.3.58: a skinned point's normal as its bones carry it now (world, unit): PocketForge's `skinned`, for a normal */
function skinnedNormal(mesh: THREE.SkinnedMesh, v: number, out: THREE.Vector3): THREE.Vector3 {
  mesh.skeleton.update();
  const g = mesh.geometry.attributes, nrm = g.normal, si = g.skinIndex, sw = g.skinWeight, M = mesh.skeleton.boneMatrices!;
  const b = new THREE.Vector3(nrm.getX(v), nrm.getY(v), nrm.getZ(v)).transformDirection(mesh.bindMatrix);
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < 4; k++) {
    const wt = sw.getComponent(v, k); if (!wt) continue;
    const o = 16 * si.getComponent(v, k);
    x += wt * (M[o] * b.x + M[o + 4] * b.y + M[o + 8] * b.z);
    y += wt * (M[o + 1] * b.x + M[o + 5] * b.y + M[o + 9] * b.z);
    z += wt * (M[o + 2] * b.x + M[o + 6] * b.y + M[o + 10] * b.z);
  }
  return out.set(x, y, z).transformDirection(mesh.bindMatrixInverse).transformDirection(mesh.matrixWorld);
}
function worldQuat(o: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion { o.matrixWorld.decompose(_v4, out, _s); return out; }
/** give a bone this world turn (its parent's world matrix already current), and bring its children along */
function setWorldQuat(bone: THREE.Object3D, q: THREE.Quaternion): void {
  worldQuat(bone.parent!, _q3).invert();
  bone.quaternion.copy(_q3).multiply(q);
  bone.updateMatrixWorld(true);
}
/** a rotation matrix whose columns are d, (n x d), n (d and n made square to each other first) */
function frameOf(d: THREE.Vector3, n: THREE.Vector3, out: THREE.Matrix4): THREE.Matrix4 {
  const e1 = _v1.copy(d).normalize();
  const e3 = _v2.copy(n).addScaledVector(e1, -n.dot(e1)).normalize();
  const e2 = _v3.crossVectors(e3, e1);
  return out.makeBasis(e1, e2, e3);
}

export class HumanCharacter {
  /** add this to the scene; it is placed in room units */
  readonly root = new THREE.Group();
  readonly id: HumanId;
  private readonly near: THREE.Object3D;
  private readonly far: THREE.Object3D | null;
  /** v0.3.96 the middle model (the light one) when `near` is the high-detail one (library.ts), else null */
  private readonly mid: THREE.Object3D | null;
  private readonly midPairs: [THREE.Bone, THREE.Bone][] = [];
  private readonly midMeshes: THREE.Mesh[] = [];
  private midBoots: THREE.SkinnedMesh | null = null;
  /** v0.3.96 which model she is drawn with (0 high detail / near, 1 middle, 2 far), and a fade from one to another */
  private level: 0 | 1 | 2 = 0;
  private fade: { from: 0 | 1 | 2; to: 0 | 1 | 2; t: number } | null = null;
  /** a fade's dithered copies of her materials, by material and model (library.ts shares one set between her models) */
  private readonly fadeOwn = new Map<string, THREE.Material>();
  private readonly fadeUniform = [new THREE.Vector2(1, 1), new THREE.Vector2(1, 1), new THREE.Vector2(1, 1)];
  private hdNear = true;
  private readonly bones = new Map<string, THREE.Bone>();
  /** every bone with its rest turn and place: put back each frame before the clip, as the clips leave out bones that do
   * not move (the packer drops a track that stays at rest), and the twist is ADDED to what is there */
  private readonly rests: [THREE.Bone, THREE.Quaternion, THREE.Vector3][] = [];
  private readonly farPairs: [THREE.Bone, THREE.Bone][] = [];
  private readonly nearMeshes: THREE.Mesh[] = [];
  private readonly farMeshes: THREE.Mesh[] = [];
  private readonly morphMeshes: THREE.Mesh[] = [];
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private playing: THREE.AnimationAction | null = null;
  private weapon: THREE.Group | null = null;
  private def: WeaponDef = weaponDef('rapidGun');
  private magazine: THREE.Object3D | null = null;
  private readonly magazineHome = new THREE.Vector3();
  private readonly magazineMid = new THREE.Vector3();
  private readonly shadow: THREE.Mesh;
  private readonly lod = new LodChooser();
  private look: HumanLook;
  /** v0.3.48: her own skin, measured for keeping her arms off her body (null: no body mesh found) */
  private clear: BodyClear | null = null;
  /** v0.3.48: how much further out the gun is held to keep her hands clear of her (metres), and each elbow's swing (rad) */
  private standoff = new THREE.Vector3();   // (x forward along the aim, y up, z her left), metres
  private standoffShown = new THREE.Vector3();   // v0.3.67 what the gun is drawn at (glides to standoff)
  private standoffWait = 0;
  /** v0.3.68 where each elbow's swing is held (degrees) */
  private readonly swingGoal: Record<'L' | 'R', number> = { L: 0, R: 0 };
  private swing = { L: 0, R: 0 };
  /** the way out of her skin where a hand was deepest (world) */
  private pushOut = new THREE.Vector3();
  /** v0.3.52: walking / running feet held to the ground (tests: off measures the clip alone) */
  strideLock = true;
  /** v0.3.48: body contact on/off (tests and the dev menu) */
  bodyContact = true;

  // what was shown last frame
  private last: { x: number; y: number } | null = null;
  private velocity = new THREE.Vector2();
  /** v0.3.98 how fast she really moved (room units a second, eased): what her steps follow */
  private moved = new THREE.Vector2();
  private speed = 0;
  private aimShown: number | null = null;
  private legsShown: number | null = null;
  /** v0.3.107 how much her legs follow body North while moving (Homestead `turnAtOnce`), eased */
  private moveLegs = 0;
  /** v0.3.49: the five turning bands (head leads), and how far she stands still (0 moving .. 1 standing) */
  private readonly bands = new BodyTurn();
  /** v0.3.50: the shown aim's smooth turn */
  private readonly smooth = new TurnSmoother();
  /** v0.3.51: planted feet while standing */
  private readonly feet = new FootPlant();
  /** v0.3.52: which foot is down through each walk / run clip, and each foot's lock while she moves */
  private strides: Map<string, { L: Uint8Array; R: Uint8Array; n: number; speed: number }> = new Map();
  private readonly locks = { L: { down: false, w: 0, x: 0, z: 0, lastX: 0, lastZ: 0, seen: false }, R: { down: false, w: 0, x: 0, z: 0, lastX: 0, lastZ: 0, seen: false } };
  private readonly homeL = new THREE.Vector3(); private readonly homeR = new THREE.Vector3();
  private readonly fwdG = new THREE.Vector3(); private readonly leftG = new THREE.Vector3(); private readonly tgtG = new THREE.Vector3();
  private standW = 1;
  /** v0.3.49: 'first' syncs the bands at once (for the first-person camera); 'third' gives the head-led delay chain */
  view: 'first' | 'third' = 'third';
  /** v0.3.56: her live body's drawn skin (the live version only: mary-live.glb), or null */
  readonly liveSkin: LiveSkin | null = null;
  private kickOwn: THREE.Material | null = null;
  /** v0.3.56: a settled reading of her hidden live body: her exact shape (liveSkin.ts), and her skin measured again. */
  applyLive(shape: LiveShape, pointsAtBase: Float32Array, weightsAtBase: Readonly<Record<string, number>>): void {
    if (!this.liveSkin) return;
    this.liveSkin.applyLive(shape, pointsAtBase, weightsAtBase);
    if (this.clear) this.clear.measure([]);
    this.shapeVersion++;
    this.layBreath();   // (v0.3.103: once a shape: the key holds it after)
  }
  /** v0.3.58: the game's own kicks and breathing (a pregnant Mary drawn as the live version), and whether her live body
   *  gives her kicks this frame (set by humanUnits.ts) */
  readonly kickSim: KickSim | null = null;
  kicksFromLive = false;
  /**
   * v0.3.103 EVERY BODY BREATHES (skinBreath.ts: the builder's skin breath, GDM's and Anthill's): her high-detail (or
   * live) body's and her middle model's, from her vitals; her own copies of the palette's body material carry it
   */
  readonly breaths: SkinBreath[] = [];
  private breathOwn: THREE.Material[] = [];
  /** v0.3.104 the emblem's pieces worn on a breathing body: breathing with it */
  private readonly breathRiders: { sb: SkinBreath; mesh: THREE.SkinnedMesh; name: string; frame: ReturnType<typeof wornFrameOf> }[] = [];
  private shapeVersion = 0;

  /* ---- v0.3.58 HER HAND TO A KICK, AND SOMETIMES A LOOK DOWN (Joshua: "trigger the hand moment and look depending on
   *      activity level like PocketForge set it up"; PocketForge's kickTouch.ts, GDM's numbers). Her LEFT hand (her right
   *      one keeps the gun): RELAXED (standing still, not shooting) every kick calls it, BALANCED (walking) half,
   *      BUSY (running, shooting) 30 %; she notices, reaches 3-7 s later, rests it there 3-7 s, and some of the time
   *      (relaxed 75 %, else half; never running) looks down at it 2-3 s after it lands: down over 1 s, 0.5 s there, up
   *      over 1 s, letting go as she looks up. A reload, a shot or a sprint lets go at once. ---- */
  private touch = { phase: 'idle' as 'idle' | 'wait' | 'reach' | 'rest' | 'letgo', timer: 0, cooldown: 0, w: 0, vertex: -1, look: false, lookAt: 0, landed: 0, lookT: -1, round: 0.6, height: 1, armIn: 0, side: 'L' as 'L' | 'R' };
  /** v0.3.58: the point of her belly's front nearest to this angle round (radians toward her left) and height (rest m) */
  private touchVertex(round: number, height: number): number {
    const sim = this.kickSim, skin = this.liveSkin;
    const spots = sim ? (sim as unknown as { spots: Uint32Array | null }).spots : null;
    if (!skin || !spots || !spots.length) return this.touch.vertex;
    const P = skin.body.geometry.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
    let best = -1, bd = Infinity;
    for (let i = 0; i < spots.length; i++) {
      v.fromBufferAttribute(P, spots[i]).applyMatrix4(skin.toRest);
      const da = Math.atan2(v.x, v.z + 0.05) - round, dy = (v.y - height) * 4;
      const d = da * da + dy * dy;
      if (d < bd) { bd = d; best = spots[i]; }
    }
    return best >= 0 ? best : this.touch.vertex;
  }
  private readonly touchSpot = new THREE.Vector3();
  private readonly touchOut = new THREE.Vector3();
  private lookW = 0;
  /** (tests, the readout) what her hand is doing about a kick */
  get kickTouchPhase(): string { return this.touch.phase; }
  private kickMood(): 'relaxed' | 'balanced' | 'busy' {
    const p = this.shown.pace;
    if (p === 'run' || p === 'sprint' || p === 'jog' || this.sinceShot < 1.5) return 'busy';
    return p === 'idle' ? 'relaxed' : 'balanced';
  }
  private noticeKick(vertex: number): void {
    const t = this.touch;
    if (t.phase !== 'idle' || t.cooldown > 0 || !this.near.visible) return;
    const mood = this.kickMood(), reach = mood === 'relaxed' ? 1 : mood === 'balanced' ? 0.5 : 0.3;
    if (Math.random() > reach) return;
    t.phase = 'wait'; t.timer = 3 + Math.random() * 4; t.vertex = vertex;
    // (v0.3.58: her LEFT hand: a kick on her right or far round is touched at the nearest spot on her left front it
    //  reaches cleanly; and further round her side while her forearm would go through her belly: stepTouch)
    const rp = new THREE.Vector3().fromBufferAttribute(this.liveSkin!.body.geometry.getAttribute('position') as THREE.BufferAttribute, vertex).applyMatrix4(this.liveSkin!.toRest);
    // (Joshua: the hand on the kick's side, swapping hands rather than reaching across: in her middle either one, and a
    //  hand never more than 60 % of the way round her other side)
    const a = Math.atan2(rp.x, rp.z + 0.05);
    t.side = Math.abs(a) < TOUCH_MIDDLE ? (Math.random() < 0.5 ? 'L' : 'R') : a > 0 ? 'L' : 'R';
    const sg = t.side === 'L' ? 1 : -1;
    t.round = sg * Math.min(TOUCH_ROUND[1], Math.max(-TOUCH_CROSS, a * sg));
    t.height = Math.min(TOUCH_HEIGHT[1], Math.max(TOUCH_HEIGHT[0], rp.y));
    t.vertex = this.touchVertex(t.round, t.height);
    t.look = this.shown.pace !== 'run' && this.shown.pace !== 'sprint' && Math.random() < (mood === 'relaxed' ? 0.75 : 0.5);
  }
  /** Each frame (after her pose): where the kick is on her now, and how far her hand and her look are along. */
  private stepTouch(dt: number, reload: number | null, shot: boolean): void {
    const t = this.touch, U = UNITS_PER_METRE;
    t.cooldown = Math.max(0, t.cooldown - dt);
    const stop = reload !== null || shot || this.shown.pace === 'sprint' || this.shown.pace === 'run' || !this.look.pregnant || !this.liveSkin;
    if (stop && t.phase !== 'idle') { if (t.phase === 'wait') t.phase = 'idle'; else t.phase = 'letgo'; t.lookT = -1; }
    switch (t.phase) {
      case 'wait': t.timer -= dt; if (t.timer <= 0) { t.phase = 'reach'; } break;
      case 'reach': t.w = Math.min(1, t.w + dt / 0.9); if (t.w >= 1) { t.phase = 'rest'; t.timer = 3 + Math.random() * 4; t.landed = 0; t.lookAt = 2 + Math.random(); t.lookT = -1; } break;
      case 'rest': {
        t.landed += dt; t.timer -= dt;
        if (t.look && t.lookT < 0 && t.landed >= t.lookAt) t.lookT = 0;
        if (t.lookT >= 0) { t.lookT += dt; if (t.lookT >= 1.5) t.phase = 'letgo'; }   // (she lets go as her look comes up)
        else if (t.timer <= 0) t.phase = 'letgo';
        break;
      }
      case 'letgo': t.w = Math.max(0, t.w - dt / 0.8); if (t.lookT >= 0) t.lookT += dt; if (t.w <= 0) { t.phase = 'idle'; t.cooldown = 1.5; } break;
    }
    // her look: down over 1 s, held 0.5 s, up over 1 s
    const lt = t.lookT;
    const want = lt < 0 ? 0 : lt < 1 ? ease(lt) : lt < 1.5 ? 1 : Math.max(0, 1 - ease(lt - 1.5));
    this.lookW = lt < 0 ? Math.max(0, this.lookW - dt) : want;
    if (lt >= 2.5) t.lookT = -1;
    if ((t.w <= 0 && this.lookW <= 0) || t.vertex < 0) return;
    { const sg = t.side === 'L' ? 1 : -1;
      if (t.armIn > 0.002 && t.round * sg < TOUCH_ROUND[2]) { t.round = sg * Math.min(TOUCH_ROUND[2], t.round * sg + 0.8 * dt); t.vertex = this.touchVertex(t.round, t.height); } }
    // the spot on her skin as she is posed now, and the way out of her there (from her middle)
    const body = this.liveSkin!.body;
    body.getVertexPosition(t.vertex, this.touchSpot).applyMatrix4(body.matrixWorld);
    const mid = worldPos(this.bones.get('spine') ?? this.bones.get('hips')!, _v4);
    this.touchOut.copy(this.touchSpot).sub(mid); this.touchOut.y *= 0.3; this.touchOut.normalize();
    // (the way out of her skin there: her skin's own normal at that point, carried by her bones as she is posed now)
    const sn = skinnedNormal(body, t.vertex, new THREE.Vector3());
    if (sn.dot(this.touchOut) > 0.1) this.touchOut.copy(sn);
    void U;
  }
  /** Her head and neck turned down toward the kick by her look (after her bands are laid on). */
  private lookAtTouch(): void {
    if (this.lookW <= 0.001) return;
    const neck = this.bones.get('neck'), head = this.bones.get('head');
    if (!neck || !head) return;
    const H = worldPos(head, new THREE.Vector3());
    const gaze = new THREE.Vector3(Math.sin(this.bands.head), 0, -Math.cos(this.bands.head));
    const to = this.touchSpot.clone().sub(H).normalize();
    const full = new THREE.Quaternion().setFromUnitVectors(gaze, to);
    // (at most 40 degrees in all, 75 % of the way: PocketForge's look)
    const angle = 2 * Math.acos(Math.min(1, Math.abs(full.w)));
    const share = Math.min(0.75, angle > 0 ? (40 * Math.PI / 180) / angle : 0) * this.lookW;
    for (const [b, part] of [[neck, 0.4], [head, 0.6]] as const) {
      const q = new THREE.Quaternion().slerp(full, share * part);
      worldQuat(b, _q2); setWorldQuat(b, _q2.premultiply(q)); b.updateMatrixWorld(true);
    }
  }
  /** v0.3.58: a kept shape laid on her (a frozen character, or yours before her live body opens) */
  setLiveShape(points: Float32Array, normals: Float32Array): boolean {
    if (!this.liveSkin || !this.liveSkin.setShape(points, normals)) return false;
    if (this.clear) this.clear.measure([]);
    this.shapeVersion++;
    this.layBreath();
    return true;
  }
  /** v0.3.58: her look changed with no shape kept for it: her belly keys again, until one is */
  unfreezeLive(): void { if (this.liveSkin) { this.liveSkin.unfreeze(); this.layShape(); } }
  /** v0.3.53 first-person camera: her head (and the hair on it) hidden from her own camera */
  hideHead = false;
  /**
   * v0.3.97 FIRST PERSON, HER HEAD LEADS (GDM fastHeroine.ts, Joshua 2026-12-12: "make sure it starts head downward like
   * GDM"): how far the player looks down (degrees, + down): her neck and head bow to it -- within her neck's reach,
   * HEAD_DOWN_MOST down and HEAD_UP_MOST up -- and the camera sits at her eyes on her skull (`eyeWorld`).
   */
  lookDownDeg = 0;
  /** v0.3.114 turned by GDM's turning input this frame (HumanFrame `turn`): her head band is where her head looks */
  private turnGiven = false;
  /**
   * v0.3.104 her eyes' middle in her SKULL's own frame (GDM fastHeroine.ts `skullFrame`: the bone that carries her skull,
   * face and hair, the builder's head joint's parent: TOTL's `neck2`), measured on THIS body after its build
   * (`measureEyes`). Was (v0.3.97) EYE_AHEAD / EYE_ABOVE from TOTL's `head` bone, which is GDM's crown joint, not the
   * base of the skull: the camera stood 8.5 cm over her eyes, 3 cm under the top of her head.
   */
  private readonly eyeLocal = new THREE.Vector3();
  /** v0.3.120 her two irises in her skull's frame (measured with her eyes), or null */
  private irisLocal: [THREE.Vector3, THREE.Vector3] | null = null;
  /** v0.3.120 her two irises in the world now (room units), for the portrait's blink; false when not measured */
  irisesWorld(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const h = this.eyeBone, l = this.irisLocal;
    if (!h || !l) return false;
    h.localToWorld(a.copy(l[0])); h.localToWorld(b.copy(l[1]));
    return true;
  }
  /** the bone her eyes ride on (the skull; `head` on a body with no `neck2`) */
  private eyeBone: THREE.Bone | null = null;
  /** v0.3.104 how her eyes were measured (tests, readouts): from her irises, or GDM's numbers from her skull's base */
  eyeMeasured: { readonly from: 'irises' | 'skull'; readonly belowCrownCm: number; readonly crownM: number; readonly eyeM: number } | null = null;
  /** her head's own forward and up in its bone's frame (she faces +Z, up +Y, at rest) */
  private readonly headF = new THREE.Vector3(0, 0, 1);
  private readonly headU = new THREE.Vector3(0, 1, 0);
  /** her head's turn from her chest as last drawn (third person: eased toward the clip's), or null */
  private headRel: THREE.Quaternion | null = null;
  /** v0.3.97 her eyes (world, room units) where her head has them now: the first-person camera's place (GDM `eyeView`) */
  eyeWorld(out: THREE.Vector3): THREE.Vector3 | null {
    const h = this.eyeBone;
    if (!h) return null;
    this.root.updateMatrixWorld(true);
    return h.localToWorld(out.copy(this.eyeLocal));
  }
  /**
   * v0.3.104 GDM'S FIRST-PERSON EYE, ON EACH BODY AS BUILT (the owner, 2026-12-13: "Match GDM's first-person eye
   * positioning, accounting for each character's actual height and build"). GDM (fastHeroine.ts, Joshua 2026-11-19:
   * "measure at the eye balls... measure from the actual head and then place the camera accordingly") puts the camera at
   * the MIDDLE OF HER EYEBALLS, fixed to her skull: her corneas read off her skin, the middle 1.2 cm behind them, which
   * on Mary is EYE_AHEAD 7.5 cm in front of and EYE_ABOVE 5.1 cm over the base of her skull (11.8 cm under the top of her
   * head, GDM v0.2.205). Here it is read off THIS character's own skin, after its build (height, width, shape) is laid:
   * the irises are the face mask's iris patches (EYE_UV: the kit's `<body>-face.json`, where eye colours are drawn), their
   * middle between the two, their front less EYE_BACK. Mary as made lands within 2 mm of GDM's numbers; John's eyes sit
   * higher on his skull than hers (GDM's numbers would put his camera 2.7 cm under them). A body whose irises are not
   * found takes GDM's numbers from its skull's base.
   */
  private measureEyes(): void {
    const skull = this.bones.get('neck2') ?? this.bones.get('head');
    if (!skull) return;
    this.eyeBone = skull;
    this.root.updateMatrixWorld(true);
    const U = UNITS_PER_METRE, at = new THREE.Vector3();
    const body = this.nearMeshes.find(m => (m as THREE.SkinnedMesh).isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') as THREE.SkinnedMesh | undefined;
    const rects = EYE_UV[this.asset.id], uv = body?.geometry.getAttribute('uv'), pos = body?.geometry.getAttribute('position');
    let from: 'irises' | 'skull' = 'skull', crown = -Infinity;
    if (body && uv && pos && rects) {
      const v = new THREE.Vector3(), mid = [new THREE.Vector3(), new THREE.Vector3()], n = [0, 0];
      let front = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i), w = uv.getY(i);
        const k = rects.findIndex(([x, y, rw, rh]) => u >= x && u <= x + rw && w >= y && w <= y + rh);
        if (k < 0) continue;
        body.getVertexPosition(i, v); body.localToWorld(v);
        mid[k].add(v); n[k]++; front = Math.max(front, v.z);
      }
      if (n[0] && n[1]) {
        mid[0].divideScalar(n[0]); mid[1].divideScalar(n[1]);
        // v0.3.120 each iris on its own, for the portrait's blink
        this.irisLocal = [skull.worldToLocal(mid[0].clone()), skull.worldToLocal(mid[1].clone())];
        at.copy(mid[0]).add(mid[1]).multiplyScalar(0.5);
        at.z = front - EYE_BACK * U;
        from = 'irises';
      }
    }
    if (from === 'skull') worldPos(skull, at).add(new THREE.Vector3(0, EYE_ABOVE, EYE_AHEAD).multiplyScalar(U));
    this.eyeLocal.copy(skull.worldToLocal(at.clone()));
    // (the top of her head, for the readout: the highest point of her skin her skull carries, at rest -- her hip
    //  half-turns are not placed until she is first drawn, so only the head's own points are read)
    const si = body?.geometry.getAttribute('skinIndex'), sw = body?.geometry.getAttribute('skinWeight');
    if (body && pos && si && sw) {
      const heads = new Set(['neck2', 'head'].map((n) => body.skeleton.bones.findIndex((b) => b.name === n)));
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (heads.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
        if (w < 0.5) continue;
        body.getVertexPosition(i, v); body.localToWorld(v);
        if (v.y > crown) crown = v.y;
      }
    }
    const ground = this.root.getWorldPosition(new THREE.Vector3()).y;
    this.eyeMeasured = { from, crownM: (crown - ground) / U, eyeM: (at.y - ground) / U, belowCrownCm: Math.round(((crown - at.y) / U) * 1000) / 10 };
  }
  /** v0.3.53: the way her feet face (game angle), for the side and cinematic cameras */
  get facing(): number { return this.legsShown ?? 0; }
  /** TOTL HOMESTEAD (GDM agent): one of her bones by its export name (hips, spine2, upperArm_L...), for a pose laid on in `after` */
  bone(name: string): THREE.Bone | undefined { return this.bones.get(name); }
  /** TOTL HOMESTEAD (GDM agent): how her palm and fingers lie in her hand bone (library.ts HandRest), for a hand the Homestead places */
  handRest(side: 'L' | 'R'): HandRest { return this.asset.hands[side]; }
  /** v0.3.53: the way her gun points as drawn (the smoothed aim), for the cameras that look where she aims */
  get aimYaw(): number | null { return this.aimShown; }
  /** v0.3.114 the way her head faces now, as drawn (world, a unit vector): first person, the camera looks this way. */
  headForward(out: THREE.Vector3): THREE.Vector3 | null {
    const h = this.bones.get('head');
    if (!h) return null;
    return out.copy(this.headF).applyQuaternion(worldQuat(h, new THREE.Quaternion())).normalize();
  }
  /**
   * v0.3.120 HER PORTRAIT POSE (Joshua, 2026-12-15: "have their heads naturally face and look toward the portrait
   * camera... subtle skeletal idle animations, including slight head, shoulder and upper-body sways, breathing...
   * independent of their actual gameplay activities"). Laid on her bones just for the card's picture and taken off
   * again by the function it returns (the same frame, before the world is drawn): her upper body sways and breathes on
   * its own slow clock `t` (seconds; `seed` sets her apart from the others), her neck goes back to rest and her head
   * turns to look into the lens at `camAt` (world, room units). Nothing else of her changes; no other model.
   */
  portraitPose(camAt: THREE.Vector3, t: number, seed: number): () => void {
    const names = ['spine2', 'chest', 'neck', 'neck2', 'head', 'shoulder_L', 'shoulder_R'];
    const saved: [THREE.Bone, THREE.Quaternion][] = [];
    const posed = new Set<THREE.Bone>();
    for (const n of names) { const b = this.bones.get(n); if (b) { saved.push([b, b.quaternion.clone()]); posed.add(b); } }
    // (her middle and far models' twins of those bones too: whichever one is drawn shows the pose)
    const twins = [...this.midPairs, ...this.farPairs].filter(([a]) => posed.has(a));
    for (const [, t] of twins) saved.push([t, t.quaternion.clone()]);
    const undo = () => { for (const [b, q] of saved) b.quaternion.copy(q); this.root.updateMatrixWorld(true); };
    const copyTwins = () => { for (const [a, t] of twins) t.quaternion.copy(a.quaternion); this.root.updateMatrixWorld(true); };
    const head = this.bones.get('head');
    if (!head) return undo;
    this.root.updateMatrixWorld(true);
    const D = Math.PI / 180, TAU = Math.PI * 2;
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat(this.root, _q1)); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1); fwd.normalize();
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const turn = (b: THREE.Bone | undefined, axis: THREE.Vector3, deg: number) => {
      if (!b || !deg) return;
      b.parent!.updateWorldMatrix(true, false);
      setWorldQuat(b, _q2.setFromAxisAngle(axis, deg * D).multiply(worldQuat(b, _q1)));
    };
    // (slow waves, each her own: breathing about every 4.2 s, a sway about every 7 s, a turn about every 11 s)
    const ph = seed * 1.7;
    const breath = Math.sin(TAU * (t / 4.2) + ph);
    const sway = Math.sin(TAU * (t / 7.1) + ph * 0.6), turnW = Math.sin(TAU * (t / 11.3) + ph * 1.3);
    // (the upper body: a slight lean side to side and turn; the chest lifts a little as she breathes in)
    turn(this.bones.get('spine2'), fwd, 1.4 * sway);
    turn(this.bones.get('spine2'), up, 1.6 * turnW);
    turn(this.bones.get('chest'), right, -0.9 * breath);
    // (her shoulders rise a touch with each breath, and one dips as she leans)
    for (const side of ['L', 'R'] as const) {
      const sh = this.bones.get(`shoulder_${side}`), arm = this.bones.get(`upperArm_${side}`);
      if (!sh || !arm) continue;
      this.root.updateMatrixWorld(true);
      const out = worldPos(arm, _v5).sub(worldPos(sh, _v6)); out.y = 0;
      if (out.lengthSq() < 1e-8) continue;
      const axis = new THREE.Vector3().crossVectors(out.normalize(), up).normalize();
      const lean = (side === 'L' ? 1 : -1) * (out.dot(right) > 0 ? 1 : -1);
      turn(sh, axis, 1.8 * (breath + 1) * 0.5 + 0.8 * sway * lean);
    }
    // (her neck back to rest: whatever she was looking at in the game is not in her picture)
    for (const n of ['neck', 'neck2']) {
      const b = this.bones.get(n), q = this.asset.restLocal.get(n);
      if (b && q) b.quaternion.copy(q);
    }
    this.root.updateMatrixWorld(true);
    // (her head into the lens, with a small nod and tilt of its own: she looks at you, never fixed like a statue)
    const eye = this.eyeWorld(_v5) ?? worldPos(head, _v5);
    const look = _v6.copy(camAt).sub(eye).normalize();
    const nod = Math.sin(TAU * (t / 5.3) + ph * 2.1), tilt = Math.sin(TAU * (t / 8.7) + ph * 0.4);
    look.addScaledVector(right, 0.035 * turnW).addScaledVector(up, 0.025 * nod).normalize();
    const wantUp = up.clone().addScaledVector(right, 0.045 * tilt);
    const want = new THREE.Quaternion().setFromRotationMatrix(frameOf(look, wantUp, _m1))
      .multiply(new THREE.Quaternion().setFromRotationMatrix(frameOf(this.headF, this.headU, _m2)).invert());
    // (the neck carries part of the turn, the head the rest, so it does not twist on a stiff neck)
    const neck = this.bones.get('neck');
    if (neck) {
      const now = worldQuat(head, new THREE.Quaternion());
      const delta = want.clone().multiply(now.invert());
      const part = new THREE.Quaternion().slerp(delta, 0.35);
      neck.parent!.updateWorldMatrix(true, false);
      setWorldQuat(neck, part.multiply(worldQuat(neck, _q1)));
    }
    head.parent!.updateWorldMatrix(true, false);
    setWorldQuat(head, want);
    copyTwins();
    return undo;
  }
  /** v0.3.53: her head bone in the world (room units), for the shoulder and first-person cameras */
  headWorld(out: THREE.Vector3): THREE.Vector3 | null {
    const h = this.bones.get('head');
    if (!h) return null;
    this.root.updateMatrixWorld(true);
    return worldPos(h, out);
  }
  private recoil = 0;
  /** this frame's dt (for the elbow's ease back) */
  private frameDt = 1 / 60;
  private sinceShot = 99;
  private lowCarry = 0;
  /** v0.3.59 the pre-battle screen: standing easy, the gun carried low (friendly, not aimed at anyone) */
  relaxed = false;
  private readyT = Math.random() * 10;
  /** v0.3.64 the ready stance's two foot spots (her own space), set once */
  private readyFeet: { l: THREE.Vector3; r: THREE.Vector3 } | null = null;
  /** v0.3.62 the game's aim, filtered (what her turning follows) */
  private aimIn: number | null = null;
  /**
   * v0.3.63 the pre-battle screen: legs, body, head and gun all facing one way at once (no twist left over from where
   * she was aiming in the arena: turned to face the camera with it, her head and gun pointed off to the side).
   */
  faceAll(yaw: number): void {
    this.legsShown = yaw; this.aimShown = yaw; this.aimIn = yaw;
    this.smooth.reset(yaw); this.bands.reset(yaw);
    this.lowCarry = 1;   // (v0.3.67: the gun already carried low: easing down into it moved her arms ~6 cm at the start)
  }
  /** v0.3.60 where she is drawn (room units): where her steps have taken her, at most a short stride behind the game */
  private drawn: { x: number; y: number } | null = null;
  private reloadTilt = 0;
  /** what the pose did this frame, for tests and the preview's readout */
  readonly shown = { pace: 'idle' as PaceName, timeScale: 1, backwards: false, twistDeg: 0, near: true, clip: 'idle', reloadStage: '', missCm: { L: 0, R: 0 }, aimLagDeg: 0, footSteps: 0, heldSlideCmS: 0, feetDown: 0, lockOffCm: 0, bandsDeg: { head: 0, shoulders: 0, belly: 0, feet: 0, base: 0 }, standoffCm: 0, swingDeg: { L: 0, R: 0 }, insideCm: 0, seatHandCm: { L: { palm: null as number | null, lift: 0 }, R: { palm: null as number | null, lift: 0 } } };

  constructor(private readonly asset: HumanAsset, look: HumanLook, shadow: { geometry: THREE.BufferGeometry; material: THREE.Material }) {
    this.id = asset.id;
    this.look = look;
    this.root.name = `human-${asset.id}`;
    this.root.scale.setScalar(UNITS_PER_METRE);

    this.near = SkeletonUtils.clone(asset.near);
    // v0.3.103 HER BUILD (height, width, shape: appearance/characterBuild.ts, GDM's layBuild), laid on her shape and
    //   skeleton before anything measures her (her live skin, her eyes, her strides, her body contact, her seat), and
    //   on her middle and far models with the same lift so all three agree
    const build = buildOf(look.appearance);
    this.buildKey = this.madeFor = buildKeyOf(build);
    this.size = buildSize(build);
    shareSkeleton(this.near);
    try { this.laid.near = layBuild(this.near, build); } catch (e) { console.error('[appearance] the build could not be laid; as made', e); this.laid.near = null; }
    if (!this.laid.near) { this.buildKey = ''; this.size = buildSize(null); }
    this.near.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone);
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) { this.nearMeshes.push(mesh); if (mesh.morphTargetDictionary) this.morphMeshes.push(mesh); this.cullable(mesh); }
    });
    this.root.add(this.near);
    driveHipHalves(this.near);
    this.nearBoots = this.mergeBoots(this.near, this.nearMeshes, 'near');
    // v0.3.104 her eyes, measured on her built body at rest, before her live skin takes her points
    this.measureEyes();
    // v0.3.56: the live version (Mary pregnant): every target off her body before she is first drawn (liveSkin.ts)
    if (asset.live) {
      this.liveSkin = new LiveSkin(this.near, asset.live);
      // v0.3.58: the game's own kicks and her breathing (kickSim.ts); each kick told to her (her hand, her look)
      this.kickSim = new KickSim(this.liveSkin);
      this.kickSim.onKick = (vertex) => this.noticeKick(vertex);
    }
    for (const [name, b] of this.bones) {
      // (a built body's rest places are its own: the build moved them)
      const q = asset.restLocal.get(name), p = this.laid.near ? b.position.clone() : asset.restPosition.get(name);
      if (q && p) this.rests.push([b, q, p]);
    }
    // (her head's own forward and up, from her head at rest: she faces +Z, up is +Y)
    { const h = this.bones.get('head');
      if (h) {
        this.root.updateMatrixWorld(true);
        const inv = worldQuat(h, new THREE.Quaternion()).invert();
        this.headF.set(0, 0, 1).applyQuaternion(inv); this.headU.set(0, 1, 0).applyQuaternion(inv);
      } }
    if (asset.far) {
      this.far = SkeletonUtils.clone(asset.far);
      shareSkeleton(this.far);
      if (this.laid.near) { try { this.laid.far = layBuild(this.far, build, this.laid.near.lift); } catch (e) { console.error('[appearance] far model', e); } }
      this.far.traverse((o) => {
        if ((o as THREE.Bone).isBone) { const twin = this.bones.get(o.name); if (twin) this.farPairs.push([twin, o as THREE.Bone]); }
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) { this.farMeshes.push(mesh); if (mesh.morphTargetDictionary) this.morphMeshes.push(mesh); mesh.visible = false; this.cullable(mesh); }
      });
      this.root.add(this.far);
      this.farBoots = this.mergeBoots(this.far, this.farMeshes, 'far');
      if (this.farBoots) this.farBoots.visible = false;
    } else this.far = null;
    // v0.3.96 the middle model: like the far one, its bones copied from hers each frame it is drawn
    if (asset.mid) {
      this.mid = SkeletonUtils.clone(asset.mid);
      shareSkeleton(this.mid);
      if (this.laid.near) { try { this.laid.mid = layBuild(this.mid, build, this.laid.near.lift); } catch (e) { console.error('[appearance] middle model', e); } }
      this.mid.traverse((o) => {
        if ((o as THREE.Bone).isBone) { const twin = this.bones.get(o.name); if (twin) this.midPairs.push([twin, o as THREE.Bone]); }
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) { this.midMeshes.push(mesh); if (mesh.morphTargetDictionary) this.morphMeshes.push(mesh); mesh.visible = false; this.cullable(mesh); }
      });
      this.root.add(this.mid);
      this.midBoots = this.mergeBoots(this.mid, this.midMeshes, 'mid');
      if (this.midBoots) this.midBoots.visible = false;
    } else this.mid = null;
    // v0.3.103 her breathing on her high-detail (the live skin's, for the live version) and middle bodies
    const male = asset.id === 'john';
    const bodyOf = (list: THREE.Mesh[]) => list.find(m => (m as THREE.SkinnedMesh).isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') as THREE.SkinnedMesh | undefined;
    for (const [b, list] of [[this.liveSkin?.body ?? bodyOf(this.nearMeshes), this.nearMeshes], [bodyOf(this.midMeshes), this.midMeshes]] as const) {
      if (!b) continue;
      const sb = new SkinBreath(b, this.root, male);
      this.breaths.push(sb);
      // v0.3.104 the emblem's pieces on her chest breathe with her skin (skinBreath.ts `material`), frames taken at rest
      for (const m of list) {
        const name = (m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh && name.startsWith('emblem')) this.breathRiders.push({ sb, mesh: m as THREE.SkinnedMesh, name, frame: wornFrameOf(this.root, m as THREE.SkinnedMesh) });
      }
    }

    // a soft blob shadow under the feet (no shadow maps: TOTL's way)
    this.shadow = new THREE.Mesh(shadow.geometry, shadow.material);
    this.shadow.scale.set(0.95, 1, 0.95);
    this.shadow.position.y = 0.012;
    this.shadow.renderOrder = 1;
    this.root.add(this.shadow);

    this.mixer = new THREE.AnimationMixer(this.near);
    for (const [name, clip] of Object.entries(asset.clips)) this.actions.set(name, this.mixer.clipAction(clip));
    const body = this.nearMeshes.find(m => (m as THREE.SkinnedMesh).isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') as THREE.SkinnedMesh | undefined;
    if (body) this.clear = new BodyClear(body, this.bones);
    this.applyLook(look, true);
    this.measureStrides();
    this.play('idle', 0, 1);
  }

  /**
   * v0.3.52 WHICH FOOT IS DOWN, measured from each walk / jog / run / sprint clip once (shared by every copy of this
   * character): the clip is stepped through at 48 points; a foot is DOWN where its ankle is within 1.5 cm (or 15 % of its
   * lift) of its lowest. The clips run on the spot, so this is where the foot carries her in each stride.
   */
  private measureStrides(): void {
    // (v0.3.103: a built body's legs are its own: its strides measured for its build)
    const key = `${this.asset.id}|${this.buildKey}`;
    let tables = STRIDES.get(key);
    if (!tables) {
      tables = new Map();
      STRIDES.set(key, tables);
      const fl = this.bones.get('foot_L'), fr = this.bones.get('foot_R');
      if (fl && fr) {
        const save = this.root.matrixWorld.clone();
        this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.updateMatrixWorld(true);
        const N = 48, inv = UNITS_PER_METRE;
        for (const [name, clip] of Object.entries(this.asset.clips)) {
          if (!/^(walk|jog|run|sprint)/.test(name)) continue;
          const action = this.actions.get(name)!;
          action.reset().play(); action.setEffectiveWeight(1);
          for (const other of this.actions.values()) if (other !== action) other.stop();
          const P = { L: [] as THREE.Vector3[], R: [] as THREE.Vector3[] };
          for (let i = 0; i < N; i++) {
            for (const [b, q, p] of this.rests) { b.quaternion.copy(q); b.position.copy(p); }
            action.time = (i / N) * clip.duration; this.mixer.update(0); this.mixerWrote();
            this.root.updateMatrixWorld(true);
            P.L.push(worldPos(fl, new THREE.Vector3()).divideScalar(inv)); P.R.push(worldPos(fr, new THREE.Vector3()).divideScalar(inv));
          }
          // DOWN = low (within 1.5 cm or 15 % of its lift of its lowest) AND going back under her (the clip runs on the spot:
          // a foot carrying her moves back as she would move forward; a swinging foot moves forward)
          const down = (pts: THREE.Vector3[]) => {
            const h = pts.map(v => v.y), lo = Math.min(...h), hi = Math.max(...h), cut = lo + Math.max(0.01, 0.08 * (hi - lo));
            const vel = pts.map((_, i) => pts[(i + 1) % N].clone().sub(pts[(i - 1 + N) % N]).setY(0));
            const fwd = new THREE.Vector3();
            pts.forEach((v, i) => { if (v.y > cut) fwd.add(vel[i]); });   // the swing goes forward
            if (fwd.lengthSq() < 1e-10) fwd.set(0, 0, 1); fwd.normalize();
            const d = Uint8Array.from(pts, (v, i) => (v.y <= cut && vel[i].dot(fwd) <= 0 ? 1 : 0));
            // how fast a foot that carries her goes back under her: the clip's own ground speed (m/s at time scale 1)
            let sum = 0, k = 0;
            d.forEach((on, i) => { if (on) { sum += vel[i].length() / 2 / (clip.duration / N); k++; } });
            return { d, speed: k ? sum / k : 0 };
          };
          const dl = down(P.L), dr = down(P.R);
          tables.set(name, { L: dl.d, R: dr.d, n: N, speed: (dl.speed + dr.speed) / 2 });
          action.stop();
        }
        this.root.matrixWorld.copy(save);
      }
    }
    this.strides = tables;
  }

  /** The boots, one skinned mesh in place of their 8 rigid pieces (library.ts `boots`), bound to the model's skeleton. */
  private nearBoots: THREE.SkinnedMesh | null = null;
  private farBoots: THREE.SkinnedMesh | null = null;
  private mergeBoots(model: THREE.Object3D, meshes: THREE.Mesh[], which: 'near' | 'mid' | 'far'): THREE.SkinnedMesh | null {
    const made = this.bootsFor(which, this.look.palette);
    let body: THREE.SkinnedMesh | null = null;
    model.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && (m.material as THREE.Material).name === 'body') body = m; });
    if (!made || !body) return null;
    const skin = body as THREE.SkinnedMesh;
    for (const m of [...meshes]) {
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) continue;
      const name = (m.material as THREE.Material).name;
      if (name === 'gear' || name === 'accent' || name === 'accent-sole') { m.removeFromParent(); meshes.splice(meshes.indexOf(m), 1); }
    }
    const boots = new THREE.SkinnedMesh(made.geometry, made.material);
    boots.name = 'boots';
    boots.bind(skin.skeleton, skin.bindMatrix);
    skin.parent!.add(boots);
    boots.position.copy(skin.position); boots.quaternion.copy(skin.quaternion); boots.scale.copy(skin.scale);
    boots.frustumCulled = false;
    meshes.push(boots);
    return boots;
  }

  /** A skinned mesh's box is where it was bound: give it a generous sphere round its bind shape so it can be culled. */
  private cullable(mesh: THREE.Mesh): void {
    if (!(mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere!.clone();
    s.radius *= 1.7;
    (mesh as THREE.SkinnedMesh).boundingSphere = s;
  }

  /** v0.3.98 each foot where the clip has it last frame, in her own frame (metres), and whether it was down */
  private readonly carryPrev = { L: new THREE.Vector3(), R: new THREE.Vector3(), downL: false, downR: false, clip: '' };
  private footCarry(dt: number, f: HumanFrame): void {
    const u = UNITS_PER_METRE, fl = this.bones.get('foot_L'), fr = this.bones.get('foot_R');
    if (!this.drawn || !fl || !fr) return;
    // her feet in her own frame (as the clip puts them; no rotation or place of her root in it)
    const r = this.root;
    r.position.set(0, 0, 0); r.rotation.set(0, 0, 0); r.updateMatrixWorld(true);
    const L = worldPos(fl, _v1).divideScalar(u), R = worldPos(fr, _v2).divideScalar(u);
    const table = this.playing && this.shown.pace !== 'idle' ? this.strides.get(this.shown.clip) : undefined;
    let downL = false, downR = false;
    if (table && this.playing) {
      const ph = ((this.playing.time / this.playing.getClip().duration) % 1 + 1) % 1, k = Math.min(table.n - 1, Math.floor(ph * table.n));
      downL = table.L[k] === 1; downR = table.R[k] === 1;
    }
    const P = this.carryPrev;
    let mx = 0, mz = 0, n = 0;
    if (P.clip !== '' && table) {
      if (downL && P.downL) { mx += P.L.x - L.x; mz += P.L.z - L.z; n++; }
      if (downR && P.downR) { mx += P.R.x - R.x; mz += P.R.z - R.z; n++; }
    }
    // her own frame turned as she faces (root yaw π − legs), metres to room units
    const yaw = Math.PI - (this.legsShown ?? 0), c = Math.cos(yaw), s = Math.sin(yaw);
    let wx: number, wz: number;
    if (n > 0) {
      mx /= n; mz /= n; wx = (c * mx + s * mz) * u; wz = (-s * mx + c * mz) * u;
      // v0.3.105 HER STEPS TAKE HER WHERE SHE IS GOING: how far is her planted foot's (her legs'), which way bends toward
      //   where the game has her, by at most FEET_DRIVE.steerMost (as a walker turning leans each step round)
      const ex = f.x - this.drawn.x, ez = f.y - this.drawn.y, el = Math.hypot(ex, ez), wl = Math.hypot(wx, wz);
      if (wl > 1e-9 && el > FEET_DRIVE.settle * u) {
        const from = Math.atan2(wz, wx), to = Math.atan2(ez, ex), d = clampA(wrapAngle(to - from), FEET_DRIVE.steerMost), a = from + d;
        // (no further than to where the game has her)
        const go = Math.min(wl, el);
        wx = Math.cos(a) * go; wz = Math.sin(a) * go;
      }
    }
    else if (this.shown.pace !== 'idle') { wx = this.velocity.x * dt; wz = this.velocity.y * dt; }   // (both feet up)
    else {
      // v0.3.105 standing: what is left to where the game has her (within FEET_DRIVE.absorb) eased in, a few cm a second
      const ex = f.x - this.drawn.x, ez = f.y - this.drawn.y, k = Math.hypot(ex, ez) < FEET_DRIVE.absorb * u ? 1 - Math.exp(-3 * dt) : 0;
      wx = ex * k; wz = ez * k;
    }
    this.drawn.x += wx; this.drawn.y += wz;
    this.moved.set(wx / dt, wz / dt);
    // (never further behind than FEET_DRIVE.lagMost: past it she is carried -- a safety, not her steps)
    const lx = f.x - this.drawn.x, ly = f.y - this.drawn.y, lag = Math.hypot(lx, ly), lagMost = FEET_DRIVE.lagMost * u;
    if (lag > lagMost) { this.drawn.x = f.x - (lx / lag) * lagMost; this.drawn.y = f.y - (ly / lag) * lagMost; }
    P.L.copy(L); P.R.copy(R); P.downL = downL; P.downR = downR; P.clip = this.shown.clip;
  }

  /** Change its look (palette, pregnancy, belly, weapon); only what changed is redone. */
  setLook(look: Partial<HumanLook>): void { this.applyLook({ ...this.look, ...look }, false); }
  get currentLook(): HumanLook { return this.look; }

  private applyLook(look: HumanLook, first: boolean): void {
    const was = this.look;
    this.look = look;
    if (first || look.palette !== was.palette) {
      for (const [boots, which] of [[this.nearBoots, 'near'], [this.midBoots, 'mid'], [this.farBoots, 'far']] as const) {
        const made = boots ? this.bootsFor(which, look.palette) : null;
        if (boots && made) { if (boots.geometry.userData.ownBoots) boots.geometry.dispose(); boots.geometry = made.geometry; }
      }
      this.applyMaterials();
      // (v0.3.127 an outfit's pieces in the team's accent: only an outfit with a palette)
      this.worn?.gear?.setPalette(this.worn.outfit.info.palette ? this.accentHex() : null);
    }
    if (first || look.belly !== was.belly || look.pregnant !== was.pregnant) {
      // (v0.3.103 her lower ribs flare wider late in a pregnancy: the builder's breathFlare by her week)
      const weeks = look.pregnant && look.belly > 0 ? herWeek(look.belly, 1, readPregnancy(undefined)) : 0;
      for (const sb of this.breaths) sb.setWeeks(weeks);
      this.layShape();
    }
    if (first || look.weapon !== was.weapon || look.palette !== was.palette) this.fitWeapon();
    // v0.3.103 her colours and hair (live): again after a palette change (her own copies are of the new palette's)
    if (look.appearance && (first || look.palette !== was.palette || look.appearance !== was.appearance)) this.dressing = this.dress(look.appearance, first || look.palette !== was.palette);
    if (!first && look.belly !== was.belly) this.play(this.shown.pace, CLIP_FADE, this.shown.timeScale);
  }

  /** Her meshes given the materials of her palette (and outfit) as they are now, and her breathing copies made over them. */
  private applyMaterials(): void {
    const set = this.materialSet(this.look.palette);
    this.endFade();   // (a fade's own copies are of the old materials)
    for (const own of this.fadeOwn.values()) own.dispose();
    this.fadeOwn.clear();
    for (const mesh of [...this.nearMeshes, ...this.midMeshes, ...this.farMeshes]) {
      const name = (mesh.userData.materialName as string | undefined) ?? (mesh.material as THREE.Material).name;
      mesh.userData.materialName = name;
      const m = set.get(name);
      if (m) mesh.material = m;
    }
    this.layBodyCopies(set.get('body'), set);
  }

  /** HER SHAPE: the belly keys either side of her belly, and (pregnant) the same keys' pregnancy targets. */
  private layShape(): void {
    // v0.3.127 the outfit's belt rides her belly; the two tones' line rises with it (outfits/outfitWear.ts)
    if (this.worn) {
      this.worn.gear?.setBelly(this.look.belly);
      const line = this.worn.outfit.info.twoTone?.lineByBelly;
      if (this.worn.tone && line?.length) this.worn.tone.tonePlane.value.w = readTable(line, this.look.belly);
    }
    const w = bellyWeights(this.asset.bellies, this.look.belly);
    // v0.3.56: the live version's body has no targets: before its live body opens, her belly keys laid on the processor
    if (this.liveSkin && !this.liveSkin.live) this.liveSkin.layKeys(w, this.look.pregnant);
    for (const mesh of this.morphMeshes) {
      const inf = mesh.morphTargetInfluences!, dict = mesh.morphTargetDictionary!;
      inf.fill(0);
      for (const { key, weight } of w) {
        const b = dict[`belly_${key}`]; if (b !== undefined) inf[b] = weight;
        if (this.look.pregnant) { const p = dict[`pregnant_${key}`]; if (p !== undefined) inf[p] = weight; }
      }
    }
    // v0.3.48: her skin read again in her new shape (once, not per frame)
    if (this.clear) this.clear.measure(this.clear.body.morphTargetInfluences ?? []);
    this.layBreath();
  }
  /**
   * v0.3.103 her trunk measured for her breathing in her shape now (kept for everyone of this body, shape and BUILD: a
   * taller, wider or differently shaped body has its own width table and landmarks' room -- the build is last in the key,
   * so the arm table, keyed by the first two parts, stays one per body file)
   */
  private layBreath(): void {
    const L = this.look;
    this.breaths.forEach((sb, k) => {
      const live = !!this.liveSkin && sb.mesh === this.liveSkin.body;
      sb.lay(`${this.asset.id}${live ? '-live' : ''}|${k}|${Math.round(L.belly)}|${L.pregnant ? 'p' : 'n'}|${live && this.liveSkin!.live ? 'shape' : 'keys'}|b:${this.buildKey}`);
    });
  }

  /**
   * v0.3.103 (merge of look + live) HER BODY'S MATERIAL LAYERS, one chain per body mesh, each shader chunk once:
   *   palette's shared 'body'  (the palette swap)
   *     -> her own copy        (characterLook.ts ownCopy; the appearance kit's colours wrapped on it ONCE: addAppearance)
   *       -> a breathing copy per breathing mesh (skinBreath.ts `material`: HD/live and mid, each its own uniforms)
   *         -> the live skin's kick copy (liveSkin.ts kickMaterial, the live version only)
   *           -> (drawn) the dither fade's or first person's head-hiding copy, made from whatever the mesh wears
   * Each copy chains the one under it as it is when the copy is made, so these are made again whenever a layer under
   * them changes (a palette change, the appearance's first wrap: `refreshCopies`); the cache keys stack the same way
   * (`…|totl-appearance-v1|breath|livekick3`), one program per combination. `body` undefined: no breathing copies.
   */
  private layBodyCopies(body: THREE.Material | undefined, set?: Map<string, THREE.Material>): void {
    for (const own of this.breathOwn) own.dispose();
    this.breathOwn = [];
    if (!body) return;
    for (const sb of this.breaths) { const own = sb.material(body); this.breathOwn.push(own); sb.mesh.material = own; }
    // v0.3.104 the emblem's pieces breathe with the body they sit on (its own uniforms: the same move at the same place)
    for (const r of this.breathRiders) {
      const under = set?.get(r.name);
      if (!under) continue;
      const own = r.sb.material(under, r.frame);
      this.breathOwn.push(own); r.mesh.material = own;
    }
    // v0.3.56: the live body's baby kicks on her skin, over her breathing copy
    if (this.liveSkin) {
      const under = this.liveSkin.body.material as THREE.Material;
      this.kickOwn?.dispose(); this.kickOwn = this.liveSkin.kickMaterial(under); this.liveSkin.body.material = this.kickOwn;
    }
  }

  private fitWeapon(): void {
    if (this.weapon) { this.root.remove(this.weapon); this.weapon = null; }
    this.def = weaponDef(this.look.weapon);
    const accent = this.accentHex();
    this.weapon = weaponModel(this.def, accent);
    this.weapon.name = 'weapon';
    this.weapon.matrixAutoUpdate = false;
    this.magazine = this.weapon.getObjectByName('magazine') ?? null;
    if (this.magazine) {
      this.magazineHome.copy(this.magazine.position);
      // (v0.3.74: the clip's own middle, in its frame: its box is built away from its origin)
      const mm = this.magazine as THREE.Mesh;
      if (mm.geometry) { mm.geometry.computeBoundingBox(); mm.geometry.boundingBox!.getCenter(this.magazineMid); } else this.magazineMid.set(0, 0, 0);
    }
    this.root.add(this.weapon);
  }
  private accentHex(): string { return this.accentHexOf(this.look.palette); }
  private accentHexOf(p: HumanPalette | string): string {
    const list: Record<string, string> = { electricBlue: '#1a6dff', brightOrange: '#ff7a00', red: '#e0141c', neonGreen: '#39ff14', hunterGreen: '#3a6b42', purple: '#8b3dff', gold: '#e0a92a', whiteSilver: '#dde2ea', blackStealth: '#3b3e46' };
    return list[p] ?? p;
  }

  /**
   * v0.3.111 EVERY ANIMATED BONE WRITTEN, EACH FRAME (Joshua: "the head moves like a chicken forward and backwards"):
   * three's mixer writes a bone only when its value CHANGED since the frame before (PropertyMixer.apply). Each frame her
   * bones are first set back to their rest pose (`rests`, so the layers laid on last frame don't pile up), so on a frame
   * where a clip holds a bone still the mixer left it at REST: John's walk holds his neck still for stretches of its
   * stride, and his head snapped 1 cm (his neck 2.9 degrees) between the clip and rest every few frames. Now the mixer's
   * result is laid on every bone it drives, changed or not.
   */
  private mixerWrote(): void {
    const m = this.mixer as unknown as { _accuIndex: number; _nActiveBindings: number; _bindings: { valueSize: number; buffer: ArrayLike<number>; binding: { setValue(b: ArrayLike<number>, o: number): void } }[] };
    for (let i = 0; i < m._nActiveBindings; i++) {
      const pm = m._bindings[i];
      pm.binding.setValue(pm.buffer, m._accuIndex * pm.valueSize + pm.valueSize);
    }
  }

  /** Play a movement clip for her belly (faded in if it is not the one playing). */
  private play(pace: PaceName, fade: number, timeScale: number): void {
    const cb = nearestClipBelly(this.asset.clipBellies, this.look.belly);
    const name = cb === (this.asset.clipBellies[0] ?? 0) ? pace : `${pace}@${cb}`;
    const action = this.actions.get(name) ?? this.actions.get(pace);
    if (!action) return;
    action.timeScale = timeScale;
    this.shown.clip = name;
    if (action === this.playing) return;
    action.reset().play();
    // v0.3.98 from one moving clip to another, the new one picks up at the same point of her stride (the same foot down):
    //   started from its beginning, her feet jumped to another step mid-stride
    if (this.playing && pace !== 'idle' && !this.playing.getClip().name.startsWith('idle')) {
      const d0 = this.playing.getClip().duration, ph = ((this.playing.time / d0) % 1 + 1) % 1;
      action.time = ph * action.getClip().duration;
    }
    if (this.playing && fade > 0) action.crossFadeFrom(this.playing, fade, true);
    else if (this.playing) this.playing.stop();
    this.playing = action;
  }

  /** The muzzle's place in the world (for a muzzle flash or a shot's start), room units, height as y. */
  muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    if (!this.weapon) return worldPos(this.root, out);
    const m = this.def.points.muzzle;
    return out.set(m[0], m[1], m[2]).applyMatrix4(this.weapon.matrixWorld);
  }

  /**
   * v0.3.85 her gun's barrel as drawn: its muzzle and the way the barrel points (the weapon's own +Z, its muzzle's way),
   * in her parent's frame (the match layer: x and z are the field's x and y). False with no gun in her hands.
   */
  barrelIn(pos: THREE.Vector3, dir: THREE.Vector3): boolean {
    if (!this.weapon || !this.root.parent) return false;
    const m = this.def.points.muzzle, a = this.def.points.anchor;
    pos.set(m[0], m[1], m[2]).applyMatrix4(this.weapon.matrixWorld);
    dir.set(a[0], a[1], a[2]).applyMatrix4(this.weapon.matrixWorld);
    this.root.parent.worldToLocal(pos); this.root.parent.worldToLocal(dir);
    dir.subVectors(pos, dir);   // (from the back of the gun to its muzzle)
    return dir.lengthSq() > 1e-10;
  }

  /** Draw this frame (see the top of this file for the order). */
  update(f: HumanFrame): void {
    const dt = Math.max(1e-4, f.dt);
    this.frameDt = dt;
    // v0.3.76 (Joshua) AT A RELOAD TABLE WITH A LARGER BELLY: she turns side-on, up to 45 degrees, her right hip to the
    //   table (her belly points away from the stands), and handles the gun with her right hand only (holdWeapon lets
    //   her left go). It eases in with the gun going onto its stand and out as she lifts it (last frame's blend).
    this.tableSide = f.table ? TABLE_SIDE.turnDeg * Math.PI / 180 * this.tableBellyK() * this.tableBlend : 0;
    if (this.tableSide) f = { ...f, aim: f.aim - this.tableSide };   // (turning left brings her right side forward)
    // ---- 1) speed and the way it moves
    // v0.3.60 HER FEET DRIVE HER (Joshua: "like a real person is moved around by the legs"): she is DRAWN where her own
    //   steps take her, a few centimetres behind where the game has her at most: setting off she steps first, stopping
    //   she steps to a halt, turning she steps round; her speed (so her clip, played at the speed its feet go back
    //   under her) is how fast her drawn body moves. The game's own position (hits, collisions, speed) is unchanged.
    const u = UNITS_PER_METRE;
    if (!this.last || !this.drawn) { this.drawn = { x: f.x, y: f.y }; this.velocity.set(0, 0); this.moved.set(0, 0); }
    else {
      const sx = (f.x - this.last.x) / dt, sy = (f.y - this.last.y) / dt;   // the game's own velocity this frame
      let ex = f.x - this.drawn.x, ey = f.y - this.drawn.y;
      // v0.3.98 moving, she keeps as far behind the game as she needs to stop in (v²/2·brake): the game stops at once,
      //   she slows to a halt right where it stopped, not past it
      { const gs = Math.hypot(sx, sy); if (gs > 1e-6) { const back = (gs * gs) / (2 * FEET_DRIVE.brake * u); ex -= (sx / gs) * back; ey -= (sy / gs) * back; } }
      if (Math.hypot(f.x - this.drawn.x, f.y - this.drawn.y) > FEET_DRIVE.teleport * u) { this.drawn = { x: f.x, y: f.y }; ex = ey = 0; this.velocity.set(0, 0); this.moved.set(0, 0); }
      // the velocity her steps head for: the game's, plus catching up what she is behind (nothing to catch up standing
      // within a hair of it: no creeping)
      // (v0.3.105: within `absorb` of a stopped spot she is standing -- the last few centimetres are eased in where she
      //  stands, footCarry -- or a 3 cm gap kept her "walking" at 4 × 3 cm a second for ever, her feet never squared up)
      const still = Math.hypot(sx, sy) < STAND_BELOW * u && Math.hypot(ex, ey) < FEET_DRIVE.absorb * u;
      // (catching up never more than a little over her own speed: a quick step, not a burst into the next clip)
      let cx = FEET_DRIVE.catchUp * ex, cy = FEET_DRIVE.catchUp * ey;
      const gsp = Math.hypot(sx, sy), eLen = Math.hypot(ex, ey);
      // (v0.3.105 the game stopped short of her or ahead of her: she walks the rest briskly, braking into it -- the brake
      //  cap below -- rather than creeping it at catchBase)
      const cMostStop = gsp < STAND_BELOW * u ? Math.min(FEET_DRIVE.stopCatch * u, Math.sqrt(2 * FEET_DRIVE.brake * u * FEET_DRIVE.brakeShare * eLen)) : 0;
      const c = Math.hypot(cx, cy), cMost = Math.max(cMostStop, FEET_DRIVE.catchMost * gsp + FEET_DRIVE.catchBase * u);
      if (c > cMost) { cx *= cMost / c; cy *= cMost / c; }
      let tx = still ? 0 : sx + cx, ty = still ? 0 : sy + cy;
      // v0.3.98 SHE STOPS WITHOUT GOING PAST (Joshua 2026-12-12: "reversed sometimes stopping quickly"): toward where the
      //   game has her she goes no faster than she can still stop in (FEET_DRIVE.brake), so she never walks past it and
      //   back; and once she is level with it or past it (it stopped short), she just stops -- no steps backwards
      const e = Math.hypot(ex, ey), sp = Math.hypot(sx, sy);
      if (sp < STAND_BELOW * u) {
        const most = Math.sqrt(2 * FEET_DRIVE.brake * u * FEET_DRIVE.brakeShare * e), t = Math.hypot(tx, ty);
        if (t > most) { tx *= most / t; ty *= most / t; }
        if (this.velocity.x * ex + this.velocity.y * ey < 0) { tx = 0; ty = 0; }
      }
      // ... reached as fast as legs can change speed (not at once): slower speeding up than slowing down
      let ax = tx - this.velocity.x, ay = ty - this.velocity.y;
      const speeding = tx * tx + ty * ty > this.velocity.x * this.velocity.x + this.velocity.y * this.velocity.y;
      const a = Math.hypot(ax, ay), most = (speeding ? FEET_DRIVE.accel : FEET_DRIVE.brake) * u * dt;
      if (a > most) { ax *= most / a; ay *= most / a; }
      this.velocity.x += ax; this.velocity.y += ay;
      // (v0.3.98: this is the speed her STEPS are played at; her body is carried by her planted foot after the clip
      //  is laid on -- `footCarry` below -- so it can never go faster or slower than her feet)
    }
    this.last = { x: f.x, y: f.y };
    this.speed = this.velocity.length() / UNITS_PER_METRE;
    const move = this.speed > 0.25 ? Math.atan2(this.velocity.x, -this.velocity.y) : null;

    // ---- 2) HEAD-LED TURNING (v0.3.49, GDM's bodyTurn.ts): her head turns to the aim first, then her shoulders, torso
    //      and feet follow, each a moment behind; standing still, all of her comes round within 1.3 s.
    //      (Visual only: the gun still points exactly along the aim, so shots never leave a gun pointing elsewhere.)
    // v0.3.50 SMOOTH TURNING (turnSmoother.ts): the shown aim turns on a slow-fast-slow curve, a full 360° in 3 s
    //   (Developer menu), the short way; a new target bends the turn under way. First person stays immediate.
    // v0.3.62 THE AIM SHE SEES, FILTERED (Joshua: "the gun and head shudder"): the game's aim (Auto's especially) can
    //   jump between targets every few frames, up to ~45° from one frame to the next; her drawn aim follows it through a
    //   quick smooth filter (AIM_FILTER a second, ~0.1 s), so first person stays quick without jumping, and her head
    //   doesn't start a new turn at every jump. The game's own aim and shots are unchanged.
    this.aimIn = this.aimIn === null ? f.aim : wrapAngle(this.aimIn + wrapAngle(f.aim - this.aimIn) * (1 - Math.exp(-AIM_FILTER * dt)));
    // (v0.3.107 Joshua: "adjust the movements for both": GDM's turning everywhere, the arena too -- `turnAtOnce` unset is on)
    const turnAtOnce = f.turnAtOnce ?? true;
    if (this.view === 'first' || turnAtOnce) { this.aimShown = this.aimIn; this.smooth.reset(this.aimIn); }
    else this.aimShown = this.smooth.step(dt, this.aimIn);
    this.shown.aimLagDeg = Math.round(Math.abs(wrapAngle(f.aim - this.aimShown)) * 180 / Math.PI);
    const want = bodyYaw(this.aimShown, move);
    // (v0.3.114 GDM's own turning input when the game gives one: a home's seat held square, her head alone turning)
    this.turnGiven = !!f.turn;
    if (f.turn) this.bands.step(dt, { view: this.view, look: f.turn.look, move: move === null ? null : want.legs, hold: f.turn.hold ?? null, grip: !!f.turn.grip });
    else this.bands.step(dt, { view: this.view, look: this.aimShown, move: move === null ? null : want.legs, smooth: this.view === 'third' });
    // (the shooter's bladed stance: standing, her feet turned a little with her chest; moving, her legs go her way)
    this.standW += ((move === null ? 1 : 0) - this.standW) * (1 - Math.exp(-6 * dt));
    // (TOTL Homestead: unarmed, no shooter's blade -- she stands square to where she faces)
    const blade = f.unarmed ? 0 : BLADE;
    // v0.3.107 (TOTL Homestead, `turnAtOnce`): MOVING, her legs go the way she goes at body North's own quick turn
    //   (GDM TURN.moveTurn), not a band's lag behind it -- her feet carry her (footCarry), so lagging legs swung her wide
    //   of every corner; turning on the spot her feet still come last, as GDM's bands have them
    this.moveLegs += (((f.turnAtOnce ?? true) && move !== null ? 1 : 0) - this.moveLegs) * (1 - Math.exp(-8 * dt));
    const feetBand = this.moveLegs > 0.001 ? wrapAngle(this.bands.feet + wrapAngle(this.bands.base - this.bands.feet) * this.moveLegs) : this.bands.feet;
    this.legsShown = wrapAngle(feetBand + blade * BLADE_FEET * this.standW);
    const chestYaw = this.bands.shoulders + blade;
    const spineInc = clampA(wrapAngle(this.bands.belly - this.legsShown), 0.8);
    const chestInc = clampA(wrapAngle(chestYaw - (this.legsShown + spineInc)), 0.8);
    const headInc = clampA(wrapAngle(this.bands.head - (this.legsShown + spineInc + chestInc)), 1.3);
    this.shown.backwards = want.backwards;
    this.shown.twistDeg = Math.round(((spineInc + chestInc) * 180) / Math.PI);
    this.shown.bandsDeg = { head: deg(this.bands.head), shoulders: deg(this.bands.shoulders), belly: deg(this.bands.belly), feet: deg(this.bands.feet), base: deg(this.bands.base) };

    // ---- 3) the clip for this speed
    const pace = paceForSticky(this.speed, (this.shown.pace as PaceName) || null);   // (v0.3.60: no flipping between two clips)
    const ts = pace.timeScale * (want.backwards ? -1 : 1);
    if (pace.name !== this.shown.pace || nearestClipBelly(this.asset.clipBellies, this.look.belly) !== this.clipBellyNow()) this.play(pace.name, CLIP_FADE, ts);
    else if (this.playing) this.playing.timeScale = ts;
    // v0.3.52: played at the clip's MEASURED ground speed (how fast its planted foot goes back under her), so her feet
    // keep their place: the export's nominal speeds were up to a few cm a second off
    const measured = this.strides.get(this.shown.clip)?.speed ?? 0;
    if (measured > 0.2 && this.playing && pace.name !== 'idle') {
      const k = Math.min(TIME_SCALE_RANGE[1], Math.max(TIME_SCALE_RANGE[0], this.speed / measured));
      this.playing.timeScale = k * (want.backwards ? -1 : 1);
    }
    // v0.3.66 standing, her idle clip is held still (its own bobbing was "like a bobble head on a car"); PocketForge's
    //   body-part idle moves her instead (partIdle, below)
    if (pace.name === 'idle' && this.playing && IDLE_PARTS.holdClip) this.playing.timeScale = 0;
    this.shown.pace = pace.name; this.shown.timeScale = this.playing?.timeScale ?? ts;
    for (const [b, q, p] of this.rests) { b.quaternion.copy(q); b.position.copy(p); }
    this.mixer.update(dt);
    this.mixerWrote();
    // v0.3.107 HIS OWN WALK (Joshua: "he is walking like the female model"): the builder walks everyone the same way;
    //   on a man's body each moving clip is shaped as a man walks (MALE_GAIT)
    if (this.asset.id === 'john') this.maleGait(dt, pace.name !== 'idle');
    // v0.3.98 HER PLANTED FOOT CARRIES HER (Joshua, 2026-12-12: "if her feet are truly sticking to the floor, there should
    //   be no slipping... her feet drive her body not her animation"): the foot the clip has down moved back under her
    //   by so much this frame; her body goes forward by exactly that. No foot down (a run's flight): at her speed.
    this.footCarry(dt, f);

    // ---- place the root and pose from the clip
    this.root.position.set(this.drawn!.x, f.ground ?? 0, this.drawn!.y);   // (v0.3.60: where her steps have taken her; v0.3.92 on her floor)
    // v0.3.75 at a reload table, pregnant: she stands back a little more (up to 8 cm), so her belly clears the stands and her arms stay over it
    if (f.table && this.look.pregnant) {
      const back = 0.08 * Math.min(1, this.look.belly / 200) * UNITS_PER_METRE;
      this.root.position.x -= Math.sin(f.table.facing) * back; this.root.position.z += Math.cos(f.table.facing) * back;
    }
    this.root.rotation.set(0, Math.PI - this.legsShown, 0);   // (v0.3.62: all three set: only ever a turn about up)
    this.root.updateMatrixWorld(true);

    // ---- 4) the bands laid on her spine, neck and head (TOTL's facing turns clockwise seen from above: the world turn is
    //      the negative) — torso on her lower spine, shoulders on her upper spine and chest, head on her neck and skull
    this.twistBones([['spine', -spineInc], ['spine2', -chestInc * 0.4], ['chest', -chestInc * 0.6], ['neck', -headInc * 0.3], ['neck2', -headInc * 0.3], ['head', -headInc * 0.4]]);

    // ---- 4a) v0.3.66 IDLE MOTION, PART BY PART (PocketForge's partMotion.ts, Joshua's settings): standing, her head
    //      nods and turns, her torso sways and twists, her hips shift, each slowly at its own pace; arms and legs still
    //      (her hands stay on the gun, her feet planted). Eases out as she walks.
    // (v0.3.111 Joshua: "the head moves like a chicken forward and backwards": seated, her hips' and torso's sway swung
    //  her head 4-5 cm back and forth -- a seated body is still; and in first person it swung the camera at her eyes:
    //  the idle motion eases out for both)
    const seatedNow = !!f.seat && f.seat.w > 0.001;
    const idleWant = pace.name === 'idle' ? (1 - (f.seat?.w ?? 0)) * (this.view === 'first' ? 0 : 1) : 0;
    this.partW += (idleWant - this.partW) * (1 - Math.exp(-3 * dt));
    this.partT += dt;
    this.partIdle();

    // ---- 4b) v0.3.51 PLANTED FEET (footPlant.ts, GDM's footGround rules): standing, each foot stays where it was put
    //      down and she turns over them, stepping round a foot at a time; walking / running, the clip's feet
    if (!this.relaxed) this.readyFeet = null;
    // (v0.3.111 Joshua: "his hand and legs while sitting random jumping/jittering": seated, her feet were still being
    //  planted and stepped round as if standing -- each step jumped her knees and feet 2-3 cm, and her hands on her
    //  thighs with them; seated, the seat's pose alone places her legs)
    if (seatedNow) { /* the seat's pose (below) */ }
    else if (this.relaxed && pace.name === 'idle') this.readyStance(dt);   // v0.3.59 the pre-battle screen
    else this.plantFeet(dt, pace.name === 'idle');
    // ---- 4c) v0.3.52 MOVING: the foot that carries her is held to the spot it landed on (GDM's footGround, moving part)
    if (!seatedNow) this.lockStride(dt, pace.name !== 'idle');
    // ---- 4c') v0.3.92 SITTING (the tower's seat): her hips down onto the seat, thighs along it, shins down to her feet
    this.seatW = f.seat ? f.seat.w : 0;
    if (f.seat && f.seat.w > 0.001) this.sitPose(f.seat);
    // ---- 4c'') v0.3.100 BENT OVER WINDED, or SQUATTING for the bathroom (GDM fastHeroine.ts + lowerBody.ts `bendOver`,
    //      `aimAt` its squat): her hips down, her body bent forward from them, her knees bent over her feet
    else this.lowerPose(dt, f.winded ?? 0, !!f.squat);

    // ---- 4d) v0.3.58 her baby's kicks (the game's own when her live body isn't giving them), her breathing, her hand
    //      to a kick and her look down at it
    // (v0.3.103 everyone's breathing, from their own vitals: skinBreath.ts)
    for (const sb of this.breaths) sb.set(dt, f.vitals);
    if (this.kickSim) {
      this.kickSim.update(dt, this.kicksFromLive, this.look.pregnant, this.look.belly, `${this.shapeVersion}|${this.look.belly}|${this.look.pregnant}`);
      this.stepTouch(dt, f.reload, f.shot);
      this.lookAtTouch();
    }

    // ---- 5) the weapon placed
    // v0.3.75 AT A RELOAD TABLE (render/reloadTableModel.ts): the gun goes down onto the drain holder, across to the
    //   fill holder, and back up — she holds it by its own two grips all the while (holdWeapon follows it), so her hands
    //   never handle a clip and her wrists never twist
    this.tableGun(f.table ?? null);
    // v0.3.76 ... and she LEANS IN from her hips (as anyone does at a table, GDM's heroine too): upright, reaching down
    //   to the gun on its holder bent her arms back into her side and belly; leaning, her shoulders come forward and her
    //   arms reach out to it
    if (this.tableBlend > 0 && f.table) {
      const fl = new THREE.Vector3(Math.sin(f.table.facing), 0, -Math.cos(f.table.facing)), leftAxis = new THREE.Vector3().crossVectors(UP, fl).normalize();
      for (const [name, deg] of TABLE_LEAN) {
        const b = this.bones.get(name);
        if (!b) continue;
        // (forward = turning about her left, the way that brings her head forward)
        const q = new THREE.Quaternion().setFromAxisAngle(leftAxis, (deg * Math.PI / 180) * this.tableBlend);
        worldQuat(b, _q2); setWorldQuat(b, _q2.premultiply(q));
      }
    }
    this.sinceShot = f.shot ? 0 : this.sinceShot + dt;
    if (f.shot) this.recoil = 1;
    this.recoil *= Math.exp(-16 * dt);
    // v0.3.99 SEMI-AUTO (GDM main.ts 4. Aim, bodyTurn.ts) and WINDED: not aimed, her arms come down (whether she is aimed
    //   -- standing in third person, once her head is within TURN.raiseWithin -- is the sim's: sim/simBodyTurn.ts)
    const aimLow = f.aimed === false;
    const lowWanted = (pace.name === 'sprint' && this.sinceShot > LOW_CARRY_AFTER && f.reload === null) || (this.touch.side === 'R' && this.touch.w > 0) || this.relaxed || aimLow ? 1 : 0;   // (v0.3.58: her right hand on her belly: the gun low in her left)
    this.lowCarry += (lowWanted - this.lowCarry) * (1 - Math.exp(-8 * dt));
    const reloadW = f.reload === null ? 0 : Math.sin(Math.PI * Math.min(1, f.reload));
    this.reloadTilt += (reloadW - this.reloadTilt) * (1 - Math.exp(-12 * dt));
    // ---- 7a) near or far (only the near model gets body contact: the far one is a few pixels tall)
    // (v0.3.95: seated, always her detailed model: the far one's few points can't bend her hips 90 degrees -- the backs of
    //  her hips and thighs hung in a ragged flap. One or two seated at a time: Joshua, 2026-12-12, "fix it before pushing")
    const nearSet = f.pixelsPerMetre === null || this.seatW > 0.001 || this.squatW > 0.001 ? true : this.lod.choose(f.pixelsPerMetre);   // (v0.3.100: squatting too)
    // v0.3.96 THREE MODELS (Joshua, 2026-12-12: "only have a character within 10m switch to the higher quality, but fade
    // between so it doesn't look obvious"): within HD_WITHIN of the camera her high-detail model (GDM's near set), past it
    // the light one, far off the far one; each change faded over HD_FADE. Without a high-detail file, near and far.
    if (this.mid) {
      const m = f.cameraMetres;
      if (m === undefined || m === null) this.hdNear = true;
      else if (this.hdNear && m > HD_LEAVE) this.hdNear = false;
      else if (!this.hdNear && m <= HD_WITHIN) this.hdNear = true;
    }
    const lodWant: 0 | 1 | 2 = !nearSet ? 2 : this.mid && !this.hdNear ? 1 : 0;
    // (her body contact needs a model near enough to see it: the high-detail one or the middle one)
    const near = lodWant !== 2;

    // ---- 5-6b) the weapon, the arms on it, and the arms kept off her body
    // (v0.3.92 seated in the tower: the gun stowed, her hands on the joystick and the console)
    if (this.weapon) this.weapon.visible = this.seatW < 0.5 && !f.unarmed;   // (TOTL Homestead: none at home)
    if (f.seat && this.seatW >= 0.5) this.seatHands(f.seat);
    else if (!f.unarmed) {
      const contact = this.bodyContact && near && !!this.clear && this.clear.samples > 0;
      // the gun's standoff eases back in when it can (a 3D offset: out of her skin, the way her skin faces where it touched)
      const so = this.standoff, len = so.length();
      // (v0.3.67: it eases back only once nothing has pushed it for STANDOFF_WAIT: easing back every frame, it touched
      //  again a few frames later and jumped out again, a sawtooth: the gun and her hands jittered ~0.2 cm every frame)
      this.standoffWait = Math.max(0, this.standoffWait - dt);
      if (len > 0 && this.standoffWait <= 0) so.multiplyScalar(Math.max(0, len - STANDOFF_BACK * dt) / len);
      let inside = 0;
      // v0.3.60 THE GUN GOES WITH HER SHOULDERS (GDM bodyTurn.ts: "which way her shoulders, arms and hands point (and her
      //   guns)"): her head turns to the aim first, then her shoulders bring her arms and the gun round with them (it had
      //   followed the aim itself, ahead of her shoulders, so her arms reached across her while she turned). First
      //   person: the aim, at once.
      const gunYaw = this.view === 'first' ? this.aimShown : this.bands.shoulders;
      for (let i = 0; i < 6; i++) {
        this.placeWeapon(gunYaw, so);
        this.holdWeapon(f.reload);
        if (!contact) break;
        inside = this.clearArms(f.reload !== null);   // (v0.3.58: a hand on her belly is meant to be there: clearArms skips it)
        if (inside <= 0.002) break;
        // the hand itself is in her: hold the gun that much further out, along the way out of her skin there
        const n = this.pushOut, fw = _v1.set(Math.sin(this.aimShown), 0, -Math.cos(this.aimShown)), lf = _v2.crossVectors(UP, fw).normalize();
        so.x += n.dot(fw) * (inside + 0.004); so.y += n.y * (inside + 0.004); so.z += n.dot(lf) * (inside + 0.004);
        if (so.length() > STANDOFF_MOST) so.setLength(STANDOFF_MOST);
        this.standoffWait = STANDOFF_WAIT;
      }
      if (!contact) so.set(0, 0, 0);
      // v0.3.67 the gun SHOWN glides to that standoff (STANDOFF_GLIDE a second) instead of jumping to it; her hands follow
      {
        const sh = this.standoffShown, k = 1 - Math.exp(-STANDOFF_GLIDE * dt);
        if (sh.distanceTo(so) > 0.15) sh.copy(so); else sh.lerp(so, k);   // (a big jump, e.g. a new pose: straight there)
        if (contact && sh.distanceToSquared(so) > 1e-8) { this.placeWeapon(gunYaw, sh); this.holdWeapon(f.reload); this.reswing(); }
      }
      this.shown.standoffCm = Math.round(so.length() * 1000) / 10;
      this.shown.insideCm = Math.round(inside * 1000) / 10;
    }

    // ---- 7a') v0.3.97 HER HEAD HELD STEADY (GDM fastHeroine.ts `steadyHead`): first person, her neck bowed and her head
    //      pointed where the player looks -- her head leads -- with no roll; third person, no bank while she moves, level
    //      from a jog up, and eased, so a clip change or a step doesn't jolt it
    // (v0.3.114 third person too, given GDM's turning: her head tips to what she does -- GDM main.ts actionPitchWant)
    if (this.view === 'first' || (this.turnGiven && this.lookDownDeg !== 0)) this.tipHead(this.lookDownDeg);
    this.steadyHead(f.dt);
    // (TOTL Homestead: its own poses laid on last, so her middle and far models copy them too)
    f.after?.(this);
    // ---- 7b) which model is drawn (and the fade between two), and the others' poses
    this.showLevel(lodWant, f.dt);
    this.wearDetail(f);
    this.shown.near = this.level === 0;
    // v0.3.55: first person, her head and hair left out of the camera's picture only (GDM's way): nothing is moved or
    //   shrunk, so her neck stays whole and any shadow keeps her whole head
    this.showHead(!this.hideHead);
    const drawn = (l: 0 | 1 | 2) => this.level === l || (this.fade !== null && (this.fade.from === l || this.fade.to === l));
    if (drawn(2)) for (const [a, b] of this.farPairs) { b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); }
    if (drawn(1)) for (const [a, b] of this.midPairs) { b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); }
  }

  /** v0.3.107 each moving clip's own average pose of a bone (its tracks' keys, averaged), for MALE_GAIT */
  private gaitMeans = new Map<THREE.AnimationClip, { q: Map<string, THREE.Quaternion>; rootX: number }>();
  private gaitW = 0;
  private gaitMeanOf(clip: THREE.AnimationClip): { q: Map<string, THREE.Quaternion>; rootX: number } {
    let m = this.gaitMeans.get(clip);
    if (m) return m;
    m = { q: new Map(), rootX: 0 };
    for (const t of clip.tracks) {
      const [bone, prop] = t.name.split('.');
      if (prop === 'quaternion' && bone in MALE_GAIT.bones) {
        const v = t.values, sum = new THREE.Quaternion(0, 0, 0, 0), q = new THREE.Quaternion(), first = new THREE.Quaternion(v[0], v[1], v[2], v[3]);
        for (let i = 0; i < v.length; i += 4) {
          q.set(v[i], v[i + 1], v[i + 2], v[i + 3]);
          if (q.dot(first) < 0) q.set(-q.x, -q.y, -q.z, -q.w);   // (one hemisphere: q and -q are one turn)
          sum.x += q.x; sum.y += q.y; sum.z += q.z; sum.w += q.w;
        }
        m.q.set(bone, sum.normalize());
      } else if (prop === 'position' && bone === 'root') {
        let x = 0; for (let i = 0; i < t.values.length; i += 3) x += t.values[i];
        m.rootX = x / (t.values.length / 3);
      }
    }
    this.gaitMeans.set(clip, m);
    return m;
  }
  /**
   * v0.3.107 A MAN'S WALK on the builder's one walk (it walks everyone alike, scaled to their body): each bone's swing
   * about the clip's own average pose scaled (MALE_GAIT: less hip sway and twist, less side-to-side shift, more
   * shoulder counter-turn and arm swing), eased in and out as he sets off and stops. Before his feet are planted.
   */
  private maleGait(dt: number, moving: boolean): void {
    this.gaitW += ((moving ? 1 : 0) - this.gaitW) * (1 - Math.exp(-6 * dt));
    const clip = this.playing?.getClip();
    if (this.gaitW < 0.001 || !clip || clip.name.startsWith('idle')) return;
    const mean = this.gaitMeanOf(clip), w = this.gaitW, d = _gq1, t = _gq2;
    for (const [name, k] of Object.entries(MALE_GAIT.bones)) {
      const b = this.bones.get(name), m = mean.q.get(name);
      if (!b || !m) continue;
      // q = mean * dev  ->  mean * dev^k (dev^k: the same turn, k times as far), eased by w
      d.copy(m).invert().multiply(b.quaternion);
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      const ang = 2 * Math.acos(Math.min(1, d.w));
      if (ang < 1e-5) continue;
      const kk = 1 + (k - 1) * w, s = Math.sin(ang / 2);
      t.set(d.x / s, d.y / s, d.z / s, 0);
      const a2 = (ang * kk) / 2, s2 = Math.sin(a2);
      d.set(t.x * s2, t.y * s2, t.z * s2, Math.cos(a2));
      b.quaternion.copy(m).multiply(d);
    }
    const root = this.bones.get('root');
    if (root) root.position.x = mean.rootX + (root.position.x - mean.rootX) * (1 + (MALE_GAIT.sway - 1) * w);
  }

  private meshesOf(l: 0 | 1 | 2): THREE.Mesh[] { return l === 0 ? this.nearMeshes : l === 1 ? (this.mid ? this.midMeshes : this.nearMeshes) : (this.far ? this.farMeshes : this.nearMeshes); }
  /** v0.3.96 draw model `want`, faded in over HD_FADE from the one drawn now (a dither: each pixel is one model's or the
   *  other's, so she is never see-through and needs no sorting) */
  // ---- v0.3.123 DETAIL (Task 02.05-B, GDM's: detail/bodyDetail.ts) -------------------------------------------------
  /** the detail she is asked for when a frame gives none (percent) */
  detailWant = 100;
  /** the level key she wears now (bodyDetail.ts keyOf: the percent, + PLAIN_KEY for the plain set) */
  private detailKey = 100;
  /** the camera near her: the sharp set (within SHARP_WITHIN, far again past SHARP_LEAVE) */
  private detailNear = true;
  /** her body mesh, its own full triangle list, and the list she wears now (null: the full one) */
  private detailBody: THREE.Mesh | null = null;
  private detailFull: THREE.BufferAttribute | null = null;
  private detailIndex: THREE.BufferAttribute | null = null;
  /** v0.3.123 what she wears: its key, percent, set and triangles (the readout and the tests) */
  get detailShown(): { key: number; detail: number; sharp: boolean; triangles: number | null } {
    const d = this.asset.detail, key = this.detailKey;
    return { key, detail: detailOfKey(key), sharp: key < PLAIN_KEY, triangles: d ? d.triangles(key) : null };
  }
  /**
   * The level she is asked for, worn once it is made (her body's index swapped while she is drawn: the same points,
   * the same shapes, the same everything else -- only fewer triangles). Every copy of a body shares one geometry, so
   * hers goes on just before her body is drawn and comes off just after.
   */
  private wearDetail(f: HumanFrame): void {
    const d = this.asset.detail;
    if (!d) return;
    if (!this.detailBody) {
      const body = this.liveSkin?.body ?? this.nearMeshes.find(m => (m as THREE.SkinnedMesh).isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') ?? null;
      if (!body || !body.geometry.index) return;
      this.detailBody = body;
      this.detailFull = body.geometry.index;
      body.onBeforeRender = () => { if (this.detailIndex) body.geometry.index = this.detailIndex; };
      body.onAfterRender = () => { body.geometry.index = this.detailFull; };
    }
    const m = f.cameraMetres;
    if (m !== undefined && m !== null) this.detailNear = this.detailNear ? m < SHARP_LEAVE : m < SHARP_WITHIN;
    const key = keyOf(f.detail ?? this.detailWant, this.detailNear);
    if (key === this.detailKey) return;
    const index = d.request(key);
    if (!index) return;   // (being made: she keeps what she wears until it is)
    d.wear(key, this.detailKey);
    this.detailKey = key;
    this.detailIndex = detailOfKey(key) >= 100 ? null : index;
  }

  private showLevel(want: 0 | 1 | 2, dt: number): void {
    // (first person: no fade -- her head's own hiding copies of her materials are made from the plain ones)
    if (this.hideHead) { this.endFade(); dt = 0; }
    // (no far model: far is the near one; no middle one: the near one)
    if (want === 2 && !this.far) want = this.mid ? 1 : 0;
    if (want === 1 && !this.mid) want = 0;
    if (this.fade) {
      if (want !== this.fade.to) { this.endFade(); }
      else {
        this.fade.t = Math.min(1, this.fade.t + dt / HD_FADE);
        this.fadeUniform[this.fade.to].set(this.fade.t, 1); this.fadeUniform[this.fade.from].set(this.fade.t, 0);
        if (this.fade.t >= 1) this.endFade();
        return;
      }
    }
    if (want === this.level) return;
    const from = this.level;
    this.level = want;
    for (const m of this.meshesOf(want)) m.visible = true;
    if (dt <= 0 || dt > 0.25) { for (const m of this.meshesOf(from)) m.visible = false; return; }   // (a jump: straight there)
    this.fade = { from, to: want, t: 0 };
    this.fadeUniform[want].set(0, 1); this.fadeUniform[from].set(0, 0);
    for (const [l, list] of [[from, this.meshesOf(from)], [want, this.meshesOf(want)]] as const)
      for (const m of list) {
        if (Array.isArray(m.material)) continue;
        const shared = m.material, k = `${shared.uuid}|${l}`;
        let own = this.fadeOwn.get(k);
        if (!own) { own = lodFadeMaterial(shared, this.fadeUniform[l]); this.fadeOwn.set(k, own); }
        m.userData.lodShared = shared; m.material = own;
      }
  }
  private endFade(): void {
    const f = this.fade;
    if (!f) return;
    this.fade = null;
    for (const l of [f.from, f.to] as const)
      for (const m of this.meshesOf(l)) {
        const shared = m.userData.lodShared as THREE.Material | undefined;
        if (shared && m.material === this.fadeOwn.get(`${shared.uuid}|${l}`)) m.material = shared;
        m.userData.lodShared = undefined;
        if (l !== this.level && this.meshesOf(l) !== this.meshesOf(this.level)) m.visible = false;
      }
  }

  private clipBellyNow(): number {
    const name = this.shown.clip, at = name.indexOf('@');
    return at < 0 ? this.asset.clipBellies[0] ?? 0 : Number(name.slice(at + 1));
  }

  /**
   * Turn bones about the world's up, each by its own angle (radians) — added up the chain, as each bone carries the ones
   * above it. v0.3.49: the five bands (spine, spine2 + chest, neck + neck2 + head).
   */
  /**
   * v0.3.97 HER HEAD HELD STEADY (GDM fastHeroine.ts `steadyHead`, HEAD_NO_ROLL_FROM, HEAD_LEVEL_FROM). Her skull's way and
   * up set outright, no roll of its own:
   *   first person  it looks exactly where the player looks (her aim, `lookDownDeg`): the camera is on it;
   *   third person  it looks where the clip has it look, its up turned upright as she moves (no bank: from
   *                 HEAD_NO_ROLL[0] to [1] m/s) and its tip taken level from a jog up (HEAD_LEVEL), then eased from
   *                 what it was against her chest (HEAD_EASE a second), so a clip change or a step doesn't jolt it.
   */
  private steadyHead(dt: number): void {
    const h = this.bones.get('head'), chest = this.bones.get('chest') ?? h?.parent as THREE.Bone | undefined;
    if (!h || !h.parent || !chest) return;
    const Q = worldQuat(h, new THREE.Quaternion());
    const nowF = _v5.copy(this.headF).applyQuaternion(Q), nowU = _v6.copy(this.headU).applyQuaternion(Q);
    const first = this.view === 'first';
    const wantF = new THREE.Vector3(), wantU = new THREE.Vector3();
    const s01 = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    if (first) {
      // (v0.3.114 given GDM's turning, her head band: within her reach of her body, as GDM's camera is her head)
      const yaw = (this.turnGiven ? this.bands.head : this.aimShown) ?? this.legsShown ?? 0, p = THREE.MathUtils.clamp(this.lookDownDeg, -HEAD_UP_MOST, HEAD_DOWN_MOST) * Math.PI / 180;
      wantF.set(Math.sin(yaw) * Math.cos(p), -Math.sin(p), -Math.cos(yaw) * Math.cos(p));
    } else {
      wantF.copy(nowF);
      const level = s01(HEAD_LEVEL[0], HEAD_LEVEL[1], this.speed);
      if (level > 0) { const flat = _v3.set(wantF.x, 0, wantF.z); if (flat.lengthSq() > 1e-6) wantF.lerp(flat.normalize(), level).normalize(); }
    }
    // (no roll: its up in the upright plane through its way -- first person always, third person as she moves)
    const noRoll = first ? 1 : s01(HEAD_NO_ROLL[0], HEAD_NO_ROLL[1], this.speed) * (1 - this.seatW);
    wantU.copy(nowU).addScaledVector(wantF, -nowU.dot(wantF)).normalize();
    if (noRoll > 0) {
      const lv = _v4.set(0, 1, 0).addScaledVector(wantF, -wantF.y);
      if (lv.lengthSq() > 1e-4) { wantU.lerp(lv.normalize(), noRoll).addScaledVector(wantF, -wantU.dot(wantF)).normalize(); }
    }
    // (the turn taking her head's own way and up onto the wanted ones)
    const nowS = new THREE.Vector3().crossVectors(nowF, nowU).normalize(), nowU2 = new THREE.Vector3().crossVectors(nowS, nowF);
    const wantS = new THREE.Vector3().crossVectors(wantF, wantU).normalize();
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(wantF, wantU, wantS).multiply(new THREE.Matrix4().makeBasis(nowF, nowU2, nowS).transpose()));
    const target = Q.clone().premultiply(turn);
    // third person: eased against her chest (her body's own turn is never held back)
    const C = worldQuat(chest, new THREE.Quaternion());
    const rel = C.clone().invert().multiply(target);
    if (!first && this.headRel && dt > 0 && dt < 0.25) this.headRel.slerp(rel, 1 - Math.exp(-HEAD_EASE * dt));
    else this.headRel = rel;
    const W = C.multiply(this.headRel);
    h.quaternion.copy(worldQuat(h.parent, new THREE.Quaternion()).invert().multiply(W));
    h.updateMatrixWorld(true);
  }

  /** v0.3.97 her neck tipped `downDeg` (+ down) about her own left-right line, within her neck's reach (her head: `steadyHead`) */
  private tipHead(downDeg: number): void {
    const a = THREE.MathUtils.clamp(downDeg, -HEAD_UP_MOST, HEAD_DOWN_MOST) * Math.PI / 180;
    if (Math.abs(a) < 1e-4) return;
    // (the way she looks, level: her aim as drawn -- given GDM's turning, her head band; the axis is her right, so a +
    //  turn tips her face down)
    const yaw = (this.turnGiven ? this.bands.head : this.aimShown) ?? this.legsShown ?? 0;
    const look = _v5.set(Math.sin(yaw), 0, -Math.cos(yaw));
    const axis = _v6.crossVectors(UP, look).normalize();
    const parents: [THREE.Bone, THREE.Quaternion, number][] = [];
    for (const [name, share] of HEAD_TIP_SHARES) {
      const b = this.bones.get(name); if (!b) continue;
      parents.push([b, worldQuat(b.parent!, new THREE.Quaternion()), a * share]);
    }
    for (const [b, pq, angle] of parents) {
      _q1.setFromAxisAngle(axis, angle);
      _q2.copy(pq).invert().multiply(_q1).multiply(pq);
      b.quaternion.premultiply(_q2);
    }
    parents[0]?.[0].updateMatrixWorld(true);
  }

  private twistBones(list: readonly [string, number][]): void {
    // (each bone's parent's world turn BEFORE any change: the turns all go about the same world axis, so they add)
    const parents: [THREE.Bone, THREE.Quaternion, number][] = [];
    for (const [name, angle] of list) {
      const b = this.bones.get(name); if (!b || Math.abs(angle) < 1e-5) continue;
      parents.push([b, worldQuat(b.parent!, new THREE.Quaternion()), angle]);
    }
    for (const [b, pq, angle] of parents) {
      // local' = P^-1 * r * P * local   (r about the world's up, P the parent's world turn)
      _q1.setFromAxisAngle(UP, angle);
      _q2.copy(pq).invert().multiply(_q1).multiply(pq);
      b.quaternion.premultiply(_q2);
    }
    const first = parents[0]?.[0];
    if (first) first.updateMatrixWorld(true);
    else this.root.updateMatrixWorld(true);
  }

  /** Where the weapon goes: its anchor on the body by its hold, aimed along the aim, with recoil, low carry and reload tilt. */
  private placeWeapon(aim: number, standoff: THREE.Vector3 | null = null): void {
    if (!this.weapon) return;
    const S = this.bones.get('upperArm_R');
    if (!S) return;
    const unit = UNITS_PER_METRE;
    const fwd = _v1.set(Math.sin(aim), 0, -Math.cos(aim));
    const left = _v2.crossVectors(UP, fwd).normalize();
    const shoulder = worldPos(S, new THREE.Vector3());
    const belly = this.look.belly / 200;
    const anchor = shoulder.clone();
    const h = this.def.hold;
    // the hold's anchor, metres from the right shoulder joint (forward, up, toward her middle)
    // shoulder: the butt in the pocket ABOVE her breast, on her skin (the joint is 5-6 cm inside her); with a big belly a
    //   little higher still, so the magazine and foregrip clear its top
    // hip: the Mini Gun at her right hip; with a big belly it goes out to her side, beside it
    // overShoulder: the tube on top of her shoulder, out from her head
    const [af, au, al] = h === 'shoulder' ? [0.1, 0.03 + 0.05 * belly, 0.02] : h === 'hip' ? [0.16 + 0.06 * belly, -0.4 + 0.08 * belly, -0.05 - 0.2 * belly] : [0.0, 0.06, -0.06];
    anchor.addScaledVector(fwd, af * unit).addScaledVector(UP, au * unit).addScaledVector(left, al * unit);
    anchor.addScaledVector(fwd, -this.def.kick * this.recoil * unit);
    if (standoff) anchor.addScaledVector(fwd, standoff.x * unit).addScaledVector(UP, standoff.y * unit).addScaledVector(left, standoff.z * unit);   // v0.3.48: held further out to keep her hands clear of her
    // the weapon's turn: its +Z along the aim, +Y up, +X her left; then pitch (low carry, recoil, reload) and roll (reload)
    const basis = _m1.makeBasis(left, UP, fwd);
    const q = new THREE.Quaternion().setFromRotationMatrix(basis);
    // (about +X, her left: a positive turn tips the muzzle DOWN) low carry down; recoil and the reload's tilt up
    const pitch = 0.6 * this.lowCarry - 0.07 * this.recoil - 0.12 * this.reloadTilt;
    const yawIn = 0.35 * this.lowCarry;
    const roll = 0.4 * this.reloadTilt;
    const local = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yawIn, roll, 'YXZ'));
    q.multiply(local);
    // its anchor point lands on the anchor
    const a = this.def.points.anchor;
    const offset = new THREE.Vector3(a[0], a[1], a[2]).multiplyScalar(unit).applyQuaternion(q);
    const pos = anchor.sub(offset);
    // v0.3.75: at a reload table, on (or on its way to) a holder
    if (this.tableBlend > 0) { pos.lerp(this.tablePos, this.tableBlend); q.slerp(this.tableQ, this.tableBlend); }
    // as the root's child: its local matrix is root^-1 * world
    _m2.compose(pos, q, _s.set(unit, unit, unit));
    this.weapon.matrix.copy(_m1.copy(this.root.matrixWorld).invert().multiply(_m2));
    this.weapon.updateMatrixWorld(true);
  }

  /** v0.3.76 how far she is turned side-on at a reload table this frame (radians) */
  private tableSide = 0;
  /** v0.3.76 how big a belly counts for turning side-on at a table (0: none or small … 1: big) */
  private tableBellyK(): number {
    if (!this.look.pregnant) return 0;
    return Math.max(0, Math.min(1, (this.look.belly - TABLE_SIDE.fromBelly) / (TABLE_SIDE.fullBelly - TABLE_SIDE.fromBelly)));
  }
  /** v0.3.75 how much the gun is on the table (0..1), and where (room units) */
  private tableBlend = 0;
  private readonly tablePos = new THREE.Vector3();
  private readonly tableQ = new THREE.Quaternion();
  private tableGun(tb: { x: number; y: number; facing: number; t: number } | null): void {
    if (!tb) { this.tableBlend = 0; return; }
    const { step, k } = routineStep(tb.t), U = UNITS_PER_METRE, arc = TABLE_LOOK.arc * U;
    const drain = gunOnHolder(tb.x, tb.y, tb.facing, 'drain'), fill = gunOnHolder(tb.x, tb.y, tb.facing, 'fill');
    let b = 1;
    const p = this.tablePos;
    if (step === 'place') { b = ease(k); p.copy(drain.pos).addScaledVector(UP, arc * (1 - ease(k))); }   // down onto the drain holder
    else if (step === 'drain') p.copy(drain.pos);
    else if (step === 'shift') p.copy(drain.pos).lerp(fill.pos, ease(k)).addScaledVector(UP, arc * Math.sin(Math.PI * k));   // lifted across
    else if (step === 'fill') p.copy(fill.pos);
    else if (step === 'lift') { b = 1 - ease(k); p.copy(fill.pos).addScaledVector(UP, arc * ease(k)); }   // up, full
    else b = 0;
    this.tableBlend = b;
    this.tableQ.copy(drain.q);
  }

  /** A weapon point in the world (room units). */
  private weaponPoint(p: readonly number[], out: THREE.Vector3): THREE.Vector3 {
    return out.set(p[0], p[1], p[2]).applyMatrix4(this.weapon!.matrixWorld);
  }
  /** A weapon direction in the world (unit). */
  private weaponDir(p: readonly number[], out: THREE.Vector3): THREE.Vector3 {
    worldQuat(this.weapon!, _q1);
    return out.set(p[0], p[1], p[2]).normalize().applyQuaternion(_q1);
  }

  /** Both arms to the weapon (the support hand through the reload's stops), hands turned, fingers curled. */
  private holdWeapon(reload: number | null): void {
    if (!this.weapon) return;
    const unit = UNITS_PER_METRE;
    const fwd = this.weaponDir([0, 0, 1], new THREE.Vector3());
    const left = this.weaponDir([1, 0, 0], new THREE.Vector3());
    const belly = this.look.belly / 200;

    // RIGHT: on the grip
    const rGrip = this.weaponPoint(this.def.points.grip, new THREE.Vector3());
    const rPole = new THREE.Vector3().addScaledVector(left, -0.7).addScaledVector(UP, -1).addScaledVector(fwd, -0.25);
    // v0.3.76 at a reload table the gun sits low on its holder: her elbows go OUT to her sides (as anyone holds
    //   something on a counter), not down — down, her right elbow pressed ~11 cm into her side and belly
    if (this.tableBlend > 0) rPole.lerp(new THREE.Vector3().addScaledVector(left, -1).addScaledVector(UP, -0.3).addScaledVector(fwd, -0.15), this.tableBlend);
    const touching = reload === null && this.touch.w > 0 && this.touch.vertex >= 0;
    const onBelly = touching ? ease(this.touch.w) : 0;
    if (touching && this.touch.side === 'R') {
      this.layTouch('R', rGrip, this.handTurn(this.def.right, 'R'), rPole, onBelly);
      this.curl('R', onBelly > 0.5 ? BELLY_HOLD : this.def.right);
    } else {
      this.reachHand('R', rGrip, this.handTurn(this.def.right, 'R'), rPole);
      this.curl('R', this.def.right);
    }

    // LEFT: on the support, or through the reload
    let lPoint = this.weaponPoint(this.def.points.support, new THREE.Vector3());
    let lTurn = this.handTurn(this.def.left, 'L');
    this.shown.reloadStage = '';
    let carrying = false;
    let magStage: { stage: string; t: number } | null = null;
    if (reload !== null) {
      const { stage, t } = reloadStage(reload);
      this.shown.reloadStage = stage;
      magStage = { stage, t };
      const mag = this.weaponPoint(this.def.points.mag, new THREE.Vector3()).addScaledVector(UP, -0.03 * unit);
      const hips = worldPos(this.bones.get('hips')!, new THREE.Vector3());
      const belt = hips.addScaledVector(left, (0.17 + 0.05 * belly) * unit).addScaledVector(fwd, (0.05 + 0.06 * belly) * unit).addScaledVector(UP, 0.02 * unit);
      const magTurn = this.handTurn(MAG_HOLD, 'L');
      // v0.3.74 (Joshua: "her wrist is twisted… holding the clip at the wrist bone"): carrying the clip to her belt and
      //   back her hand turns into a CARRY of her own — palm toward her body, fingers down and a little forward (a clip
      //   taken from a hip pouch) — instead of keeping the gun's palm-up "under the magazine" hold all the way down to
      //   her hip, which rolled her wrist round
      const sy = this.bands.shoulders, bf = new THREE.Vector3(Math.sin(sy), 0, -Math.cos(sy)), bl = new THREE.Vector3().crossVectors(UP, bf).normalize();
      const beltTurn = this.handTurnWorld(bf.clone().multiplyScalar(0.45).addScaledVector(UP, -0.9).normalize(), bl.clone().negate(), 'L');
      const support = lPoint.clone();
      const e = ease(t);
      if (stage === 'toMag') { lPoint = support.lerp(mag, e); lTurn = lTurn.slerp(magTurn, e); }
      else if (stage === 'toBelt') { lPoint = mag.clone().lerp(belt, e); lTurn = magTurn.clone().slerp(beltTurn, e); carrying = true; }
      else if (stage === 'atBelt') { lPoint = belt; lTurn = beltTurn; carrying = true; }
      else if (stage === 'toWell') { lPoint = belt.clone().lerp(mag, e); lTurn = beltTurn.clone().slerp(magTurn, e); carrying = true; }
      else if (stage === 'seat') { lPoint = mag.addScaledVector(UP, 0.02 * unit * Math.sin(Math.PI * t)); lTurn = magTurn; }
      else { lPoint = mag.lerp(support, e); lTurn = magTurn.slerp(this.handTurn(this.def.left, 'L'), e); }
    }
    // (the support elbow down and out, out further round a big belly; under a launcher forward too, so her upper arm passes
    //  under her breast rather than across it)
    const over = this.def.hold === 'overShoulder';
    const lPole = new THREE.Vector3().addScaledVector(left, (over ? 0.25 : 0.6) + 0.5 * belly).addScaledVector(UP, -1).addScaledVector(fwd, over ? 0.5 : -0.15);
    if (this.tableBlend > 0) lPole.lerp(new THREE.Vector3().addScaledVector(left, 1).addScaledVector(UP, -0.3).addScaledVector(fwd, -0.15), this.tableBlend);   // (v0.3.76: out, as the right)
    if (touching && this.touch.side === 'L') {
      this.layTouch('L', lPoint, lTurn, lPole, onBelly);
      this.curl('L', onBelly > 0.5 ? BELLY_HOLD : this.def.left);
    } else {
      // (v0.3.76: side-on at a reload table with a big belly, her left hand lets go: the stand holds the gun)
      const free = this.tableBlend > TABLE_SIDE.letGoAbove && this.tableBellyK() >= TABLE_SIDE.oneHandFrom;
      if (!free) { this.reachHand('L', lPoint, lTurn, lPole); this.curl('L', reload !== null ? MAG_HOLD : this.def.left); }
    }

    // the magazine: in her hand while she carries it, else in its well
    if (this.magazine) {
      // v0.3.74 THE CLIP IN HER PALM: its MIDDLE on her palm's grip point (it was its top corner — the gun's own
      //   origin, 9.5 cm above the clip — so the clip hung off the heel of her hand), turned to run across her palm
      //   (its long side from her index finger to her little finger, its thin side against her palm), her fingers
      //   curled round it; it turns with her hand. Out of the gun it slides down out of its slot first and then turns
      //   into her palm; back at the gun it turns upright under the slot and slides up into it as she seats it.
      const home = { p: this.magazineHome.clone(), q: new THREE.Quaternion() };
      const below = { p: this.magazineHome.clone().add(new THREE.Vector3(0, -MAG_OUT, 0)), q: new THREE.Quaternion() };
      const held = () => {
        const hand = this.bones.get('hand_L')!, rest = this.asset.hands.L;
        const hq = worldQuat(hand, new THREE.Quaternion());
        const n = rest.n.clone().applyQuaternion(hq), d = rest.d.clone().applyQuaternion(hq);
        const across = new THREE.Vector3().crossVectors(n, d).normalize();   // (her palm's width)
        const z = new THREE.Vector3().crossVectors(n, across).normalize();
        const qWorld = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(n, across, z));   // clip x = thin, y = long
        const q = worldQuat(this.weapon!, new THREE.Quaternion()).invert().multiply(qWorld);
        const palm = rest.contact.clone().applyMatrix4(hand.matrixWorld).applyMatrix4(_m1.copy(this.weapon!.matrixWorld).invert());
        return { p: palm.sub(this.magazineMid.clone().applyQuaternion(q)), q };
      };
      const mix = (a: { p: THREE.Vector3; q: THREE.Quaternion }, b: { p: THREE.Vector3; q: THREE.Quaternion }, w: number) =>
        ({ p: a.p.clone().lerp(b.p, w), q: a.q.clone().slerp(b.q, w) });
      let pose = home;
      if (magStage && carrying) {
        const { stage, t } = magStage;
        if (stage === 'toBelt') pose = mix(below, held(), ease(Math.min(1, t / 0.4)));          // out of the slot, into her palm
        else if (stage === 'toWell') pose = mix(held(), below, ease(Math.max(0, (t - 0.55) / 0.45)));   // upright under the slot
        else pose = held();
      } else if (magStage?.stage === 'seat') pose = mix(below, home, ease(magStage.t));          // slides up into the gun
      this.magazine.position.copy(pose.p); this.magazine.quaternion.copy(pose.q);
      this.magazine.updateMatrixWorld(true);
    }
  }

  /**
   * v0.3.58 A HAND TO HER BABY'S KICK (stepTouch), from where it was (`point`, `turn`, `pole`: on the gun) by `w` (0..1):
   * her palm on her skin, her elbow out at her side and a little back, her fingers carrying on from her forearm's line
   * (turned in a little toward her middle: her wrist nearly straight, PocketForge's), solved twice; then SKIN TO SKIN
   * (Joshua: hands mustn't cut into her): her palm and fingertips read against her skin as it is posed, and her hand
   * lifted off (or let down onto) her belly until her palm is TOUCH_GAP off it and no fingertip nearer; and her forearm
   * read against her belly (stepTouch moves the spot round her side while it would go through).
   */
  private layTouch(side: 'L' | 'R', point: THREE.Vector3, turn: THREE.Quaternion, pole: THREE.Vector3, w: number): void {
    const unit = UNITS_PER_METRE, sgn = side === 'L' ? 1 : -1;
    const out = this.touchOut, bodyLeft = new THREE.Vector3().crossVectors(UP, new THREE.Vector3(Math.sin(this.facing), 0, -Math.cos(this.facing))).normalize();
    const outward = bodyLeft.clone().multiplyScalar(sgn);   // (her hand's own side)
    const bodyFwd = new THREE.Vector3().crossVectors(bodyLeft, UP).normalize();
    const rest: HandRest = this.asset.hands[side];
    const lay = (v: THREE.Vector3) => v.addScaledVector(out, -v.dot(out)).normalize();
    // (the hand's contact point is the middle of a grip, PALM_SKIN in from her palm's skin: library.ts)
    const palm = this.touchSpot.clone().addScaledVector(out, (TOUCH_GAP - PALM_SKIN) * unit);
    const press = out.clone().negate();
    const inward = outward.clone().negate();
    // POCKETFORGE'S WAY (kickTouch.ts pose): her elbow anywhere round the line from her shoulder to her wrist, put where
    // her forearm lies most nearly ALONG her skin there (not into her, nor standing off her), never inside her, as near as
    // that lets it to out, down and back; on her side her forearm coming forward round her belly. Her fingers then carry
    // straight on from her forearm along her skin, turned a little in toward her middle (her wrist straight), and her
    // palm flat on her skin with its thumb's edge lifted a little (18 degrees). Worked out twice (her wrist is a hand's
    // length short of her palm).
    const S = worldPos(this.bones.get(`upperArm_${side}`)!, new THREE.Vector3());
    const E0 = worldPos(this.bones.get(`lowerArm_${side}`)!, new THREE.Vector3()), W0 = worldPos(this.bones.get(`hand_${side}`)!, new THREE.Vector3());
    const la = E0.distanceTo(S), lb = W0.distanceTo(E0), handLen = rest.contact.length() * unit;
    const usual = outward.clone().addScaledVector(UP, -0.6).addScaledVector(bodyFwd, -0.5).normalize();
    const sideOn = THREE.MathUtils.smoothstep(Math.abs(out.dot(bodyLeft)), 0.5, 0.85);
    const fwdLay = lay(bodyFwd.clone());
    let along = lay(palm.clone().sub(S).normalize().addScaledVector(inward, TOUCH_TURN_IN));
    let bestPole = usual.clone();
    const cl = this.clear && this.clear.samples > 0 ? this.clear : null;
    if (cl) cl.place(['torso'], unit);
    const m0 = new THREE.Vector3();
    for (let pass = 0; pass < 2; pass++) {
      const Wt = palm.clone().addScaledVector(along, -handLen);
      const D = Wt.clone().sub(S), d = Math.min(Math.max(D.length(), Math.abs(la - lb) + 1e-6), (la + lb) * 0.999), Dn = D.normalize();
      const cosA = Math.max(-1, Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d)));
      const C = S.clone().addScaledVector(Dn, la * cosA), r = la * Math.sqrt(1 - cosA * cosA);
      const u = usual.clone().addScaledVector(Dn, -usual.dot(Dn)).normalize(), v = new THREE.Vector3().crossVectors(Dn, u);
      let best = Infinity;
      for (let k = 0; k < 24; k++) {
        const ph = (k / 24) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(ph)).addScaledVector(v, Math.sin(ph));
        const E = C.clone().addScaledVector(n, r), fore = Wt.clone().sub(E).normalize();
        let cost = Math.abs(fore.dot(out)) + 0.8 * (1 - Math.cos(ph)) / 2 + sideOn * 0.6 * (1 - lay(fore.clone()).dot(fwdLay)) / 2;
        if (cl) { const h = cl.surface(E, ['torso'], m0); if (h !== null && h < (cl.radius[side].upper + 0.03)) cost += 10; }
        if (cost < best) { best = cost; bestPole.copy(n); along = lay(fore.clone().addScaledVector(inward, TOUCH_TURN_IN)); }
      }
    }
    // her palm flat on her skin, its thumb's edge lifted (her thumb is on her hand's -(palm × fingers) side: library.ts)
    const thumb = new THREE.Vector3().crossVectors(press, along).negate().normalize();
    const palmN = press.clone().multiplyScalar(Math.cos(TOUCH_THUMB_LIFT)).addScaledVector(thumb, Math.sin(TOUCH_THUMB_LIFT)).normalize();
    const flat = new THREE.Quaternion().setFromRotationMatrix(frameOf(along.clone(), palmN, new THREE.Matrix4()).multiply(frameOf(rest.d, rest.n, new THREE.Matrix4()).transpose()));
    const P = point.clone().lerp(palm, w), T = turn.clone().slerp(flat, w);
    const Q = pole.clone().lerp(bestPole, w);
    this.reachHand(side, P, T, Q);
    if (!this.clear || this.clear.samples <= 0) return;
    const c = this.clear, hand = this.bones.get(`hand_${side}`)!, m = new THREE.Vector3(), best = new THREE.Vector3();
    c.place(['torso'], unit);
    // v0.3.90 (Joshua: "her hand in her belly"): her hand laid against her REAL skin round the spot (its points as she is
    //   posed now), not the body-contact samples: those are each a patch's average, which on a big round belly lies
    //   inside her skin, so a hand laid on them sank ~1-2 cm in. Her palm, her fingers (their thickness) and her wrist.
    const skin = this.touchSkin();
    const fingers = this.touchFingers(side);
    for (let it = 0; it < 6; it++) {
      hand.updateMatrixWorld(true);
      const into = rest.n.clone().transformDirection(hand.matrixWorld);
      const contact = rest.contact.clone().applyMatrix4(hand.matrixWorld).addScaledVector(into, -PALM_SKIN * unit);
      // (the move that brings her hand's nearest part to the gap: none of it in her, her palm as near as that lets it)
      let move = -Infinity;
      const hp = skin ? this.skinHeight(skin, contact, m) : c.surface(contact, ['torso'], m);
      if (hp !== null) { move = TOUCH_GAP - hp; best.copy(m); }
      const probe = new THREE.Vector3();
      for (const [b, r] of fingers) {
        probe.setFromMatrixPosition(b.matrixWorld);
        const h = skin ? this.skinHeight(skin, probe, m) : c.surface(probe, ['torso'], m);
        if (h !== null && TOUCH_GAP + r - h > move) { move = TOUCH_GAP + r - h; best.copy(m); }
      }
      if (!Number.isFinite(move)) break;
      this.touchDebug = { it, move: Math.round(move * 1000) / 10, palm: hp === null ? null : Math.round(hp * 1000) / 10, n: skin ? skin.list.length : -1 };
      if (Math.abs(move) < 0.001) break;
      P.addScaledVector(best, Math.max(-0.02, Math.min(0.06, move)) * unit * w);
      this.reachHand(side, P, T, Q);
    }
    const E = worldPos(this.bones.get(`lowerArm_${side}`)!, new THREE.Vector3()), W = worldPos(hand, new THREE.Vector3()), up = worldPos(this.bones.get(`upperArm_${side}`)!, new THREE.Vector3());
    let armIn = 0;
    for (const k of [0.3, 0.55, 0.8]) { const h = c.surface(E.clone().lerp(W, k), ['torso'], m); if (h !== null) armIn = Math.max(armIn, c.radius[side].fore + 0.01 - h); }
    { const h = c.surface(up.clone().lerp(E, 0.6), ['torso'], m); if (h !== null) armIn = Math.max(armIn, c.radius[side].upper + 0.005 - h); }
    this.touch.armIn = armIn;
  }

  /** v0.3.90 her skin's points round the touch spot (rest, within TOUCH_NEAR), picked again when the spot changes */
  /** (dev readout) the last touch correction */
  touchDebug: Record<string, number | null> = {};
  private touchNear = { vertex: -1, shape: -1, list: new Uint32Array(0) };
  private touchSkin(): { list: Uint32Array; pts: Float32Array } | null {
    const t = this.touch, skin = this.liveSkin;
    if (!skin || t.vertex < 0) return null;
    const body = skin.body, P = body.geometry.getAttribute('position') as THREE.BufferAttribute;
    if (this.touchNear.vertex !== t.vertex || this.touchNear.shape !== this.shapeVersion) {
      const c = new THREE.Vector3().fromBufferAttribute(P, t.vertex).applyMatrix4(skin.toRest), v = new THREE.Vector3(), out: number[] = [];
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(skin.toRest); if (v.distanceToSquared(c) < TOUCH_NEAR * TOUCH_NEAR) out.push(i); }
      this.touchNear = { vertex: t.vertex, shape: this.shapeVersion, list: Uint32Array.from(out) };
    }
    const list = this.touchNear.list, pts = new Float32Array(list.length * 3), v = new THREE.Vector3();
    body.updateMatrixWorld(true);
    for (let k = 0; k < list.length; k++) { body.getVertexPosition(list[k], v).applyMatrix4(body.matrixWorld); pts[k * 3] = v.x; pts[k * 3 + 1] = v.y; pts[k * 3 + 2] = v.z; }
    return { list, pts };
  }
  /** v0.3.90 how far `p` is out of her skin (metres; below 0 = in her), by her nearest skin point and its facing */
  private skinHeight(s: { list: Uint32Array; pts: Float32Array }, p: THREE.Vector3, normal: THREE.Vector3): number | null {
    let bi = -1, bd = Infinity;
    for (let k = 0; k < s.list.length; k++) {
      const dx = p.x - s.pts[k * 3], dy = p.y - s.pts[k * 3 + 1], dz = p.z - s.pts[k * 3 + 2], d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; bi = k; }
    }
    if (bi < 0 || bd > (0.1 * UNITS_PER_METRE) ** 2) return null;
    skinnedNormal(this.liveSkin!.body, s.list[bi], normal);
    return ((p.x - s.pts[bi * 3]) * normal.x + (p.y - s.pts[bi * 3 + 1]) * normal.y + (p.z - s.pts[bi * 3 + 2]) * normal.z) / UNITS_PER_METRE;
  }
  /** v0.3.90 the bones of a hand kept off her skin, each with its half-thickness (metres) */
  private touchFingers(side: 'L' | 'R'): [THREE.Bone, number][] {
    const out: [THREE.Bone, number][] = [];
    for (const f of ['index', 'middle', 'ring', 'little']) for (const j of [2, 3]) { const b = this.bones.get(`${f}${j}_${side}`); if (b) out.push([b, FINGER_HALF]); }
    for (const j of [2, 3]) { const b = this.bones.get(`thumb${j}_${side}`); if (b) out.push([b, FINGER_HALF]); }
    const h = this.bones.get(`hand_${side}`); if (h) out.push([h, WRIST_HALF]);
    return out;
  }

  /** The world turn a hand's wrist needs so its palm faces `hold.n` and its fingers lie along `hold.d` (weapon frame). */
  /** v0.3.74 the wrist turn that points her fingers along `d` with her palm facing `n` (both WORLD directions). */
  private handTurnWorld(d: THREE.Vector3, n: THREE.Vector3, side: 'L' | 'R'): THREE.Quaternion {
    const rest: HandRest = this.asset.hands[side];
    const m = frameOf(d, n, new THREE.Matrix4()).multiply(frameOf(rest.d, rest.n, new THREE.Matrix4()).transpose());
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }
  private handTurn(hold: HandHold, side: 'L' | 'R'): THREE.Quaternion {
    const rest: HandRest = this.asset.hands[side];
    const d = this.weaponDir(hold.d, new THREE.Vector3()), n = this.weaponDir(hold.n, new THREE.Vector3());
    const target = frameOf(d, n, new THREE.Matrix4());
    const restFrame = frameOf(rest.d, rest.n, new THREE.Matrix4());
    // wristWorld * restFrame = target  →  wristWorld = target * restFrame^T
    const m = target.multiply(restFrame.transpose());
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }

  /**
   * TWO-BONE IK: bend the arm so the palm's contact lands on `point` with the wrist turned `turn` (world), the elbow
   * toward `pole`. Half the wrist's twist about the forearm is given to the forearm (no twisted wrist).
   */
  private reachHand(side: 'L' | 'R', point: THREE.Vector3, turn: THREE.Quaternion, pole: THREE.Vector3): void {
    const upper = this.bones.get(`upperArm_${side}`), lower = this.bones.get(`lowerArm_${side}`), hand = this.bones.get(`hand_${side}`);
    if (!upper || !lower || !hand) return;
    const rest = this.asset.hands[side];
    // where the wrist must be: the contact point less the contact's offset, turned
    const scale = UNITS_PER_METRE;
    const wristTarget = point.clone().sub(rest.contact.clone().multiplyScalar(scale).applyQuaternion(turn));
    const S = worldPos(upper, new THREE.Vector3()), E = worldPos(lower, new THREE.Vector3()), W = worldPos(hand, new THREE.Vector3());
    const a = E.distanceTo(S), b = W.distanceTo(E);
    const toT = wristTarget.clone().sub(S);
    const d = Math.min(a + b - 1e-4 * scale, Math.max(Math.abs(a - b) + 1e-3 * scale, toT.length()));
    const dir = toT.normalize();
    const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
    const sinA = Math.sqrt(1 - cosA * cosA);
    const p = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (p.lengthSq() < 1e-8) p.set(0, -1, 0).addScaledVector(dir, -dir.y);
    p.normalize();
    const elbow = S.clone().addScaledVector(dir, a * cosA).addScaledVector(p, a * sinA);
    // the upper arm: its bone toward the new elbow
    _q1.setFromUnitVectors(_v1.copy(E).sub(S).normalize(), _v2.copy(elbow).sub(S).normalize());
    worldQuat(upper, _q2);
    setWorldQuat(upper, _q2.premultiply(_q1));
    // the forearm: from its REST under the upper arm (v0.3.69, Joshua: "the arms are twisting"), then toward the wrist's
    //   target. It had started from wherever it was left, and the half-twist below is measured from there: this runs 1-7
    //   times a frame (the body-contact loop, the gun's glide), each pass adding half of what was left, so her forearm
    //   rolled between 50 % and 99 % of her wrist's twist from frame to frame (up to 28 degrees a frame at 60 fps).
    const lr = this.asset.restLocal.get(`lowerArm_${side}`);
    if (lr) { lower.quaternion.copy(lr); lower.updateMatrixWorld(true); }
    const E2 = worldPos(lower, new THREE.Vector3()), W2 = worldPos(hand, new THREE.Vector3());
    const reach = S.clone().addScaledVector(dir, d);
    _q1.setFromUnitVectors(_v1.copy(W2).sub(E2).normalize(), _v2.copy(reach).sub(E2).normalize());
    worldQuat(lower, _q2);
    setWorldQuat(lower, _q2.premultiply(_q1));
    // half the wrist's twist about the forearm goes to the forearm (its own +Y is along it)
    worldQuat(lower, _q2);
    const wristLocal = _q3.copy(_q2).invert().multiply(turn);
    const tw = new THREE.Quaternion(0, wristLocal.y, 0, wristLocal.w).normalize();
    const half = new THREE.Quaternion().slerp(tw, 0.5);
    lower.quaternion.multiply(half);
    lower.updateMatrixWorld(true);
    setWorldQuat(hand, turn);
    // the palm bone at its rest under the wrist (the clips move it a little)
    const palm = this.bones.get(`palm_${side}`), pr = this.asset.restLocal.get(`palm_${side}`);
    if (palm && pr) { palm.quaternion.copy(pr); palm.updateMatrixWorld(true); }
    // (how far the palm's contact is from where it was sent, cm: 0 when the arm reaches)
    this.shown.missCm[side] = Math.round((rest.contact.clone().applyMatrix4(hand.matrixWorld).distanceTo(point) / scale) * 1000) / 10;
  }

  /**
   * v0.3.59 THE READY STANCE (the pre-battle screen, Joshua: "stand and move up and down a little bit like waiting to
   * play a tennis game"): her feet set square under her hips, a little wider than her shoulders (not where the idle
   * clip crosses them), her knees bent a little, bouncing gently on them.
   */
  private readyStance(dt: number): void {
    const hips = this.bones.get('hips'), fl = this.bones.get('foot_L'), fr = this.bones.get('foot_R');
    const hl = this.bones.get('upperLeg_L'), hr = this.bones.get('upperLeg_R');
    if (!hips || !fl || !fr || !hl || !hr || !hips.parent) return;
    this.readyT += dt;
    const u = UNITS_PER_METRE;
    // her own left and forward, from her hip joints (no sign to get wrong): left = right hip → left hip, flat;
    // forward = left × up
    const HL = worldPos(hl, new THREE.Vector3()), HR = worldPos(hr, new THREE.Vector3());
    const left = this.leftG.copy(HL).sub(HR).setY(0).normalize();
    const fwd = this.fwdG.crossVectors(left, UP).normalize();
    // where her feet go: either side of the middle of her hips, a stance wide, at the clip's ankle height
    const ankleY = Math.min(worldPos(fl, this.homeL).y, worldPos(fr, this.homeR).y);
    // (v0.3.64: worked out once, then each foot keeps its own spot on the floor (kept in her own space, so it turns with
    //  her on the screen): only her hips bounce and sway above them; worked out every frame, her feet slid with her hips)
    if (!this.readyFeet) {
      const mid = HL.clone().add(HR).multiplyScalar(0.5);
      this.readyFeet = {
        l: this.root.worldToLocal(mid.clone().addScaledVector(left, READY.width / 2 * u).setY(ankleY)),
        r: this.root.worldToLocal(mid.clone().addScaledVector(left, -READY.width / 2 * u).setY(ankleY)),
      };
    }
    const tl = this.root.localToWorld(this.readyFeet.l.clone()), tr = this.root.localToWorld(this.readyFeet.r.clone());
    // her hips lowered: knees bent, bouncing
    const dip = (READY.crouch + READY.bounce * (0.5 + 0.5 * Math.sin(this.readyT * READY.hz * 2 * Math.PI))) * u;
    const hp = worldPos(hips, new THREE.Vector3());
    hp.y -= dip;
    hips.position.copy(hips.parent.worldToLocal(hp));
    hips.updateMatrixWorld(true);
    // (her knees bend FORWARD, the way she faces: told, not taken from the idle clip's nearly straight legs)
    this.reachLeg('L', tl, 0, fl, fwd);
    this.reachLeg('R', tr, 0, fr, fwd);
  }

  private partW = 1;
  private partT = Math.random() * 30;
  private readonly partQ = new THREE.Quaternion();
  private readonly partFrame = new THREE.Quaternion();
  private readonly partParent = new THREE.Quaternion();
  private readonly partAxis = new THREE.Vector3();
  /** v0.3.66 PocketForge's part-by-part idle laid on her bones (turns about her body's own side, up and forward axes). */
  private partIdle(): void {
    const w = this.partW;
    if (w <= 0.001) return;
    this.root.getWorldQuaternion(this.partFrame);
    for (const [part, move] of Object.entries(PART_MOVES) as [keyof typeof PART_MOVES, (typeof PART_MOVES)['head']][]) {
      const set = IDLE_PARTS.parts[part], amount = set.amount * w;
      if (amount <= 0) continue;
      const T = 2 * Math.PI * this.partT * move.hz * set.speed * IDLE_PARTS.speed;
      move.bones.forEach((name, k) => {
        const bone = this.bones.get(name);
        if (!bone || !bone.parent) return;
        const second = move.mirror && k === 1, flip = second ? -1 : 1, ph = second ? Math.PI : 0;
        const ax = (move.x ?? 0) * Math.sin(T + ph), ay = (move.y ?? 0) * Math.sin(T * 0.63 + 1.3), az = (move.z ?? 0) * Math.sin(T * 0.81 + 0.4 + ph) * flip;
        bone.parent.getWorldQuaternion(this.partParent).invert();
        for (const [deg, x, y, z] of [[ax, 1, 0, 0], [ay, 0, 1, 0], [az, 0, 0, 1]] as const) {
          if (!deg) continue;
          this.partAxis.set(x, y, z).applyQuaternion(this.partFrame).applyQuaternion(this.partParent);
          this.partQ.setFromAxisAngle(this.partAxis, (deg * amount * Math.PI) / 180);
          bone.quaternion.premultiply(this.partQ);
        }
        bone.updateMatrixWorld(true);
      });
    }
  }

  /**
   * v0.3.68 each elbow's swing laid on again (the same angle, round the shoulder-wrist line) after her hands are put
   * back on the gun: re-placing the gun without it dropped her elbows back on the frames it glided, in and out ~9 cm.
   */
  private reswing(): void {
    for (const side of ['R', 'L'] as const) {
      const deg = (this.swing[side] * 180) / Math.PI;
      if (Math.abs(deg) < 1e-3 || (side === this.touch.side && this.touch.w > 0.3)) continue;
      const upper = this.bones.get(`upperArm_${side}`), lower = this.bones.get(`lowerArm_${side}`), hand = this.bones.get(`hand_${side}`);
      if (!upper || !lower || !hand) continue;
      const S = worldPos(upper, new THREE.Vector3()), E = worldPos(lower, new THREE.Vector3()), W = worldPos(hand, new THREE.Vector3());
      const axis = W.clone().sub(S).normalize();
      const C = S.clone().addScaledVector(axis, E.clone().sub(S).dot(axis));
      const at = E.clone().sub(C).applyAxisAngle(axis, this.swing[side]).add(C);
      this.swingElbow(side, at, W);
    }
  }

  /** v0.3.51: standing, her legs reach down to her planted feet (footPlant.ts); moving, the clip's feet. */
  private plantFeet(dt: number, standing: boolean): void {
    const fl = this.bones.get('foot_L'), fr = this.bones.get('foot_R');
    if (!fl || !fr || this.legsShown === null) return;
    const u = UNITS_PER_METRE, yaw = this.legsShown!;
    const home: [THREE.Vector3, THREE.Vector3] = [worldPos(fl, this.homeL), worldPos(fr, this.homeR)];
    const fwd = this.fwdG.set(Math.sin(yaw), 0, -Math.cos(yaw)), left = this.leftG.crossVectors(UP, fwd).normalize();
    this.feet.step(dt, standing, home, yaw, fwd, left, u);
    const w = this.feet.weight;
    this.shown.footSteps = this.feet.steps;
    if (w <= 0.001) return;
    for (let i = 0; i < 2; i++) {
      const st = this.feet.feet[i]; if (!st.planted) continue;
      const side = i === 0 ? 'L' : 'R';
      const foot = i === 0 ? fl : fr, H = home[i];
      const target = this.tgtG.set(H.x + (st.x - H.x) * w, H.y + this.feet.lift(i) * u * w, H.z + (st.z - H.z) * w);
      const turnBy = -wrapAngle(st.heading - yaw) * w;   // TOTL clockwise → a world turn the other way
      this.reachLeg(side, target, turnBy, foot);
    }
  }

  /**
   * v0.3.52 WALKING / RUNNING FEET (after GDM's footGround.ts): the clip says which foot is down at this point of its
   * stride (`measureStrides`); a foot coming down is held to the spot where it landed, its leg reaching to it, for as
   * long as it carries her; it may be held at most 7 cm from where the clip has it (past that it slips along, as a real
   * foot does); it is let go over 0.08 s as it lifts. Distances in metres times the character's own scale.
   */
  private lockStride(dt: number, moving: boolean): void {
    const table = moving && this.playing ? this.strides.get(this.shown.clip) : undefined;
    const u = UNITS_PER_METRE;
    let slide = 0, n = 0;
    this.shown.lockOffCm = 0;
    for (const side of ['L', 'R'] as const) {
      const lk = this.locks[side], foot = this.bones.get(`foot_${side}`);
      if (!foot) continue;
      const pose = worldPos(foot, new THREE.Vector3());
      let down = false;
      if (table && this.playing) {
        const ph = ((this.playing.time / this.playing.getClip().duration) % 1 + 1) % 1;
        down = table[side][Math.min(table.n - 1, Math.floor(ph * table.n))] === 1;
      }
      if (down && !lk.down) { lk.x = pose.x; lk.z = pose.z; lk.seen = false; }   // it lands here
      lk.down = down;
      lk.w = down ? Math.min(1, lk.w + dt / 0.05) : Math.max(0, lk.w - dt / 0.08);
      if (lk.w <= 0) { lk.seen = false; continue; }
      // held at most 7 cm from where the clip puts it: past that it slips along
      const dx = lk.x - pose.x, dz = lk.z - pose.z, off = Math.hypot(dx, dz), most = FOOT_LOCK_MOST * u;
      this.shown.lockOffCm = Math.max(this.shown.lockOffCm, Math.round(off / u * 1000) / 10);
      if (off > most) { lk.x = pose.x + (dx / off) * most; lk.z = pose.z + (dz / off) * most; }
      const t = this.tgtG.set(pose.x + (lk.x - pose.x) * lk.w, pose.y, pose.z + (lk.z - pose.z) * lk.w);
      if (this.strideLock) this.reachLeg(side, t, 0, foot);
      // (how far a held foot moved this frame: the slide, for the tests and the readout)
      const now = worldPos(foot, _v1);
      if (down && lk.seen) { slide += Math.hypot(now.x - lk.lastX, now.z - lk.lastZ) / u / Math.max(dt, 1e-4); n++; }
      lk.lastX = now.x; lk.lastZ = now.z; lk.seen = down;
    }
    this.shown.heldSlideCmS = n ? Math.round((slide / n) * 1000) / 10 : 0;
    this.shown.feetDown = (this.locks.L.down ? 1 : 0) + (this.locks.R.down ? 1 : 0);
  }

  /**
   * v0.3.55 HER HEAD HIDDEN FROM HER OWN CAMERA (GDM fastHeroine.ts `hideHeadPatch`, Joshua 2026-11-20: "don't scale the
   * head down or anything, just hide it (shadows stay)"). In first person each of her skinned meshes (skin, hair, the
   * emblem) is drawn with its own copy of its material, whose shader leaves out every point that her head's bones
   * carry more than half of. Only the camera's picture uses these shaders (three.js draws shadows with its own), and
   * only her copies: the other competitor, and her own look, keep the shared materials. Rigid pieces on her head go.
   */
  private headOwn = new Map<THREE.Mesh, { shared: THREE.Material; own: THREE.Material }>();
  private headShown = true;
  private showHead(on: boolean): void {
    if (on && this.headShown) return;
    const head = this.bones.get('head');
    if (!head) return;
    if (on) {
      for (const [mesh, m] of this.headOwn) { if (mesh.material === m.own) mesh.material = m.shared; m.own.dispose(); }
      this.headOwn.clear();
      head.traverse(o => { if ((o as THREE.Mesh).isMesh) o.visible = true; });
      this.headShown = true;
      return;
    }
    this.headShown = false;
    head.traverse(o => { if ((o as THREE.Mesh).isMesh) o.visible = false; });
    for (const mesh of this.nearMeshes) {
      const sk = mesh as THREE.SkinnedMesh;
      if (!sk.isSkinnedMesh || Array.isArray(mesh.material)) continue;
      const had = this.headOwn.get(mesh);
      if (had && mesh.material === had.own) continue;
      if (had) had.own.dispose();   // (her look changed the shared material under it: patch the new one)
      const shared = mesh.material as THREE.Material, bones: number[] = [];
      // (v0.3.104 from her SKULL (`neck2`, GDM's skull: the camera sits at her eyes on it now): what it and her crown
      //  carry, so the face her own eyes sit inside never shows; was from her crown bone (`head`) only)
      (this.eyeBone ?? head).traverse(o => { const k = sk.skeleton.bones.indexOf(o as THREE.Bone); if (k >= 0 && bones.length < HEAD_BONES) bones.push(k); });
      if (!bones.length) continue;
      // (her hair stays ON, Joshua 2026-12-10: only what sits on her skull goes with it; her ponytail still shows)
      const own = hideHeadMaterial(shared, bones);
      this.headOwn.set(mesh, { shared, own });
      mesh.material = own;
    }
  }

  /** Two-bone reach for a leg: its ankle to `ankle` (world), the knee bending the way the pose bends it, the foot turned
   *  about the world's up by `turnBy` from the pose's. */
  /** v0.3.92 how far she is sat down (0 standing .. 1 seated) */
  private seatW = 0;
  /** v0.3.100 how far she is down into her squat (0 standing .. 1), eased over LOWER_POSE.secondsDeep (GDM lowerBody.ts) */
  private squatW = 0;
  /** v0.3.100 (for tests and the readout) how far her hips are down and her body bent now: metres, degrees */
  readonly lowered = { dropM: 0, hingeDeg: 0, winded: 0, squat: 0 };
  /**
   * v0.3.100 GDM'S WINDED BEND AND BATHROOM SQUAT on TOTL's rig (GDM fastHeroine.ts: `windedS = smooth(windedW)`, then
   * lowerBody.ts `bendOver(WINDED.drop * legMetres, WINDED.lean)`, or `aimAt` a point SQUAT_POINT above the floor ahead of
   * her, its squat). Her hips are lowered and moved back, bent forward by the hinge (LOWER_POSE.hingeAtHips of it at her
   * hips, the rest shared up her back), and her legs reach back to where her feet stood (reachLeg), knees forward (the
   * squat's swung out by its spread). Her head is TOTL's own (as the owner asked); her hands stay on her gun (TOTL's gun
   * is held in both hands: carried low, GDM's hands on her knees have no gun of this kind to hold).
   */
  private lowerPose(dt: number, windedW: number, squat: boolean): void {
    const L = LOWER_POSE;
    this.squatW = squat ? Math.min(1, this.squatW + dt / L.secondsDeep) : Math.max(0, this.squatW - dt / L.secondsDeep);
    const sq = this.squatW * this.squatW * (3 - 2 * this.squatW), wd = Math.max(0, Math.min(1, windedW));
    const ws = wd * wd * (3 - 2 * wd);
    this.lowered.winded = ws; this.lowered.squat = sq;
    if (sq <= 0.001 && ws <= 0.001) { this.lowered.dropM = 0; this.lowered.hingeDeg = 0; return; }
    const hips = this.bones.get('hips'), fl = this.bones.get('foot_L'), fr = this.bones.get('foot_R');
    const hl = this.bones.get('upperLeg_L'), hr = this.bones.get('upperLeg_R'), kl = this.bones.get('lowerLeg_L');
    if (!hips || !fl || !fr || !hl || !hr || !kl || !hips.parent) return;
    const u = UNITS_PER_METRE, DEG = Math.PI / 180;
    const HL = worldPos(hl, new THREE.Vector3()), HR = worldPos(hr, new THREE.Vector3());
    const left = this.leftG.copy(HL).sub(HR).setY(0).normalize();
    const fwd = this.fwdG.crossVectors(left, UP).normalize();
    // (her own legs, metres: thigh and shin; her hip joints over her ankles)
    const KL = worldPos(kl, new THREE.Vector3()), AL = worldPos(fl, new THREE.Vector3()), AR = worldPos(fr, new THREE.Vector3());
    const thigh = HL.distanceTo(KL) / u, shin = KL.distanceTo(AL) / u;
    const hipAbove = ((HL.y + HR.y) / 2 - (AL.y + AR.y) / 2) / u;
    const footL = worldQuat(fl, new THREE.Quaternion()), footR = worldQuat(fr, new THREE.Quaternion());
    // THE POSE: the deeper of the two wins (she is never both)
    let drop: number, back: number, hinge: number, spread = 0, w: number;
    if (sq >= ws) {
      // (GDM lowerBody.ts 'squat': the builder's squat, her hips this high over her ankles, sat back LOWER.squatBack)
      const hipsAt = shin * Math.cos((L.squatFlex - L.squatKnee) * DEG) + thigh * Math.cos(L.squatFlex * DEG);
      drop = Math.max(0, hipAbove - hipsAt); back = L.squatBack;
      // (the least bend that brings her shoulder within reach of SQUAT_POINT, tried every 2 degrees up to what her belly allows)
      const sh = this.bones.get('upperArm_L'), hd = this.bones.get('hand_L'), nk = this.bones.get('neck');
      const arm = sh && hd ? worldPos(sh, new THREE.Vector3()).distanceTo(worldPos(hd, new THREE.Vector3())) / u : 0.55;
      const trunk = nk ? worldPos(nk, new THREE.Vector3()).distanceTo(worldPos(hips, new THREE.Vector3())) / u : 0.5;
      const full = Math.min(1, (this.look.pregnant ? this.look.belly : 0) / 150);
      const most = (L.hingeDownMost[0] + (L.hingeDownMost[1] - L.hingeDownMost[0]) * full) * DEG;
      const ankleUp = (AL.y + AR.y) / 2 / u - this.root.position.y / u;
      const upFromHips = L.squatPoint.up - (ankleUp + hipsAt), aheadFromHips = L.squatPoint.ahead + back, reach = arm * L.armReach;
      let best = 0, bestGap = Infinity;
      for (let h = 0; h <= most + 1e-6; h += 2 * DEG) {
        const gap = Math.hypot(aheadFromHips - trunk * Math.sin(h), upFromHips - trunk * Math.cos(h)) - reach;
        if (gap <= 0) { best = h; break; }
        if (gap < bestGap) { best = h; bestGap = gap; }
      }
      hinge = best;
      spread = (L.squatSpread + L.squatSpreadPerBump * (this.look.pregnant ? this.look.belly : 0) / 100) * DEG;
      w = sq;
    } else {
      // (GDM groundPose.ts WINDED: hips down `drop` of her leg, bent forward `lean` degrees)
      drop = WINDED_POSE.drop * (thigh + shin); back = 0; hinge = WINDED_POSE.lean * DEG; w = ws;
    }
    this.lowered.dropM = drop * w; this.lowered.hingeDeg = hinge * w / DEG;
    // her hips down and back
    const hp = worldPos(hips, new THREE.Vector3());
    hp.y -= drop * w * u;
    hp.addScaledVector(fwd, -back * w * u);
    hips.position.copy(hips.parent.worldToLocal(hp));
    hips.updateMatrixWorld(true);
    // bent forward: about her left, the way that brings her head forward (as TABLE_LEAN); most of it at her hips
    const axis = new THREE.Vector3().crossVectors(UP, fwd).normalize();
    const parts: [THREE.Bone | undefined, number][] = [[hips, L.hingeAtHips], [this.bones.get('spine'), (1 - L.hingeAtHips) / 3], [this.bones.get('spine2'), (1 - L.hingeAtHips) / 3], [this.bones.get('chest'), (1 - L.hingeAtHips) / 3]];
    for (const [b, share] of parts) {
      if (!b) continue;
      const q = new THREE.Quaternion().setFromAxisAngle(axis, hinge * w * share);
      worldQuat(b, _q2); setWorldQuat(b, _q2.premultiply(q));
      b.updateMatrixWorld(true);
    }
    // HER FEET AT LEAST SHOULDER WIDTH APART while she is down (GDM lowerBody.ts: "a foot closer in steps out as she goes
    //   down" -- the middles of her ankles her shoulder width apart, her shoulder joints' distance x shoulderWidthFromJoints),
    //   each from the middle of where her feet stood; her knees over them: bent to reach (winded) pointed out kneesOut, in
    //   the squat swung out by its spread
    const sL = this.bones.get('upperArm_L'), sR = this.bones.get('upperArm_R');
    const shoulderW = sL && sR ? worldPos(sL, new THREE.Vector3()).distanceTo(worldPos(sR, new THREE.Vector3())) * L.shoulderWidthFromJoints : 0.37 * u;
    const midX = (AL.x + AR.x) / 2, midZ = (AL.z + AR.z) / 2;
    for (const [side, foot, at0, turn, sg] of [['L', fl, AL, footL, 1], ['R', fr, AR, footR, -1]] as const) {
      const at = at0.clone();
      const half = ((at.x - midX) * left.x + (at.z - midZ) * left.z) * sg;
      if (half < shoulderW / 2) at.addScaledVector(left, sg * (shoulderW / 2 - half) * w);
      const knee = sq >= ws ? fwd.clone().multiplyScalar(Math.cos(spread)).addScaledVector(left, sg * Math.sin(spread))
        : fwd.clone().addScaledVector(left, sg * L.kneesOut).normalize();
      this.reachLeg(side, at, 0, foot, knee);
      setWorldQuat(foot, turn.clone());
      foot.updateMatrixWorld(true);
    }
  }
  /**
   * v0.3.92 SITTING: her hips lowered (blended by `w`) to just over the seat's top, her feet put on the floor in front
   * of her, a stance apart, her knees bent forward over them (reachLeg). The seat itself is slid back for her belly
   * (render/towerModel.ts seatBackOf), so her thighs and belly clear the console.
   */
  private sitPose(seat: { w: number; top: number }): void {
    const hips = this.bones.get('hips'), fl = this.bones.get('foot_L'), fr = this.bones.get('foot_R');
    const hl = this.bones.get('upperLeg_L'), hr = this.bones.get('upperLeg_R');
    if (!hips || !fl || !fr || !hl || !hr || !hips.parent) return;
    const u = UNITS_PER_METRE, w = seat.w;
    const HL = worldPos(hl, new THREE.Vector3()), HR = worldPos(hr, new THREE.Vector3());
    const left = this.leftG.copy(HL).sub(HR).setY(0).normalize();
    const fwd = this.fwdG.crossVectors(left, UP).normalize();
    const floorY = this.root.position.y;
    const ankleY = Math.min(worldPos(fl, new THREE.Vector3()).y, worldPos(fr, new THREE.Vector3()).y);
    // her hips: their joints just over the seat (SIT.hipOverSeat), eased by w
    const hp = worldPos(hips, new THREE.Vector3()), hipJoint = (HL.y + HR.y) / 2;
    const drop = (hipJoint - (seat.top + SIT.hipOverSeat * u)) * w;
    hp.y -= drop;
    // (v0.3.94: and back into the seat, her bottom to its back: she sat on its front edge)
    hp.addScaledVector(fwd, -SIT.hipsBack * u * w);
    // (v0.3.96: the skin her root bone carried is her hips' now -- library.ts rootIntoHips -- so the root stays put)
    hips.position.copy(hips.parent.worldToLocal(hp));
    hips.updateMatrixWorld(true);
    // her feet: in front of her hips by a thigh's length, a stance apart, flat on the floor (their ankles' height kept)
    const mid = worldPos(hl, new THREE.Vector3()).add(worldPos(hr, new THREE.Vector3())).multiplyScalar(0.5);
    const ankleH = ankleY - floorY;
    // (v0.3.94 GDM's pregnant sit: her knees part with her belly, so it sits between her thighs, not on them; her feet
    //  a little apart under them)
    const b = this.look.pregnant ? Math.min(2, this.look.belly / 100) : 0;
    const spread = (SIT.kneeSpread[0] + (SIT.kneeSpread[1] - SIT.kneeSpread[0]) * b / 2) * Math.PI / 180;
    for (const [side, foot, sg] of [['L', fl, 1], ['R', fr, -1]] as const) {
      const now = worldPos(foot, new THREE.Vector3());
      const apart = (SIT.feetApart + SIT.feetApartBelly * b / 2) / 2 * u;
      const want = mid.clone().addScaledVector(fwd, SIT.feetAhead * u).addScaledVector(left, sg * apart);
      want.y = floorY + ankleH;
      const knee = fwd.clone().multiplyScalar(Math.cos(spread)).addScaledVector(left, sg * Math.sin(spread));
      this.reachLeg(side, now.lerp(want, w), 0, foot, knee);
    }
  }
  /** v0.3.92 seated: her right hand on the joystick's knob, her left on the console's edge, palms down, elbows out and down */
  private seatHands(seat: { stick: THREE.Vector3; console: THREE.Vector3 }): void {
    const HL = worldPos(this.bones.get('upperLeg_L')!, new THREE.Vector3()), HR = worldPos(this.bones.get('upperLeg_R')!, new THREE.Vector3());
    const left = HL.sub(HR).setY(0).normalize(), fwd = new THREE.Vector3().crossVectors(left, UP).normalize();
    for (const side of ['R', 'L'] as const) {
      const rest: HandRest = this.asset.hands[side], sg = side === 'L' ? 1 : -1;
      const point = (side === 'R' ? seat.stick : seat.console).clone();
      const palmDown = new THREE.Vector3(0, -1, 0), along = fwd.clone().addScaledVector(left, -sg * 0.25).normalize();
      let turn = new THREE.Quaternion().setFromRotationMatrix(frameOf(along, palmDown, new THREE.Matrix4()).multiply(frameOf(rest.d, rest.n, new THREE.Matrix4()).transpose()));
      // (v0.3.94: her forearms along the armrests: elbows down, back and a little out)
      const pole = left.clone().multiplyScalar(sg * 0.5).addScaledVector(UP, -0.8).addScaledVector(fwd, -0.9).normalize();
      // v0.3.112 SKIN TO SKIN (Joshua: "hands for the male model are passing through the skin... do the same skin to skin
      //   measurements"): the point given is a guess at her thigh's top (the bone's line, a fixed 7.5 cm up: tuned on
      //   Aurora; John's thighs are thicker); her palm is laid on the thigh's skin itself as posed, SEAT_HAND.gap off it
      // (her fingers in the clip's own relaxed curl, flatten 0: straightening them tore the webbing between them; the hand
      //   is lifted instead (fingersIn) so the curled fingertips rest on the thigh)
      this.flattenFingers(side, SEAT_HAND.flatten);
      const skin = this.thighSkin(point);
      if (skin) {
        point.copy(skin.p).addScaledVector(skin.n, SEAT_HAND.gap * UNITS_PER_METRE);
        // (laid flat on it: her palm facing into the skin there, her fingers along her thigh toward her knee)
        const hip = worldPos(this.bones.get(`upperLeg_${side}`)!, new THREE.Vector3()), knee = worldPos(this.bones.get(`lowerLeg_${side}`)!, new THREE.Vector3());
        // (the skin's own slope under her fingers: the skin a hand's length further along her thigh)
        const way0 = knee.sub(hip).normalize().lerp(along, 0.3).normalize();
        const far = this.thighSkin(skin.p.clone().addScaledVector(way0, 0.08 * UNITS_PER_METRE));
        const nrm = far ? skin.n.clone().add(far.n).normalize() : skin.n.clone();
        const into = nrm.clone().negate();
        const fingersWay = (far ? far.p.clone().sub(skin.p) : way0.clone()).addScaledVector(into, 0).normalize();
        into.addScaledVector(fingersWay, -into.dot(fingersWay)).normalize();
        turn = new THREE.Quaternion().setFromRotationMatrix(frameOf(fingersWay, into, new THREE.Matrix4()).multiply(frameOf(rest.d, rest.n, new THREE.Matrix4()).transpose()));
      }
      this.reachHand(side, point, turn, pole);
      // ...and her fingertips: any in her thigh (or the other leg) lift her hand out by as much
      const lift = this.fingersIn(side);
      if (lift > 0 && skin) { point.addScaledVector(skin.n, lift * UNITS_PER_METRE); this.reachHand(side, point, turn, pole); }
      this.shown.seatHandCm[side] = { palm: skin ? Math.round(SEAT_HAND.gap * 1000) / 10 : null, lift: Math.round(lift * 1000) / 10 };
    }
  }

  /**
   * v0.3.112 HER THIGH'S SKIN under a point (room units): the skin top found from the point (her legs' measured skin,
   * bodyClear.ts, as posed now), and the way out of it there (unit). Null with no measured body (her far model).
   */
  private thighSkin(point: THREE.Vector3): { p: THREE.Vector3; n: THREE.Vector3 } | null {
    const c = this.clear;
    if (!c || c.samples <= 0) return null;
    c.place(['legs'], UNITS_PER_METRE);
    // (from a little above: walked onto the skin a few times along its own way out)
    const q = point.clone().addScaledVector(UP, 0.06 * UNITS_PER_METRE), n = new THREE.Vector3();
    let found = false;
    for (let i = 0; i < 4; i++) {
      const h = c.surface(q, ['legs'], n);
      if (h === null) break;
      q.addScaledVector(n, -h * UNITS_PER_METRE);
      found = true;
      if (Math.abs(h) < 0.001) break;
    }
    return found ? { p: q, n: n.clone() } : null;
  }

  /**
   * v0.3.112 A HAND LAID OUT FLAT, as on a leg: each finger's joints turned so its bones run along her palm's own length
   * (HandRest `d`), each joint `SEAT_HAND.curlDeg` toward her palm (a relaxed hand, not a board), the thumb along its
   * rest. Measured on John: the clip's loose curl had his middle fingertip 4 cm on the palm side of his palm.
   */
  private flattenFingers(side: 'L' | 'R', w: number): void {
    const hand = this.bones.get(`hand_${side}`);
    if (!hand || w <= 0) return;
    const rest = this.asset.hands[side];
    const hq = worldQuat(hand, new THREE.Quaternion()), d = rest.d.clone().applyQuaternion(hq), n = rest.n.clone().applyQuaternion(hq);
    const a = (SEAT_HAND.curlDeg * Math.PI) / 180;
    for (const f of ['index', 'middle', 'ring', 'little']) {
      for (const j of [1, 2, 3]) {
        const b = this.bones.get(`${f}${j}_${side}`), c = this.bones.get(j < 3 ? `${f}${j + 1}_${side}` : `${f}Tip_${side}`);
        if (!b || !c) continue;
        const B = worldPos(b, new THREE.Vector3()), C = worldPos(c, new THREE.Vector3());
        const way = d.clone().multiplyScalar(Math.cos(a * j)).addScaledVector(n, Math.sin(a * j)).normalize();
        const now = C.sub(B).normalize();
        _q1.setFromUnitVectors(now, now.clone().lerp(way, w).normalize());
        worldQuat(b, _q2); setWorldQuat(b, _q2.premultiply(_q1));
        b.updateMatrixWorld(true);
      }
    }
    // (her thumb in the palm's plane, out to its side and forward: off the skin, not hooked under her hand)
    const i1 = this.bones.get(`index1_${side}`), l1 = this.bones.get(`little1_${side}`);
    if (!i1 || !l1) return;
    const out = worldPos(i1, new THREE.Vector3()).sub(worldPos(l1, new THREE.Vector3())).addScaledVector(n, 0);
    out.addScaledVector(n, -out.dot(n)).normalize();
    const thumbWay = d.clone().multiplyScalar(0.75).addScaledVector(out, 0.66).normalize();
    for (const j of [1, 2, 3]) {
      const b = this.bones.get(`thumb${j}_${side}`), c = this.bones.get(j < 3 ? `thumb${j + 1}_${side}` : `thumbTip_${side}`);
      if (!b || !c) continue;
      const B = worldPos(b, new THREE.Vector3()), C = worldPos(c, new THREE.Vector3());
      const now = C.sub(B).normalize();
      _q1.setFromUnitVectors(now, now.clone().lerp(thumbWay, w).normalize());
      worldQuat(b, _q2); setWorldQuat(b, _q2.premultiply(_q1));
      b.updateMatrixWorld(true);
    }
  }


  /** v0.3.112 how far (metres) the deepest fingertip of a hand is inside her legs' skin plus the gap (0: none is) */
  private fingersIn(side: 'L' | 'R'): number {
    const c = this.clear;
    if (!c || c.samples <= 0) return 0;
    const n = new THREE.Vector3();
    let most = 0;
    for (const f of ['thumb', 'index', 'middle', 'ring', 'little']) {
      for (const j of ['Tip', '3', '2']) {
        const b = this.bones.get(`${f}${j}_${side}`);
        if (!b) continue;
        const h = c.surface(worldPos(b, new THREE.Vector3()), ['legs'], n);
        if (h !== null) most = Math.max(most, SEAT_HAND.fingerGap - h);
        break;
      }
    }
    return Math.min(0.06, most);
  }

  private reachLeg(side: 'L' | 'R', ankle: THREE.Vector3, turnBy: number, foot: THREE.Bone, kneeWay?: THREE.Vector3): void {
    const upper = this.bones.get(`upperLeg_${side}`), lower = this.bones.get(`lowerLeg_${side}`);
    if (!upper || !lower) return;
    const footTurn = worldQuat(foot, new THREE.Quaternion());
    const H = worldPos(upper, new THREE.Vector3()), K = worldPos(lower, new THREE.Vector3()), A = worldPos(foot, new THREE.Vector3());
    const a = K.distanceTo(H), b = A.distanceTo(K);
    // the pose's knee direction (out from the hip-ankle line) as the pole
    const ha = A.clone().sub(H), pole = K.clone().sub(H).addScaledVector(ha.clone().normalize(), -K.clone().sub(H).dot(ha.clone().normalize()));
    if (pole.lengthSq() < 1e-8) pole.copy(this.fwdG);
    if (kneeWay) pole.copy(kneeWay);   // (v0.3.59: the knee told which way to go: forward, the way she faces)
    pole.normalize();
    const toT = ankle.clone().sub(H);
    const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-3, toT.length()));
    const dir = toT.normalize();
    const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
    const sinA = Math.sqrt(1 - cosA * cosA);
    const p = pole.addScaledVector(dir, -pole.dot(dir)); if (p.lengthSq() < 1e-8) return; p.normalize();
    const knee = H.clone().addScaledVector(dir, a * cosA).addScaledVector(p, a * sinA);
    _q1.setFromUnitVectors(_v1.copy(K).sub(H).normalize(), _v2.copy(knee).sub(H).normalize());
    worldQuat(upper, _q2); setWorldQuat(upper, _q2.premultiply(_q1));
    const K2 = worldPos(lower, new THREE.Vector3()), A2 = worldPos(foot, new THREE.Vector3());
    const reach = H.clone().addScaledVector(dir, d);
    _q1.setFromUnitVectors(_v1.copy(A2).sub(K2).normalize(), _v2.copy(reach).sub(K2).normalize());
    worldQuat(lower, _q2); setWorldQuat(lower, _q2.premultiply(_q1));
    _q1.setFromAxisAngle(UP, turnBy);
    setWorldQuat(foot, footTurn.premultiply(_q1));
  }

  /**
   * v0.3.48 BODY CONTACT (bodyClear.ts). For each arm (right first, then left, which then sees the right where it now
   * is): balls on its upper arm, elbow and forearm; if any is inside her (plus the 2 cm gap), the elbow swings round the
   * shoulder-wrist line — the hand stays exactly on its grip — to the nearest clear spot her shoulder can reach
   * (not above it, not far behind her). Returns how deep the forearm / wrist / palm still are (metres): those can only be
   * cleared by holding the gun further out (update()).
   */
  private clearArms(reloading = false): number {
    const c = this.clear!, u = UNITS_PER_METRE;
    c.place(['torso', 'legs', 'head', 'armL', 'armR', 'handL', 'handR'], u);
    const fwd = this.weaponDir([0, 0, 1], new THREE.Vector3()).setY(0).normalize();
    // her left (from her chest, not the gun): tells her sides from her front
    const chest = this.bones.get('chest');
    if (chest) { const fwdBody = _v1.copy(this.clear!.forward).transformDirection(chest.matrixWorld).setY(0).normalize(); c.left.crossVectors(UP, fwdBody).normalize(); }
    let handIn = 0;
    for (const side of ['R', 'L'] as const) {
      const other = side === 'R' ? 'L' : 'R';
      const groups: BodyGroup[] = ['torso', 'legs', other === 'L' ? 'armL' : 'armR', other === 'L' ? 'handL' : 'handR'];
      const upper = this.bones.get(`upperArm_${side}`), lower = this.bones.get(`lowerArm_${side}`), hand = this.bones.get(`hand_${side}`);
      if (!upper || !lower || !hand) continue;
      const r = c.radius[side];
      const S = worldPos(upper, new THREE.Vector3()), E = worldPos(lower, new THREE.Vector3()), W = worldPos(hand, new THREE.Vector3());
      const ball = new THREE.Vector3();
      const armCost = (e: THREE.Vector3): number => {
        let t = 0;
        t += c.depth(ball.copy(S).lerp(e, 0.5), r.upper, groups, S);
        t += c.depth(ball.copy(S).lerp(e, 0.8), r.upper, groups, S);
        t += c.depth(ball.copy(e), (r.upper + r.fore) / 2, groups, S);
        t += c.depth(ball.copy(e).lerp(W, 0.25), r.fore, groups, S);
        t += c.depth(ball.copy(e).lerp(W, 0.5), r.fore, groups, S);
        return t;
      };
      // the elbow's circle round the shoulder-wrist line
      const axis = W.clone().sub(S).normalize();
      const C = S.clone().addScaledVector(axis, E.clone().sub(S).dot(axis));
      const rv = E.clone().sub(C);
      const at = (deg: number, out: THREE.Vector3) => out.copy(rv).applyAxisAngle(axis, (deg * Math.PI) / 180).add(C);
      const top = Math.max(E.y, S.y - BODY_CLEAR.elbowBelow * u);
      const ok = (e: THREE.Vector3) => e.y <= top + 1e-6 && e.clone().sub(S).dot(fwd) >= -BODY_CLEAR.elbowBehind * u;
      const cand = new THREE.Vector3();
      let chosen = 0;
      const prev = (this.swing[side] * 180) / Math.PI;
      // keep last frame's swing while it still needs one (easing back toward none), else find the nearest clear swing
      const eased = prev * Math.exp(-SWING_BACK * Math.max(1e-3, this.frameDt));
      if (side === this.touch.side && this.touch.w > 0.3) { /* (v0.3.58: her hand on her belly: that arm's pose is its own) */ }
      else if (armCost(E) > 0 || Math.abs(prev) > 0.5) {
        let best = Infinity;
        const tries = [eased, 0];
        for (let d = BODY_CLEAR.swingStep; d <= BODY_CLEAR.swingMost; d += BODY_CLEAR.swingStep) tries.push(d, -d);
        for (const deg of tries) {
          at(deg, cand);
          if (deg !== 0 && !ok(cand)) continue;
          const cost = armCost(cand);
          if (cost <= 1e-4) { chosen = deg; best = 0; break; }
          if (cost < best - 1e-4) { best = cost; chosen = deg; }
        }
      }
      // v0.3.63 THE ELBOW'S SWING GLIDES (Joshua: "an up and down jitter"): the search's answer can jump ~10° from one
      //   frame to the next while she stands (34 → 30 → 37 → 40…), moving her arm and pushing the gun with it; it is
      //   followed smoothly instead (SWING_EASE a second), so her arm settles where the search keeps pointing
      // v0.3.68 ... and holds its angle until the search wants it clearly elsewhere (SWING_DEAD degrees): the answer
      //   still wobbled a degree or two either way, and the elbow followed it in, out, in, out (~11 times a second)
      const goal = this.swingGoal[side];
      if (Math.abs(chosen - goal) > SWING_DEAD || (Math.abs(chosen) < 1e-3 && Math.abs(goal) < SWING_DEAD)) this.swingGoal[side] = chosen;
      chosen = this.swingGoal[side];
      if (Math.abs(chosen) > 1e-3 || Math.abs(prev) > 1e-3) chosen = prev + (chosen - prev) * (1 - Math.exp(-SWING_EASE * Math.max(1e-3, this.frameDt)));
      this.swing[side] = (chosen * Math.PI) / 180;
      this.shown.swingDeg[side] = Math.round(chosen);
      if (Math.abs(chosen) > 1e-3) this.swingElbow(side, at(chosen, new THREE.Vector3()), W);
      // what only the gun can clear: the forearm's far end, the wrist, the palm
      const E2 = worldPos(lower, new THREE.Vector3()), W2 = worldPos(hand, new THREE.Vector3());
      const palm = this.asset.hands[side].contact.clone().applyMatrix4(hand.matrixWorld);
      // (only her body counts here: both hands are on the same gun, so they move out together and can't part)
      const bodyOnly: BodyGroup[] = ['torso', 'legs', 'head'];
      // (while reloading her support hand goes to her belt on purpose: that never moves the gun)
      if (!(reloading && side === 'L') && !(side === this.touch.side && this.touch.w > 0)) for (const [pt, rad] of [[ball.copy(E2).lerp(W2, 0.75), r.fore], [W2, r.wrist], [palm, r.palm]] as [THREE.Vector3, number][]) {
        const d = c.depth(pt, rad, bodyOnly, S);
        if (d > handIn) { handIn = d; this.pushOut.copy(c.lastNormal); }
      }
      c.place([side === 'R' ? 'armR' : 'armL', side === 'R' ? 'handR' : 'handL'], u);
    }
    return handIn;
  }

  /** Swing an arm's elbow to `elbow` (world) with its wrist kept at `wrist` and its hand's turn kept. */
  private swingElbow(side: 'L' | 'R', elbow: THREE.Vector3, wrist: THREE.Vector3): void {
    const upper = this.bones.get(`upperArm_${side}`)!, lower = this.bones.get(`lowerArm_${side}`)!, hand = this.bones.get(`hand_${side}`)!;
    const handTurn = worldQuat(hand, new THREE.Quaternion());
    const S = worldPos(upper, new THREE.Vector3()), E = worldPos(lower, new THREE.Vector3());
    _q1.setFromUnitVectors(_v1.copy(E).sub(S).normalize(), _v2.copy(elbow).sub(S).normalize());
    worldQuat(upper, _q2);
    setWorldQuat(upper, _q2.premultiply(_q1));
    const E2 = worldPos(lower, new THREE.Vector3()), W2 = worldPos(hand, new THREE.Vector3());
    _q1.setFromUnitVectors(_v1.copy(W2).sub(E2).normalize(), _v2.copy(wrist).sub(E2).normalize());
    worldQuat(lower, _q2);
    setWorldQuat(lower, _q2.premultiply(_q1));
    setWorldQuat(hand, handTurn);
  }

  /** Curl a hand's fingers round what it holds (each bone from its rest about its own curl axis). */
  private curl(side: 'L' | 'R', hold: HandHold): void {
    for (const f of this.asset.hands[side].fingers) {
      const b = this.bones.get(f.bone); if (!b) continue;
      const deg = (f.finger === 'thumb' ? hold.curl.thumb : f.finger === 'index' ? hold.curl.index : hold.curl.fingers)[f.joint];
      b.quaternion.copy(f.rest).multiply(_q1.setFromAxisAngle(f.axis, (deg * Math.PI) / 180));
    }
    const wrist = this.bones.get(`hand_${side}`);
    if (wrist) wrist.updateMatrixWorld(true);
  }

  /** Let go of what is its own (skeleton textures, clip caches, weapon); the library's shared parts are kept. */
  dispose(): void {
    this.root.removeFromParent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.near);
    // (v0.3.127 her own outfit's pieces put away while another is worn: back in her lists, so they are let go of too)
    if (this.worn) for (const p of this.worn.put) this.nearMeshes.push(p.mesh);
    const skeletons = new Set<THREE.Skeleton>();
    for (const m of [...this.nearMeshes, ...this.midMeshes, ...this.farMeshes]) { const s = (m as THREE.SkinnedMesh).skeleton; if (s) skeletons.add(s); }
    for (const own of this.fadeOwn.values()) own.dispose();
    for (const s of skeletons) s.dispose();
    if (this.liveSkin) { this.liveSkin.body.geometry.dispose(); this.kickOwn?.dispose(); }
    for (const own of this.breathOwn) own.dispose();
    for (const own of this.headOwn.values()) own.own.dispose();
    // v0.3.103 her own: hair, material copies, built points
    this.dressToken++;
    this.hair?.dispose(); this.hair = null;
    // v0.3.127 her outfit's pieces and materials; its pictures if no one else wears it
    if (this.worn) { this.worn.gear?.dispose(); for (const m of this.worn.bodies.values()) m.dispose(); releaseOutfit(this.worn.outfit.folder); this.worn = null; }
    for (const m of this.ownMaterials.values()) m.dispose();
    // (v0.3.103 review: her baked hair put away while a style is worn is in none of the lists, but a built body gave it
    //  its own points too: let go of them as well -- each match leaked them, a geometry or two a character)
    const put = this.bakedHair?.map((b) => b.mesh) ?? [];
    this.bakedHair = null;
    if (this.laid.near) for (const m of [...this.nearMeshes, ...this.midMeshes, ...this.farMeshes, ...put]) if (m.geometry.userData.ownBuild || m.geometry.userData.ownBoots) m.geometry.dispose();
  }

  // ---- v0.3.103 APPEARANCE (characters/appearance/) --------------------------------------------------------------------

  /** her build as laid on each model (null: as made), and its key ('' as made) */
  private readonly laid: { near: LaidBuild | null; mid: LaidBuild | null; far: LaidBuild | null } = { near: null, mid: null, far: null };
  /** v0.3.103 her build's key ('' as made): her kept live shapes are kept per build (live/shapeCache.ts) */
  buildKey = '';
  /** v0.3.103 how much wider (radius) and taller her build makes her, metres (the sim's body: sim/bodies.ts) */
  size: { readonly radius: number; readonly height: number } = { radius: 0, height: 0 };
  /** her standing height over her model's as made (1 as made) */
  get heightRatio(): number { return this.laid.near?.heightRatio ?? 1; }
  /** Was she made with this appearance's build? (No: a new character is needed for it, as GDM makes her again.) */
  fitsBuild(a: Appearance | null | undefined): boolean { return buildKeyOf(buildOf(a)) === this.madeFor; }
  /** the build key she was made for (asked for; `buildKey` is what was laid: '' if it could not be) */
  private madeFor = '';
  /** her own copies of the palette's 'body' and 'hair' materials (an appearance's colours are hers alone) */
  private readonly ownMaterials = new Map<string, THREE.Material>();
  private ownPalette = '';
  /** the hairstyle she wears (the builder's file), or null (her GLB's own hair, or none) */
  private hair: WornHair | null = null;
  /** her GLB's own hair meshes (Aurora's baked ponytail), put away while another style is worn */
  private bakedHair: { mesh: THREE.Mesh; list: THREE.Mesh[]; parent: THREE.Object3D }[] | null = null;
  private dressToken = 0;
  /** v0.3.104 her look being put on (colours, then a hairstyle's file): a scene can wait for it before it is shown, so
   *  nothing is rebuilt -- and no shader made -- in its first seconds (Joshua: "at first load he was jittery") */
  dressing: Promise<void> = Promise.resolve();
  /**
   * v0.3.104 Every model she may draw (high-detail, middle, far; her hair) shown for a moment, so a renderer's
   * `compileAsync` makes all their programs at once, behind a loading screen; `restore` puts them back as they were.
   */
  showAllForCompile(): () => void {
    const was = [...this.nearMeshes, ...this.midMeshes, ...this.farMeshes].map((m) => [m, m.visible] as const);
    const models = [this.near, this.mid, this.far].filter((m): m is THREE.Object3D => !!m).map((m) => [m, m.visible] as const);
    for (const [m] of was) m.visible = true;
    for (const [m] of models) m.visible = true;
    return () => { for (const [m, v] of was) m.visible = v; for (const [m, v] of models) m.visible = v; };
  }
  /** the hair worn now (for tests and the readout): its style, its paired bones' spread (mm) */
  get hairShown(): { style: string; spreadMm: number; baked: boolean } { return { style: this.hair?.style ?? 'own', spreadMm: this.hair?.spreadMm ?? 0, baked: !this.bakedHair }; }

  /** The palette's materials, her own copies of 'body' and 'hair' in place of the shared ones when she has an appearance. */
  private materialSet(palette: HumanPalette | string): Map<string, THREE.Material> {
    let shared = this.asset.materials(palette);
    // v0.3.127 AN OUTFIT OF THE CLOTHING LIBRARY: her own body material at the bottom of her chain (outfitWear.ts)
    if (this.worn) { shared = new Map(shared); shared.set('body', this.outfitBody(palette)); }
    if (!this.look.appearance) return shared;
    const key = `${palette}|${this.worn?.outfit.folder ?? ''}`;
    if (this.ownPalette !== key) {
      for (const m of this.ownMaterials.values()) m.dispose();
      this.ownMaterials.clear();
      for (const name of ['body', 'hair']) { const m = shared.get(name); if (m) this.ownMaterials.set(name, ownCopy(m)); }
      this.ownPalette = key;
    }
    const set = new Map(shared);
    for (const [name, m] of this.ownMaterials) set.set(name, m);
    return set;
  }

  /** The merged boots of a model in a palette: the library's, moved to her build if she has one (her own copy). */
  private bootsFor(which: 'near' | 'mid' | 'far', palette: HumanPalette | string): { geometry: THREE.BufferGeometry; material: THREE.Material } | null {
    const made = this.asset.boots(which, palette), laid = this.laid[which];
    if (!made || !laid) return made;
    const model = which === 'near' ? this.near : which === 'mid' ? this.mid : this.far;
    let skin: THREE.SkinnedMesh | null = null;
    model?.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!skin && m.isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') skin = m; });
    if (!skin) return made;
    const g = made.geometry.clone();
    const P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute;
    const si = g.getAttribute('skinIndex') as THREE.BufferAttribute, sw = g.getAttribute('skinWeight') as THREE.BufferAttribute;
    laid.moveOther(P.array as Float32Array, N ? N.array as Float32Array : null, si.array, sw.array, (skin as THREE.SkinnedMesh).bindMatrix);
    g.computeBoundingSphere();
    g.userData.ownBoots = true;
    return { geometry: g, material: made.material };
  }

  /** Lay her appearance's colours and hair (live; the build is hers from when she was made). */
  private async dress(a: Appearance, paletteChanged: boolean): Promise<void> {
    const token = ++this.dressToken, male = this.asset.id === 'john';
    // 0. v0.3.127 her outfit (the clothing library: worn if kept on this device, else her own suit); v0.3.129 the one
    //    for where she is, a random one picked from those kept
    const place = this.look.place ?? 'combat', choice = outfitOf(a, male, place);
    const want = choice === RANDOM_OUTFIT ? await pickRandomOutfit(male ? 'male' : 'female', place, a.outfitRandom, JSON.stringify(a)) : choice;
    if (token !== this.dressToken) return;
    if (want !== (this.worn?.outfit.folder ?? null)) {
      const loaded = want ? await this.loadOutfit(want) : null;
      if (token !== this.dressToken) { if (loaded) releaseOutfit(loaded.folder); return; }
      this.putOn(loaded);
    }
    // 1. the colours, on her own materials (wrapped once: copies made from them before are made again)
    const wrappedNow = await dressMaterials(this.asset.id, a, { body: this.ownMaterials.get('body') ?? null, hair: this.ownMaterials.get('hair') ?? null }, this.worn?.outfit ?? null);
    if (token !== this.dressToken) return;
    if (wrappedNow || paletteChanged) this.refreshCopies();
    // 2. the hair: the builder's style on her skeleton (her baked hair put away), or her own
    const hairWant = hairWorn(a, male);
    if (!hairWant.style) {
      if (this.hair) { this.dropHair(); }
      this.showBakedHair(true);
      return;
    }
    if (this.hair && this.hair.style === hairWant.style.key) { this.hair.setColour(hairWant.colour); return; }
    try {
      const { wearHair } = await import('./appearance/characterHair');
      const bodyOf = (model: THREE.Object3D | null): THREE.SkinnedMesh | null => {
        let b: THREE.SkinnedMesh | null = null;
        model?.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!b && m.isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') b = m; });
        return b;
      };
      const near = bodyOf(this.near);
      if (!near) return;
      const worn = await wearHair(hairWant.style, male, { near, mid: bodyOf(this.mid), far: bodyOf(this.far) }, hairWant.colour);
      if (token !== this.dressToken) { worn.dispose(); return; }
      this.dropHair();
      this.hair = worn;
      this.showBakedHair(false);
      for (const [mesh, list, level] of [[worn.meshes.near, this.nearMeshes, 0], [worn.meshes.mid, this.midMeshes, 1], [worn.meshes.far, this.farMeshes, 2]] as const) {
        if (!mesh) continue;
        list.push(mesh);
        mesh.visible = this.level === level || (level === 1 && !this.mid && this.level === 0);
      }
      this.refreshCopies();
    } catch (e) {
      console.error('[appearance] hairstyle', e);
    }
  }
  // ---- v0.3.127 AN OUTFIT OF THE CLOTHING LIBRARY (Trello 02.05-C; characters/outfits/) ------------------------------

  /** the outfit worn (null: the suit her body was exported in), its pieces on her, her two tones' uniforms */
  private worn: { outfit: LoadedOutfit; gear: WornGear | null; tone: ToneUniforms | null; bodies: Map<string, THREE.MeshStandardMaterial>; put: { mesh: THREE.Mesh; parent: THREE.Object3D }[] } | null = null;
  /** v0.3.129 her outfit picked again (a new visit for 'random each visit', or a new day): dressed again as she is */
  rewear(): void { const a = this.look.appearance; if (a) void (this.dressing = this.dress(a, false)); }
  /** the outfit worn now, by its folder (null: her own) */
  get outfitWorn(): string | null { return this.worn?.outfit.folder ?? null; }

  /** An outfit loaded if it is on this device (or the dev server), else null (she wears her own). */
  private async loadOutfit(folder: string): Promise<LoadedOutfit | null> {
    try {
      const entry = await outfitByFolder(folder);
      if (!entry || (entry.body === 'male') !== (this.asset.id === 'john')) return null;
      if ((await outfitState(entry)) === 'missing') return null;
      return await acquireOutfit(folder);
    } catch (e) {
      console.warn('[outfits] could not be worn', folder, e);
      return null;
    }
  }

  /** Her body's inverse binds as made (the library's body, before her build), by bone name. */
  private madeBody(): { madeInverse: Map<string, THREE.Matrix4>; madePoints: Float32Array } {
    const madeInverse = new Map<string, THREE.Matrix4>();
    let made: THREE.SkinnedMesh | null = null;
    this.asset.near.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!made && m.isSkinnedMesh && (m.material as THREE.Material).name === 'body') made = m; });
    const mesh = made as THREE.SkinnedMesh | null, sk = mesh?.skeleton;
    sk?.bones.forEach((b, i) => madeInverse.set(b.name, sk.boneInverses[i]));
    const P = mesh?.geometry.getAttribute('position');
    const madePoints = new Float32Array((P?.count ?? 0) * 3);
    if (P) for (let i = 0; i < P.count; i++) { madePoints[i * 3] = P.getX(i); madePoints[i * 3 + 1] = P.getY(i); madePoints[i * 3 + 2] = P.getZ(i); }
    return { madeInverse, madePoints };
  }

  /** Her body (the live one when she has it). */
  private bodyMesh(): THREE.SkinnedMesh | null {
    return this.liveSkin?.body ?? (this.nearMeshes.find((m) => (m as THREE.SkinnedMesh).isSkinnedMesh && ((m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name) === 'body') as THREE.SkinnedMesh | undefined) ?? null;
  }

  /** Her body's material in the outfit for a palette (hers: her two tones' uniforms are her own), made once a palette. */
  private outfitBody(palette: HumanPalette | string): THREE.Material {
    const w = this.worn!, accent = w.outfit.info.palette ? this.accentHexOf(palette) : null;
    const key = accent ?? '';
    let m = w.bodies.get(key);
    if (!m && this.asset.bodyBase) { m = outfitBodyMaterial(this.asset.bodyBase, w.outfit, accent, w.tone, (x) => this.asset.addBodyDepth(x)); w.bodies.set(key, m); }
    return m ?? this.asset.materials(palette).get('body')!;
  }

  /**
   * Put an outfit on (null: her own back). Her own outfit's pieces (the boots, the A.R.C.H. emblem) are put away while
   * another is worn; the old outfit's pieces, materials and (if no one else wears it) pictures are let go of.
   */
  private putOn(outfit: LoadedOutfit | null): void {
    const was = this.worn;
    this.endFade();
    if (was) {
      was.gear?.dispose();
      for (const m of was.gear?.meshes ?? []) { const i = this.nearMeshes.indexOf(m); if (i >= 0) this.nearMeshes.splice(i, 1); }
      for (const m of was.bodies.values()) m.dispose();
      // (her own pieces back, on the level she is shown at)
      for (const p of was.put) { p.parent.add(p.mesh); this.nearMeshes.push(p.mesh); p.mesh.visible = this.meshesOf(this.level) === this.nearMeshes; }
      this.worn = null;
      releaseOutfit(was.outfit.folder);
    }
    if (outfit) {
      const body = this.bodyMesh();
      let tone: ToneUniforms | null = null;
      if (body && outfit.info.twoTone) { try { tone = toneUniforms(body, outfit.info.twoTone); } catch (e) { console.warn('[outfits] two tones', e); } }
      // (v0.3.129 at home: no belt, holsters or pouches)
      const gear = body ? wearGear(outfit, this.bones, body, { ...this.madeBody(), build: this.laid.near }, (this.look.place ?? 'combat') === 'home' ? armedPiece : null) : null;
      const put: { mesh: THREE.Mesh; parent: THREE.Object3D }[] = [];
      for (const m of [...this.nearMeshes]) {
        const name = (m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name;
        if ((m === this.nearBoots || name.startsWith('emblem')) && m.parent) { put.push({ mesh: m, parent: m.parent }); this.nearMeshes.splice(this.nearMeshes.indexOf(m), 1); m.removeFromParent(); }
      }
      for (const m of gear?.meshes ?? []) { this.nearMeshes.push(m); m.visible = this.meshesOf(this.level) === this.nearMeshes; }
      this.worn = { outfit, gear, tone, bodies: new Map(), put };
      gear?.setPalette(outfit.info.palette ? this.accentHex() : null);
    }
    // (her materials made again over the new bottom of her chain: the appearance's wrap follows in `dress`)
    this.applyMaterials();
    this.layShape();
  }

  /** Her worn hairstyle taken off (her mesh lists too). */
  private dropHair(): void {
    const h = this.hair;
    if (!h) return;
    this.endFade();
    for (const list of [this.nearMeshes, this.midMeshes, this.farMeshes]) for (const m of [h.meshes.near, h.meshes.mid, h.meshes.far]) { const i = m ? list.indexOf(m) : -1; if (i >= 0) list.splice(i, 1); }
    this.showHead(true);
    h.dispose();
    this.hair = null;
  }
  /** Her GLB's own hair shown, or put away (while a hairstyle is worn). */
  private showBakedHair(on: boolean): void {
    if (on) {
      if (!this.bakedHair) return;
      this.endFade();
      // (on her materials as they are now: a palette change since gave her new copies)
      const hair = this.materialSet(this.look.palette).get('hair');
      for (const b of this.bakedHair) { b.parent.add(b.mesh); b.list.push(b.mesh); b.mesh.visible = b.list === this.meshesOf(this.level); if (hair) b.mesh.material = hair; }
      this.bakedHair = null;
      return;
    }
    if (this.bakedHair) return;
    this.endFade();
    this.bakedHair = [];
    for (const list of [this.nearMeshes, this.midMeshes, this.farMeshes])
      for (const m of [...list]) {
        const name = (m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name;
        if (name !== 'hair' || !m.parent) continue;
        this.bakedHair.push({ mesh: m, list, parent: m.parent });
        list.splice(list.indexOf(m), 1);
        m.removeFromParent();
      }
  }
  /** Copies of her materials made before (the dither fade's, first person's) made again from her materials as they are now. */
  private refreshCopies(): void {
    this.endFade();
    for (const own of this.fadeOwn.values()) own.dispose();
    this.fadeOwn.clear();
    this.showHead(true);
    // (v0.3.103 merge: her breathing and kick copies too -- they chain her own body material as it was when made, so
    //  after the appearance's wrap they are made again over it: colours AND breathing, each once)
    const set = this.materialSet(this.look.palette);
    this.layBodyCopies(set.get('body'), set);
  }
}

/**
 * ONE SKELETON A MODEL: a clone gives each skinned mesh (body, hair, the emblem's two pieces) its own copy of the same
 * skeleton, each worked out and sent to the graphics chip every frame. They are bound to the same bones in the same order
 * (one glTF skin), so all are given the body's.
 */
/**
 * v0.3.96 the hip's half-turn bones (library.ts `addHipHalves`), set just before her skeleton is read for drawing:
 * turned half way between her pelvis's move and her thigh's (their skinning moves) about her hip joint, carried where
 * her thigh carries the joint.
 */
function driveHipHalves(model: THREE.Object3D): void {
  const seen = new Set<THREE.Skeleton>();
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || seen.has(m.skeleton)) return;
    const sk = m.skeleton; seen.add(sk);
    const at = (n: string) => sk.bones.findIndex((b) => b.name === n), P = at(HIP_HALF.pelvis);
    const sides = HIP_HALF.sides.map(([t, h]) => [at(t), at(h)] as const).filter(([t, h]) => t >= 0 && h >= 0);
    if (P < 0 || !sides.length) return;
    const joints = sides.map(([t]) => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[t].clone().invert()));
    const Sp = new THREE.Matrix4(), St = new THREE.Matrix4(), qp = new THREE.Quaternion(), qt = new THREE.Quaternion(), sp = new THREE.Vector3(), st = new THREE.Vector3(), tp = new THREE.Vector3(), tt = new THREE.Vector3();
    const q = new THREE.Quaternion(), s = new THREE.Vector3(), j = new THREE.Vector3(), M = new THREE.Matrix4(), T = new THREE.Matrix4();
    const update = sk.update.bind(sk);
    sk.update = () => {
      Sp.multiplyMatrices(sk.bones[P].matrixWorld, sk.boneInverses[P]).decompose(tp, qp, sp);
      sides.forEach(([t, h], i) => {
        St.multiplyMatrices(sk.bones[t].matrixWorld, sk.boneInverses[t]).decompose(tt, qt, st);
        q.slerpQuaternions(qp, qt, 0.5); s.lerpVectors(sp, st, 0.5);
        j.copy(joints[i]).applyMatrix4(St);   // (where the thigh carries the joint)
        M.compose(j, q, s).multiply(T.makeTranslation(-joints[i].x, -joints[i].y, -joints[i].z));   // x -> R·S·(x - J) + J'
        sk.bones[h].matrixWorld.copy(M);
      });
      update();
    };
  });
}

function shareSkeleton(model: THREE.Object3D): void {
  let shared: THREE.Skeleton | null = null;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    if (!shared) { shared = m.skeleton; return; }
    const same = m.skeleton.bones.length === shared.bones.length && m.skeleton.bones.every((b, i) => b === shared!.bones[i]);
    if (same && m.skeleton !== shared) { m.skeleton.dispose(); m.skeleton = shared; }
  });
}

/** The support hand on a magazine: palm up under it, fingers forward. */
/** v0.3.58 her hand on her belly: fingers nearly straight, a little curved round it */
/** v0.3.58 her hand on her belly: her palm and fingertips this far off her skin, skin to skin (PocketForge's 5 mm) */
const TOUCH_GAP = 0.005;
/** where her left hand may rest on her belly: radians round from her front toward her left (least, most, most when
 *  moved round to clear her forearm), and height in her rest frame (metres) */
const TOUCH_ROUND = [0.25, 1.0, 1.35] as const;
/** a kick this near her middle (radians) may be touched by either hand; a hand never goes further over her middle than
 *  60 % of the way round her other side (Joshua: past that, the other hand takes it) */
const TOUCH_MIDDLE = 0.12, TOUCH_CROSS = 0.6 * 1.0;
const TOUCH_HEIGHT = [0.86, 1.1] as const;
/** her fingers turned in from the line of her forearm toward her middle (GDM's 0.35) */
const TOUCH_TURN_IN = 0.35;
/** her hand rolled about its length, its thumb's edge lifted off her skin (PocketForge's: 18 degrees) */
const TOUCH_THUMB_LIFT = (18 * Math.PI) / 180;
/** how far in from her palm's skin a hand's contact point is (library.ts lays it 2.5 cm out from her palm's bones) */
const PALM_SKIN = 0.013;
/** v0.3.112 GAME TUNING (m): a seated palm this far off her thigh's skin; a fingertip at least this far (its joint's
 *  middle: about half a fingertip's thickness) */
const SEAT_HAND = { gap: 0.005, fingerGap: 0.008, flatten: 0, curlDeg: 14 } as const;   // (flatten 0..1: toward laid flat; 0 keeps the clip's curl)
/** v0.3.92 GAME TUNING (m): sitting: her hip joints this far over the seat's top, her feet this far in front of her hips and this far apart */
const SIT = {
  hipOverSeat: 0.1, feetAhead: 0.42, feetApart: 0.26,
  /** v0.3.94: her hips this far back from the seat's middle (toward its back), her knees parted this much at no belly and
   *  at 200 % (degrees each), her feet this much further apart at 200 % (m) */
  hipsBack: 0.08, kneeSpread: [6, 18] as const, feetApartBelly: 0.12,
};
/** v0.3.90 a hand on her belly: her skin's points this near the spot (rest metres), and a finger's / her wrist's half-thickness (metres) */
const TOUCH_NEAR = 0.2;
const FINGER_HALF = 0.007;
const WRIST_HALF = 0.02;
const BELLY_HOLD: HandHold = { n: [0, 1, 0], d: [0, 0, 1], curl: { index: [3, 0, 0], fingers: [4, 2, 0], thumb: [0, 0, 0] } };
/** v0.3.76 (Joshua) side-on at a reload table with a larger belly: the turn at a big belly, the belly it starts and is
 *  full at (0-200), from how big a belly her left hand lets go, and from how far onto the stand the gun is */
const TABLE_SIDE = { turnDeg: 45, fromBelly: 80, fullBelly: 160, oneHandFrom: 0.5, letGoAbove: 0.6 };
/**
 * v0.3.100 GDM's lowerBody.ts LOWER (the numbers its squat and bend use, as GDM has them): the squat's thigh forward and
 * knee bend (the builder's own squat), its knees' spread (and more for each 100 % of belly), sat back `squatBack` metres;
 * the most she leans forward squatting (no belly .. a full one), the share of a bend at her hips, her arm's reach; going
 * down or up `secondsDeep`; her feet at least her shoulder width apart down (her shoulder joints' distance x
 * `shoulderWidthFromJoints`), her knees out `kneesOut` bending to reach; and GDM fastHeroine.ts SQUAT_POINT, the point above the floor ahead of her she squats to.
 */
const LOWER_POSE = Object.freeze({ shoulderWidthFromJoints: 1.2, kneesOut: 0.3, squatFlex: 118, squatKnee: 112, squatSpread: 62, squatSpreadPerBump: 6, squatBack: 0.06, hingeDownMost: [65, 42] as const, hingeAtHips: 0.65, armReach: 0.88, secondsDeep: 0.9, squatPoint: { up: 0.32, ahead: 0.22 } });
/** v0.3.100 GDM groundPose.ts WINDED: bent forward `lean` degrees, her hips down `drop` of her leg's length */
export const WINDED_POSE = Object.freeze({ lean: 40, leanMost: 50, drop: 0.36 });

/** v0.3.76 her lean at a reload table: degrees at each spine bone (about 9 in all: the gun stands tall, at her chest) */
const TABLE_LEAN: [string, number][] = [['spine', 4], ['spine2', 3], ['chest', 2]];
/** v0.3.74 how far the clip slides down out of its slot before it turns into her hand (weapon metres) */
const MAG_OUT = 0.06;
const MAG_HOLD: HandHold = { n: [0, 1, 0], d: [0, 0, 1], curl: { index: [40, 50, 30], fingers: [45, 55, 35], thumb: [10, 20, 15] } };

/** v0.3.52: walk / run clips' foot-down tables, measured once per character (by its id) */
const STRIDES = new Map<string, Map<string, { L: Uint8Array; R: Uint8Array; n: number; speed: number }>>();
/** v0.3.52: a held foot may be this far (metres) from where the clip puts it before it slips (GDM's lockMost) */
/**
 * GAME TUNING v0.3.66 IDLE MOTION, PART BY PART (PocketForge's partMotion.ts PART_MOVES: degrees at amount 1, turns about
 * her body's side (x), up (y) and forward (z) axes, and how many times a second).
 */
const PART_MOVES = {
  head: { bones: ['head'], x: 7, y: 10, hz: 0.11 },
  torso: { bones: ['chest'], z: 4, y: 4, x: 2, hz: 0.14 },
  hips: { bones: ['hips'], z: 3, y: 3, hz: 0.12 },
  arms: { bones: ['upperArm_L', 'upperArm_R'], x: 7, z: 3, hz: 0.16, mirror: true },
  legs: { bones: ['upperLeg_L', 'upperLeg_R'], x: 4, z: 2, hz: 0.1, mirror: true },
} as { [k: string]: { bones: string[]; x?: number; y?: number; z?: number; hz: number; mirror?: boolean } };
/**
 * GAME TUNING v0.3.66 Joshua's settings (PocketForge → Idle motion → Body parts): head, torso, hips 100 %; arms, legs
 * 0 %; every speed 1.0×. holdClip: standing, the idle clip held still (this moves her instead).
 */
const IDLE_PARTS = {
  holdClip: true, speed: 1,
  parts: { head: { amount: 1, speed: 1 }, torso: { amount: 1, speed: 1 }, hips: { amount: 1, speed: 1 }, arms: { amount: 0, speed: 1 }, legs: { amount: 0, speed: 1 } } as Record<string, { amount: number; speed: number }>,
};
/** GAME TUNING v0.3.62: how quickly her drawn aim follows the game's (a second: 10 ≈ 0.1 s) */
const AIM_FILTER = 10;
const FOOT_LOCK_MOST = 0.25;   // (v0.3.60: a foot that's down stays down: was 7 cm of slip)
/**
 * GAME TUNING v0.3.60 her feet drive her (metres, seconds): how fast her legs change her speed (m/s²), how quickly she
 * catches up what she is behind (a second; at most 15 % over her speed + 0.35 m/s), the most she is ever behind, within how far of the game's spot she just
 * stands, and a jump that is a teleport (drawn straight there).
 */
/** (v0.3.98: speeding up at `accel`, slowing at `brake` m/s², a human's; up to `lagMost` behind; toward a stopped spot no faster
 *  than she can stop in `brakeShare` of the way; her steps' speed eased over `stepEase` a second. Were accel 22, lagMost 0.35.) */
// v0.3.105 (Joshua: "GDM has the feet if idle return to normal not float between strides"): `steerMost` how far
//   (radians) her steps' carry may bend from her legs toward where the game has her (turning, the game turns at once and
//   her legs a moment later: carried only along her legs she drifted up to lagMost sideways); `lagMost` 3 -> 0.75 m;
//   `stopCatch` once the game has stopped, she closes what is left at up to this (m/s, a brisk step), not catchBase
const FEET_DRIVE = { accel: 3.5, brake: 7, brakeShare: 0.8, catchUp: 4, catchMost: 0.15, catchBase: 0.35, lagMost: 3, settle: 0.03, teleport: 4, steerMost: Math.PI / 9, stopCatch: 1.1, absorb: 0.12 } as const;
/**
 * GAME TUNING v0.3.107 HIS WALK (Joshua: "he is walking like the female model"): each bone's swing about its clip's own
 * average pose, times this (1: as the builder walks everyone). A man's walk, as gait studies tell it: his pelvis rolls
 * and twists less (hips), his body shifts less side to side (`sway`, the root's), his shoulders turn more against his
 * hips (spine, chest) and his arms swing more (upper arms; a little at the forearms).
 */
export const MALE_GAIT = {
  bones: { hips: 0.55, spine: 1.2, chest: 1.2, upperArm_L: 1.15, upperArm_R: 1.15 } as Record<string, number>,
  sway: 0.6,
};
const _gq1 = new THREE.Quaternion(), _gq2 = new THREE.Quaternion();
const clampA = (a: number, most: number) => Math.max(-most, Math.min(most, a));
const deg = (a: number) => Math.round((wrapAngle(a) * 180) / Math.PI);

/**
 * v0.3.97 GDM's FIRST PERSON (fastHeroine.ts): her eyes' middle EYE_AHEAD in front of the base of her skull and EYE_ABOVE
 * over it (metres, measured on her standing); her neck reaches HEAD_DOWN_MOST down and HEAD_UP_MOST up (degrees); her
 * bow is shared between her neck's two bones and her head.
 */
const EYE_AHEAD = 0.075, EYE_ABOVE = 0.051, HEAD_DOWN_MOST = 75, HEAD_UP_MOST = 55;
/** v0.3.104 GDM: the middle of her eyeballs is 1.2 cm behind the front of her corneas (metres) */
const EYE_BACK = 0.012;
/**
 * v0.3.104 WHERE EACH BODY'S IRISES ARE ON ITS PICTURE (u, v, width, height): the two iris patches of the appearance
 * kit's face mask (public/assets/characters/appearance/<body>-face.json `patches`; the other two are the brows). Tied to
 * the models' texture layout: after a re-export, with the masks, these are made again.
 */
export const EYE_UV: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  mary: [[0.86865234375, 0.212890625, 0.0126953125, 0.0126953125], [0.071044921875, 0.478271484375, 0.014892578125, 0.01220703125]],
  john: [[0.26708984375, 0.062744140625, 0.011962890625, 0.013916015625], [0.25048828125, 0.223388671875, 0.01171875, 0.013671875]],
};
const HEAD_TIP_SHARES: readonly [string, number][] = [['neck', 0.3], ['neck2', 0.3]];
/** GDM's HEAD_NO_ROLL_FROM/AT and HEAD_LEVEL_FROM/AT (m/s), and how quickly her head follows the clip in third person (a second) */
const HEAD_NO_ROLL = [0.15, 0.6] as const, HEAD_LEVEL = [1.6, 2.4] as const, HEAD_EASE = 14;

/** v0.3.96 THE HIGH-DETAIL MODEL within this many metres of the camera (Joshua: "within 10m"); back to the light one
 *  only past HD_LEAVE (a little give, so she doesn't flick between them); a change faded over HD_FADE seconds. GAME TUNING. */
const HD_WITHIN = 10, HD_LEAVE = 10.5, HD_FADE = 0.35;
/** A copy of `shared` drawn as a DITHER (v0.3.96): `uniform[level]` (t, mode) -- coming in (mode 1) it keeps the pixels
 *  under t, going out (mode 0) those over it, the same pattern, so the two models fill each pixel between them. */
function lodFadeMaterial(shared: THREE.Material, fade: THREE.Vector2): THREE.Material {
  const own = shared.clone();
  const u = { value: fade };
  const before = shared.onBeforeCompile, key = shared.customProgramCacheKey;
  own.onBeforeCompile = (shader, renderer) => {
    before.call(shared, shader, renderer);
    shader.uniforms.uLodFade = u;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uLodFade;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{ float h = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (uLodFade.y > 0.5 ? h >= uLodFade.x : h < uLodFade.x) discard; }`);
  };
  own.customProgramCacheKey = () => `${key.call(shared)}|lodfade`;
  return own;
}

/** v0.3.55: how many of her head's bones (the skull and what hangs on it) the first-person shader knows. */
const HEAD_BONES = 16;
/** A copy of `shared` whose shader leaves out what her head's bones (`bones`, skeleton indices) carry (GDM's patch). */
function hideHeadMaterial(shared: THREE.Material, bones: number[], all = false): THREE.Material {
  const own = shared.clone();
  const list = Array.from({ length: HEAD_BONES }, (_, i) => bones[i] ?? -1);
  const before = shared.onBeforeCompile, key = shared.customProgramCacheKey;   // (the palette swap first: library.ts)
  own.onBeforeCompile = (shader, renderer) => {
    before.call(shared, shader, renderer);
    shader.uniforms.uHeadBones = { value: list };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uHeadBones[${HEAD_BONES}];\nvarying float vHeadShare;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vHeadShare = 0.0;
for (int b = 0; b < ${HEAD_BONES}; b++) {
  float bone = uHeadBones[b];
  if (bone < 0.0) continue;
  vHeadShare += (abs(skinIndex.x - bone) < 0.5 ? skinWeight.x : 0.0) + (abs(skinIndex.y - bone) < 0.5 ? skinWeight.y : 0.0)
              + (abs(skinIndex.z - bone) < 0.5 ? skinWeight.z : 0.0) + (abs(skinIndex.w - bone) < 0.5 ? skinWeight.w : 0.0);
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vHeadShare;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${all ? 'discard;' : 'if (vHeadShare > 0.5) discard;'}`);
  };
  own.customProgramCacheKey = () => `${key.call(shared)}|hidehead|${all ? 'all' : bones.join(',')}`;
  return own;
}
