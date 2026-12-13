/* =====================================================================
   v0.3.99 GDM's VITALS ON TOTL's HUD — the glue between the game and
   GDM's own vitals files (src/vitals/: heroineVitals, training,
   trainingKeeper, vitalsPanel, copied unchanged).

   What GDM's main.ts does with them, done here for TOTL:
     • her vitals card (VitalsPanel) always on screen, top left of the
       arena (GDM: `hud.topSlot()`, no button: it is never closed), fed
       the PLAYED commander's reading every frame with her speed, her
       pregnancy's week, a kick and winded (GDM `vitalsPanel.show`);
     • its three choices (GDM Settings → HUD: Vitals shown, Vitals style,
       Units), kept on this device; TOTL has them in the Developer menu;
     • each character's TRAINING kept on the device (TrainingKeeper:
       attached to their vitals, `frame` once a frame, its cues shown as
       a toast, as GDM's `hud.showNotice`);
     • the TEST TOOLS that set her vitals (GDM Settings → FOOD & DRINK:
       Make hungry / thirsty, Need to go, Must go now, Make tired, Sleep 8
       hours), for the Developer menu.
   The vitals themselves live on each Commander (sim/commander.ts) and are
   stepped by the match (sim/match.ts fixedStep).
   ===================================================================== */
import { VitalsPanel, type VitalsShown, type VitalsStyle, type VitalsUnits } from '../vitals/vitalsPanel';
import { TrainingKeeper, type TrainingValues } from '../vitals/trainingKeeper';
import { PROFILE_DEFAULTS, firstName, type CharacterId } from '../characters/profiles';
import type { Commander } from '../sim/commander';
import type { Match } from '../sim/match';
import { shell } from '../shell/shellApi';

/** The card's three choices (GDM heroineSettings `vitalsStyle`, `vitalsShown`, `units`; GDM's defaults). */
export interface VitalsChoices { style: VitalsStyle; shown: VitalsShown; units: VitalsUnits }
const KEY = 'tovl-vitals';
function loadChoices(): VitalsChoices {
  let raw: Record<string, unknown> = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* defaults */ }
  return {
    style: raw.style === 'gauges' ? 'gauges' : 'list',
    shown: raw.shown === 'all' ? 'all' : 'basics',
    units: raw.units === 'imperial' || raw.units === 'metric' ? raw.units : 'both'
  };
}

/** GDM Settings → FOOD & DRINK's test buttons that set her vitals (GDM main.ts `intake`). */
export type VitalsTest = 'hungry' | 'thirsty' | 'needToGo' | 'needToGo2' | 'mustGo' | 'tired' | 'sleep8';

/** The name a commander's training goes by: her character's first name (Aurora, Nathan, Sue, Jerry), else its place. */
export function trainingName(cm: Commander): string {
  const p = PROFILE_DEFAULTS[cm.characterId as CharacterId];
  return p ? firstName(p) : cm.id || 'Commander';
}

export class VitalsHud {
  readonly panel = new VitalsPanel();
  readonly training = new TrainingKeeper();
  choices = loadChoices();
  /** the played character's training as last told (GDM `hud.showTraining`, for the Developer menu's readout) */
  shownTraining: { who: string; values: TrainingValues } | null = null;
  private slot: HTMLElement | null = null;

  constructor() {
    this.apply();
    // (GDM: `training.onCue = (text) => hud.showNotice(text, 2.6)`; `onShow = hud.showTraining`)
    this.training.onCue = (text) => shell().toast(text);
    this.training.onShow = (who, values) => { this.shownTraining = { who, values }; };
  }

  /** Put the card on the battle screen (top left of the arena), once. */
  mount(): void {
    if (this.slot?.isConnected) return;
    const wrap = document.getElementById('arena-wrap');
    if (!wrap) return;
    this.slot = document.createElement('div');
    this.slot.className = 'vitals-slot';
    this.slot.appendChild(this.panel.element);
    wrap.appendChild(this.slot);
  }

  /** A match on screen: each commander's own training attached to their vitals (GDM `trainVitals`; again after a load). */
  attach(m: Match): void {
    this.mount();
    for (const c of m.commanders) this.training.attach(trainingName(c), c.vitals);
  }

  /**
   * ONCE A FRAME (GDM main.ts, after her vitals' step): their training (its cues, now and then written to the phone)
   * and the played one's card. `kicking`: her baby kicking now (GDM `liveInfo().kicks > 0`).
   */
  frame(dt: number, m: Match, kicking: boolean): void {
    const pl = m.player;
    this.training.frame(dt, trainingName(pl));
    const weeks = pl.vitals.weeksPregnant;
    this.panel.show(pl.vitals.reading, {
      speed: pl.groundSpeed,   // (v0.3.99 her real ground speed, as GDM passes `motion.speed`)
      week: weeks > 0 ? weeks : null,
      kick: kicking,
      winded: pl.pace.holdLeft > 0
    });
  }

  /** The card's choices changed (Developer menu): shown at once, kept on this device. */
  setChoices(c: Partial<VitalsChoices>): void {
    this.choices = { ...this.choices, ...c };
    try { localStorage.setItem(KEY, JSON.stringify(this.choices)); } catch { /* no storage */ }
    this.apply();
  }
  private apply(): void {
    this.panel.setStyle(this.choices.style);
    this.panel.setShown(this.choices.shown);
    this.panel.setUnits(this.choices.units);
  }

  /** GDM Settings → FOOD & DRINK (main.ts `intake`): the played one's vitals set, to test (sleep: everyone's). */
  test(m: Match, what: VitalsTest): void {
    const v = m.player.vitals;
    if (what === 'hungry') v.setFoodBar(0.25);
    else if (what === 'thirsty') v.setWaterBar(0.25);
    else if (what === 'needToGo') v.setBladder(350);
    else if (what === 'needToGo2') v.setRectum(200);
    else if (what === 'mustGo') v.setBladder(520);
    else if (what === 'tired') v.setEnergy(0.1);
    else if (what === 'sleep8') for (const c of m.commanders) c.vitals.passTime(8, true);
  }
}
