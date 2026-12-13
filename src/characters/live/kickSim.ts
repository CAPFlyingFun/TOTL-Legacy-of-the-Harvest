// characters/live/kickSim.ts
// ------------------------------------------------------------
// v0.3.58 THE GAME'S OWN KICKS AND BREATHING (Joshua: "maybe add a few random points along the belly that can from
// 0-200% so even if live it off, it can still randomly simulate a kick and trigger the hand moment and look").
//
//   • KICKS whenever her live body isn't giving them (a frozen character; yours while she moves, or after the FPS
//     safety net): from 40 % belly while she is pregnant (the builder's own rule), every few seconds (more often the
//     bigger her belly), at a random spot on the front of her belly, the same smooth bump the builder's kicks make
//     (liveSkin.ts kickMaterial), up and back down in about half a second; now and then a second one right after.
//     Each one is told to her (`onKick`): her hand may go to it and she may look down (humanCharacter.ts).
//   • BREATHING for every one of them (frozen or live: her drawn shape doesn't move by itself): her chest and belly
//     rise a few millimetres and back, slower standing, quicker moving (liveSkin.ts kickMaterial).
// Every number marked GAME TUNING.
// ------------------------------------------------------------
import { stomachGiveMl } from '@ccbs/actor/abdominalOrgans';
import * as THREE from 'three';
import { LIVE_KICKS, type LiveSkin } from './liveSkin';
import { BREATH } from './breath';

/** GAME TUNING (seconds, metres, belly %). */
export const KICK_SIM = {
  /** kicks from this belly, while pregnant (the builder's own) */
  fromBelly: 40,
  /** seconds between kicks at 100 % (least, most); a 200 % belly kicks about twice as often, a 40 % one half */
  everyLeast: 6, everyMost: 16,
  /** a kick's height on her skin (least, most, metres at 100 %) and its width */
  outLeast: 0.006, outMost: 0.016, wide: 0.035,
  /** its rise, hold and fall (s) */
  rise: 0.12, hold: 0.14, fall: 0.38,
  /** the chance a second one follows, and how soon after (s) */
  againChance: 0.3, againAfter: 0.5,
  /** where on her belly (her rest frame: y up from the floor, z forward): height band and how far round her front */
  low: 0.82, high: 1.16, round: 0.75,
  /** BREATHING: a breath's length standing and moving (s), and how far her chest and belly rise (m) */
  breathStill: 4.2, breathMoving: 2.6, chest: 0.0035, belly: 0.0028,   // (× BREATH.scale: v0.3.63)
} as const;

/** v0.3.99 what her breathing takes from her vitals (GDM heroine/fast/skinBreath.ts `BreathNow`; vitals/heroineVitals.ts reading) */
export interface BreathVitals {
  /** her breath this instant: 0 all out .. 1 all in */
  readonly breath: number;
  /** how much air a whole breath takes now, litres */
  readonly breathLitres: number;
  /** breaths a minute */
  readonly breathsPerMinute: number;
  /** v0.3.100 what is in her stomach, millilitres (food and water together: GDM skinBreath.ts `BreathNow.stomachMl`) */
  readonly stomachMl?: number;
  /** v0.3.100 how far her belly draws in with her stomach nearly empty, millilitres of room (GDM `bellyShrinkMl`) */
  readonly bellyShrinkMl?: number;
}
/**
 * v0.3.99 GDM fastHeroine.ts REST_BREATH: a quiet breath at rest, half a litre -- the breath TOTL's chest and belly rise
 * (KICK_SIM.chest, .belly) stand for; a deeper one rises as much more (GDM skinBreath.ts: her move is the air in her).
 */
export const REST_BREATH_LITRES = 0.5;
/**
 * v0.3.100 GDM skinBreath.ts `swept.full`: the volume (cubic metres) her belly's full-stomach move sweeps for each metre
 * it stands out, which GDM measures off its own skin; TOTL's live skin is not swept, so ESTIMATED: the band's height
 * (FULL_BAND, 0.34 m) by about half a front's 0.35 m width, weighted by its rise and fall (about 0.5): 0.06 m^2.
 * A stomach 300 mL past its room puts her belly out 5 mm.
 */
