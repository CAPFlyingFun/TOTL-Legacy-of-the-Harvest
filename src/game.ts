/* =====================================================================
   Game — glue between the approved UI shell and the engine.
     Match (sim/)         the rules and numbers, no page access
     Battlefield (render/) Three.js scene + camera rig (top / tactical)
     ArenaInput (input/)   fingers, mouse, keys
     TeamOrangeShell       ChatGPT's UI: menus, HUD, dialogs
     Game (this file)      starts matches, runs the frame loop, pushes
                           HUD snapshots, and serves the dev menu
   ===================================================================== */
import { CONFIG, VERSION, TEAM, type TeamId } from './sim/config';
import { MoveStick } from './ui/moveStick';
import { VitalsHud } from './ui/vitalsHud';
import { U } from './sim/bodies';
import { ROUTINE_TOTAL } from './sim/reloadTables';
import { Match, type ControlMode, type MatchOptions, type MatchResult } from './sim/match';
import { LOOK_SLOT, type CompetitorLook } from './characters/humanSettings';
import { castFor, firstName, isCharacterId, type CharacterId } from './characters/profiles';
import { Battlefield, turnToward, type Quality } from './render/battlefield';
import { CameraRig, followAimFor, type ViewMode } from './render/cameraRig';
import { CAM_NAMES, CAM_STYLES, isCamStyle, type CamStyle } from './render/cameraStyles';
import { ArenaInput } from './input/arenaInput';
import { COLLISION_MODES, type CollisionMode } from './sim/movement';
import { HudEditor } from './ui/hudEditor';
import { reapplyLayout } from './ui/hudLayout';
import { shell } from './shell/shellApi';
import { PerfMonitor } from './perf';
import { Progression, opponentLoadout, setSharedProgression } from './progression/progression';
import { Placement } from './ui/placement';
import { EnergyBar } from './ui/energyBar';
import { EquipPanel } from './ui/equipPanel';
import { CARD_KINDS } from './ui/placement';
import { automation } from './ui/automationSettings';
import { showBattleDetails } from './ui/battleReport';
import { saveMatch, loadSavedMatch, clearSavedMatch, savedSummary, describeSaved, askBeforeClear, setAskBeforeClear } from './progression/savedMatch';
import { groupsFor, missingOf } from './pwa/deviceFiles';
import { startMatch, starting } from './ui/matchLoading';
import { visual } from './ui/visualSettings';
import { sound } from './audio/sound';
import { BreathSound } from './audio/breathSound';
import { bringMatchVitals, gateFor, keepMatchVitals } from './ui/vitalsCarry';
import { PROFILE_DEFAULTS } from './characters/profiles';
import { newOutfitVisit } from './characters/outfits/outfitCatalog';
import type { Commander } from './sim/commander';
const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

/**
 * v0.3.119 A HARVEST LEAGUE MATCH (the career's competition: career/league/leagueMatch.ts, Trello C1.5). Set while one
 * is played; its end belongs to the League: its prize is DOLLARS into the career's own economy (never Test Battle's ⬢),
 * it never touches Test Battle's saved competition, and leaving it from the pause menu goes back home.
 */
export interface CareerMatchHook {
  readonly slot: number;
  /** the match's own id (MatchOptions.id): the hook answers for that match only */
  readonly matchId: string;
  /** the match ended (the shell's results already shown): the League pays its prize and adds its own results */
  finished(m: Match, r: MatchResult): void;
  /** left from the pause menu without an end: nothing paid, back home */
  abandoned(): void;
}

const VIEW_KEY = 'tovl-view';
/** v0.3.32: camera follow mode (auto / on / off). */
/** v0.3.33: the remembered 3D camera turn / tilt / zoom. */
const CAM3D_KEY = 'tovl-cam3d';
/** v0.3.53: the 3D camera style you chose, and each style's own tilt and zoom */
const CAMS_KEY = 'tovl-cams';
const COLLISION_KEY = 'tovl-collision-v2';   // (v0.3.75: a new key, so a mode saved before collision went off by default doesn't come back)
/** v0.3.98 GDM main.ts THE LOCK GIVES UP ON A WALL: LOCK_START_SECONDS, LOCK_STUCK_SPEED (m/s), LOCK_STUCK_SECONDS */
const LOCK = { startSeconds: 1.5, stuckSpeed: 0.3, stuckSeconds: 0.8 } as const;
/** Control mode descriptions (status line always matches the active mode). */
const MODE_TEXT: Record<'manual' | 'semi' | 'auto', string> = {
  manual: 'Manual: you move, aim and fire.',
  semi: 'Semi-Auto: you move; your commander picks targets, aims and fires.',
  auto: 'Auto: full bot vs bot — your commander moves, fights and places your equipment by itself. You can still drag cards in.'
};

export class Game {
  match: Match | null = null;
  readonly field: Battlefield;
  readonly perf = new PerfMonitor();
  /** v0.3.29: slanted SVG energy bar (smooth partial segments). */
  private energyBar: EnergyBar | null = null;
  /** v0.3.27: equipment placement (cards → preview → place). */
  readonly placement: Placement;
  /** v0.3.29: tap a deployed piece → its management panel. */
  readonly equipPanel: EquipPanel;
  private equipPress: { uid: number; x: number; y: number; moved: boolean } | null = null;
  /** v0.3.46: a tap on empty ground while a panel is open (closes it if it stays a tap). */
  private groundTap: { x: number; y: number; moved: boolean } | null = null;
  /** v0.3.26: permanent progression (⬢ coins, ATK / Tile HP levels, equipped handheld). */
  readonly progress = new Progression();
  view: ViewMode = 'top';
  devBrush = { on: false, team: TEAM.ORANGE as TeamId, size: 3 };
  private last = performance.now();
  private hudKey = '';
  private devOpener: (() => void) | null = null;
  private input: ArenaInput;
  /** Aim sources, in priority order: FIRE-button drag, finger on arena, mouse. */
  private fireDrag: { id: number; cx: number; cy: number; dir: { x: number; y: number } | null; basis: number } | null = null;
  private stick: { x: number; y: number } | null = null;
  /** v0.3.98 GDM's MOVE stick (five rings, the top pace's curve, the lock) */
  private moveStick: MoveStick | null = null;
  /** v0.3.99 GDM's vitals card, their training and their test tools (ui/vitalsHud.ts; the vitals are each Commander's) */
  readonly vitalsHud = new VitalsHud();
  /** v0.3.98 GDM main.ts `lockRun`: how long the lock has run, how long she has been barely moving, where she was */
  private lockRun = { for: 0, stuck: 0, x: 0, y: 0 };
  /** v0.3.98 the MOVE stick's push this frame (GDM Controls `sample`), read once a frame */
  private movePush(): { x: number; y: number } {
    const k = this.input.keyMove();
    if (this.moveStick) { const p = this.moveStick.sample(k.x, k.y); if (p.x || p.y) return p; }
    const j = this.stick ?? shell().getJoystick();
    return { x: (j?.x || 0) + k.x, y: (j?.y || 0) + k.y };
  }
  private stickCenter: { x: number; y: number } | null = null;
  private lookLast: { x: number; y: number } | null = null;
  /** 2D: last aim set with the right-half finger (FIRE shoots this way). */
  private heldAim: { x: number; y: number } | null = null;
  private mouseMovedAt = 0;
  private tapStart: { x: number; y: number } | null = null;
  private tapScreen: { x: number; y: number } | null = null;
  private touchAim: { x: number; y: number } | null = null;
  private mouseAim: { x: number; y: number } | null = null;
  private suppressClickUntil = 0;
  private fireUiKey = '';
  /** Color Collision mode chosen in the dev menu (kept between matches). */
  collisionMode: CollisionMode = CONFIG.collision.defaultMode;
  private moveState = '';
  private lastJoyTap = 0;
  private shownAim: { x: number; y: number } | null = null;
  private frameDt = 1 / 60;
  readonly hudEditor = new HudEditor({ ensureControls: () => this.ensureAmmoHud(), onClose: s => this.hudClosed(s) });
  private hudPreview = false;
  /** v0.3.119 the Harvest League match being played (null: Test Battle and everything else, unchanged) */
  private career: CareerMatchHook | null = null;

