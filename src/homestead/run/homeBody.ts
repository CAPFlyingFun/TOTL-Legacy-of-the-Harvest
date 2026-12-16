/* =====================================================================
   homestead/run/homeBody.ts — ONE OF THE STERLINGS AT HOME (TOTL Homestead, GDM agent, 2026-12-13).

   Joshua: "Use TOTL's Nathan and Aurora Sterling characters rather than introducing separate copies of Mary and John."
   So each of them is TOTL's own HumanCharacter (characters/humanCharacter.ts: the exported models, their clips, planted
   feet, head-led turning, breathing, kicks, first person), driven here instead of by a match:

     WHERE        metres on the farm (x east, z south: the house's own layout), moved by GDM's PlayerMotion through the
                  house's and the farm's walls; drawn in TOTL's room units (UNITS_PER_METRE) in the Homestead's character
                  scene (homesteadRun.ts draws the world in metres, then the characters in units with the same camera
                  scaled: the same picture, the same depth).
     WHICH WAY    GDM's compass yaw (0 toward +z: atan2(dx, dz)); TOTL's facing is its mirror, PI - yaw.
     THEIR BODY   their own HeroineVitals (vitals/heroineVitals.ts), carried between the Homestead and matches by their
                  first name (ui/vitalsCarry.ts, as matches carry them), their pace (input/pace.ts), their training.
     POSES        GDM's MindBody hooks (world/home/homeMindBody.ts `HomeBodyHooks`) filled in with TOTL's body:
                    SIT   TOTL's own seat (HumanFrame `seat`: the HQ tower's sit, hips onto the seat, feet planted, hands
                          on the two points it is given -- here the tops of her thighs), eased over SIT.seconds, her body
                          moved back onto the seat behind her as she goes down (GDM's sit: she sits from the seat's spot,
                          SEAT_BACK in front of her hips).
                    LIE   GDM's: she sits on the bed's edge, then lies back and swings round along it, her hip joints to
                          the spot over the duvet, her feet to the bed's foot, on her back or rolled onto a side
                          (`layLying`, laid on last through HumanFrame `after`).
                    GRIP  a hand to a chair's backrest (`reachArm`, a two-bone reach), to pull it out and push it in.
   ===================================================================== */
import * as THREE from 'three';
import type { HumanCharacter, HumanFrame } from '../../characters/humanCharacter';
import { UNITS_PER_METRE } from '../../characters/humanMath';
import type { HeroineVitals } from '../../vitals/heroineVitals';
import { Pace } from '../../input/pace';
import { PlayerMotion, type Walls } from '../input/playerMotion';
import type { Hand, HomeBodyHooks, Rail } from '../world/home/homeMindBody';
import type { WalkerWalls } from '../world/home/homeScene';
import type { HomeLayout } from '../world/home/homeLayout';
import { MATTRESS_TOP, SEAT_TOP } from '../world/home/homeBlocks';
import { SEAT_BACK } from '../world/home/homeLayout';
import type { SmartObject, Vec2 } from '../mind/types';

const U = UNITS_PER_METRE;

/** GDM compass yaw <-> TOTL facing (TOTL turns clockwise from -z; GDM from +z the other way). */
export const totlFacing = (yaw: number): number => Math.PI - yaw;
export const gdmYaw = (facing: number): number => Math.PI - facing;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number): number => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/**
 * GAME TUNING (GDM sitPose.ts SIT and LIE, as TOTL's body plays them).
 * seconds: going down onto a seat or getting up from it (GDM: 3 s each way).
 * rootBack: how far her body moves back as she sits, metres -- from the seat's spot (SEAT_BACK in front of her hips) to
 *   where TOTL's seat keeps her body (her hips `hipsBack` 0.08 m behind it: humanCharacter.ts SIT).
 */
export const SIT = { seconds: 2.6, rootBack: SEAT_BACK - 0.08 } as const;
/** v0.3.112 a seated hand this far from her hip joint to her knee (0.62 was mid-thigh: her hands now rest two-thirds of the way
 *  to her knees, her fingers relaxed over the thigh, as people sit) */
const SEAT_ON_THIGH = 0.66;
/** The tops of the seats she sits on, metres (homesteadScene.ts CHAIR_TOP, CUSHION_TOP; homeBlocks.ts SEAT_TOP, MATTRESS_TOP). */
const SEAT_TOPS: Readonly<Record<string, number>> = {
  toilet: SEAT_TOP, diningChair: 0.465, deskChair: 0.465, chair: 0.465, sofa: 0.48, armchair: 0.48, bed: MATTRESS_TOP,
};
/**
 * LYING (GDM LIE): lying back or sitting up again, seconds; seated on the edge this long ahead while she lies (no bow);
 * after sitting up, seated this long before she stands. Her hip joints over what she lies on, metres (GDM groundPose.ts
 * LIE_POSE `hipsOver`, SIDE_POSE: Mary 0.14 on her back, 0.185 on a side; John 0.165, 0.205).
 */
export const LIE = { seconds: 2.5, holdSit: 4, upAfter: 3, hipsOver: { female: [0.14, 0.185], male: [0.165, 0.205] }, sideSeconds: 3 } as const;
/** A hand reaching a chair's backrest: how long the reach takes, seconds. */
const GRIP_SECONDS = 0.5;
/** v0.3.122 how far she bends forward over a raised bed working its soil (radians) */
const SOIL_LEAN = 30 * Math.PI / 180;

