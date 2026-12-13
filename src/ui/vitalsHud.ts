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
import { CARRIED_START, INTAKE, restockSupplies, startEating, startVisit, supplyItems, tableAtHand, takeSupply, useCarried, type IntakeAction } from '../sim/bodyNeeds';
import { FoodPanel } from '../vitals/food/foodPanel';
import { TABLES } from '../sim/reloadTables';
import { sound } from '../audio/sound';
import { effectiveSet, onVitalsOptions, orientation, saveVitalsOptions, type HudVitalsOptions, type VitalsStatKey } from './hudLayout';
import { tagHidden } from './vitalsHide';

/** v0.3.100 GDM heroineSettings SOUND_START.breath: her breathing's own volume to start (GDM Settings -> SOUND), 0-100 */
const BREATH_KEY = 'tovl-breath-volume', BREATH_START = 70;
/**
 * v0.3.100 THE SUPPLIES PROMPT shows this close to a table's spot (room units): its own use radius and her body's
 * width (walking keeps her body off the spot, so standing at the table she is about this far from it).
 */
const SUPPLY_NEAR = TABLES.useRadius + 20;

/** The card's three choices (GDM heroineSettings `vitalsStyle`, `vitalsShown`, `units`; GDM's defaults). */
export interface VitalsChoices { style: VitalsStyle; shown: VitalsShown; units: VitalsUnits }
/* v0.3.100 the choices (and which stats are hidden) are part of each orientation's HUD layout (ui/hudLayout.ts): the
   HUD editor and the Developer menu edit the same ones, for the orientation the phone is in. Their defaults are in
   ui/hudDefaults.json (the choices kept before, under 'tovl-vitals', are moved into the layout once). */

/** GDM Settings → FOOD & DRINK's buttons (GDM ui/hud.ts `IntakeAction`, main.ts `intake`; v0.3.100 all of them). */
export type VitalsTest = IntakeAction;

/** The name a commander's training goes by: her character's first name (Aurora, Nathan, Sue, Jerry), else its place. */
export function trainingName(cm: Commander): string {
  const p = PROFILE_DEFAULTS[cm.characterId as CharacterId];
  return p ? firstName(p) : cm.id || 'Commander';
}

export class VitalsHud {
  readonly panel = new VitalsPanel();
  readonly training = new TrainingKeeper();
  /** v0.3.100 the card's options now on screen (this orientation's, or the HUD editor's draft) */
  options: HudVitalsOptions = effectiveSet(orientation()).vitals;
  private hidden = new Set<VitalsStatKey>();
  get choices(): VitalsChoices { const o = this.options; return { style: o.style, shown: o.shown, units: o.units }; }
  /** the played character's training as last told (GDM `hud.showTraining`, for the Developer menu's readout) */
  shownTraining: { who: string; values: TrainingValues } | null = null;
  private slot: HTMLElement | null = null;
  /** v0.3.100 the 🚽 (GDM hud.ts `bathroomButton`) and the reload table's OPEN SUPPLIES (GDM's `prompt` at the fridge) */
  private bathroomButton: HTMLButtonElement | null = null;
  private supplyButton: HTMLButtonElement | null = null;
  /** v0.3.100 OPEN SUPPLIES' own place on the HUD (an Edit HUD control of its own) */
  private supplySlot: HTMLElement | null = null;
  /** v0.3.100 GDM ui/foodPanel.ts: the reload table's food and drink, and the table it is open at */
  private foodPanel: FoodPanel | null = null;
  private foodAt: number | null = null;
  private match: Match | null = null;
  /** v0.3.100 her breathing's volume (GDM Settings -> SOUND "Breathing volume"), 0-100, kept on this device */
  breathVolume = (() => { try { const v = Number(localStorage.getItem(BREATH_KEY)); return localStorage.getItem(BREATH_KEY) !== null && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : BREATH_START; } catch { return BREATH_START; } })();

