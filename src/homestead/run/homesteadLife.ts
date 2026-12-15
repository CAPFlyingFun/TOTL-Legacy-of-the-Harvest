/* =====================================================================
   homestead/run/homesteadLife.ts — WHAT THEIR HANDS AND BODIES DO WHILE THEIR MIND HAS THEM AT SOMETHING
   (TOTL Homestead, 2026-12-13; GDM world/home/homeLife.ts, as TOTL's body can play it).

   Their mind already walks them, sits them and lays them down (homeMindBody.ts, homeBody.ts). This plays the rest of
   GDM's home life on TOTL's own Nathan and Aurora, one for each, stepped each frame just before their body is drawn:

     EATING AND DRINKING  GDM's own props (world/home/homeProps.ts, made in code): the item taken out of the fridge or
                          pantry in her right hand; a full meal's plate laid on the table in front of her chair and its
                          fork in her hand; a glass at a sink. In CYCLES while the mind eats (GDM EAT): up to her lips,
                          a bite or a sip, back down to rest in front of her, chewing between; the food goes as the mind
                          eats it (`mealShare`). Done, the props are let go.
     EXERCISE             on the open floor, GDM's routines in turn (exercisePose.ts ROUTINES: march, arm circles,
                          squats, side bends, jumping jacks, twists), each for EXERCISE.routineSeconds, gentler late in a
                          pregnancy; laid on her bones by homeBody.ts `layExercise`.
     THE DUVET            GDM's own duvet (world/home/homeCover.ts): turned back as she lies down, drawn up over her once
                          she lies, laid over her skin as it is now (her pose, her belly), thrown back as she gets up.
     THE SHOWER           water falling from the shower head over her while she showers.

   NOT (yet) GDM's: the wrist's turn round what a hand holds (TOTL's hand keeps its own), washing her hands at the
   sink, the belt and guns at the nightstand (TOTL's Sterlings wear none), her skin wet after the shower.
   ===================================================================== */
import * as THREE from 'three';
import type { Mind } from '../mind/mind';
import type { HomeMindBody } from '../world/home/homeMindBody';
import type { HomeLayout } from '../world/home/homeLayout';
import type { SmartObject } from '../mind/types';
import { Cover, type CoverBody } from '../world/home/homeCover';
import { isMeal, makeForkProp, makeProp, type Prop } from '../world/home/homeProps';
import { SHOWER_HEAD_Y } from '../world/home/homeScene';
import type { HomeBody } from './homeBody';
import { UNITS_PER_METRE as U } from '../../characters/humanMath';

/** GAME TUNING (GDM homeLife.ts EAT, the parts used here): the pace of a bite or a sip, seconds. */
export const EAT = { first: 1.0, up: 0.9, bite: 0.6, sip: 2.2, down: 0.8, chew: [2.5, 4.5] as const, pause: [2.0, 3.5] as const } as const;
/** GDM exercisePose.ts ROUTINES: each routine's loop (seconds; slower late in a pregnancy), in order. */
const ROUTINES: readonly { kind: string; loop: number; loopLate: number }[] = [
  { kind: 'march', loop: 1.2, loopLate: 1.5 }, { kind: 'armCircles', loop: 1.4, loopLate: 1.6 }, { kind: 'squats', loop: 3.0, loopLate: 4.0 },
  { kind: 'sideBends', loop: 5.0, loopLate: 6.0 }, { kind: 'jacks', loop: 1.1, loopLate: 2.2 }, { kind: 'twists', loop: 3.0, loopLate: 3.6 },
];
/** GDM exercisePose.ts EXERCISE: each routine this long, real seconds, and the change to the next. */
const EXERCISE = { routineSeconds: 24, changeSeconds: 0.8 } as const;
/** The activities that eat or drink. */
const EATING = new Set(['eatMeal', 'snack', 'eatItem', 'drink']);
/** A table's top (homesteadScene.ts TABLE_TOP), metres. */
const TABLE_TOP = 0.76;
/** v0.3.122 a raised bed's soil, metres over the ground (career/farmBeds.ts SOIL_TOP): her hands go down to it */
const SOIL_HANDS_TOP = 0.39;
/** GDM homeLife.ts LOOK_UP_FROM: from this far on the way up (0 at rest, 1 at their lips) they look ahead, not at it. */
const LOOK_UP_FROM = 0.3;
const between = (a: readonly [number, number]): number => a[0] + Math.random() * (a[1] - a[0]);