/** The lie asked for each frame (HomeMindBody `lieSpot`): her hips at (x, z) on a top at y, her feet toward yaw, a side. */
export interface LieSpot { x: number; y: number; z: number; yaw: number; side?: number; pillow?: boolean; incline?: number }

export class HomeBody {
  /** where they stand and how they are moving (metres), stopped by their own walls */
  readonly motion: PlayerMotion;
  readonly pace = new Pace();
  /** the way their body is asked to face, GDM yaw (the drawn body turns to it: head first, its body after) */
  yaw: number;
  /** where their head looks instead, GDM yaw (null: where they face) */
  look: number | null = null;
  /** first person: the camera is their head (TOTL's own first person: head hidden from its camera, steady) */
  firstPerson = false;
  /** first person: how far down they look, degrees */
  lookDown = 0;
  /**
   * v0.3.114 GDM'S TURNING (bodyTurn.ts, as GDM main.ts gives it): where their head looks, the way their body keeps,
   * whether their head alone turns (compass, radians); null: turned by `look` and `yaw` (their aim)
   */
  turn: { look: number | null; hold: number | null; grip: boolean } | null = null;
  /** the ground under them (the farm's hills), metres */
  ground = 0;
  /** asleep (their mind's sleep): the body breathes as asleep */
  asleep = false;
  /** the way their mind holds them square now (homeMindBody.ts `holdYaw`): the seat's way as they sit down */
  holdHint: number | null = null;
  /**
   * v0.3.130 MINI PAINT PRACTICE (homestead/career/trainingModule.ts, Trello 03.12): her marker drawn, aimed this way (GDM
   * yaw), `shot` for one frame when she fires. Null: unarmed, as always at home.
   */
  practice: { aimYaw: number; shot: boolean } | null = null;

  // ---- HOME LIFE (homesteadLife.ts sets these each frame; laid on in `after`) ----
  /**
   * A HAND LAID ON WHAT IT HOLDS (homesteadLife.ts): her palm's middle to `contact` (world metres), her palm facing `N`
   * and her straight fingers along `D` (unit, world), `w` 0..1 how far from her own pose. Her wrist is worked out from
   * that and her arm reached to it; then her hand turned so.
   */
  readonly handGoal: Record<'L' | 'R', { contact: THREE.Vector3; D: THREE.Vector3; N: THREE.Vector3; w: number }> = {
    L: { contact: new THREE.Vector3(), D: new THREE.Vector3(0, 0, 1), N: new THREE.Vector3(1, 0, 0), w: 0 },
    R: { contact: new THREE.Vector3(), D: new THREE.Vector3(0, 0, 1), N: new THREE.Vector3(-1, 0, 0), w: 0 },
  };
  /** how far each hand's fingers are closed round what it holds, 0..1 */
  readonly fingerCurl = { L: 0, R: 0 };
  /** EXERCISE ON THE MAT: the routine, how far through its loop (0..1), and how much of it shows (0..1) */
  exercise: { kind: string; phase: number; w: number } | null = null;
  /** squatting down (TOTL's own squat: HumanFrame `squat`) -- the exercise's squats */
  squat = false;
  /** v0.3.123 the detail she is drawn at (percent; detail/detailDirector.ts, set by the Homestead each frame) */
  detail = 100;
  /**
   * v0.3.122 HANDS IN THE SOIL (Joshua, 2026-12-15: "can her hands reach towards the beds vs stay on her legs"): working
   * a raised bed, crouched (`squat`), her hands go down to the soil at (x, z), the top `top` metres up, taking turns
   * pressing in (planting) or pulling up (harvest, `lift`); `w` eases them there and back (homesteadLife.ts), `t` is the
   * work's clock. Null: not at a bed.
   */
  soil: { x: number; z: number; top: number; w: number; t: number; lift: number } | null = null;

  // ---- sitting
  private sitAsk = 0;            // seconds of sitting still asked for (GDM `sitFor`)
  private sitT = 0;              // 0 .. SIT.seconds: how far down she is
  private sitYaw = 0;            // the way she faces sitting
  private sitTop = 0.47;         // the top of the seat she sits on, metres
  private standAt = { x: 0, z: 0 };
  // ---- lying
  private lieSpot: LieSpot | null = null;
  private lieT = 0;              // 0 .. LIE.seconds
  private lieFrom: LieSpot | null = null;   // the spot she lay down to (kept while she sits up)
  private sideNow = 0;           // -1 .. 1: her side as she lies now (turning over eases it)
  private upLeft = 0;            // after sitting up from lying: seconds she stays on the edge
  // ---- hands on things
  private readonly grips: Record<Hand, { rail: Rail | null; w: number }> = { left: { rail: null, w: 0 }, right: { rail: null, w: 0 } };

  /** the thigh points her seated hands rest on (world units), worked out from her last pose */
  private readonly thighL = new THREE.Vector3();
  private readonly thighR = new THREE.Vector3();
  private thighsKnown = false;

