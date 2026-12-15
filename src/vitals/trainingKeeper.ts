// ============================================================================
// trainingKeeper.ts -- EACH CHARACTER'S TRAINING KEPT ON THE PHONE, AND ITS CUES (Joshua, 2026-11-28: training earned
// by doing, "like how we have in Beyond Extinction"; the training itself is vitals/training.ts, pure numbers).
//
// The game makes one keeper and hands it each character's vitals as they are made (`attach`): it gives each their own
// Training (Mary's and John's apart), loaded from the phone ('gdm.training.mary', 'gdm.training.john'), and
// HeroineVitals trains it every step from what that character does, played or standing by. Once a frame (`frame`)
// the keeper:
//   - writes each training back to the phone now and then (every `SAVE_EVERY` seconds when it has grown, and as the
//     page is hidden or left), never every frame;
//   - turns their level-ups into the quiet cue ("💪 Mary's endurance improved"), at most one every few seconds
//     (VITALS_TUNING.training.cueGap), handed to the game to show (`onCue`);
//   - tells Settings -> TEST TOOLS the played character's four values a few times a second (`onShow`), so its sliders
//     show them live.
// TEST TOOLS can also SET one of the played character's four (`set`), the TRAINING SPEED (`speed`: 1x, 10x, 100x, to
// watch the curve) and RESET everyone's training (`reset`).
//
// OLD KEYS KEPT WORKING: the TEST TOOLS sliders' own settings ('gdm.trainFitness' and the others, 0-100, for both
// characters, 2026-11-25) start a character's training once, if nothing is saved for them yet; and on a test page the
// address (`?fitness=`, `?endurance=`, `?recovery=`, `?strength=`) sets both characters' training for that visit,
// which is then NOT saved (a test page never overwrites the real training).
//
// v0.3.119 EACH CAREER ITS OWN (Trello C1.5): while a career is played, a character's training is kept under
// 'totl-career-<slot>-training.<name>' (career/league/careerScope.ts); the menus and Test Battle keep 'gdm.training.'.
// When a career opens or is left, everything kept is written where it came from and let go, so the next attach reads
// the right one.
// ============================================================================

import { DISCIPLINES, Training, TrainingCues, type Discipline, type TrainingSave } from './training';
import type { HeroineVitals } from './heroineVitals';
import { careerScope, onCareerScope, scopedKey, SCOPED_NAMES } from '../career/league/careerScope';

/** Where a character's training is kept: this and their name in small letters ('gdm.training.mary', 'gdm.training.john'). */
export const TRAINING_KEY = 'gdm.training.';
/** Real seconds between saves while a training is growing. */
const SAVE_EVERY = 15;
/** Seconds between telling Settings the played character's values (4 times a second). */
const SHOW_EVERY = 0.25;
/** The TEST TOOLS sliders' own setting keys (0-100) and the test pages' address names, each discipline's. */
const OLD_KEYS: Readonly<Record<Discipline, string>> = { fitness: 'gdm.trainFitness', endurance: 'gdm.trainEndurance', recovery: 'gdm.trainRecovery', strength: 'gdm.trainStrength' };
const ADDRESS_NAMES: Readonly<Record<Discipline, string>> = { fitness: 'fitness', endurance: 'endurance', recovery: 'recovery', strength: 'strength' };

/** The name a character's training goes by: Blaze is Mary (v0.2.158: Mary "Blaze" Fisher), John is John. */
export const trainedName = (name: string): string => (name === 'Blaze' ? 'Mary' : name);

/** Each of the four as 0-100, as Settings shows them (fitness 20 to start, the upgrades 0). */
export type TrainingValues = Record<Discipline, number>;

function readStore(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; } // (private browsing may refuse: nothing kept)
}
function writeStore(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* cannot keep it: the game goes on */ }
}

/** One character's training as kept: whose, where, and whether it has grown since it was last written. */
interface Kept {
  readonly name: string;
  readonly key: string;
  readonly training: Training;
  /** what was last written (to tell whether it has grown since) */
  written: string;
}

export class TrainingKeeper {
  private readonly kept = new Map<string, Kept>();
  private readonly cues = new TrainingCues();
  /** Seconds since the keeper began (the cues' clock), since the last save and since Settings was last told. */
  private clock = 0;
  private sinceSave = 0;
  private sinceShow = 0;
  /** The address's values on a test page (0..1 each), or null: then this visit's training is not saved. */
  private readonly asked: Partial<Record<Discipline, number>> | null;
  private trainingSpeed = 1;
  /** A cue to show (the game's notice: hud.showNotice). */
  onCue: ((text: string) => void) | null = null;
  /** The played character's four values for Settings' sliders (hud.showTraining). */
  onShow: ((who: string, values: TrainingValues) => void) | null = null;