export const FULL_SWEPT_M2 = 0.06;

interface Kick { slot: number; t: number; out: number; at: THREE.Vector4; dir: THREE.Vector4; vertex: number }
const between = (a: number, b: number) => a + Math.random() * (b - a);

export class KickSim {
  private kicks: Kick[] = [];
  private wait = between(2, 6);
  private spots: Uint32Array | null = null;
  private spotsFor = '';
  private breath = Math.random();
  private liveWas = new Float32Array(LIVE_KICKS);
  /** told of each kick as it begins: her body's point there (for her hand) and the bump's place and way out (rest frame) */
  onKick: ((vertex: number, at: THREE.Vector3, out: THREE.Vector3) => void) | null = null;

  constructor(private readonly skin: LiveSkin) {}

  /**
   * Each frame. `own`: her live body gives the kicks now (the game's own wait); `moving`: for her breathing's pace.
   * `look` (pregnant, belly %) and `shapeKey` (changes when her drawn shape does: the belly's spots found again).
   */
  update(dt: number, own: boolean, moving: boolean, pregnant: boolean, belly: number, shapeKey: string, vitals?: BreathVitals): void {
    const s = this.skin;
    // breathing (always)
    if (vitals) {
      // v0.3.99 FROM HER VITALS (GDM fastHeroine.ts `setVitals` -> skinBreath.ts `set`): where she is in her breath is
      //   her vitals' own (`breath`, at their `breathsPerMinute`), and how far her chest and belly rise is the air in her
      //   (`breathLitres x breath`): TOTL's rise is a quiet 0.5 L breath's, so it scales by breathLitres / 0.5
      const deep = vitals.breathLitres / REST_BREATH_LITRES;
      // v0.3.100 and her stomach's contents beyond its room (GDM skinBreath.ts `set`: `stomachGiveMl(stomachMl) -
      //   bellyShrinkMl`, over the volume a metre of her belly's move sweeps: FULL_SWEPT_M2) -- her belly fuller after a meal
      const roomMl = stomachGiveMl(vitals.stomachMl ?? 0) - (vitals.bellyShrinkMl ?? 0);
      s.breath.value.set(Math.max(0, Math.min(1, vitals.breath)), KICK_SIM.chest * BREATH.scale * deep, KICK_SIM.belly * BREATH.scale * deep, (roomMl * 1e-6) / FULL_SWEPT_M2);
    } else {
      this.breath = (this.breath + dt / (moving ? KICK_SIM.breathMoving : KICK_SIM.breathStill)) % 1;
      s.breath.value.set(0.5 - 0.5 * Math.cos(this.breath * Math.PI * 2), KICK_SIM.chest * BREATH.scale, KICK_SIM.belly * BREATH.scale, 0);
    }
    if (own) {
      // her live body's own kicks: each new one told to her too (the nearest point of her belly's front to it)
      this.kicks.length = 0;
      if (shapeKey !== this.spotsFor) { this.spots = this.findSpots(); this.spotsFor = shapeKey; }
      for (let k = 0; k < LIVE_KICKS; k++) {
        const w = s.kickAt.value[k].w;
        if (w > 0 && this.liveWas[k] <= 0) this.tellNearest(s.kickAt.value[k]);
        this.liveWas[k] = w;
      }
      return;
    }
    this.liveWas.fill(0);
    // the kicks under way
    for (let i = this.kicks.length - 1; i >= 0; i--) {
      const k = this.kicks[i];
      k.t += dt;
      const { rise, hold, fall } = KICK_SIM, t = k.t;
      const e = t < rise ? t / rise : t < rise + hold ? 1 : Math.max(0, 1 - (t - rise - hold) / fall);
      const smooth = e * e * (3 - 2 * e);
      s.kickAt.value[k.slot].set(k.at.x, k.at.y, k.at.z, k.out * smooth);
      s.kickDir.value[k.slot].copy(k.dir);
      if (t >= rise + hold + fall) { s.kickAt.value[k.slot].w = 0; this.kicks.splice(i, 1); }
    }
    for (let slot = 0; slot < LIVE_KICKS; slot++) if (!this.kicks.some(k => k.slot === slot)) s.kickAt.value[slot].w = 0;
    if (!pregnant || belly < KICK_SIM.fromBelly) { this.wait = between(2, 6); return; }
    // the next one
    this.wait -= dt;
    if (this.wait > 0) return;
    const pace = Math.max(0.5, Math.min(2, belly / 100));
    this.wait = between(KICK_SIM.everyLeast, KICK_SIM.everyMost) / pace;
    if (shapeKey !== this.spotsFor) { this.spots = this.findSpots(); this.spotsFor = shapeKey; }
    this.kick(belly);
    if (Math.random() < KICK_SIM.againChance) this.wait = Math.min(this.wait, KICK_SIM.againAfter + Math.random() * 0.4);
  }