/** GDM homeLife.ts `duvetColour`: a bed's own colour from its tags, else a double's blue, a single's in turn. */
function duvetColour(layout: HomeLayout, bed: SmartObject): number {
  const own = bed.tags?.find((t) => t.startsWith('duvet:#'));
  if (own) return parseInt(own.slice(7), 16);
  if (bed.tags?.includes('double')) return 0x5b7fa6;
  const guests = layout.objects.filter((o) => o.type === 'bed' && !o.tags?.includes('double'));
  return guests.indexOf(bed) % 2 === 0 ? 0x7d6aa6 : 0x5f9c84;
}

export class HomesteadLife {
  // eating
  /** what she holds (a snack, a glass), or a full meal's fork; and a full meal's plate on the table */
  private prop: Prop | null = null;
  private fork: Prop | null = null;
  private plate: Prop | null = null;
  private eatingKey = '';
  private bitePhase: 'first' | 'up' | 'at' | 'down' | 'rest' = 'first';
  /** v0.3.115 where their head looks while they eat (GDM homeLife.ts `look`), this frame: world metres */
  private readonly lookAt = new THREE.Vector3();
  private looking = false;
  private biteLeft: number = EAT.first;
  // exercise
  private exT = 0;
  private exW = 0;
  // the duvet
  private cover: Cover | null = null;
  private coverBed: SmartObject | null = null;
  private coverHips = { x: 0, z: 0 };
  private lastSide = 0;
  // the shower
  private water: THREE.InstancedMesh | null = null;
  private spray: THREE.Mesh | null = null;
  private readonly drops: { x: number; y: number; z: number; v: number }[] = [];
  private readonly m4 = new THREE.Matrix4();

  constructor(
    private readonly body: HomeBody,
    private readonly mind: Mind,
    private readonly mb: HomeMindBody,
    private readonly layout: HomeLayout,
    /** where things laid down go (the world, metres) */
    private readonly world: THREE.Object3D,
  ) {}

  /**
   * v0.3.115 GDM homeLife.ts `lookPoint`: where their head looks while their hands are at work (the food in their hand
   * or on the plate between bites, ahead over it as it comes up): homesteadRun.ts `thingLook` turns their head there, and
   * first person the view. False: nowhere in particular.
   */
  lookPoint(out: THREE.Vector3): boolean {
    if (!this.looking) return false;
    out.copy(this.lookAt);
    return true;
  }

  /** One frame, before their body is drawn. */
  step(dt: number): void {
    this.looking = false;
    this.stepEat(dt);
    this.stepExercise(dt);
    this.stepCover(dt);
    this.stepShower(dt);
  }

  // ---- EATING AND DRINKING ---------------------------------------------------------------------------------------------