  constructor(
    readonly name: string,
    readonly actor: 'mary' | 'john',
    public ch: HumanCharacter,
    readonly vitals: HeroineVitals,
    readonly walls: WalkerWalls,
    readonly female: boolean,
    private readonly layout: HomeLayout,
    farmWalls: Walls | null,
    start: { x: number; z: number; yaw: number },
  ) {
    this.motion = new PlayerMotion(farmWalls ?? walls);
    this.motion.x = start.x; this.motion.z = start.z;
    this.yaw = start.yaw;
    ch.faceAll(totlFacing(start.yaw));
  }

  /**
   * v0.3.103 THEIR CHARACTER MADE AGAIN (a new height, width or body shape: GDM makes her again "as an outfit change
   * does"): the new one put where the old one was, facing the same way, the old one let go of. Everything here reads
   * `ch` each frame (her seat, her lie, her hands are measured from the body drawn), so the rest follows by itself.
   */
  swapCharacter(next: HumanCharacter): void {
    const old = this.ch, parent = old.root.parent;
    next.bodyContact = old.bodyContact;
    next.view = old.view; next.hideHead = old.hideHead;
    next.faceAll(totlFacing(this.yaw));
    parent?.add(next.root);
    this.ch = next;
    this.thighsKnown = false;
    old.dispose();
  }

  // ---- what the mind's body (homeMindBody.ts) reads and asks ------------------------------------------------------------

  /** how far seated, 0..1 (GDM `sitShare`): down while she lies too */
  sitShare(): number { return this.sitT <= 0 ? 0 : smooth(this.sitT / SIT.seconds); }
  /** how far lying, 0..1 (GDM `lieInfo`) */
  lieShare(): number { return this.lieT <= 0 ? 0 : smooth(this.lieT / LIE.seconds); }
  /** the side she lies on now, -1 right .. 1 left (the thought bubble's "on the left side") */
  get lyingSide(): number { return this.sideNow; }

  /** SIT (GDM fastHeroine `sitFor`): kept seated `seconds` ahead; asked each frame while she should stay. */
  sitFor(seconds: number): void {
    if (this.sitT <= 0 && this.sitAsk <= 0) this.beginSit();
    this.sitAsk = Math.max(this.sitAsk, seconds);
  }
  /** LIE (GDM `lieOn`): the spot each frame while she should lie, null to get up. */
  lieOn(spot: LieSpot | null): void {
    if (spot && !this.lieSpot && this.lieT <= 0 && this.sitT <= 0 && this.sitAsk <= 0) this.sitFor(LIE.holdSit);
    if (spot) this.lieFrom = { ...spot };
    if (!spot && this.lieSpot) this.upLeft = LIE.upAfter;
    this.lieSpot = spot ? { ...spot } : null;
  }
  /** CARRIED with the chair she sits on (scooting in or out): her place and where she sat from */
  carry(dx: number, dz: number): void { this.motion.x += dx; this.motion.z += dz; this.standAt.x += dx; this.standAt.z += dz; }
  /** A HAND on a chair's backrest (null: let go) */
  grip(hand: Hand, rail: Rail | null): void { this.grips[hand].rail = rail; }
  gripped(hand: Hand): number { return this.grips[hand].w; }
  /** how far her belly stands out in front of her middle, standing, metres (TOTL's measured belly front: sim/bodies.ts) */
  bellyAhead(): number { return this.bellyFront; }
  bellyFront = 0.15;
  /** the front of her belly, seated, along (dx, dz): her hips' middle, out by her belly */
  bellyFurthest(dx: number, dz: number): Vec2 | null {
    const h = this.ch.bone('hips');
    if (!h) return null;
    const p = h.getWorldPosition(new THREE.Vector3()).divideScalar(U);
    const l = Math.hypot(dx, dz) || 1;
    return { x: p.x + (dx / l) * (this.bellyFront + 0.06), z: p.z + (dz / l) * (this.bellyFront + 0.06) };
  }
  /** the way their body faces now, GDM yaw (as drawn) */
  facing(): number { return gdmYaw(this.ch.facing); }
  /** v0.3.114 the way their body faces for their neck's reach: seated or lying, the seat's way; else their feet's */
  bodyYaw(): number { return this.sitShare() > 0 || this.lieShare() > 0 ? this.sitYaw : this.facing(); }
  /** v0.3.114 the way they face when seated (the seat's), else null */
  seatYaw(): number | null { return this.sitShare() > 0 || this.lieShare() > 0 ? this.sitYaw : null; }

  /** The MindBody hooks for this body (homeMindBody.ts `HomeBodyHooks`). */
  hooks(id: string, kneePillow: () => 'mixed' | 'always' | 'never'): HomeBodyHooks {
    return {
      id, vitals: this.vitals, walls: this.walls,
      position: () => ({ x: this.motion.x, z: this.motion.z }),
      facing: () => this.facing(),
      floorY: () => 0,
      sitFor: (s) => this.sitFor(s),
      sitShare: () => this.sitShare(),
      lieOn: (spot) => this.lieOn(spot),
      lieShare: () => this.lieShare(),
      kneePillow,
      bellyAhead: () => this.bellyAhead(),
      bellyFurthest: (dx, dz) => this.bellyFurthest(dx, dz),
      carry: (dx, dz) => this.carry(dx, dz),
      grip: (hand, rail) => this.grip(hand, rail),
      gripped: (hand) => this.gripped(hand),
    };
  }