  /** The points on the front of her belly (her rest frame), found on her drawn shape. */
  private findSpots(): Uint32Array {
    const s = this.skin, P = s.body.geometry.getAttribute('position') as THREE.BufferAttribute, M = s.toRest, v = new THREE.Vector3();
    const n = P.count, xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n);
    let front = -Infinity;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); xs[i] = v.x; ys[i] = v.y; zs[i] = v.z;
      if (v.y > KICK_SIM.low && v.y < KICK_SIM.high && v.z > front) front = v.z;
    }
    const kept: number[] = [];
    for (let i = 0; i < n; i++) {
      if (ys[i] < KICK_SIM.low || ys[i] > KICK_SIM.high || zs[i] < front - 0.12) continue;
      // (on her front, within the belly's round: not her sides or her back)
      const a = Math.atan2(xs[i], zs[i] + 0.05);
      if (Math.abs(a) < KICK_SIM.round) kept.push(i);
    }
    return Uint32Array.from(kept);
  }

  private kick(belly: number): void {
    const s = this.skin, spots = this.spots;
    if (!spots || !spots.length) return;
    const slot = [0, 1, 2].find(q => !this.kicks.some(k => k.slot === q)) ?? 0;
    this.kicks = this.kicks.filter(k => k.slot !== slot);
    const vertex = spots[Math.floor(Math.random() * spots.length)];
    const g = s.body.geometry, M = s.toRest;
    const at = new THREE.Vector3().fromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute, vertex).applyMatrix4(M);
    const out = new THREE.Vector3().fromBufferAttribute(g.getAttribute('normal') as THREE.BufferAttribute, vertex).transformDirection(M);
    const size = Math.pow(Math.max(0.4, belly / 100), 0.7);
    const k: Kick = { slot, t: 0, out: between(KICK_SIM.outLeast, KICK_SIM.outMost) * size, at: new THREE.Vector4(at.x, at.y, at.z, 0), dir: new THREE.Vector4(out.x, out.y, out.z, KICK_SIM.wide * (0.85 + Math.random() * 0.3)), vertex };
    this.kicks.push(k);
    this.onKick?.(vertex, at, out);
  }

  private tellNearest(at: THREE.Vector4): void {
    const spots = this.spots, s = this.skin;
    if (!spots || !spots.length || !this.onKick) return;
    const P = s.body.geometry.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
    let best = -1, bd = Infinity;
    for (let i = 0; i < spots.length; i += 3) {   // (every third: near enough for a hand)
      v.fromBufferAttribute(P, spots[i]).applyMatrix4(s.toRest);
      const d = (v.x - at.x) ** 2 + (v.y - at.y) ** 2 + (v.z - at.z) ** 2;
      if (d < bd) { bd = d; best = spots[i]; }
    }
    if (best >= 0) this.onKick(best, new THREE.Vector3(at.x, at.y, at.z), new THREE.Vector3());
  }

  /** (tests) how many of the game's own kicks show now */
  get kicking(): number { return this.kicks.length; }
}