  private stepEat(dt: number): void {
    const b = this.body, step = this.mind.step, act = this.mind.activity;
    const eatingNow = !!act && EATING.has(act) && step?.kind === 'work' && !!this.mb.prop;
    if (!eatingNow) {
      if (this.prop || this.fork) this.letGo();
      b.handGoal.R.w = Math.max(0, b.handGoal.R.w - dt / EAT.down);
      b.fingerCurl.R = Math.max(0, b.fingerCurl.R - dt / 0.4);
      return;
    }
    // (a new thing to eat or drink: its prop made; a full meal's plate laid on the table in front of her, its fork in hand)
    const item = act === 'drink' ? null : this.mind.mealItem;
    const key = `${act}|${item}|${this.mb.prop}`;
    const yaw = b.facing(), hips = this.hips(new THREE.Vector3());
    const F = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), L = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), UP = new THREE.Vector3(0, 1, 0);
    if (key !== this.eatingKey) {
      this.letGo();
      this.eatingKey = key;
      const prop = makeProp(item);
      if (isMeal(item) && b.sitShare() > 0.5) {
        this.plate = prop;
        prop.object.position.copy(hips).addScaledVector(F, b.bellyFront + 0.24).setY(b.ground + TABLE_TOP + 0.005);
        prop.object.rotation.y = yaw;
        this.fork = makeForkProp();
        this.world.add(this.fork.object);
      } else {
        this.prop = prop;
      }
      this.world.add(prop.object);
      // (a glass and its water are see-through: drawn after the characters, as the house's glass is)
      for (const p of [prop, this.fork]) p?.object.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m?.transparent) o.layers.set(2);
      });
      this.bitePhase = 'first'; this.biteLeft = EAT.first;
    }
    (this.plate ?? this.prop)?.eaten(this.mind.mealShare);
    // THE BITES: up to her lips, a bite or a sip, back down, chewing between (GDM `stepBites`)
    this.biteLeft -= dt;
    if (this.biteLeft <= 0) {
      const sip = act === 'drink' || this.prop?.use === 'sip' || this.prop?.use === 'straw';
      switch (this.bitePhase) {
        case 'first': case 'rest': this.bitePhase = 'up'; this.biteLeft = EAT.up; break;
        case 'up': this.bitePhase = 'at'; this.biteLeft = sip ? EAT.sip : EAT.bite; break;
        case 'at': this.bitePhase = 'down'; this.biteLeft = EAT.down; break;
        case 'down': this.bitePhase = 'rest'; this.biteLeft = between(sip ? EAT.pause : EAT.chew); break;
      }
    }
    const toLips = this.bitePhase === 'up' ? 1 - this.biteLeft / EAT.up : this.bitePhase === 'at' ? 1 : this.bitePhase === 'down' ? this.biteLeft / EAT.down : 0;
    const t = toLips * toLips * (3 - 2 * toLips);
    // WHERE WHAT SHE HOLDS GOES (homeProps.ts's frame: +Y its top, -Z toward her, +X her left). AT HER LIPS: its bite
    // point on her lips, tipped toward her by its tilt (a glass more as it empties). AT REST: in front of her, upright
    // (her fork over her plate, its tines down into the food).
    const held = this.fork ?? this.prop;
    if (!held) return;
    const tiltDeg = held.tilt[0] + (held.tilt[1] - held.tilt[0]) * this.mind.mealShare;
    const qLips = this.frame(L, UP, F).premultiply(new THREE.Quaternion().setFromAxisAngle(L, -tiltDeg * Math.PI / 180));
    const mouth = b.mouth(new THREE.Vector3());
    const atLips = mouth.clone().sub(held.bite.clone().applyQuaternion(qLips));
    let qRest: THREE.Quaternion, atRest: THREE.Vector3;
    if (this.fork && this.plate) {
      // (its tines in the food, its handle rising back toward her hand: turned round, the handle 55 degrees up)
      const Z = F.clone().multiplyScalar(-0.57).addScaledVector(UP, 0.82).normalize(), X = L.clone().negate();
      qRest = this.frame(X, new THREE.Vector3().crossVectors(Z, X), Z);
      atRest = this.plate.object.position.clone().addScaledVector(UP, 0.035).sub(held.bite.clone().applyQuaternion(qRest));
    } else {
      qRest = this.frame(L, UP, F);
      const front = hips.clone().addScaledVector(F, b.bellyFront * 0.6 + 0.26).addScaledVector(L, -0.1);
      front.y += b.sitShare() > 0.5 ? 0.2 : 0.14;
      atRest = front.sub(held.grip.at.clone().applyQuaternion(qRest));
    }
    held.object.position.copy(atRest).lerp(atLips, t);
    held.object.quaternion.copy(qRest).slerp(qLips, t);
    held.object.updateMatrixWorld(true);
    // v0.3.115 WHERE THEY LOOK (GDM homeLife.ts, LOOK_UP_FROM): at rest and setting off, at the food -- what they hold,
    //   or on the plate where the fork goes in; on its way up and at their lips, their head comes up, looking ahead
    //   over it (bowed to look at it, the bite came up under their chin)
    if (toLips < LOOK_UP_FROM) {
      if (this.fork && this.plate) this.lookAt.copy(this.plate.object.position).addScaledVector(UP, 0.035);
      else this.lookAt.setFromMatrixPosition(held.object.matrixWorld).add(held.grip.at.clone().applyQuaternion(held.object.quaternion));
    } else {
      const eye = b.ch.eyeWorld(new THREE.Vector3());
      if (eye) this.lookAt.copy(eye.divideScalar(U)).addScaledVector(F, 1.5).addScaledVector(UP, -0.25);
      else this.lookAt.copy(mouth).addScaledVector(F, 1.5).addScaledVector(UP, -0.25);
    }
    this.looking = true;
    // HER RIGHT HAND ON ITS GRIP: her palm facing in (her left, square to the grip's line), on the grip's near side, her
    // fingers round the far side (forward on an upright thing, down under a lying one).
    const grip = held.grip.at.clone().applyQuaternion(held.object.quaternion).add(held.object.position);
    const axis = held.grip.axis.clone().applyQuaternion(held.object.quaternion).normalize();
    // (her palm: a glass's from her right and a little in front, facing back toward her; a snack's from in front of it,
    // facing her; a fork's handle from her right, facing in. Her wrist so comes out to her right, clear of her face.)
    const fork = held.use === 'fork';
    const face = fork ? L.clone() : held.use === 'bite' ? L.clone().multiplyScalar(0.4).sub(F) : L.clone().sub(F);
    const N = face.addScaledVector(axis, -face.dot(axis)).normalize();
    const D = new THREE.Vector3().crossVectors(axis, N);
    if (D.dot(fork ? F.clone().addScaledVector(UP, -0.5) : F.clone().add(L)) < 0) D.negate();
    const goal = b.handGoal.R;
    goal.contact.copy(grip).addScaledVector(N, -(held.grip.radius + 0.004));
    goal.D.copy(D); goal.N.copy(N);
    goal.w = Math.min(1, goal.w + dt / 0.6);
    // (her fingers closed round it: more round a thin handle, less round an apple)
    const curl = Math.max(0.35, Math.min(0.9, 0.95 - held.grip.radius * 9));
    b.fingerCurl.R = Math.min(curl, b.fingerCurl.R + dt / 0.4);
  }

  /** A turn whose own X, Y, Z are these (unit, at right angles). */
  private frame(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): THREE.Quaternion {
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  /** Her hips' joint, world metres (her middle, as the mind's seats are measured). */
  private hips(out: THREE.Vector3): THREE.Vector3 {
    const h = this.body.ch.bone('hips');
    return h ? h.getWorldPosition(out).divideScalar(U) : out.set(this.body.motion.x, this.body.ground + 1, this.body.motion.z);
  }

  private letGo(): void {
    for (const p of [this.prop, this.fork, this.plate]) { if (!p) continue; p.object.removeFromParent(); p.dispose(); }
    this.prop = null; this.fork = null; this.plate = null; this.eatingKey = '';
  }

  // ---- EXERCISE ----------------------------------------------------------------------------------------------------------

  /** v0.3.122 her hands to the bed's soil while she works it, and back as she stands */
  private stepSoil(dt: number, farming: boolean): void {
    const b = this.body, step = this.mind.step, look = farming && step?.kind === 'work' ? step.look : null;
    if (look) {
      const what = step?.kind === 'work' ? step.what : '';
      if (!b.soil) b.soil = { x: look.x, z: look.z, top: b.ground + SOIL_HANDS_TOP, w: 0, t: 0, lift: /harvest/i.test(what) ? 0.16 : 0 };
      b.soil.x = look.x; b.soil.z = look.z;
      // (in once she is down: the squat takes about half a second)
      b.soil.t += dt;
      if (b.soil.t > 0.4) b.soil.w = Math.min(1, b.soil.w + dt / 0.5);
    } else if (b.soil) {
      b.soil.w -= dt / 0.4;
      b.soil.t += dt;
      if (b.soil.w <= 0) b.soil = null;
    }
  }

  private stepExercise(dt: number): void {
    const b = this.body, on = this.mind.activity === 'exercise' && this.mind.step?.kind === 'work';
    this.exW = on ? Math.min(1, this.exW + dt / EXERCISE.changeSeconds) : Math.max(0, this.exW - dt / EXERCISE.changeSeconds);
    // (v0.3.122 at a raised bed, planting or harvesting: crouched down to the soil -- TOTL's own squat -- and her hands
    //  in it: homeBody.ts `soil`)
    const farming = this.mind.activity === 'farm' && this.mind.step?.kind === 'work';
    this.stepSoil(dt, farming);
    if (this.exW <= 0) { b.exercise = null; b.squat = farming; this.exT = 0; return; }
    if (on) this.exT += dt;
    const late = b.female && b.bellyFront > 0.24;
    const r = ROUTINES[Math.floor(this.exT / EXERCISE.routineSeconds) % ROUTINES.length];
    const inR = this.exT % EXERCISE.routineSeconds;
    // (each routine eased in and out over the change between them)
    const edge = Math.min(1, inR / EXERCISE.changeSeconds, (EXERCISE.routineSeconds - inR) / EXERCISE.changeSeconds);
    const loop = late ? r.loopLate : r.loop;
    b.exercise = { kind: r.kind, phase: (inR / loop) % 1, w: this.exW * edge };
    b.squat = r.kind === 'squats' && on && ((inR / loop) % 1) < 0.5;
  }

  // ---- THE DUVET (GDM homeLife.ts `stepCover`) ---------------------------------------------------------------------------

  private stepCover(dt: number): void {
    const b = this.body, bedNow = this.mb.bedNow;
    const lie = b.lieShare(), sit = b.sitShare();
    if (bedNow) { this.coverBed = bedNow.object; this.coverHips = { x: bedNow.hips.x, z: bedNow.hips.z }; }
    const bed = bedNow?.object ?? (lie > 0 || sit > 0 ? this.coverBed : null);
    const side = b.lyingSide, turning = Math.abs(side - this.lastSide) > 1e-4;
    this.lastSide = side;
    const step = this.mind.step;
    const gettingUp = !bedNow || (step?.kind === 'pose' && step.motion === 'stand');
    // (a sofa is dozed on without a duvet)
    if (!bed || bed.type !== 'bed') { if (this.cover) this.cover.group.visible = false; return; }
    if (!this.cover || this.cover.group.name !== `cover ${bed.id}`) {
      this.cover?.group.removeFromParent();
      this.cover?.dispose();
      const c = Math.cos(bed.facing), s = Math.sin(bed.facing);
      const lx = (this.coverHips.x - bed.at.x) * c - (this.coverHips.z - bed.at.z) * s;
      const double = !!bed.tags?.includes('double');
      this.cover = new Cover(bed, double ? (lx >= 0 ? 1 : -1) : 0, duvetColour(this.layout, bed));
      this.world.add(this.cover.group);
    }
    const show = !!bedNow || lie > 0 || sit > 0;
    const body: CoverBody = {
      skinSample: (out) => b.skinSample(out),
      neck: (o) => b.neck(o),
      shoes: () => b.shoes(),
    };
    this.cover.update(dt, show, lie, gettingUp, turning, body, this.coverHips);
  }

  // ---- THE SHOWER ----------------------------------------------------------------------------------------------------------

  private stepShower(dt: number): void {
    const on = this.mind.activity === 'shower' && this.mind.step?.kind === 'work';
    const shower = on ? this.mind.thing : null;
    if (!shower) { if (this.water) this.water.visible = false; if (this.spray) this.spray.visible = false; return; }
    if (!this.water) {
      // (streaks of falling water, and a faint cone of spray from the head: both see-through, drawn after the characters)
      const m = new THREE.MeshBasicMaterial({ color: 0xa8dcff, transparent: true, opacity: 0.55, depthWrite: false });
      this.water = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.005, 0.14, 2, 6), m, 140);
      this.water.frustumCulled = false;
      this.water.layers.set(2);   // (as the house's glass is: homesteadRun.ts SEE_THROUGH_LAYER)
      this.world.add(this.water);
      for (let i = 0; i < 140; i++) this.drops.push({ x: 0, y: -1, z: 0, v: 0 });
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.3, 1, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xc8ecff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
      cone.layers.set(2);
      this.spray = cone;
      this.world.add(cone);
    }
    this.water.visible = true;
    // the shower's head: over where she stands in it, a little behind her (the Homestead's own round shower has its
    // head over its middle, where her mind stands her: homesteadLayout.ts, the slot 'in')
    const yaw = this.body.facing();
    const hx = this.body.motion.x - Math.sin(yaw) * 0.08, hz = this.body.motion.z - Math.cos(yaw) * 0.08, hy = this.body.ground + SHOWER_HEAD_Y;
    const fall = hy - this.body.ground;
    this.spray!.visible = true;
    this.spray!.scale.set(1, fall, 1);
    this.spray!.position.set(hx, this.body.ground + fall / 2, hz);
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.v += 9.8 * dt; d.y -= d.v * dt;
      if (d.y < this.body.ground + 0.02) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 0.22;
        d.x = hx + Math.cos(a) * r; d.z = hz + Math.sin(a) * r; d.y = hy - Math.random() * 1.8; d.v = 1 + Math.random() * 2;
      }
      this.water.setMatrixAt(i, this.m4.makeTranslation(d.x, d.y, d.z));
    }
    this.water.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.letGo();
    this.cover?.group.removeFromParent(); this.cover?.dispose(); this.cover = null;
    for (const m of [this.water, this.spray]) { if (!m) continue; m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.water = null; this.spray = null;
  }
}