  /** Down onto the seat behind her: which seat (for its height), the way she faces, where she stood. */
  private beginSit(): void {
    this.standAt = { x: this.motion.x, z: this.motion.z };
    // (the seat's own way, as their mind holds them for it; else the way they face)
    this.sitYaw = this.holdHint ?? this.facing();
    // (the seat behind her: the nearest seat-like thing to where her hips will be)
    const back = { x: this.motion.x - Math.sin(this.sitYaw) * SEAT_BACK, z: this.motion.z - Math.cos(this.sitYaw) * SEAT_BACK };
    let best: SmartObject | null = null, far = 1.2;
    for (const o of this.layout.objects) {
      if (!(o.type in SEAT_TOPS)) continue;
      const d = Math.hypot(o.at.x - back.x, o.at.z - back.z) - Math.max(o.size.w, o.size.d) / 2;
      if (d < far) { far = d; best = o; }
    }
    this.sitTop = best ? SEAT_TOPS[best.type] : 0.47;
    this.ch.faceAll(totlFacing(this.sitYaw));
  }

  // ---- each frame ------------------------------------------------------------------------------------------------------

  /**
   * Steps the pose clocks and draws the body: `camera` (units) for its detail, `viewH` the picture's height (pixels).
   * Their place (motion), facing and look are set by the run before this.
   */
  draw(dt: number, cameraU: THREE.PerspectiveCamera, viewH: number): void {
    // SIT: down while asked, up once not (and not while lying or just up from it)
    const lying = !!this.lieSpot || this.lieT > 0;
    if (this.lieSpot) this.sitAsk = Math.max(this.sitAsk, LIE.holdSit);
    if (!this.lieSpot && this.lieT <= 0 && this.upLeft > 0) { this.upLeft -= dt; this.sitAsk = Math.max(this.sitAsk, 0.1); }
    this.sitAsk = Math.max(0, this.sitAsk - dt);
    if (this.sitAsk > 0) this.sitT = Math.min(SIT.seconds, this.sitT + dt);
    else this.sitT = Math.max(0, this.sitT - dt);
    // LIE: back once seated on the edge, up again before she stands
    if (this.lieSpot && this.sitT >= SIT.seconds) this.lieT = Math.min(LIE.seconds, this.lieT + dt);
    else if (!this.lieSpot) this.lieT = Math.max(0, this.lieT - dt);
    if (this.lieT <= 0 && !this.lieSpot) this.lieFrom = null;
    // (her side: turned over toward the one asked, over GDM's 3 s)
    const sideWant = this.lieSpot?.side ?? this.sideNow;
    this.sideNow += Math.max(-dt / LIE.sideSeconds * 2, Math.min(dt / LIE.sideSeconds * 2, sideWant - this.sideNow));
    // GRIPS: each hand on its way to a rail, or back
    for (const h of ['left', 'right'] as const) { const g = this.grips[h]; g.w = g.rail ? Math.min(1, g.w + dt / GRIP_SECONDS) : Math.max(0, g.w - dt / GRIP_SECONDS); }

    const sitW = this.sitShare(), lieW = this.lieShare();
    // where the game has them, units; seated, where they sat from (their body is moved back onto the seat in `after`)
    const seated = sitW > 0;
    const px = (seated ? this.standAt.x : this.motion.x) * U, pz = (seated ? this.standAt.z : this.motion.z) * U;
    const aimYaw = seated || lying ? this.sitYaw : this.look ?? this.yaw;
    // the camera's distance, for her detail (TOTL's HD within 10 m, then light, then far)
    const d = cameraU.position.distanceTo(new THREE.Vector3(px, this.ground * U + 1.1 * U, pz)) / U;
    const ppm = viewH / (2 * Math.max(0.05, d) * Math.tan((cameraU.fov * Math.PI) / 360));
    this.ch.view = this.firstPerson ? 'first' : 'third';
    this.ch.hideHead = this.firstPerson;
    this.ch.lookDownDeg = this.lookDown;
    const thighsW = sitW * (1 - lieW);
    const f: HumanFrame = {
      dt, x: px, y: pz, aim: totlFacing(this.practice && !seated ? this.practice.aimYaw : aimYaw), shot: !!this.practice?.shot, reload: null,
      pixelsPerMetre: this.firstPerson ? null : ppm,
      detail: this.detail,
      cameraMetres: this.firstPerson ? 0 : d,
      ground: this.ground * U,
      vitals: this.vitals.reading,
      unarmed: !this.practice || seated,
      turnAtOnce: true,
      turn: this.turn ? { look: this.turn.look === null ? null : totlFacing(this.turn.look), hold: this.turn.hold === null ? null : totlFacing(this.turn.hold), grip: this.turn.grip } : null,
      squat: this.squat && !seated,
      // her seated pose (straightening out as she lies back), her hands on the tops of her thighs
      seat: thighsW > 0.001 ? { w: thighsW, top: (this.ground + this.sitTop) * U, stick: this.thighR, console: this.thighL } : null,
      after: (body) => this.after(body, sitW, lieW),
    };
    if (!this.thighsKnown) { this.thighL.set(px, (this.sitTop + 0.15) * U, pz); this.thighR.copy(this.thighL); }
    this.ch.update(f);
    if (this.practice) this.practice.shot = false;
  }