  constructor() {
    setSharedProgression(this.progress);   // (v0.3.125 the League card's upgrades)
    const canvas = document.getElementById('arena3d') as HTMLCanvasElement;
    this.field = new Battlefield(canvas);
    // v0.3.45: leaving the app (home screen, app switcher, closing it) freezes the match in a save
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.saveNow(); });
    addEventListener('pagehide', () => this.saveNow());
    try { if (localStorage.getItem(VIEW_KEY) === 'tactical') this.view = 'tactical'; } catch { /* no storage */ }
    this.field.setView(this.view);

    this.input = new ArenaInput(canvas, this.field.rig, {
      isActive: () => this.isActive() && shell().currentScreen() === 'battle',
      onBrush: (w, phase, mouse, sp) => this.placement.pointer(w, phase, !!mouse, sp ? this.input.worldAt({ x: sp.x, y: sp.y - 70 }) : null)
        || this.equipTap(w, phase, sp)
        || this.brush(w, phase === 'cancel' ? 'up' : phase),
      onHover: w => this.hover(w),
      onCamera: () => {},
      onKey: k => this.key(k),
      onAim: (w, phase, mouse, sp) => this.arenaAim(w, phase, mouse, sp),
      stickZone: p => this.stickZone(p),
      onStick: (phase, p) => this.onStick(phase, p)
    });
    this.bindFireButton();
    // v0.3.98 GDM's MOVE stick (ui/moveStick.ts), built in TOTL's #joystick: it takes the thumb itself
    { const joy = document.getElementById('joystick'); this.moveStick = joy ? new MoveStick(joy) : null; }
    // re-apply the saved control layout when the screen size / orientation changes
    let hudT = 0;
    const relayout = () => { clearTimeout(hudT); hudT = window.setTimeout(() => { if (!this.hudEditor.open) HudEditor.applySaved(); }, 120); };
    addEventListener('resize', relayout);
    addEventListener('orientationchange', relayout);
    try {
      const saved = localStorage.getItem(COLLISION_KEY) as CollisionMode | null;
      if (saved && COLLISION_MODES.includes(saved)) this.collisionMode = saved;
    } catch { /* no storage */ }

    // v0.3.27 Phase 4A: card → preview → place equipment
    this.placement = new Placement({
      match: () => this.match,
      view: () => this.field.equipmentView,
      status: t => shell().setStatus(t),
      toast: t => shell().toast(t),
      changed: () => this.pushHud(true),
      clientToWorld: (x, y) => { const r = this.field.canvas.getBoundingClientRect(); return this.input.worldAt({ x: x - r.left, y: y - r.top }); },
      overArena: (x, y) => { const r = this.field.canvas.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
    });
    this.equipPanel = new EquipPanel({
      match: () => this.match,
      competitorName: i => this.competitorName(i),
      status: t => shell().setStatus(t),
      toast: t => shell().toast(t),
      changed: () => this.pushHud(true)
    });
    this.bindFollowButton();
    this.bindCamButton();
    shell().registerEngine(this);
    // v0.3.26: the wallet on the home screen shows your real ⬢ coins
    let coinsWas = this.progress.state.coins;
    const syncWallet = () => {
      shell().updateProgress(s => { s.coins = this.progress.state.coins; s.tokens = this.progress.state.tokens; });
      if (this.progress.state.coins > coinsWas && !this.progress.reloading) sound.play('coins');   // v0.3.72: ⬢ earned (v0.3.119: not a career's own ⬢ shown)
      coinsWas = this.progress.state.coins;
    };
    syncWallet(); this.progress.onChange(syncWallet);
    const v = document.getElementById('build-version');
    if (v) v.textContent = 'v' + VERSION;
    requestAnimationFrame(t => this.loop(t));
  }

  /** Load models in the background; matches can start before they finish. */
  async loadAssets(): Promise<void> {
    await this.field.models.load(import.meta.env.BASE_URL);
    if (this.match) this.field.setMatch(this.match); // swap fallbacks for real models
  }

  setDevOpener(fn: () => void): void { this.devOpener = fn; }
  isActive(): boolean { return !!this.match && shell().battleSource() === 'real'; }

  /* ---------------- match lifecycle ---------------- */
  startQuickBattle(): void {
    // v0.3.45: a saved competition is never wiped silently — resume it, or clear it and start this one
    if (this.offerResume(() => this.startQuickBattle())) return;
    const s = shell().getQuickSetup();
    // v0.3.57: the files this match needs that aren't on the device yet, downloaded first behind a loading screen
    const format = s.format === '2v2' ? '2v2' : '1v1';   // v0.3.87 the 2v2 test checkbox
    // v0.3.89 who plays: the Sterling you picked (2v2: both, the one picked controlled first) against the Grays
    const pick: CharacterId = isCharacterId(s.character) ? s.character : 'sterling-aurora';
    const cast = castFor(format, pick, 'orange'), testLooks = !!s.testLooks;
    // v0.3.100 THE BATHROOM BEFORE A MATCH (ui/vitalsCarry.ts; the stand-in for GDM's house): over 60 % on her card's
    //   bathroom bar she goes first -- "Go" empties her (a visit, at once) and the match starts
    { const gate = gateFor(firstName(PROFILE_DEFAULTS[pick]));
      if (gate) {
        shell().modal(`${gate.name} needs the bathroom first (${Math.round(gate.fill * 100)}%)`, 'No bathroom breaks during a battle: she goes now, then the match starts.', [
          ['Go', () => { gate.go(); this.startQuickBattle(); }, true],
          ['Not now', () => { /* (back to the menu) */ }]
        ]);
        return;
      } }
    // v0.3.93 ROLES: 1v1 your start position; 2v2 one Ground Commander and one Tower Operator each side (by default your
    //   teammate and the opponents' second go up the tower; you choose)
    const roles: Record<string, 'ground' | 'tower'> = {};
    if (format === '1v1') { if (s.role === 'tower') roles['orange-1'] = 'tower'; }
    else {
      if (s.role === 'me') roles['orange-1'] = 'tower'; else if (s.role !== 'none') roles['orange-2'] = 'tower';
      roles['lettuce-2'] = 'tower';
    }
    this.whenFilesReady(() => this.start({ duration: s.duration, difficulty: s.difficulty, mode: s.mode, format, cast, testLooks, roles, label: `QUICK / ${format}` }), `Test Battle · ${format}`, this.looksForCast(cast, testLooks), this.namesForCast(cast));
  }

  /**
   * v0.3.119 A HARVEST LEAGUE MATCH STARTS (career/league/leagueMatch.ts): the career's options (career/rules.ts
   * careerMatchOptions: 2v2, five minutes, the Sterlings against the Grays) through the same loading and pre-battle
   * screens as every match; `hook` answers for its end. No saved-competition check and no bathroom gate: a career's
   * Homestead looks after their needs, and a career match is never saved for Resume.
   */
  startCareerMatch(opts: MatchOptions, hook: CareerMatchHook): void {
    if (starting()) return;
    const cast = opts.cast ?? {};
    this.whenFilesReady(() => { this.career = hook; this.start(opts); }, `Harvest League · ${opts.format ?? '2v2'}`, this.looksForCast(cast, false), this.namesForCast(cast));
  }
  /** v0.3.119 the League's hook, if `m` is its match */
  private careerOf(m: Match | null): CareerMatchHook | null {
    return m && this.career && this.career.matchId === m.id ? this.career : null;
  }

  /** v0.3.89 the looks a new match will have: its characters' own (Profile → My Characters), or the four test looks */
  private looksForCast(cast: Record<string, string>, testLooks: boolean): CompetitorLook[] {
    const h = this.field.humans;
    return Object.entries(cast).map(([place, id]) => (!testLooks && isCharacterId(id) ? h.lookOfCharacter(id) : h.settings[LOOK_SLOT[place] ?? 'opponent']));
  }
  /** v0.3.89 each team's competitors' names (the pre-battle screen) */
  private namesForCast(cast: Record<string, string>): { orange: string[]; lettuce: string[] } {
    const p = this.field.humans.profiles, out = { orange: [] as string[], lettuce: [] as string[] };
    for (const place of Object.keys(cast).sort()) { const id = cast[place]; if (isCharacterId(id)) out[place.startsWith('orange') ? 'orange' : 'lettuce'].push(p[id].name); }
    return out;
  }
  /** v0.3.89 the Quick Battle's character list in the characters' current names (renamed in My Characters) */
  refreshQuickCharacters(): void {
    const sel = document.getElementById('qb-character') as HTMLSelectElement | null, p = this.field.humans.profiles;
    if (!sel) return;
    for (const o of Array.from(sel.options)) if (isCharacterId(o.value)) o.textContent = p[o.value].name;
    const lab = document.getElementById('qb-character-label');
    const two = (document.getElementById('format2v2') as HTMLInputElement | null)?.checked;
    if (lab) lab.textContent = two ? 'Control first (both play)' : 'Your character';
    // v0.3.93 the start position (1v1) or who runs the tower (2v2), in the characters' names
    const role = document.getElementById('qb-role') as HTMLSelectElement | null, rl = document.getElementById('qb-role-label');
    if (role) {
      const me = isCharacterId(sel.value) ? p[sel.value] : null, mateId = sel.value === 'sterling-aurora' ? 'sterling-nathan' : 'sterling-aurora';
      const a = me ? firstName(me) : 'You', b = firstName(p[mateId]);
      const opts: [string, string][] = two ? [['mate', `${a} on the ground · ${b} in the tower`], ['me', `${a} in the tower · ${b} on the ground`], ['none', 'Both on the ground']]
        : [['ground', 'Ground'], ['tower', 'Command tower']];
      const was = role.value, key = opts.map(o => o.join(':')).join('|');
      if (role.dataset.key !== key) {
        role.innerHTML = '';
        for (const [v, t] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = t; role.appendChild(o); }
        role.value = opts.some(o => o[0] === was) ? was : opts[0][0];
        role.dataset.key = key;
      }
      if (rl) rl.textContent = two ? 'Tower operator' : 'Start position';
    }
  }

  /**
   * v0.3.57 / v0.3.58 THE START OF EVERY MATCH (ui/matchLoading.ts): "Preparing the match" (the files not on the
   * device yet, the characters, a pregnant Mary's live body last; 4 s at least), a fade, then 5-4-3-2-1-GO! with the
   * clock held. `go` puts the match on screen.
   */
  private whenFilesReady(go: () => void, type = 'Test Battle · 1v1', looks?: CompetitorLook[], names?: { orange: string[]; lettuce: string[] }): void {
    if (starting()) return;
    const h = this.field.humans, f = this.field;
    // (v0.3.88 2v2: the teammates' looks' files too; v0.3.89 the looks of who actually plays)
    looks ??= [h.settings.player, h.settings.opponent];
    const groups = groupsFor(h.settings.on, looks);
    void startMatch(groups, () => { go(); return !!this.match; }, () => ({
      characters: !h.settings.on || h.active || h.failed.length > 0,
      live: h.liveWaiting(),
      shown: h.active,
    }), (on) => { this.holdStart = on; h.held = on; if (!on) this.last = performance.now(); }, { type, names },
    // v0.3.59 the pre-battle screen's 3D: the game's own canvas and characters (battlefield.ts / preBattle.ts)
    { on: (d, cine) => f.presentOn(d, cine), off: () => f.presentOff(), ready: () => f.pre.ready && f.pre.shown > 0, canvas: f.canvas });
  }
  /** v0.3.60: the competitors made ready before the match (Quick Battle opened), if their files are on the device */
  prepareCompetitors(): void {
    const h = this.field.humans;
    if (!h.settings.on || (this.match && this.match.phase !== 'ended')) return;
    this.refreshQuickCharacters();
    // (v0.3.89 the looks of who'd play with the menu as it is now)
    const s = shell().getQuickSetup(), pick: CharacterId = isCharacterId(s.character) ? s.character : 'sterling-aurora';
    const looks = this.looksForCast(castFor('1v1', pick, 'orange'), !!s.testLooks);
    const pair = { player: looks[0], opponent: looks[1] };
    void missingOf(groupsFor(h.settings.on, looks)).then((missing) => { if (!missing.length) void h.prepare(pair); });
  }
  /** v0.3.58: the match clock held while the match is made ready and counted down. */
  private holdStart = false;

  start(opts: MatchOptions): void {
    this.equipPanel?.close();
    newOutfitVisit();   // (v0.3.129 a match is a visit: 'random each visit' outfits are picked again for the next one)
    // v0.3.26: lock both sides' loadouts now — what you start with is what you finish with
    // v0.3.87 2v2, for testing until Stage 2 brings it to the menus: add ?format=2v2 to the page's address
    let format = opts.format;
    try { if (new URLSearchParams(location.search).get('format') === '2v2') format = '2v2'; } catch { /* (tests) */ }
    const you = opts.side === 'lettuce' ? TEAM.LETTUCE : TEAM.ORANGE, them = you === TEAM.ORANGE ? TEAM.LETTUCE : TEAM.ORANGE;   // v0.3.120 the side you play
    const m = new Match({ ...opts, format, loadouts: { [you]: this.progress.lockLoadout(), [them]: opponentLoadout(undefined, CONFIG.unitSlots.botMatchesPlayer ? this.progress.state.unitSlots : CONFIG.unitSlots.max) } });   // v0.3.43: the bot brings as many units as you
    bringMatchVitals(m);   // v0.3.100 their vitals from their last match (bots over 60 % go first: ui/vitalsCarry.ts)
    this.attach(m, false);
  }

  /**
   * Put a match on screen and run it: a new one (start) or a saved one
   * coming back (v0.3.45 resumeSaved — same camera set-up, paused).
   */
  private attach(match: Match, resumed: boolean): void {
    this.equipPanel?.close();
    this.match = match;
    this.saveTimer = 0;
    this.progress.inCompetition = true;
    this.touchAim = this.mouseAim = null; this.fireDrag = null; this.fireUiKey = ''; this.moveState = '';
    this.heldAim = null; this.stick = null; this.stickCenter = null; this.field.rig.setStyle('tactical');
    this.field.rig.setYaw(this.sideYaw);
    this.match.collisionMode = this.collisionMode;
    this.applyAutomation();
    this.applyControlUi(this.match.mode);
    requestAnimationFrame(() => HudEditor.applySaved());
    this.match.onEnd(r => this.finish(r));
    this.vitalsHud.attach(this.match);   // v0.3.99 their training attached to their vitals (again after a load)
    this.field.setMatch(this.match);
    this.field.rig.fit();
    this.hudKey = '';
    this.last = performance.now();
    shell().beginRealBattle({ label: this.match.label });
    this.updateViewButton();
    this.startView();
    this.pushHud(true);
    shell().setStatus(MODE_TEXT[this.match.mode]);
    shell().emit('engine-match-start', { duration: this.match.duration, difficulty: this.match.difficulty, mode: this.match.mode });
    // (v0.3.58: a resumed match no longer opens paused: the countdown gives you your bearings)
    void resumed;
  }

  /* ---------------- v0.3.45 saved competition ---------------- */
  private saveTimer = 0;
  /** Freeze the running match (a real one — never the Edit-HUD preview). */
  saveNow(): void {
    const m = this.match;
    if (!m || this.hudPreview || m.phase !== 'running' || !this.isActive()) return;
    if (this.careerOf(m)) return;   // (v0.3.119: a Harvest League match is never saved for Resume: it would come back as Test Battle's)
    saveMatch(m);
  }

  /** Load the saved match and carry on (paused). */
  resumeSaved(): void {
    const m = loadSavedMatch();
    if (!m) { shell().toast('That saved competition couldn’t be loaded'); return; }
    m.collisionMode = this.collisionMode;
    this.whenFilesReady(() => this.attach(m, true), `Resuming competition · ${m.format}`, this.field.humans.looksOf(m), this.namesForCast(Object.fromEntries(m.commanders.map(c => [c.id, c.characterId]))));
  }

  /**
   * "Resume your competition?" — on opening the app (after the splash) and
   * before starting a new match while one is saved (`then` = start it).
   */
  offerResume(then?: () => void): boolean {
    const s = savedSummary();
    if (!s) return false;
    shell().modal('Resume your competition?', describeSaved(s), [
      ['Yes', () => this.resumeSaved(), true],
      ['No', () => this.confirmClear(then)]
    ]);
    return true;
  }

  /** "No": clear it — after asking once more, unless you ticked "Don't ask me again". */
  private confirmClear(then?: () => void): void {
    const s = savedSummary();
    const clear = () => {
      clearSavedMatch();
      shell().toast(s?.story ? `${s.story} will start over` : 'Competition cleared');
      then?.();
    };
    if (!askBeforeClear()) { clear(); return; }
    let dontAsk = false;
    shell().modal('Clear this competition?',
      s?.story ? 'Your progress in it will be lost and this story game will start over.' : 'Your progress in it will be lost.', [
        ['Clear', () => { if (dontAsk) setAskBeforeClear(false); clear(); }, true],
        ['Back', () => this.offerResume(then)]
      ], { check: { label: "Don't ask me again", checked: false, onChange: v => { dontAsk = v; } } });
  }

  /** Portrait phones start zoomed to the grid width around the commander (v0.2.1). */
  private startView(): void {
    this.field.resize();
    const c = this.match!.commander, rig = this.field.rig;
    if (CONFIG.camera.startAtGridWidthInPortrait && innerHeight > innerWidth) rig.fitGridWidth(c.x, c.y);
    // v0.3.33: a new match starts with the 3D camera you left (turn, tilt, zoom), on your character
    const cam = this.loadTacticalCam();
    if (cam) {
      rig.setYaw(cam.yaw + this.sideYaw); rig.setPitch(cam.pitch);
      if (this.view === 'tactical') { rig.zoom = Math.min(rig.maxZoom, Math.max(1, cam.zoom)); rig.cx = c.x; rig.cz = c.y; rig.clamp(); rig.apply(); }
      this.camSaved = JSON.stringify(cam);
    }
    rig.following = true;   // v0.3.35: every match starts following your character
    // v0.3.53: and with the camera style you last chose
    const style = this.loadCams().style;
    if (style !== 'tactical') rig.setStyle(style, this.loadCams().mem[style]);
    this.updateCamButton();
  }

  private finish(r: MatchResult): void {
    if (this.match) keepMatchVitals(this.match);   // v0.3.100 their vitals kept for their next match (ui/vitalsCarry.ts)
    this.placement.cancel(); this.equipPanel.close();
    const career = this.careerOf(this.match);   // v0.3.119 a Harvest League match: its end is the League's (below)
    if (!career) clearSavedMatch();   // v0.3.45: it's over — nothing to resume (v0.3.119: a career match leaves Test Battle's alone)
    // v0.3.120 won or lost by the side you played
    const yours = this.match && this.match.you === TEAM.LETTUCE ? 'lettuce' : 'orange';
    const title = r.winner === yours ? 'Victory' : r.winner === 'draw' ? 'Draw' : 'Defeat';
    sound.loop('arena-crowd', false);
    sound.play(r.winner !== yours && r.winner !== 'draw' ? 'match-lose' : 'match-win');   // v0.3.72 (a draw gets the cheerful one)
    this.progress.inCompetition = false;
    // v0.3.26: competition reward, paid once and only for a completed match
    //   (v0.3.126 Trello 03.11: ⬢ Shards win or lose and 🎟 Tokens for your side's territory)
    const paid = career ? { shards: 0, tokens: 0 } : this.progress.award(this.match!.id, r, yours);
    const outcome = r.winner === yours ? 'win' : r.winner === 'draw' ? 'draw' : 'loss';
    const note = r.reason !== 'time' && r.reason !== 'overtime' ? 'No reward: the competition ended early'
      : `⬢ ${paid.shards.toLocaleString()} Shards for the match · 🎟 10 Tokens × your ${r[yours].toFixed(1)}% territory`;
    const m = this.match!;
    shell().showResults({ title, orange: r.orange, lettuce: r.lettuce, reason: r.reason, names: this.namesForCast(Object.fromEntries(m.commanders.map(c => [c.id, c.characterId]))),
      reward: career ? undefined : { coins: paid.shards, tokens: paid.tokens, outcome, note, wallet: this.progress.state.coins, walletTokens: this.progress.state.tokens } });
    showBattleDetails(this.match!, r);   // v0.3.31: expandable detailed statistics
    // v0.3.119 the Harvest League pays its dollars (once) and shows them, with the way home
    //   (the hook is kept: a second end event for this match comes here again, and the League pays it once)
    if (career) { try { career.finished(m, r); } catch (e) { console.error('[league]', e); } }
    shell().emit('engine-match-end', r);
    // v0.3.104 ITS 3D LET GO as it ends (the results screen draws none of it): its characters (the live body handed back
    //   to run in the background, the library's files kept), its HQs, tables and bars -- after this frame, which still
    //   draws it once
    requestAnimationFrame(() => this.releaseEnded(m));
  }

  /**
   * v0.3.104 A FINISHED MATCH'S DRAWN WORLD GIVEN BACK (measured: +34 geometries on the graphics chip every Test Battle,
   * the ended match's four characters kept until the next one began): the battlefield emptied (render/release.ts),
   * its breathing sounds stopped. The match itself stays for its results.
   */
  private releaseEnded(m: Match): void {
    if (this.match !== m || m.phase !== 'ended' || shell().currentScreen() === 'battle') return;
    this.field.setMatch(null);
    for (const b of this.breaths.values()) b.dispose();
    this.breaths.clear();
  }

  /**
   * v0.3.100 THEIR BREATHING, HEARD (GDM main.ts `playBreaths`, audio/breathSound.ts as GDM has it, his ElevenLabs files in
   * public/assets/audio/breathing): one breath at a time with each one's own chest, from their own vitals, quieter the
   * farther the camera is (0 m: her own first person), at the Breathing volume (GDM Settings -> SOUND; the Developer
   * menu). Who has a voice: GDM's BREATH_VOICES has Blaze's 'female' only (no male files yet) -- in TOTL every woman.
   * Through TOTL's sound (sound.ts), so it plays with the iPhone on silent as all of TOTL's sounds do. Silent while no
   * match is being played (GDM: from the first frame of play).
   */
  private readonly breaths = new Map<Commander, BreathSound>();
  private playBreaths(m: Match, playing: boolean): void {
    if (!playing || !sound.start()) return;
    for (const c of m.commanders) {
      let b = this.breaths.get(c);
      const voice = PROFILE_DEFAULTS[c.characterId as keyof typeof PROFILE_DEFAULTS]?.base === 'male' ? undefined : 'female';
      if (!b && voice) { b = new BreathSound(sound, voice, __APP_VERSION__); this.breaths.set(c, b); }
      if (!b) continue;
      const metres = this.field.humans.cameraM.get(c);
      b.update(c.vitals.reading, metres ?? 1000, this.vitalsHud.breathVolume / 100);
    }
    // (someone gone -- a new match -- silenced at once)
    for (const [c, b] of this.breaths) if (!m.commanders.includes(c)) { b.dispose(); this.breaths.delete(c); }
  }

  /* ---------------- frame loop ---------------- */
  private loop(now: number): void {
    const dt = Math.min(0.25, (now - this.last) / 1000 || 0);
    this.last = now;
    // v0.3.72: the match's sounds only with a real match on screen; the arena's crowd while it is being played
    const live = this.isActive() && !this.hudPreview && shell().currentScreen() === 'battle' && !document.hidden;
    sound.inMatch = live && !this.holdStart;
    sound.loop('arena-crowd', live && !this.holdStart && this.match!.phase === 'running');
    if (this.isActive() && shell().currentScreen() === 'battle' && !document.hidden) {
      const m = this.match!;
      this.frameDt = dt;
      this.applyControls(m);
      if (!this.holdStart) m.update(dt);
      // v0.3.45: keep a fresh save (iOS can close the app in the background without warning)
      if (!m.paused && m.phase === 'running' && (this.saveTimer += dt) >= 5) { this.saveTimer = 0; this.saveNow(); }
      this.updateFireButton(m);
      this.updateSwitchButton(m);   // v0.3.88 2v2
      this.updateTowerButton(m);   // v0.3.92 the HQ tower
      this.updateMoveStatus(m);
      // v0.3.99 GDM's vitals card: the played one's reading (her vitals are stepped with the match), and their training
      this.vitalsHud.frame(dt, m, (this.field.humans.characterOf(m.player)?.kickSim?.kicking ?? 0) > 0);
      this.playBreaths(m, live && !this.holdStart && m.phase === 'running' && !m.paused);   // v0.3.100 GDM's breathing, heard
      const s = shell().getSettings();
      this.field.setColorblind(!!s.colorblind);
      this.field.setQuality((s.quality as Quality) || 'High');
      // v0.3.35: dragging a card / moving a unit disconnects the follow (the
      // Follow button brings it back); just tapping a unit to open its panel doesn't
      if (this.placement.active || this.equipPress?.moved) this.field.rig.detach();
      this.updateFollowButton();
      this.updateCrosshair(m);
      this.updateDrone();
      this.updateHudMode();
      this.fitMapTools();
      const cp = m.drawPos(m.commander);   // v0.3.23: follow the smoothly drawn spot (no camera judder)
      this.field.rig.follow(cp.x, cp.y, dt);
      this.placement.update();
      this.equipPanel.update(dt);
      this.field.equipmentView.setSelected(this.equipPanel.shownUid);
      this.field.selectedUid = this.equipPanel.shownUid;
      this.field.selectedComp = this.equipPanel.shownComp;   // v0.3.46
      this.equipPanel.avoid(this.selectedScreenY(), this.field.canvas.clientHeight);
      const et = document.getElementById('energy-track');
      if (et) (this.energyBar ??= new EnergyBar(et)).update(m.points[m.you], m.pointCap, dt);
      this.field.render(dt);
      this.pushHud(false);
      this.perf.frame(now, this.field.stats);
    }
    requestAnimationFrame(t => this.loop(t));
  }

  /** Only touch the HUD DOM when a shown value changed. */
  private pushHud(force: boolean): void {
    if (!this.match) return;
    const m = this.match;
    // v0.3.31: each card's energy and slot cost from this match's (locked) equipment table
    const cards: Record<string, { cost: number; slots: number }> = {};
    for (const [card, kind] of Object.entries(CARD_KINDS)) { const d = m.defs[kind]; if (d) cards[card] = { cost: d.cost, slots: d.slots }; }
    // v0.3.43: the card row shows this battle's loadout (card ids), then a lock per slot not owned yet
    const kindToCard = Object.fromEntries(Object.entries(CARD_KINDS).map(([c, k]) => [k, c]));
    const units = m.loadouts[m.you].units;
    const deck = units ? units.map(k => kindToCard[k]).filter(Boolean) : undefined;
    const st = this.progress.state;
    const slotsInfo = { owned: st.unitSlots, max: CONFIG.unitSlots.max, prices: CONFIG.unitSlots.costs.slice(st.unitSlots - CONFIG.unitSlots.start) };
    const s = { ...m.snapshot(), selected: this.placement.card, cards, deck, unitSlots: slotsInfo };
    const key = [s.time, (deck || []).join(','), st.unitSlots, s.orange, s.lettuce, Math.floor(s.points), s.mode, s.paused, s.slots, s.slotCap, s.deployed, s.overtime, s.selected,
      Object.values(cards).map(c => c.cost + ':' + c.slots).join(',')].join('|');
    if (!force && key === this.hudKey) return;
    this.hudKey = key;
    shell().renderBattle(s);
  }

  /** v0.3.31: your team's equipment automation switches (Settings → Controls) into the running match. */
  /**
   * v0.3.36: who handles your equipment.
   *   Auto            — full bot vs bot: your AI places and retires your units
   *                     (you can still drag cards in; your pending piece's
   *                     energy and slots are kept for you)
   *   Manual / Semi   — you place them; the Settings helper switches let the
   *                     AI deploy / retire for you too (off by default)
   */
  applyAutomation(): void {
    if (!this.match) return;
    const auto = this.match.mode === 'auto';
    this.match.autoDeploy[this.match.you] = auto || automation.deploy;
    this.match.autoRetire[this.match.you] = auto || automation.retire;
  }

  /* ---------------- called by the shell ---------------- */
  render(): void { /* the frame loop draws every frame */ }
  pause(v: boolean): void { if (this.match) { this.match.paused = v; this.last = performance.now(); this.pushHud(true); } }
  end(reason: 'surrender' | 'dev' = 'surrender'): void { this.match?.end(reason); }
  /** Leave the battle without ending it. v0.3.45: a real match stays saved (resume it later); `keep = false` for the HUD preview. */
  abandon(keep = true): void {
    // (v0.3.119 a Harvest League match left from the pause menu: not saved, nothing paid, the League takes it home)
    const career = this.careerOf(this.match);
    if (career) { keep = false; this.career = null; }
    if (keep) this.saveNow();
    this.placement.cancel(); this.equipPanel.close(); this.match = null; this.field.setMatch(null); this.progress.inCompetition = false;
    for (const b of this.breaths.values()) b.dispose();   // (v0.3.104 its breathing let go with it)
    this.breaths.clear();
    if (career) { try { career.abandoned(); } catch (e) { console.error('[league]', e); } }
  }
  zoomIn(): void { this.field.rig.zoomCenter(CONFIG.camera.buttonStep); }
  zoomOut(): void { this.field.rig.zoomCenter(1 / CONFIG.camera.buttonStep); }
  fit(): void { if (this.field.rig.style !== 'tactical') this.setCamStyle('tactical'); this.field.rig.fit(); }
  cycleMode(): void {
    if (!this.match) return;
    const modes = ['manual', 'semi', 'auto'] as const;
    this.setControlMode(modes[(modes.indexOf(this.match.mode) + 1) % 3]);
  }

  /**
   * Control modes (v0.3.11), switchable freely while testing:
   *   manual: you move, aim and fire          → joystick + FIRE shown
   *   semi  : you move; it targets/aims/fires → joystick only
   *   auto  : it moves, aims, fires, retreats → no joystick / FIRE, more battlefield
   * Equipment: Auto also places / retires yours (you can still drag cards in); Manual / Semi: you do (v0.3.36).
   * The reload ring under the commander shows in every mode.
   */
  setControlMode(mode: ControlMode): void {
    if (!this.match) return;
    this.match.mode = mode;
    this.touchAim = this.mouseAim = null; this.fireDrag = null;
    // v0.3.55 (Phase 4): nothing carried over from the last mode — a held stick, a kept aim, a half-made tap, a queued
    // shot. The camera is left exactly as it is (it is yours, whichever mode drives her).
    this.heldAim = null; this.tapStart = null; this.lookLast = null; this.groundTap = null; this.shownAim = null;
    if (this.stick || this.stickCenter) this.onStick('up', { x: 0, y: 0 });
    this.moveStick?.reset();
    this.match.player.clearInput();
    this.match.moveX = 0; this.match.moveY = 0; this.match.aim = null;
    this.applyAutomation();   // v0.3.36: Auto also handles your equipment
    this.applyControlUi(mode);
    this.pushHud(true);
    shell().setStatus(MODE_TEXT[mode]);
  }

  private applyControlUi(mode: ControlMode): void {
    document.getElementById('arena-wrap')?.setAttribute('data-control', mode);
    document.getElementById('fire')?.classList.remove('aiming');
  }
  onCardSelect(card: string): void { if (this.match?.phase === 'running') this.placement.select(card); }
  /** FIRE clicked (keyboard / accessibility path; finger + mouse use pointer events). */
  onFire(): void { if (performance.now() > this.suppressClickUntil) this.shoot(this.aimDir()); }
  onJoystick(): void { /* movement is read every frame from shell().getJoystick() */ }

  /* ---------------- Step 2: move, aim, shoot ---------------- */

  /** Joystick + WASD → walking; current aim → facing + reticle. */
  private applyControls(m: Match): void {
    const push = this.movePush();
    const walk = m.mode !== 'auto' && !this.droneOn;   // Auto drives itself; v0.3.58: the stick flies the drone
    // Joystick / keys are camera-relative ("up" = the way the camera faces).
    // v0.3.16: only YOU turn the camera now, so this is always steady.
    const rig = this.field.rig;
    // v0.3.17: one-finger orbit works in every control mode (3D)
    const orbit = this.view === 'tactical' && this.orbitEnabled();
    if (orbit) {
      const turn = (this.input.isHeld('e') ? 1 : 0) - (this.input.isHeld('q') ? 1 : 0);
      if (turn) rig.setYaw(rig.yaw + turn * 1.8 * this.frameDt);
    }
    const jx = push.x, jy = push.y;
    const mv = CameraRig.screenToRoomDir(jx, jy, rig.viewYaw);
    // v0.3.98 GDM's pace: the top pace chosen on the stick's curve (input/pace.ts `ceiling`), and her pace and ring on it
    const pl = m.player;
    pl.pace.ceiling = this.moveStick?.paceCap ?? 4;
    this.moveStick?.setPace(walk ? pl.pace.name : '', walk ? pl.pace.ring : 0);
    // (GDM main.ts: THE LOCK lets go when she is WINDED (v0.3.99: her vitals' winded hold, `pace.holdLeft`), busy -- the reload table, the tower -- or BLOCKED: barely moving
    //  (LOCK_STUCK_SPEED m/s) for LOCK_STUCK_SECONDS once she has had LOCK_START_SECONDS to get going)
    if (this.moveStick?.autoRun) {
      const e = pl.entity, dt = Math.max(1e-4, this.frameDt), ran = Math.hypot(e.x - this.lockRun.x, e.y - this.lockRun.y) / dt / U;
      this.lockRun.for += dt;
      this.lockRun.stuck = this.lockRun.for > LOCK.startSeconds && ran < LOCK.stuckSpeed ? this.lockRun.stuck + dt : 0;
      // (v0.3.100 GDM main.ts ~2906: and going to the toilet or MUST GO: `mustGoNow || bathroomLeft > 0`)
      if (!walk || pl.pace.holdLeft > 0 || pl.table.phase === 'using' || pl.tw.at !== 'ground' || pl.tw.want === 'tower' || pl.mustGoNow || pl.bathroomLeft > 0 || this.lockRun.stuck > LOCK.stuckSeconds) this.moveStick.autoRun = false;
    } else { this.lockRun.for = 0; this.lockRun.stuck = 0; }
    this.lockRun.x = pl.entity.x; this.lockRun.y = pl.entity.y;
    m.moveX = walk ? mv.x : 0;
    m.moveY = walk ? mv.y : 0;
    const dir = m.mode === 'manual' ? this.aimDir() : null;   // only Manual aims by hand
    m.aim = dir;
    // Semi-Auto / Auto show their own aim line toward the current target
    let shown = dir;
    if (!dir && m.mode !== 'manual' && m.autoTarget) {
      const c = m.commander, dx = m.autoTarget.x - c.x, dy = m.autoTarget.y - c.y, len = Math.hypot(dx, dy);
      if (len > 1e-3) shown = { x: dx / len, y: dy / len };
    }
    // v0.3.14: the aim line swings smoothly (slight lerp) instead of snapping
    if (!shown) this.shownAim = null;
    else if (!this.shownAim) this.shownAim = shown;
    else {
      const a = turnToward(Math.atan2(this.shownAim.y, this.shownAim.x), Math.atan2(shown.y, shown.x), this.frameDt, 14);
      this.shownAim = { x: Math.cos(a), y: Math.sin(a) };
    }
    this.field.aim = this.shownAim;

    // Camera turning: in 3D you orbit it with one finger (Manual / Semi-Auto:
    // right half; Auto: anywhere) or Q / E on PC, and it stays where you leave
    // it. Manual aims where it looks; Semi-Auto / Auto keep aiming by themselves.
    // 2D (or the setting off) eases back to the fixed view.
    // v0.3.33: the 3D angle you chose is kept — 2D just shows north-up meanwhile
    // (updateYaw eases the picture, not your setting), and Semi-Auto / Auto never turn it
    if (!this.orbitEnabled() && !rig.onCharacter) rig.yawTarget = this.sideYaw;
    // v0.3.53: first person and shoulder in Auto look where she aims (the camera never steers the AI)
    // (v0.3.99 not in Semi-Auto: GDM never turns the camera to her aim -- the player looks, and she picks by where the
    //  camera looks, `pickYaw` below)
    rig.followAim = followAimFor(m.mode, rig.style);
    // v0.3.99 SEMI-AUTO, GDM's auto-aim (sim/aimTargets.ts; GDM main.ts `cameraFollows`): with a camera that follows
    //   her (first person, over the shoulder) she picks the target nearest where it already looks
    const follows = rig.onCharacter && (rig.style === 'first' || rig.style === 'shoulder');
    pl.pickYaw = follows ? rig.viewYaw : null;
    pl.firstView = rig.onCharacter && rig.style === 'first';
    rig.updateYaw(this.frameDt);   // eases the picture to your 3D turn (or north-up in 2D)
    this.saveTacticalCam();
  }

  /**
   * v0.3.33: remember the 3D camera — turn, tilt and zoom — on this device
   * ('tovl-cam3d'), saved at most once a second while it changes.
   */
  private camSavedAt = 0;
  /**
   * v0.3.120 the field turned to the side you play: 0 for Orange (your base at the bottom), half a turn for Lettuce (a
   * Lettuce career's competition: its base at the bottom instead). Your remembered 3D turn is kept relative to it.
   */
  private get sideYaw(): number { return this.match?.you === TEAM.LETTUCE ? Math.PI : 0; }
  private camSaved = '';
  private saveTacticalCam(force = false): void {
    if (this.view !== 'tactical' || !this.match) return;
    const now = performance.now();
    if (!force && now - this.camSavedAt < 1000) return;
    this.camSavedAt = now;
    const r = this.field.rig, t = r.tacticalState, v = JSON.stringify({ yaw: +Math.atan2(Math.sin(t.yaw - this.sideYaw), Math.cos(t.yaw - this.sideYaw)).toFixed(3), pitch: +t.pitch.toFixed(1), zoom: +t.zoom.toFixed(3) });
    if (r.onCharacter) this.saveCams();
    if (v === this.camSaved) return;
    this.camSaved = v;
    try { localStorage.setItem(CAM3D_KEY, v); } catch { /* ignore */ }
  }
  /** The remembered 3D camera (or null). */
  private loadTacticalCam(): { yaw: number; pitch: number; zoom: number } | null {
    try {
      const o = JSON.parse(localStorage.getItem(CAM3D_KEY) || 'null');
      if (!o || ![o.yaw, o.pitch, o.zoom].every(Number.isFinite)) return null;
      return o;
    } catch { return null; }
  }

  /** Settings → Controls → "3D camera orbit". On unless turned off. */
  private orbitEnabled(): boolean { return shell().getSettings().orbitCam !== false; }

  /** The mouse is aiming right now (moved over the arena in the last moment). */
  private mouseAimActive(): boolean { return !!this.mouseAim && performance.now() - this.mouseMovedAt < 1500; }

  /** Unit aim direction in room coords, or null when not aiming. */
  /**
   * Manual aim (v0.3.16):
   *   PC mouse over the arena → at the cursor
   *   3D with camera orbit    → straight ahead, where the camera looks
   *   2D (or orbit off)       → toward the right-half finger (kept after you lift it)
   */
  private aimDir(): { x: number; y: number } | null {
    const m = this.match, c = m?.commander;
    if (!m || !c) return null;
    const toward = (p: { x: number; y: number }) => {
      const dx = p.x - c.x, dy = p.y - c.y, len = Math.hypot(dx, dy);
      return len > 4 ? { x: dx / len, y: dy / len } : null;
    };
    if (this.mouseAimActive() && this.mouseAim) return toward(this.mouseAim);
    if (this.view === 'tactical' && this.orbitEnabled()) {
      const rig = this.field.rig;
      if (rig.onCharacter) {
        // v0.3.54: the close cameras aim where the middle of the picture (the crosshair) meets the ground, so the
        // shoulder camera's offset doesn't throw the aim off; looking up past the ground: straight ahead
        if (rig.style === 'shoulder' || rig.style === 'first' || rig.style === 'follow' || rig.style === 'orbit') {
          const g = rig.screenToGround(rig.viewW / 2, rig.viewH / 2), U = CONFIG.grid.tile;
          if (g) { const d = Math.hypot(g.x - c.x, g.z - c.y); if (d > U * 1.5 && d < U * 60) { const t = toward({ x: g.x, y: g.z }); if (t) return t; } }
        }
        // (the side, cinematic and top views look AT her, not along her aim: she keeps aiming the way she faces)
        if (rig.style === 'sideLeft' || rig.style === 'sideRight' || rig.style === 'cinematic') {
          const f = c.facing || 0;
          return { x: Math.sin(f), y: -Math.cos(f) };
        }
      }
      const y = rig.viewYaw;
      return { x: Math.sin(y), y: -Math.cos(y) };
    }
    if (this.touchAim) return toward(this.touchAim);
    return this.heldAim;
  }

  /* ---------------- v0.3.16 split screen: left = move, right = look / aim ---------------- */

  /** Left half of the arena (Manual / Semi-Auto) drives the movement stick. */
  private stickZone(p: { x: number; y: number }): boolean {
    if (this.moveStick) return false;   // (v0.3.98: GDM's MOVE stick takes the thumb itself, where it is: no floating stick)
    const m = this.match;
    if (!m || (m.mode === 'auto' && !this.droneOn) || this.devBrush.on || this.hudEditor.open || m.paused) return false;
    if (this.placement.claims(this.input.worldAt(p))) return false;   // a press on the planned equipment moves it
    if (this.equipUnder(this.input.worldAt(p))) return false;          // a tap on deployed gear opens its panel
    return p.x < this.field.rig.viewW / 2;
  }

  /** Floating (appears under your thumb) or Fixed (stays put; touch anywhere on the left half). */
  private stickFloating(): boolean { return shell().getSettings().stickMode !== 'Fixed'; }

  private onStick(phase: 'down' | 'move' | 'up', p: { x: number; y: number }): void {
    const joy = document.getElementById('joystick'), knob = document.getElementById('stick');
    const canvas = this.field.canvas.getBoundingClientRect();
    if (!joy || !knob) return;
    if (phase === 'down') {
      const now = performance.now();
      if (CONFIG.collision.dashOn && now - this.lastJoyTap < 320 && !this.droneOn) this.match?.dash();   // double-tap = dash (Strict + Dash)
      this.lastJoyTap = now;
      if (this.stickFloating()) {
        // slide the joystick under the thumb (an offset from its home spot, so
        // the layout around it — e.g. FIRE — doesn't move)
        joy.classList.remove('floating');
        const r = joy.getBoundingClientRect();
        joy.style.setProperty('--fdx', (canvas.left + p.x - (r.left + r.width / 2)) + 'px');
        joy.style.setProperty('--fdy', (canvas.top + p.y - (r.top + r.height / 2)) + 'px');
        joy.classList.add('floating');
        this.stickCenter = { x: p.x, y: p.y };
      } else {
        const r = joy.getBoundingClientRect();
        this.stickCenter = { x: r.left + r.width / 2 - canvas.left, y: r.top + r.height / 2 - canvas.top };
      }
      joy.classList.add('active');
    }
    if (phase === 'up' || !this.stickCenter) {
      this.stick = null; this.stickCenter = null;
      knob.style.transform = '';
      joy.classList.remove('floating', 'active');
      return;
    }
    const radius = joy.getBoundingClientRect().width / 2 || 40;
    let x = (p.x - this.stickCenter.x) / radius, y = (p.y - this.stickCenter.y) / radius;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.stick = { x, y };
    knob.style.transform = `translate(${x * 20}px,${y * 20}px)`;
  }

  private shoot(dir: { x: number; y: number } | null): void {
    const m = this.match;
    if (!m || m.paused || m.phase !== 'running' || m.mode !== 'manual') return;
    if (!(dir ? m.fire(dir.x, dir.y) : m.fire())) {
      document.getElementById('fire')?.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }],
        { duration: 180 });
    }
  }

  /** One finger on the arena: drag to aim, lift to fire. Mouse: hover aims, click fires. */
  private arenaAim(w: { x: number; y: number } | null, phase: 'down' | 'move' | 'up' | 'cancel', mouse: boolean, sp?: { x: number; y: number }): void {
    // v0.3.46: a tap on empty ground closes an open info panel (the tap still does its normal job)
    if (phase === 'down') this.groundTap = this.equipPanel.open && sp ? { x: sp.x, y: sp.y, moved: false } : null;
    else if (this.groundTap) {
      const g = this.groundTap;
      if (phase === 'move') { if (sp && Math.hypot(sp.x - g.x, sp.y - g.y) > 12) g.moved = true; }
      else { if (phase === 'up' && !g.moved) this.equipPanel.close(); this.groundTap = null; }
    }
    if (mouse) {
      if (w) { this.mouseAim = w; this.mouseMovedAt = performance.now(); }
      if (phase === 'down') { if (this.onCommander(sp)) this.reloadMagazine(); else this.shoot(this.aimDir()); }
      return;
    }
    if (phase === 'down') { this.tapStart = w; this.tapScreen = sp ?? null; this.lookLast = sp ?? null; }
    const m = this.match;
    const orbit = !!m && this.view === 'tactical' && this.orbitEnabled();
    if (phase === 'down' || phase === 'move') {
      if (orbit) {
        // one finger orbits the 3D camera (Manual: you aim where it looks)
        if (phase === 'move' && sp && this.lookLast) {
          const rig = this.field.rig;
          rig.setYaw(rig.yaw + (sp.x - this.lookLast.x) * 0.008);
          // v0.3.33: up / down tilts it (down = more overhead, up = lower, toward third-person)
          rig.setPitch(rig.pitch + (sp.y - this.lookLast.y) * 0.25);
        }
        this.lookLast = sp ?? null;
        return;
      }
      if (w && m?.mode === 'manual') this.touchAim = w;
      return;
    }
    // v0.3.15: a quick tap on your own commander reloads (Manual) instead of firing
    const tap = phase === 'up' && w && this.tapStart && Math.hypot(w.x - this.tapStart.x, w.y - this.tapStart.y) < 12;
    if (tap && this.onCommander(this.tapScreen ?? sp)) { this.touchAim = null; this.tapStart = null; this.reloadMagazine(); return; }
    // v0.3.16: lifting the finger no longer fires (FIRE does); 2D keeps the aim
    if (phase === 'up' && w && !orbit && m?.mode === 'manual') {
      const c = m.commander, dx = w.x - c.x, dy = w.y - c.y, len = Math.hypot(dx, dy);
      if (len > 4) this.heldAim = { x: dx / len, y: dy / len };
    }
    this.touchAim = null; this.tapStart = null; this.lookLast = null;
  }

  /**
   * Did this screen tap land on the player's commander? Checked on screen
   * (feet to head), so tapping the model's body works in the 3D view too.
   */
  private onCommander(sp: { x: number; y: number } | null | undefined): boolean {
    const c = this.match?.commander;
    if (!sp || !c) return false;
    const dp = this.match!.drawPos(c);   // where it's drawn (v0.3.23)
    const feet = this.field.toScreen(dp.x, 0, dp.y), head = this.field.toScreen(dp.x, 60, dp.y);
    if (!feet || !head) return false;
    const vx = head.x - feet.x, vy = head.y - feet.y, len2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((sp.x - feet.x) * vx + (sp.y - feet.y) * vy) / len2));
    const d = Math.hypot(sp.x - (feet.x + vx * t), sp.y - (feet.y + vy * t));
    const radiusPx = Math.max(22, c.r * this.field.rig.scale * 1.3);
    return d <= radiusPx;
  }

  /** FIRE: tap = shoot where you face (or at your aim); drag out of it = aim like a 2nd stick, release = shoot. */
  private bindFireButton(): void {
    const btn = document.getElementById('fire');
    if (!btn) return;
    btn.addEventListener('pointerdown', e => {
      if (!this.isActive()) return;
      const r = btn.getBoundingClientRect();
      btn.setPointerCapture(e.pointerId);
      this.fireDrag = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, dir: null, basis: this.field.rig.viewYaw };
      btn.classList.add('aiming');
    });
    // v0.3.16: FIRE only fires. Aiming is separate: right half of the screen
    // (3D: orbit the camera, 2D: point at the spot), or the mouse on PC.
    const release = (e: PointerEvent) => {
      const d = this.fireDrag;
      if (!d || d.id !== e.pointerId) return;
      this.fireDrag = null;
      btn.classList.remove('aiming');
      if (e.type !== 'pointerup') return;
      this.suppressClickUntil = performance.now() + 500;  // the click that follows is the same press
      this.shoot(this.aimDir());
    };
    for (const ev of ['pointerup', 'pointercancel']) btn.addEventListener(ev, e => release(e as PointerEvent));
  }

  /** Dev menu: switch Color Collision mode (applies now and to later matches). */
  setCollisionMode(mode: CollisionMode): void {
    this.collisionMode = mode;
    if (this.match) this.match.collisionMode = mode;
    try { localStorage.setItem(COLLISION_KEY, mode); } catch { /* ignore */ }
    shell().setStatus({
      off: 'Movement: Off — walk anywhere.',
      soft: 'Movement: Soft — enemy ground slows you to 40%.',
      strict: 'Movement: Strict — enemy tiles are walls. Paint a path to advance.',
      dash: 'Movement: Strict + Dash — double-tap the joystick (Shift on PC) to dash across.'
    }[mode]);
  }

  /** Tell the player when enemy paint lands under them (only on change). */
  private updateMoveStatus(m: Match): void {
    const mv = m.mover;
    const state = mv.trapped ? 'trapped' : mv.grace.size ? 'grace' : 'free';
    if (state === this.moveState) return;
    const was = this.moveState;
    this.moveState = state;
    if (state === 'grace') shell().setStatus('⚠️ Enemy paint under you — walk off it within 2 s!');
    else if (state === 'trapped') shell().setStatus('🧱 Trapped! Shoot to repaint the ground under you.');
    else if (was) shell().setStatus('Free to move.');
  }

  /** Reload ring on the FIRE button (only touches the DOM when it changes). */
  /** FIRE ring + ammo counter: only touch the DOM when something shown changed. */
  private updateFireButton(m: Match): void {
    const w = m.weapon;
    // v0.3.75 the reload table: at one (its progress), or empty (go to one)
    const tb = m.player.table, atTable = tb.phase === 'using';
    const reloading = w.reloading || atTable;
    const p = atTable ? Math.min(1, tb.t / ROUTINE_TOTAL) : w.reloadProgress;
    const empty = !reloading && !w.unlimited && w.ammo <= 0;
    const fruit = m.player.team === TEAM.LETTUCE ? '🥬' : '🍊';
    const key = [p.toFixed(2), w.reloadLeft.toFixed(1), w.ammo, w.magazine, m.mode, tb.phase].join('|');
    if (key === this.fireUiKey) return;
    this.fireUiKey = key;
    const btn = document.getElementById('fire');
    if (btn) {
      btn.style.setProperty('--reload', p.toFixed(2));
      btn.classList.toggle('reloading', reloading);
    }
    // ammo counter (all modes): rounds left / magazine, or reload progress
    const hud = this.ensureAmmoHud();
    const text = hud.querySelector('.ammo-text') as HTMLElement, bar = hud.querySelector('.ammo-bar s') as HTMLElement;
    if (w.unlimited) { text.textContent = '∞'; bar.style.width = '100%'; }
    else if (atTable) { text.textContent = `${fruit} RELOADING AT TABLE`; bar.style.width = (p * 100).toFixed(0) + '%'; }
    else if (w.reloading) { text.textContent = `RELOADING ${w.reloadLeft.toFixed(1)}s`; bar.style.width = (p * 100).toFixed(0) + '%'; }
    else if (empty) { text.textContent = `EMPTY · ${fruit} Go to a reload table`; bar.style.width = '0%'; }
    else { text.innerHTML = `<small class="ammo-weapon">${w.stats.short}</small> <b>${w.ammo}</b> / ${w.magazine}`; bar.style.width = (w.ammo / w.magazine * 100).toFixed(0) + '%'; }   // v0.3.29: weapon name too
    // colours scale with magazine size: yellow at 1/3 (6-10 of 30), red at 1/6 (1-5 of 30)
    const counting = !reloading && !w.unlimited;
    const crit = counting && w.ammo <= Math.max(1, Math.round(w.magazine / 6));
    const warn = counting && !crit && w.ammo <= Math.max(2, Math.round(w.magazine / 3));
    hud.classList.toggle('reloading', reloading);
    hud.classList.toggle('crit', crit);
    hud.classList.toggle('warn', warn);
    hud.setAttribute('aria-label', reloading ? 'Reloading' : empty ? 'Empty: go to a reload table' : `Ammo ${w.ammo} of ${w.magazine}.`);
    (hud as HTMLButtonElement).disabled = m.mode !== 'manual';
    // v0.3.86 (Joshua: "replace that box with the ammo amount"): the corner label (it said LIVE ARENA) shows your own
    // ammo in every mode and camera; only yours (the ring round each character stays)
    const label = document.getElementById('arena-label');
    if (label) {
      label.classList.add('ammo-label');
      label.classList.toggle('reloading', reloading); label.classList.toggle('crit', crit); label.classList.toggle('warn', warn);
      const pct = w.unlimited ? 100 : atTable || w.reloading ? p * 100 : w.ammo / w.magazine * 100;
      const words = w.unlimited ? `${fruit} AMMO ∞` : atTable ? `${fruit} RELOADING ${Math.round(p * 100)}%`
        : w.reloading ? `RELOADING ${w.reloadLeft.toFixed(1)}s` : empty ? `${fruit} EMPTY · GO TO A TABLE` : `${fruit} AMMO ${w.ammo} / ${w.magazine}`;
      label.innerHTML = `<span class="ammo-words"></span><i class="ammo-mini"><s style="width:${pct.toFixed(0)}%"></s></i>`;
      (label.querySelector('.ammo-words') as HTMLElement).textContent = words;
    }
  }

  /**
   * v0.3.92 THE TOWER BUTTON (under the switch button): "⬆ Tower" sends the character you control up the HQ tower (it
   * walks to the lift, rides up and sits at the launcher by itself); "⬇ Ground" brings it back down. While it rides,
   * the button only says so.
   */
  private towerKey = '';
  private updateTowerButton(m: Match): void {
    const p = m.player, tw = p.tw;
    const label = m.phase === 'ended' ? '' : tw.at === 'trip' ? (tw.dir === 'up' ? '⇡ Going up…' : '⇣ Going down…')
      : tw.at === 'seated' ? '⬇ Ground' : tw.want === 'tower' ? '✕ Stay down' : '⬆ Tower';
    const key = `${label}|${m.commanders.length > 2 ? 1 : 0}`;
    if (key === this.towerKey) return;
    this.towerKey = key;
    let btn = document.getElementById('tower-btn') as HTMLButtonElement | null;
    if (!label) { btn?.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'tower-btn'; btn.className = 'switch-btn tower-btn'; btn.type = 'button';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const mm = this.match; if (!mm) return;
        const t = mm.player.tw;
        if (t.at === 'trip') return;
        mm.setRole(mm.player, t.at === 'seated' || mm.player.role === 'tower' ? 'ground' : 'tower');   // (v0.3.93: its role)
        sound.play('ui-tap');
        this.towerKey = '';
      });
      document.getElementById('arena-wrap')?.appendChild(btn);
      reapplyLayout();   // (v0.3.101 it is an Edit HUD control: placed where the layout puts it)
    }
    btn.classList.toggle('two', m.commanders.length > 2);
    btn.textContent = label;
    btn.disabled = tw.at === 'trip';
    btn.setAttribute('aria-label', label);
  }

  /**
   * v0.3.88 2v2: the SWITCH button under the ammo box (every mode and camera): it names the teammate you'd take
   * ("⇄ Nathan"). Pressed, you control them and the AI drives the one you left (Match.switchControl); your camera,
   * controls, ammo box and fire button follow. Hidden in a 1v1.
   */
  private switchKey = '';
  private updateSwitchButton(m: Match): void {
    const mine = m.teamOf(m.player.team), mate = mine.length > 1 ? mine[(mine.indexOf(m.player) + 1) % mine.length] : null;
    const hu = this.field.humans, label = (c: typeof m.player) => hu.nameOf(c, true);
    // (v0.3.89 the teammate's first name from their profile; the same name twice: with its number)
    const name = !mate ? '' : label(mate) === label(m.player) ? `${label(mate)} ${mate.id.slice(-1)}` : label(mate);
    const key = mate ? `${mate.id}|${name}|${m.phase}` : '';
    if (key === this.switchKey) return;
    this.switchKey = key;
    let btn = document.getElementById('switch-btn') as HTMLButtonElement | null;
    if (!mate || m.phase === 'ended') { btn?.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'switch-btn'; btn.className = 'switch-btn'; btn.type = 'button';
      btn.addEventListener('click', (e) => { e.stopPropagation(); this.switchCharacter(); });
      document.getElementById('arena-wrap')?.appendChild(btn);
      reapplyLayout();   // (v0.3.101 an Edit HUD control too)
    }
    btn.textContent = `⇄ ${name}`;
    btn.setAttribute('aria-label', `Switch to ${name}`);
  }
  /** v0.3.88 take control of your teammate (nothing carried over: a held stick, an aim, a queued shot) */
  switchCharacter(): boolean {
    const m = this.match;
    if (!m || m.phase !== 'running') return false;
    const mode = m.mode;
    if (!m.switchControl()) return false;
    this.setControlMode(mode);   // (clears the old one's input and lays out the controls again)
    this.fireUiKey = ''; this.switchKey = '';
    sound.play('ui-tap');
    return true;
  }

  private ensureAmmoHud(): HTMLElement {
    let hud = document.getElementById('ammo-hud');
    if (!hud) {
      hud = document.createElement('button');
      hud.id = 'ammo-hud';
      hud.className = 'ammo-hud';
      hud.innerHTML = '<span class="ammo-text"><b>30</b> / 30</span><i class="ammo-bar"><s></s></i>';
      hud.addEventListener('click', () => this.reloadMagazine());
      document.getElementById('controls')?.appendChild(hud);
      HudEditor.applySaved();
    }
    return hud;
  }

  /* ---------------- v0.3.14: Edit HUD ---------------- */

  /**
   * Open the controls editor over a paused battlefield. From Settings with
   * no battle running, a preview match is started (and closed afterwards).
   */
  openHudEditor(): void {
    if (this.hudEditor.open) return;
    if (!this.isActive()) {
      this.hudPreview = true;
      this.start({ duration: CONFIG.match.defaultDuration, mode: 'manual', label: 'HUD PREVIEW' });
    } else if (shell().currentScreen() !== 'battle') {
      shell().navigate('battle');
    }
    this.pause(true);
    requestAnimationFrame(() => {
      this.field.resize();
      this.hudEditor.start();
      shell().setStatus('Edit HUD: drag controls, adjust size and opacity, then Save.');
    });
  }

  private hudClosed(saved: boolean): void {
    if (saved) shell().toast('Control layout saved');
    if (this.hudPreview) {
      this.hudPreview = false;
      this.abandon(false);
      shell().back();   // return to Settings
      return;
    }
    if (this.match) shell().setStatus(MODE_TEXT[this.match.mode]);
    this.pause(false);
  }

  /** Manual mode: reload early (R key or tap the ammo counter). */
  reloadMagazine(): void {
    const m = this.match;
    if (!m || m.paused || m.mode !== 'manual') return;
    if (m.reloadMagazine()) shell().setStatus('Reloading…');
  }
  openDev(): void { this.devOpener?.(); }

  /** Top-down ⇄ tactical. Same battlefield, simulation and models. */
  toggleView(): void { this.setView(this.view === 'top' ? 'tactical' : 'top'); }
  setView(v: ViewMode): void {
    if (this.view === 'tactical' && v !== 'tactical') this.saveTacticalCam(true);   // v0.3.33: keep the 3D zoom you had
    this.view = v;
    this.field.setView(v);
    // v0.3.33: back in 3D, the remembered 3D zoom and tilt (the turn eases back by itself)
    const cam = v === 'tactical' && this.match && this.field.rig.style === 'tactical' ? this.loadTacticalCam() : null;
    if (cam) { const r = this.field.rig; r.setPitch(cam.pitch); r.zoomBy(Math.max(1, cam.zoom) / r.zoom); }
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ }
    this.updateViewButton(); this.updateCamButton();
    shell().setStatus(v === 'top' ? 'Top-down view.' : `${CAM_NAMES[this.field.rig.style]} camera.`);
  }
  /** v0.3.35: the Follow button — only shown while the camera isn't following your character. */
  private bindFollowButton(): void {
    try { localStorage.removeItem('tovl-follow'); } catch { /* ignore */ }   // the old On/Off/Auto setting
    document.getElementById('follow-toggle')?.addEventListener('click', () => {
      this.field.rig.resumeFollow();
      this.updateFollowButton();
      shell().setStatus('Following your character.');
    });
    this.updateFollowButton();
  }
  private followShown: boolean | null = null;
  private updateFollowButton(): void {
    const show = !this.field.rig.following;
    if (show === this.followShown) return;
    this.followShown = show;
    document.getElementById('follow-toggle')?.classList.toggle('hidden', !show);
  }

  /* ---------------- v0.3.53 camera styles: the CAM button (tap: next style; hold: the list) ---------------- */
  private camSavedJson = '';
  private loadCams(): { style: CamStyle; mem: Partial<Record<CamStyle, { pitch: number; zoom: number }>> } {
    try {
      const o = JSON.parse(localStorage.getItem(CAMS_KEY) || 'null');
      if (o && isCamStyle(o.style)) return { style: o.style, mem: o.mem && typeof o.mem === 'object' ? o.mem : {} };
    } catch { /* ignore */ }
    return { style: 'tactical', mem: {} };
  }
  private saveCams(): void {
    const r = this.field.rig, c = this.loadCams();
    c.style = r.style;
    if (r.style !== 'tactical') c.mem[r.style] = { pitch: +r.pitch.toFixed(1), zoom: +r.styleZoom.toFixed(3) };
    const v = JSON.stringify(c);
    if (v === this.camSavedJson) return;
    this.camSavedJson = v;
    try { localStorage.setItem(CAMS_KEY, v); } catch { /* ignore */ }
  }
  /** Choose the 3D camera style (from 2D this goes to 3D too). */
  setCamStyle(style: CamStyle): void {
    const r = this.field.rig;
    if (r.onCharacter) this.saveCams();   // (the style you leave keeps its tilt and zoom)
    if (this.view !== 'tactical' && this.match) this.setView('tactical');
    r.setStyle(style, style === 'tactical' ? undefined : this.loadCams().mem[style]);
    this.saveCams();
    this.updateCamButton();
    this.updateFollowButton();
    shell().setStatus(`${CAM_NAMES[style]} camera.`);
  }
  cycleCam(dir = 1): void {
    const i = CAM_STYLES.indexOf(this.field.rig.style);
    this.setCamStyle(CAM_STYLES[(i + dir + CAM_STYLES.length) % CAM_STYLES.length]);
  }
  private bindCamButton(): void {
    const b = document.getElementById('cam-toggle'), menu = document.getElementById('cam-menu');
    if (!b || !menu) return;
    let held: number | null = null, opened = false;
    const close = () => menu.classList.add('hidden');
    menu.replaceChildren(...CAM_STYLES.map(st => {
      const it = document.createElement('button');
      it.type = 'button'; it.dataset.cam = st; it.textContent = CAM_NAMES[st];
      it.addEventListener('click', ev => { ev.stopPropagation(); close(); this.setCamStyle(st); });
      return it;
    }));
    b.addEventListener('pointerdown', () => {
      opened = false;
      held = window.setTimeout(() => { opened = true; held = null; this.showCamMenu(); }, 450);   // hold: the list
    });
    const cancel = () => { if (held !== null) { clearTimeout(held); held = null; } };
    b.addEventListener('pointerup', cancel); b.addEventListener('pointerleave', cancel); b.addEventListener('pointercancel', cancel);
    b.addEventListener('click', () => { if (opened) { opened = false; return; } close(); this.cycleCam(1); });
    b.addEventListener('contextmenu', e => { e.preventDefault(); });
    document.addEventListener('pointerdown', e => { if (!menu.contains(e.target as Node) && e.target !== b) close(); }, true);
    this.updateCamButton();
    this.bindDronePad();   // v0.3.58
    this.bindHudReveal();
  }
  private showCamMenu(): void {
    const menu = document.getElementById('cam-menu');
    if (!menu) return;
    for (const it of menu.querySelectorAll<HTMLElement>('button')) it.classList.toggle('on', it.dataset.cam === this.field.rig.style && this.view === 'tactical');
    // v0.3.101 CAM moved in Edit HUD: the list opens just under it (right-aligned to it), not in the top-right corner
    const b = document.getElementById('cam-toggle'), wrap = document.getElementById('arena-wrap');
    if (b?.classList.contains('hud-moved') && wrap) {
      const r = b.getBoundingClientRect(), w = wrap.getBoundingClientRect();
      menu.style.top = Math.round(r.bottom - w.top + 4) + 'px';
      menu.style.right = Math.max(4, Math.round(w.right - r.right)) + 'px';
    } else { menu.style.top = ''; menu.style.right = ''; }
    menu.classList.remove('hidden');
  }
  private updateCamButton(): void {
    const b = document.getElementById('cam-toggle');
    if (!b) return;
    const name = this.view === 'tactical' ? CAM_NAMES[this.field.rig.style] : '2D';
    b.replaceChildren('CAM', Object.assign(document.createElement('small'), { textContent: name }));
    b.title = 'Camera: tap for the next one, hold for the list';
  }

  /* ---------------- v0.3.58 the drone ---------------- */
  /**
   * Kept simple (Joshua): your usual stick (floating or fixed, as Settings has it) flies it forward / back and sideways,
   * the right half of the screen turns and tilts it (as every close camera), ▲ ▼ set its height. While it flies she
   * stands still (Manual / Semi-Auto); in Auto she plays by herself. On a PC: W A S D fly it, U / O its height.
   */
  private droneClimb = 0;
  private droneShown: boolean | null = null;
  private get droneOn(): boolean { return this.view === 'tactical' && this.field.rig.style === 'drone'; }
  private bindDronePad(): void {
    const hold = (btn: string, v: number) => {
      const b = document.getElementById(btn);
      if (!b) return;
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.droneClimb = v; b.setPointerCapture(e.pointerId); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { if (this.droneClimb === v) this.droneClimb = 0; });
    };
    hold('dp-up', 1); hold('dp-down', -1);
    // v0.3.123 (Joshua: "don't use the player's controller for the drone"): the drone's own plain stick, no paces
    const pad = document.getElementById('drone-stick'), knob = document.getElementById('drone-knob');
    if (!pad || !knob) return;
    let id = -1;
    const move = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect(), rad = r.width / 2;
      let x = (e.clientX - (r.left + rad)) / rad, y = (e.clientY - (r.top + rad)) / rad;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.droneStick.x = x; this.droneStick.y = y;
      knob.style.translate = `${(x * rad * 0.62).toFixed(1)}px ${(y * rad * 0.62).toFixed(1)}px`;
    };
    const up = () => { id = -1; this.droneStick.x = this.droneStick.y = 0; knob.style.translate = ''; };
    pad.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); id = e.pointerId; pad.setPointerCapture(id); move(e); });
    pad.addEventListener('pointermove', e => { if (e.pointerId === id) { e.preventDefault(); e.stopPropagation(); move(e); } });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, up);
  }
  /** v0.3.123 the drone's own stick (x right, y down, -1..1) */
  private readonly droneStick = { x: 0, y: 0 };
  /** Each frame: ▲ ▼ shown with the drone, and the stick / keys flying it. */
  private updateDrone(): void {
    const r = this.field.rig, on = this.droneOn;
    if (on !== this.droneShown) {
      this.droneShown = on;
      document.getElementById('drone-height')?.classList.toggle('hidden', !on);
      document.getElementById('drone-stick')?.classList.toggle('hidden', !on);
      document.getElementById('arena-wrap')?.classList.toggle('drone-on', on);
      if (!on) this.droneClimb = 0;
    }
    // (v0.3.123 its own stick and the keys, never the MOVE stick: that stays hers)
    const k = this.input.keyMove(), j = { x: this.droneStick.x + k.x, y: this.droneStick.y + k.y }, key = (c: string) => (this.input.isHeld(c) ? 1 : 0);
    r.styleCam.droneInput.x = on ? clamp1(j.x) : 0;
    r.styleCam.droneInput.y = on ? clamp1(-j.y) : 0;
    r.droneClimb = on ? clamp1(this.droneClimb + key('u') - key('o')) : 0;
  }

  /* ---------------- v0.3.123 the view tools never over the ammo ---------------- */
  /**
   * Joshua (v0.3.122 on his phone): with Top and 2D the whole row (Art, - +, Fit, Follow, 2D, CAM, tools) ran over the
   * ammo counter. Twice a second: if the row reaches the left-hand buttons on its own height, it is drawn smaller
   * (from its top-right corner, down to 60 %) so it ends just short of them; the HUD layout's own move and size stay.
   */
  private toolsFitAt = 0;
  private toolsFit = 1;
  private fitMapTools(): void {
    const now = performance.now();
    if (now < this.toolsFitAt) return;
    this.toolsFitAt = now + 500;
    const tools = document.querySelector<HTMLElement>('.battle-screen .map-tools');
    if (!tools) return;
    const r = tools.getBoundingClientRect();
    if (!r.width) return;
    const natW = r.width / this.toolsFit, natH = r.height / this.toolsFit;
    let limit = -Infinity;
    for (const id of ['arena-label', 'switch-btn', 'tower-btn']) {
      const el = document.getElementById(id);
      if (!el || el.offsetParent === null) continue;
      const b = el.getBoundingClientRect();
      if (b.width && b.bottom > r.top && b.top < r.top + natH) limit = Math.max(limit, b.right + 6);
    }
    const fit = limit === -Infinity ? 1 : Math.max(0.6, Math.min(1, (r.right - limit) / natW));
    if (Math.abs(fit - this.toolsFit) < 0.01) return;
    this.toolsFit = fit;
    tools.style.transform = fit < 0.999 ? `scale(${fit.toFixed(3)})` : '';
  }

  /* ---------------- v0.3.58 the HUD by camera ---------------- */
  private hudMode = '';
  private revealUntil = 0;
  private hintUntil = 0;
  private wasCine = false;
  /**
   * Tactical, Top and 2D: the full HUD. The close cameras (Follow, Shoulder, 1st Person, Orbit, Side, Drone): compact
   * (Settings → Cameras). Cinematic: watch mode, only the score and timer (and CAM); a tap shows the rest for 4 s.
   */
  private updateHudMode(): void {
    const r = this.field.rig, now = performance.now(), m = this.match;
    const threeD = this.view === 'tactical', cine = threeD && r.style === 'cinematic';
    const close = threeD && r.style !== 'tactical' && r.style !== 'top';
    let mode = '';
    if (cine && visual.hudCine === 'watch' && now > this.revealUntil && !m?.paused && !this.placement.active) mode = 'hud-watch';
    else if (close && visual.hudClose === 'compact') mode = 'hud-compact';
    const el = document.getElementById('battle');
    if (!el) return;
    if (mode !== this.hudMode) {
      if (mode === 'hud-watch' && !this.wasCine) this.hintUntil = now + 3500;   // (just switched to Cinematic: say how to get the controls)
      el.classList.remove('hud-watch', 'hud-compact');
      if (mode === 'hud-watch') el.classList.add('hud-watch', 'hud-compact');   // (watch is compact too)
      else if (mode) el.classList.add(mode);
      this.hudMode = mode;
    }
    el.classList.toggle('watch-hint-on', mode === 'hud-watch' && now < this.hintUntil);
    el.classList.toggle('cine-full', cine);   // v0.3.60: Cinematic fills the screen (the next camera: back to normal)
    if (cine) {   // (the joystick and FIRE sit just above the deck bar there)
      const bc = el.querySelector<HTMLElement>('.battle-controls'), h = bc ? Math.round(bc.offsetHeight) : 0;
      if (h && h !== this.bcH) { this.bcH = h; el.style.setProperty('--bc-h', `${h}px`); }
    }
    this.wasCine = cine;
  }
  /** Watch mode: a tap anywhere on the battle screen shows the controls for 4 s (the tap still does what it does). */
  private bcH = 0;
  private bindHudReveal(): void {
    document.getElementById('battle')?.addEventListener('pointerdown', () => {
      if (this.hudMode === 'hud-watch' || this.field.rig.style === 'cinematic') this.revealUntil = performance.now() + 4000;
    }, true);
  }

  /** v0.3.54: the crosshair in the middle of the picture: Manual, with the shoulder or first-person camera. */
  private crossShown: boolean | null = null;
  private updateCrosshair(m: Match): void {
    const r = this.field.rig;
    const show = this.view === 'tactical' && m.mode === 'manual' && (r.style === 'shoulder' || r.style === 'first');
    if (show === this.crossShown) return;
    this.crossShown = show;
    document.getElementById('crosshair')?.classList.toggle('hidden', !show);
  }

  private updateViewButton(): void {
    const b = document.getElementById('view-toggle');
    if (b) b.textContent = this.view === 'top' ? '3D' : '2D';
  }

  private key(k: string): void {
    if (this.placement.active && k === 'Escape') { this.placement.cancel(); return; }
    if (this.equipPanel.open && k === 'Escape') { this.equipPanel.close(); return; }
    if (this.placement.active && (k === 'r' || k === 'R')) { this.placement.rotate(); return; }
    if (this.placement.active && k === 'Enter') { this.placement.deploy(); return; }
    if (k === '+' || k === '=') this.zoomIn();
    else if (k === '-' || k === '_') this.zoomOut();
    else if (k === 'f' || k === 'F' || k === '0') this.fit();
    else if (k === 'v' || k === 'V') this.toggleView();
    else if (k === 'c' || k === 'C') this.cycleCam(1);
    else if (k === '`') this.openDev();
    else if (k === ' ') this.shoot(this.aimDir());
    else if (k === 'Shift' && CONFIG.collision.dashOn) this.match?.dash();
    else if (k === 'r' || k === 'R') this.reloadMagazine();
  }

  /* ---------------- developer paint brush ---------------- */
  /** v0.3.29: deployed equipment under a ground point (a little slack for fingers), or 0. */
  private equipUnder(w: { x: number; y: number } | null): number {
    const m = this.match;
    if (!m || !w || this.devBrush.on || this.placement.active) return 0;
    const g = CONFIG.grid, pad = 0.6 * g.tile;
    let best = 0, bd = Infinity;
    for (const e of m.equipment.list) {
      const l = g.originX + e.col * g.tile - pad, t = g.originY + e.row * g.tile - pad;
      if (w.x < l || w.y < t || w.x > l + e.w * g.tile + 2 * pad || w.y > t + e.h * g.tile + 2 * pad) continue;
      const d = Math.hypot(w.x - e.x, w.y - e.y);
      if (d < bd) { bd = d; best = e.uid; }
    }
    return best;
  }

  /**
   * A tap (not a drag) on deployed equipment opens its panel; the press never aims or walks.
   * v0.3.46: in Semi / Auto a tap on a competitor opens theirs (in Manual a tap
   * aims, so competitors aren't tappable there). A tap on empty ground closes
   * an open panel (the tap still does whatever it normally does).
   */
  private equipTap(w: { x: number; y: number } | null, phase: 'down' | 'move' | 'up' | 'cancel', sp?: { x: number; y: number }): boolean {
    if (phase === 'down') {
      let uid = this.equipUnder(w);
      if (!uid) { const ci = this.competitorUnder(sp); if (ci >= 0) uid = -(ci + 1); }
      if (!uid) return false;   // empty ground: arenaAim sees it (and closes an open panel on a tap)
      this.equipPress = { uid, x: sp?.x ?? 0, y: sp?.y ?? 0, moved: false };
      return true;
    }
    const p = this.equipPress;
    if (!p) return false;
    if (phase === 'move') { if (sp && Math.hypot(sp.x - p.x, sp.y - p.y) > 12) p.moved = true; return true; }
    this.equipPress = null;
    if (phase !== 'up' || p.moved) return true;
    if (p.uid < 0) { const ci = -p.uid - 1; if (this.match?.commanders[ci]) this.equipPanel.showCompetitor(ci); return true; }
    const e = this.match?.equipment.get(p.uid);
    if (e && !e.gone) this.equipPanel.show(e);
    return true;
  }

  /** v0.3.46: which competitor a screen tap landed on (feet to head, like onCommander), or -1. Not in Manual (taps aim there). */
  private competitorUnder(sp: { x: number; y: number } | null | undefined): number {
    const m = this.match;
    if (!m || !sp || m.mode === 'manual' || this.devBrush.on || this.placement.active) return -1;
    let best = -1, bd = Infinity;
    m.commanders.forEach((cm, i) => {
      const dp = m.drawPos(cm.entity);
      const feet = this.field.toScreen(dp.x, 0, dp.y), head = this.field.toScreen(dp.x, 64, dp.y);
      if (!feet || !head) return;
      const vx = head.x - feet.x, vy = head.y - feet.y, len2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((sp.x - feet.x) * vx + (sp.y - feet.y) * vy) / len2));
      const d = Math.hypot(sp.x - (feet.x + vx * t), sp.y - (feet.y + vy * t));
      const radiusPx = Math.max(22, cm.entity.r * this.field.rig.scale * 1.3);
      if (d <= radiusPx && d < bd) { bd = d; best = i; }
    });
    return best;
  }

  /** v0.3.46: Mary / John (or Commander when the robots are shown). */
  private competitorName(i: number): string {
    const m = this.match, cm = m?.commanders[i];
    if (!m || !cm) return 'Competitor';
    // (v0.3.89 every name from the character profiles)
    return this.field.humans.nameOf(cm);
  }

  /** v0.3.46: where the inspected thing is on screen (px from the arena's top), for keeping the panel off it. */
  private selectedScreenY(): number | null {
    const m = this.match;
    if (!m) return null;
    const uid = this.equipPanel.shownUid, ci = this.equipPanel.shownComp;
    if (uid) { const e = m.equipment.get(uid); const s = e ? this.field.toScreen(e.x, 20, e.y) : null; return s ? s.y : null; }
    if (ci >= 0 && m.commanders[ci]) { const dp = m.drawPos(m.commanders[ci].entity); const s = this.field.toScreen(dp.x, 30, dp.y); return s ? s.y : null; }
    return null;
  }

  private brush(w: { x: number; y: number } | null, phase: 'down' | 'move' | 'up'): boolean {
    if (!this.devBrush.on || !this.match) return false;
    if (phase === 'up' || !w) return true;
    const g = CONFIG.grid, grid = this.match.grid;
    const col = Math.floor((w.x - g.originX) / g.tile), row = Math.floor((w.y - g.originY) / g.tile);
    const half = Math.floor(this.devBrush.size / 2);
    for (let r = row - half; r <= row + half; r++)
      for (let c = col - half; c <= col + half; c++)
        grid.setCell(c, r, this.devBrush.team, CONFIG.tile.startHp);
    this.hover(w);
    return true;
  }

  private hover(w: { x: number; y: number } | null): void {
    this.placement.hover(w);
    if (!this.devBrush.on) { this.mouseAim = w; if (w) this.mouseMovedAt = performance.now(); }
    if (!this.devBrush.on || !w) { this.field.setBrush(null); return; }
    this.field.setBrush({ x: w.x, y: w.y, radius: (this.devBrush.size / 2) * CONFIG.grid.tile, team: this.devBrush.team });
  }
}