  constructor() {
    this.apply();
    // v0.3.100 a HUD layout applied (start, rotate, the editor): its vitals options shown
    onVitalsOptions((v) => this.applyOptions(v));
    // (the per-stat hiding, from outside GDM's panel: its rows are marked again whenever it writes; ui/vitalsHide.ts)
    if (typeof MutationObserver !== 'undefined')
      new MutationObserver(() => this.retag()).observe(this.panel.element, { subtree: true, childList: true, characterData: true });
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
    // v0.3.100 under the card, its buttons (in the card's slot: shrunk with it, as the owner asked): THE BATHROOM BUTTON
    //   (GDM hud.ts: a 🚽, shown only once she feels the urge, pulsing red when it is strong; tapped, she goes:
    //   `mustGoNow`) and, at her reload table, OPEN SUPPLIES (GDM's fridge prompt: its food and drink)
    const row = document.createElement('div');
    row.className = 'vitals-buttons';
    const bath = document.createElement('button');
    bath.className = 'gd-button gd-bathroom'; bath.type = 'button'; bath.textContent = '🚽'; bath.hidden = true;
    bath.setAttribute('aria-label', 'Go to the bathroom');
    bath.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.onBathroom(); });
    const sup = document.createElement('button');
    sup.className = 'gd-button gd-prompt'; sup.type = 'button'; sup.textContent = 'OPEN SUPPLIES'; sup.hidden = true;
    sup.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.onSupplies(); });
    // (v0.3.100: OPEN SUPPLIES in a slot of its own, so the HUD editor can place and size it on its own)
    row.append(bath);
    this.slot.appendChild(row);
    this.supplySlot = document.createElement('div');
    this.supplySlot.className = 'supplies-slot'; this.supplySlot.id = 'supplies-slot';
    this.supplySlot.appendChild(sup);
    this.bathroomButton = bath; this.supplyButton = sup;
    wrap.appendChild(this.slot);
    wrap.appendChild(this.supplySlot);
    this.retag();
    // (GDM: a picked tile is eaten or drunk; the panel closes on a pick, with ✕, or when she walks away)
    this.foodPanel = new FoodPanel(wrap, (item) => {
      const m = this.match;
      if (m && this.foodAt !== null) takeSupply(m, m.player, this.foodAt, item);
      this.foodAt = null;
    }, () => { this.foodAt = null; });
  }

  /** v0.3.100 the 🚽 tapped (GDM main.ts `onBathroom`): she goes as soon as nothing is running */
  private onBathroom(): void {
    const m = this.match; if (!m) return;
    if (m.player.bathroomLeft <= 0) m.player.mustGoNow = true;
    sound.play('ui-tap');
  }
  /** v0.3.100 OPEN SUPPLIES tapped (GDM main.ts: the prompt at the fridge opens its panel; tapped again, closes it):
   *  standing at her table, what she carries is refilled there (the owner's) and its food and drink shown */
  private onSupplies(): void {
    const m = this.match, fp = this.foodPanel; if (!m || !fp) return;
    sound.play('ui-tap');
    if (fp.isOpen) { fp.close(); this.foodAt = null; return; }
    const t = tableAtHand(m, m.player, SUPPLY_NEAR);
    if (!t) return;
    m.player.carried = { ...CARRIED_START };
    this.foodAt = t.id;
    fp.open('fridge', supplyItems(m, t.id), 'Reload table');
  }
  /** v0.3.100 her breathing's volume set (Developer menu), kept on this device */
  setBreathVolume(v: number): void {
    this.breathVolume = Math.max(0, Math.min(100, v));
    try { localStorage.setItem(BREATH_KEY, String(this.breathVolume)); } catch { /* no storage */ }
  }

  /** A match on screen: each commander's own training attached to their vitals (GDM `trainVitals`; again after a load). */
  attach(m: Match): void {
    this.mount();
    this.match = m;
    this.foodPanel?.close(); this.foodAt = null;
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
    this.match = m;
    // v0.3.100 (GDM main.ts: the 🚽 from her urge, hidden while she is already going)
    // (v0.3.100: none in battle, the bathroom paused there: Match.bathroomPaused)
    const urge = pl.bathroomLeft > 0 || m.bathroomPaused ? null : pl.vitals.reading.bathroomUrge;
    if (this.bathroomButton) { this.bathroomButton.hidden = !urge; this.bathroomButton.classList.toggle('is-strong', urge === 2); }
    // (GDM: the fridge's prompt where she stands at it -- here her reload table, on the ground and not squatting; while
    //  its panel is open the prompt says CLOSE; walking away closes it; the counts kept up to date)
    const at = pl.bathroomLeft > 0 || m.phase !== 'running' ? null : tableAtHand(m, pl, SUPPLY_NEAR);
    const fp = this.foodPanel;
    if (fp?.isOpen && (!at || at.id !== this.foodAt)) { fp.close(); this.foodAt = null; }
    else if (fp?.isOpen && this.foodAt !== null) fp.update(supplyItems(m, this.foodAt));
    if (this.supplyButton) {
      this.supplyButton.hidden = !at;
      const word = fp?.isOpen ? 'CLOSE' : 'OPEN SUPPLIES';
      if (this.supplyButton.textContent !== word) this.supplyButton.textContent = word;
    }
  }

  /** The card's choices changed (Developer menu): shown at once, kept on this device in this orientation's HUD layout. */
  setChoices(c: Partial<VitalsChoices>): void {
    const next = { ...this.options, ...c };
    saveVitalsOptions(orientation(), next);
    this.applyOptions(next);
  }
  /** v0.3.100 show a set of options (a HUD layout applied, or the HUD editor's draft); not saved here. */
  applyOptions(v: HudVitalsOptions): void {
    this.options = { ...v, hidden: [...v.hidden] };
    this.apply();
  }
  private apply(): void {
    this.panel.setStyle(this.options.style);
    this.panel.setShown(this.options.shown);
    this.panel.setUnits(this.options.units);
    this.hidden = new Set(this.options.hidden);
    this.retag();
  }
  /** the hidden stats' rows marked (ui/vitalsHide.ts) */
  private retag(): void { tagHidden(this.panel.element, this.hidden); }

  /**
   * GDM Settings → FOOD & DRINK (main.ts `intake`): the played one's vitals set, a portion eaten or drunk, the bathroom.
   * v0.3.100: the SNACK BAR, BOTTLE and CANTEEN are what she carries (the owner: refilled at a reload table): one of each,
   * so those three do nothing once used up (false). Sleep: everyone's, and the game clock on 8 hours (GDM `clock.skip`).
   * Restock: every reload table's food and drink (GDM's fridge and pantry) filled back up.
   */
  test(m: Match, what: VitalsTest): boolean {
    const pl = m.player, v = pl.vitals;
    if (what === 'hungry') v.setFoodBar(0.25);
    else if (what === 'thirsty') v.setWaterBar(0.25);
    else if (what === 'needToGo') v.setBladder(350);
    else if (what === 'needToGo2') v.setRectum(200);
    else if (what === 'mustGo') v.setBladder(520);
    else if (what === 'tired') v.setEnergy(0.1);
    else if (what === 'restock') restockSupplies(m);
    else if (what === 'sleep8') { for (const c of m.commanders) c.vitals.passTime(8, true); m.clock.skip(8 * 3600); }
    // (GDM: the bathroom at once, where she stands)
    else if (what === 'bathroom') { if (pl.bathroomLeft <= 0) startVisit(pl); }
    else if (what === 'snack' || what === 'bottle' || what === 'canteen') return useCarried(pl, what);
    else startEating(pl.eating, INTAKE[what]);
    return true;
  }
}