  /** Laid on last each frame (HumanFrame `after`): moved back onto the seat, lying, hands on rails; her thighs measured. */
  private after(body: HumanCharacter, sitW: number, lieW: number): void {
    const root = body.root;
    // 1) SEATED: her whole body moved back onto the seat behind her as she goes down (TOTL's seat drops her straight down)
    if (sitW > 0 && lieW <= 0) {
      const back = SIT.rootBack * sitW * U;
      root.position.x -= Math.sin(this.sitYaw) * back;
      root.position.z -= Math.cos(this.sitYaw) * back;
      root.updateMatrixWorld(true);
    }
    // 2) LYING: tipped back and swung round onto the bed about her hip joints
    if (lieW > 0 && this.lieFrom) this.layLying(body, lieW, this.lieFrom);
    // 3) a hand on a rail (a chair's backrest)
    for (const h of ['left', 'right'] as const) {
      const g = this.grips[h];
      if (g.w > 0 && g.rail) this.reachArm(body, h === 'left' ? 'L' : 'R', new THREE.Vector3(g.rail.at.x, g.rail.at.y + this.ground, g.rail.at.z).multiplyScalar(U), smooth(g.w));
    }
    // 3a) v0.3.122 WORKING A BED: each hand down to the soil in front of her, in turn
    if (this.soil && this.soil.w > 0 && sitW <= 0 && lieW <= 0) this.laySoilHands(body, this.soil);
    // 3b) HOME LIFE: the exercise's pose, a hand on its way to a point, the fingers round what it holds
    if (this.exercise && this.exercise.w > 0 && sitW <= 0 && lieW <= 0) this.layExercise(body, this.exercise);
    for (const side of ['L', 'R'] as const) {
      const g = this.handGoal[side];
      if (g.w > 0.001) this.layHand(body, side, g);
      if (this.fingerCurl[side] > 0.001) this.curlFingers(body, side, this.fingerCurl[side]);
    }
    // 4) the tops of her thighs, for her seated hands next frame (a hand's width in from her knee, on top)
    const hl = body.bone('upperLeg_L'), kl = body.bone('lowerLeg_L'), hr = body.bone('upperLeg_R'), kr = body.bone('lowerLeg_R');
    if (hl && kl && hr && kr) {
      const a = hl.getWorldPosition(new THREE.Vector3()), b = kl.getWorldPosition(new THREE.Vector3());
      this.thighL.copy(a).lerp(b, SEAT_ON_THIGH); this.thighL.y += 0.075 * U;
      a.copy(hr.getWorldPosition(a)); b.copy(kr.getWorldPosition(b));
      this.thighR.copy(a).lerp(b, SEAT_ON_THIGH); this.thighR.y += 0.075 * U;
      // (TOTL's seat moves her hands before this moves her back: told where they will be before she is moved)
      if (sitW > 0 && lieW <= 0) {
        const back = SIT.rootBack * sitW * U, bx = Math.sin(this.sitYaw) * back, bz = Math.cos(this.sitYaw) * back;
        this.thighL.x += bx; this.thighL.z += bz; this.thighR.x += bx; this.thighR.z += bz;
      }
      this.thighsKnown = true;
    }
  }