  constructor() {
    // (a test page's `?fitness=` and the others, 0-100)
    let asked: Partial<Record<Discipline, number>> | null = null;
    try {
      const address = new URLSearchParams(location.search);
      for (const d of DISCIPLINES) {
        const raw = address.get(ADDRESS_NAMES[d]);
        const v = raw === null ? NaN : Number(raw);
        if (Number.isFinite(v)) (asked ??= {})[d] = Math.max(0, Math.min(100, v)) / 100;
      }
    } catch { /* no address to read (not in a page): none asked */ }
    this.asked = asked;
    // (kept as the page goes: hidden, closed, or the game's own restart)
    try {
      addEventListener('pagehide', () => this.saveAll());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.saveAll(); });
    } catch { /* not in a page */ }
    // (v0.3.119 a career opened or left: each training written under the key it was read from, then let go)
    onCareerScope(() => { this.saveAll(); this.kept.clear(); });
  }

  /**
   * A CHARACTER'S VITALS, MADE: their own training is attached to them (the one already kept for that name, so a body
   * made again keeps it; else from the phone, the old slider keys, or the start), and the vitals handed back.
   */
  attach(name: string, vitals: HeroineVitals): HeroineVitals {
    const who = trainedName(name);
    let kept = this.kept.get(who);
    if (!kept) {
      const key = scopedKey(TRAINING_KEY + who.toLowerCase(), SCOPED_NAMES.training + who.toLowerCase());
      const training = new Training(this.readSave(key));
      // (nothing saved for them yet: the old TEST TOOLS sliders' settings, if they were ever moved, start it; it is
      //  written at the first save, so from then on it is theirs and the old settings are not read for them again)
      const firstTime = readStore(key) === null;
      if (firstTime && !careerScope()) {   // (v0.3.119 a career's new training starts from the start, not the device's old sliders)
        for (const d of DISCIPLINES) {
          const old = Number(readStore(OLD_KEYS[d]));
          if (readStore(OLD_KEYS[d]) !== null && Number.isFinite(old)) training.setValue(d, Math.max(0, Math.min(100, old)) / 100);
        }
      }
      // (a test page's own values, for this visit only)
      if (this.asked) for (const d of DISCIPLINES) { const v = this.asked[d]; if (v !== undefined) training.setValue(d, v); }
      training.speed = this.trainingSpeed;
      kept = { name: who, key, training, written: firstTime ? '' : JSON.stringify(training.save()) };
      this.kept.set(who, kept);
    }
    vitals.train(kept.training);
    return vitals;
  }

  /** A saved training, or null (none, or not one that can be read). */
  private readSave(key: string): TrainingSave | null {
    const raw = readStore(key);
    if (!raw) return null;
    try {
      const save = JSON.parse(raw) as TrainingSave;
      return save && typeof save === 'object' && save.xp ? save : null;
    } catch { return null; }
  }

  /** A character's training (by their game name, 'Blaze' or 'John'), or null if they have none yet. */
  trainingOf(name: string): Training | null {
    return this.kept.get(trainedName(name))?.training ?? null;
  }

  /** A character's four values as Settings shows them, 0-100 (null: no training for them). */
  valuesOf(name: string): TrainingValues | null {
    const t = this.trainingOf(name);
    if (!t) return null;
    return { fitness: t.fitness * 100, endurance: t.endurance * 100, recovery: t.recovery * 100, strength: t.strength * 100 };
  }

  /** TRAINING SPEED, TO TEST (1x, 10x, 100x): everyone's XP earned times this. Not kept: every start is at 1x. */
  get speed(): number { return this.trainingSpeed; }
  set speed(times: number) {
    this.trainingSpeed = Math.max(0, times);
    for (const k of this.kept.values()) k.training.speed = this.trainingSpeed;
  }

  /** TO TEST (TEST TOOLS' sliders): one of a character's four set to `value` (0..1; fitness from its floor of 0.2). */
  set(name: string, d: Discipline, value: number): void {
    const t = this.trainingOf(name);
    if (!t) return;
    t.setValue(d, value);
    this.sinceShow = SHOW_EVERY; // (Settings told at once)
  }

  /** TEST TOOLS -> Reset training: everyone back to the start (fitness 20, no upgrades), and kept so. */
  reset(): void {
    for (const k of this.kept.values()) k.training.reset();
    this.saveAll();
    this.sinceShow = SHOW_EVERY;
  }

  /**
   * ONCE A FRAME: the cues of the PLAYED character's level-ups (one at a time, a few seconds apart), Settings told the
   * played character's values (`played`, their game name), and the trainings written now and then.
   * ONLY THE ONE PLAYED IS CUED (Joshua, 2026-11-28, asked whether to show both as now or only the one played, as Beyond
   * Extinction does: "yes"): the one standing by still trains and levels up, quietly; their level-ups are taken and
   * dropped every frame, so swapping to them never brings up a pile of old cues.
   */
  frame(dt: number, played: string | null): void {
    this.clock += dt;
    const playedAs = played ? trainedName(played) : null;
    for (const k of this.kept.values()) {
      for (const d of k.training.takeLevelUps()) if (k.name === playedAs) this.cues.push(k.name, d);
    }
    const cue = this.cues.next(this.clock);
    if (cue) this.onCue?.(cue);
    this.sinceShow += dt;
    if (this.sinceShow >= SHOW_EVERY && played) {
      this.sinceShow = 0;
      const values = this.valuesOf(played);
      if (values) this.onShow?.(trainedName(played), values);
    }
    this.sinceSave += dt;
    if (this.sinceSave >= SAVE_EVERY) { this.sinceSave = 0; this.saveAll(); }
  }

  /** Every training that has grown written to the phone (never on a test page that set its own values). */
  saveAll(): void {
    if (this.asked) return;
    for (const k of this.kept.values()) {
      const text = JSON.stringify(k.training.save());
      if (text !== k.written) { writeStore(k.key, text); k.written = text; }
    }
  }
}