  private readonly qUp = new THREE.Quaternion();
  private readonly qLie = new THREE.Quaternion();
  /**
   * LYING (GDM fastHeroine `lieOn`, LIE): her body turned from sitting on the edge (facing out of the bed) to lying along
   * it -- her head toward the pillow, her feet to the bed's foot (`spot.yaw`), face up, or rolled onto her left (side +1)
   * or right (-1) -- about her hip joints, which go from where she sits to over the spot (`hipsOver` above its top).
   */
  private layLying(body: HumanCharacter, lieW: number, spot: LieSpot): void {
    const root = body.root, hips = body.bone('hips');
    if (!hips) return;
    const e = smooth(lieW);
    // her hip joints now (sitting on the edge) and where they lie
    const H0 = hips.getWorldPosition(new THREE.Vector3());
    const side = this.sideNow, over = this.female ? LIE.hipsOver.female : LIE.hipsOver.male;
    const lift = over[0] + (over[1] - over[0]) * Math.min(1, Math.abs(side));
    const H1 = new THREE.Vector3(spot.x, this.ground + spot.y + lift, spot.z).multiplyScalar(U);
    const at = H0.clone().lerp(H1, e);
    // her turn lying: her head away from her feet (-F), her face up; rolled about her length onto a side
    const F = new THREE.Vector3(Math.sin(spot.yaw), 0, Math.cos(spot.yaw));
    const head = F.clone().negate(), up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(head, up), head, up);
    this.qLie.setFromRotationMatrix(m);
    // (incline: a sofa's arm under her head raises her upper body)
    if (spot.incline) this.qLie.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(F, up).normalize(), spot.incline));
    if (Math.abs(side) > 0.001) {
      // which way round is "her left down": the roll that takes her left (+x of her body) toward the floor
      const roll = new THREE.Quaternion().setFromAxisAngle(head, (Math.PI / 2) * side);
      const leftNow = new THREE.Vector3(1, 0, 0).applyQuaternion(this.qLie).applyQuaternion(roll);
      if (leftNow.y > 0) roll.setFromAxisAngle(head, (-Math.PI / 2) * side);
      this.qLie.premultiply(roll);
    }
    this.qUp.copy(root.quaternion);
    const local = root.worldToLocal(H0.clone());
    root.quaternion.copy(this.qUp).slerp(this.qLie, e);
    root.updateMatrix();
    // her hip joints kept where they go: her body placed round them
    const placed = local.clone().multiply(root.scale).applyQuaternion(root.quaternion);
    root.position.copy(at).sub(placed);
    root.updateMatrixWorld(true);
  }

  /**
   * A HAND REACHES A POINT (world units): her upper arm and forearm turned so her wrist comes to it, her elbow out and
   * down (a two-bone reach, as TOTL's own `reachLeg`), blended in by `w`.
   */
  /**
   * v0.3.122 her hands at the bed: a little apart across the row in front of her, each dipping in turn (half a beat
   * apart) -- pressing seeds in, or (harvest) reaching in and pulling up higher -- and creeping along the row a little.
   */
  private laySoilHands(body: HumanCharacter, s: NonNullable<HomeBody['soil']>): void {
    const hips = body.bone('hips');
    if (!hips) return;
    const h = hips.getWorldPosition(new THREE.Vector3()).divideScalar(U);
    // (the way to the soil, flat, and across it)
    let fx = s.x - h.x, fz = s.z - h.z;
    const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    // (her left, facing (fx, fz) with up +y: (fz, -fx))
    const ax = fz, az = -fx;
    const beat = 1.1, w = smooth(Math.min(1, s.w));
    // (bent forward over the bed from her lower back, so her hands reach the soil past its edge)
    const spine = body.bone('spine');
    if (spine?.parent) {
      spine.parent.updateWorldMatrix(true, false);
      const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(fz, 0, -fx), SOIL_LEAN * w);
      const pw = spine.parent.getWorldQuaternion(new THREE.Quaternion()), bw = spine.getWorldQuaternion(new THREE.Quaternion());
      spine.quaternion.copy(pw.invert().multiply(lean.multiply(bw)));
      spine.updateMatrixWorld(true);
    }
    for (const side of ['L', 'R'] as const) {
      // (her left hand on her left: across the row the way her left is)
      const k = side === 'L' ? 1 : -1, ph = (s.t / beat + (side === 'L' ? 0 : 0.5)) % 1;
      const dip = Math.sin(ph * Math.PI * 2) * 0.5 + 0.5;                  // 1 down at the soil, 0 up
      const along = Math.sin((s.t / (beat * 4)) * Math.PI * 2) * 0.08;      // (creeping along the row)
      const up = s.lift > 0 ? (1 - dip) * s.lift : (1 - dip) * 0.07;
      const x = s.x + ax * (k * 0.14 + along), z = s.z + az * (k * 0.14 + along);
      this.reachArm(body, side, new THREE.Vector3(x, s.top + 0.02 + up, z).multiplyScalar(U), w);
    }
  }

  private reachArm(body: HumanCharacter, side: 'L' | 'R', target: THREE.Vector3, w: number): void {
    const upper = body.bone(`upperArm_${side}`), lower = body.bone(`lowerArm_${side}`), hand = body.bone(`hand_${side}`);
    if (!upper || !lower || !hand) return;
    const S = upper.getWorldPosition(new THREE.Vector3()), E = lower.getWorldPosition(new THREE.Vector3()), W = hand.getWorldPosition(new THREE.Vector3());
    const goal = W.clone().lerp(target, w);
    const a = E.distanceTo(S), b = W.distanceTo(E);
    const toT = goal.clone().sub(S);
    const dist = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-3, toT.length()));
    const dir = toT.normalize();
    // (the elbow out to her side and down)
    const outward = S.clone().sub(body.root.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
    const pole = outward.multiplyScalar(0.6).add(new THREE.Vector3(0, -1, 0)).normalize();
    const p = pole.addScaledVector(dir, -pole.dot(dir));
    if (p.lengthSq() < 1e-8) return;
    p.normalize();
    const cosA = Math.max(-1, Math.min(1, (a * a + dist * dist - b * b) / (2 * a * dist)));
    const elbow = S.clone().addScaledVector(dir, a * cosA).addScaledVector(p, a * Math.sqrt(1 - cosA * cosA));
    turnBoneToward(upper, E, S, elbow);
    const E2 = lower.getWorldPosition(new THREE.Vector3()), W2 = hand.getWorldPosition(new THREE.Vector3());
    turnBoneToward(lower, W2, E2, goal);
  }

  private readonly v3 = new THREE.Vector3();

  /**
   * Her hand laid on a point with a given facing (handGoal): the turn that takes her hand's own straight fingers and
   * palm (library.ts HandRest d, n) to D and N; her wrist where that puts her palm's middle on `contact`; her arm
   * reached there (reachArm), then her hand turned, both eased by `w`.
   */
  private layHand(body: HumanCharacter, side: 'L' | 'R', g: { contact: THREE.Vector3; D: THREE.Vector3; N: THREE.Vector3; w: number }): void {
    const rest = body.handRest(side), w = smooth(g.w), hand = body.bone(rest.wrist);
    if (!hand || !hand.parent) return;
    const from = new THREE.Matrix4().makeBasis(rest.d, rest.n, new THREE.Vector3().crossVectors(rest.d, rest.n));
    const D = g.D.clone().normalize(), N = g.N.clone().addScaledVector(D, -g.N.dot(D)).normalize();
    const to = new THREE.Matrix4().makeBasis(D, N, new THREE.Vector3().crossVectors(D, N));
    const want = new THREE.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
    // (her wrist: her palm's middle, turned so and at her hand's own scale, taken back from the contact point)
    const scale = hand.getWorldScale(new THREE.Vector3()).x;
    const wrist = g.contact.clone().multiplyScalar(U).sub(rest.contact.clone().applyQuaternion(want).multiplyScalar(scale));
    this.reachArm(body, side, wrist, w);
    const parent = hand.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    hand.quaternion.slerp(parent.multiply(want), w);
    hand.updateMatrixWorld(true);
  }
  private readonly qa = new THREE.Quaternion();

  /** A bone turned about a world axis (its children with it), as TOTL's own pose layers turn them. */
  private turnWorld(bone: THREE.Object3D | undefined, axis: THREE.Vector3, angle: number): void {
    if (!bone || !bone.parent || Math.abs(angle) < 1e-5) return;
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.qa.setFromAxisAngle(axis, angle);
    bone.quaternion.copy(parent.multiply(this.qa.multiply(world)));
    bone.updateMatrixWorld(true);
  }

  /**
   * EXERCISE ON THE MAT (GDM heroine/fast/exercisePose.ts's routines, as TOTL's bones take them): march (knees up in
   * turn, arms swinging), arm circles (arms out, circling), squats (TOTL's own squat, down and up: `squat`), side bends,
   * jumping jacks (arms over the head, legs apart, a hop) and twists. Turned about her own axes: forward, her left, up.
   */
  private layExercise(body: HumanCharacter, ex: { kind: string; phase: number; w: number }): void {
    const yaw = this.facing(), w = smooth(ex.w);
    const F = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), L = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), Y = new THREE.Vector3(0, 1, 0);
    const s = Math.sin(2 * Math.PI * ex.phase), c = Math.cos(2 * Math.PI * ex.phase), up01 = 0.5 - 0.5 * Math.cos(2 * Math.PI * ex.phase);
    const late = this.female && this.bellyFront > 0.24;
    const k = (late ? 0.7 : 1) * w, deg = Math.PI / 180;
    switch (ex.kind) {
      case 'march': {
        // (her knees up in turn, her shins hanging; her arms swinging opposite)
        const l = Math.max(0, s), r = Math.max(0, -s);
        this.turnWorld(body.bone('upperLeg_L'), L, -70 * deg * l * k); this.turnWorld(body.bone('lowerLeg_L'), L, 80 * deg * l * k);
        this.turnWorld(body.bone('upperLeg_R'), L, -70 * deg * r * k); this.turnWorld(body.bone('lowerLeg_R'), L, 80 * deg * r * k);
        this.turnWorld(body.bone('upperArm_L'), L, 35 * deg * s * k); this.turnWorld(body.bone('upperArm_R'), L, -35 * deg * s * k);
        this.turnWorld(body.bone('lowerArm_L'), L, -60 * deg * k); this.turnWorld(body.bone('lowerArm_R'), L, -60 * deg * k);
        break;
      }
      case 'armCircles': {
        // (arms straight out to her sides, circling small)
        this.turnWorld(body.bone('upperArm_L'), F, (80 + 12 * s) * deg * k); this.turnWorld(body.bone('upperArm_R'), F, -(80 + 12 * s) * deg * k);
        this.turnWorld(body.bone('upperArm_L'), L, 14 * c * deg * k); this.turnWorld(body.bone('upperArm_R'), L, 14 * c * deg * k);
        break;
      }
      case 'sideBends': {
        // (one hand on her hip, the other arm over her head, bending to the side and back)
        for (const b of ['spine', 'spine2', 'chest']) this.turnWorld(body.bone(b), F, 9 * s * deg * k);
        this.turnWorld(body.bone(s > 0 ? 'upperArm_R' : 'upperArm_L'), F, (s > 0 ? -1 : 1) * 150 * Math.abs(s) * deg * k);
        break;
      }
      case 'jacks': case 'stepJacks': {
        // (arms from her sides to over her head and back; her legs apart and together; a small hop)
        const open = up01;
        this.turnWorld(body.bone('upperArm_L'), F, 160 * open * deg * k); this.turnWorld(body.bone('upperArm_R'), F, -160 * open * deg * k);
        if (ex.kind === 'jacks' && !late) {
          this.turnWorld(body.bone('upperLeg_L'), F, 13 * open * deg * k); this.turnWorld(body.bone('upperLeg_R'), F, -13 * open * deg * k);
          body.root.position.y += 0.05 * Math.abs(Math.sin(4 * Math.PI * ex.phase)) * k * U;
          body.root.updateMatrixWorld(true);
        }
        break;
      }
      case 'twists': {
        // (hands at her chest, elbows out, her upper body turning side to side from the waist)
        for (const b of ['spine', 'spine2', 'chest']) this.turnWorld(body.bone(b), Y, 12 * s * deg * k);
        this.turnWorld(body.bone('upperArm_L'), F, 70 * deg * k); this.turnWorld(body.bone('upperArm_R'), F, -70 * deg * k);
        this.turnWorld(body.bone('lowerArm_L'), Y, -110 * deg * k); this.turnWorld(body.bone('lowerArm_R'), Y, 110 * deg * k);
        break;
      }
      default: break;   // squats: TOTL's own squat, down and up (`squat`, from homesteadLife.ts)
    }
  }

  /** Her fingers closed round what the hand holds, `w` of the way (TOTL's measured finger joints: library.ts HandRest). */
  private curlFingers(body: HumanCharacter, side: 'L' | 'R', w: number): void {
    const rest = body.handRest(side);
    for (const f of rest.fingers) {
      const b = body.bone(f.bone);
      if (!b) continue;
      const angle = (f.finger === 'thumb' ? 25 : [55, 70, 45][f.joint]) * (Math.PI / 180) * w;
      b.quaternion.copy(f.rest).multiply(this.qa.setFromAxisAngle(f.axis, angle));
      b.updateMatrixWorld(true);
    }
  }

  /**
   * Her lips' front, world metres. Measured on Aurora (2026-12-13): her head bone sits about at her eyes' height in
   * the middle of her head (1.613 m on a 1.70 m body, her skull's top 1.694), and her lips are about 8.5 cm under it
   * and 8.5 cm in front of it. (`eyeWorld`, the first-person camera's point, is higher and is not used.)
   */
  mouth(out: THREE.Vector3): THREE.Vector3 {
    const head = this.ch.bone('head');
    if (!head) return out.set(this.motion.x, this.ground + 1.5, this.motion.z);
    head.getWorldPosition(out).divideScalar(U);
    const yaw = this.facing();
    return out.set(out.x + Math.sin(yaw) * 0.085, out.y - 0.085, out.z + Math.cos(yaw) * 0.085);
  }
  /** Her neck, world metres (the duvet is drawn up to it). */
  neck(out: THREE.Vector3): THREE.Vector3 {
    const n = this.ch.bone('neck') ?? this.ch.bone('head');
    if (!n) return out.set(this.motion.x, this.ground + 1.4, this.motion.z);
    return n.getWorldPosition(out).divideScalar(U);
  }
  /** Her feet's lumps for the duvet (GDM COVER_SHOE): along each foot, world [x, y, z, r] of its top, metres. */
  shoes(): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    for (const side of ['L', 'R'] as const) {
      const a = this.ch.bone(`foot_${side}`), t = this.ch.bone(`toes_${side}`);
      if (!a || !t) continue;
      const A = a.getWorldPosition(new THREE.Vector3()).divideScalar(U), T = t.getWorldPosition(new THREE.Vector3()).divideScalar(U);
      for (const share of [-0.35, 0, 0.5, 1, 1.45]) {
        const p = A.clone().lerp(T, share), r = 0.065;
        out.push([p.x, p.y + r, p.z, r]);
      }
    }
    return out;
  }
  private sampleMesh: THREE.SkinnedMesh | null = null;
  private sampleIdx: number[] = [];
  /**
   * HER SKIN AT POINTS SPREAD OVER HER, world metres (GDM fastHeroine.ts `skinSample`, for the duvet: homeCover.ts):
   * about 3,000 points of the body model drawn now, posed and shaped as now (its bones and belly). With `out` null, how many.
   */
  skinSample(out: Float32Array | null): number {
    let best: THREE.SkinnedMesh | null = null, most = 0;
    this.ch.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.visible || !o.parent?.visible) return;
      // (v0.3.103 review: never the hair -- at far detail a light hair file has more points than her body)
      const mat = (m.userData.materialName as string | undefined) ?? (m.material as THREE.Material).name;
      if (mat === 'hair' || mat === 'hair-style' || m.name === 'hair-style') return;
      const n = m.geometry.attributes.position.count;
      if (n > most) { most = n; best = m; }
    });
    if (!best) return 0;
    const mesh: THREE.SkinnedMesh = best;
    if (mesh !== this.sampleMesh) {
      this.sampleMesh = mesh;
      const n = mesh.geometry.attributes.position.count, step = Math.max(1, Math.ceil(n / 3000));
      this.sampleIdx = [];
      for (let i = 0; i < n; i += step) this.sampleIdx.push(i);
    }
    if (!out) return this.sampleIdx.length;
    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();
    const v = this.v3;
    let k = 0;
    for (const i of this.sampleIdx) {
      if (k + 3 > out.length) break;
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld).divideScalar(U);
      out[k++] = v.x; out[k++] = v.y; out[k++] = v.z;
    }
    return k / 3;
  }

  /** The drawn body's waist height point, world metres (the thought bubble over them, the camera's look). */
  headPoint(out: THREE.Vector3): THREE.Vector3 {
    const h = this.ch.headWorld(out);
    if (!h) return out.set(this.motion.x, this.ground + 1.8, this.motion.z);
    return out.divideScalar(U);
  }

  dispose(): void { this.ch.root.removeFromParent(); this.ch.dispose(); }
}

/** Turns `bone` (about its own joint at `from`) so the child joint now at `childNow` points toward `toward` (world). */
function turnBoneToward(bone: THREE.Bone, childNow: THREE.Vector3, from: THREE.Vector3, toward: THREE.Vector3): void {
  const q = new THREE.Quaternion().setFromUnitVectors(childNow.clone().sub(from).normalize(), toward.clone().sub(from).normalize());
  const world = new THREE.Quaternion(); bone.getWorldQuaternion(world);
  const parent = new THREE.Quaternion(); bone.parent!.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert().multiply(q.multiply(world)));
  bone.updateMatrixWorld(true);
}

/** (GDM main.ts `wrap`, kept here for the run) */
export const wrapAngle = wrap;
