/* =====================================================================
   Developer menu — test tools so we don't have to play whole matches.
   Open: 🛠 on the arena, Settings → Developer, pause menu, or ` key.
   Tabs: Battle · Progress · Unlocks · Weapons · View (3D + performance)
   ===================================================================== */
import { loadOpponent, saveOpponent } from '../progression/progression';
import { EQUIPMENT_CATEGORIES, equipmentIn, type EquipmentCategory } from '../sim/config';
import { CONFIG, TEAM, VERSION, WEAPONS, WEAPON_DEFAULTS, STARTING_WEAPON, saveWeaponOverride, resetWeaponOverrides, type TeamId, type WeaponStats } from '../sim/config';
import { Scenarios } from '../sim/scenarios';
import type { CollisionMode } from '../sim/movement';
import type { PaintPattern } from '../sim/patterns';
import { PLAYS, PLAY_INFO, type Play } from '../sim/plays';
import { TUNING, saveTuning, resetTuning, type Tuning } from '../sim/tuning';
import { shell } from '../shell/shellApi';
import { BREATH, setBreath } from '../characters/live/breath';
import { TURN_SMOOTH, setTurnFull } from '../characters/turnSmoother';
import type { Game } from '../game';
import type { VitalsTest } from '../ui/vitalsHud';
import { simulateSafeAreas, readSafeAreas, screenLine } from '../viewport';

const LEVEL_BTNS = [1, 2, 3, 5, 10].map(n => `<button data-v="${n}">${n}</button>`).join('');

const GUN_ROWS: [keyof WeaponStats, string, number][] = [
  ['atk', 'Paint ATK (team upgrades add on top)', 1],
  ['magazine', 'Magazine (rounds)', 1],
  ['fireInterval', 'Fire interval (s)', 0.05],
  ['fireIntervalAtBase', 'Fire interval near base (s)', 0.05],
  ['fireJitter', 'Fire interval random spread (0.5 = ±50%)', 0.05],
  ['reloadTime', 'Magazine reload (s)', 0.25],
  ['splash', 'Splash radius (tiles)', 1],
  ['range', 'Effective range (tiles, experiment: 20)', 1],
  ['projectileSpeed', 'Shot speed', 50],
  ['unitShare', 'Shots at enemy units (%, 0 Painter · 30 Hybrid · 100 Hunter)', 5]
];

const UNLOCKS: [string, string, boolean?][] = [
  ['manual', 'Manual combat', true],
  ['assisted', 'Assisted targeting'],
  ['autoStationary', 'Automatic stationary weapons'],
  ['autoMobile', 'Automatic mobile units'],
  ['aiCommander', 'AI control of the main character'],
  ['tactics', 'Advanced tactical commands']
];

/** Escape text before it goes into HTML. */
const esc = (v: unknown) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const stat = (k: string, v: unknown) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`;

export class DevMenu {
  private root!: HTMLDivElement;
  private timer = 0;
  private tab = 'battle';

  constructor(private game: Game) {}

  private $<T extends HTMLElement = HTMLElement>(s: string): T { return this.root.querySelector(s) as T; }
  private $$(s: string): HTMLElement[] { return [...this.root.querySelectorAll<HTMLElement>(s)]; }
  private seg(el: HTMLElement, v: string): void { [...el.children].forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.v === v)); }

  private build(): void {
    this.root = document.createElement('div');
    this.root.className = 'dialog-back';
    this.root.id = 'dev-panel';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Developer menu');
    this.root.innerHTML = `
      <div class="dialog dev-dialog">
        <div class="row between"><h2>🛠 Developer</h2><button class="iconbtn" data-dev-close aria-label="Close">✕</button></div>
        <div class="tabs dev-tabs">
          <button data-dev-tab="battle" class="on">Battle</button><button data-dev-tab="progress">Progress</button>
          <button data-dev-tab="unlocks">Unlocks</button><button data-dev-tab="weapons">Weapons</button><button data-dev-tab="view">View</button>
        </div>

        <div class="dev-page" data-dev-page="battle">
          <div class="notice" data-needs-match>Start a Test Battle (Settings → Developer) to use the battlefield tools.</div>
          <div class="panel" data-match-only><h2>Live readout</h2><div class="dev-stats" id="dev-live"></div></div>
          <div class="panel" data-match-only>
            <h2>🥬 Lettuce bot</h2>
            <div class="setting-row"><span>Bot commander</span><div class="seg" id="dev-bot">
              <button data-v="auto" class="on">Auto</button><button data-v="semi">Semi (stands still)</button><button data-v="manual">Idle</button></div></div>
            <div class="setting-row"><span>Painting pattern (both)</span><div class="seg" id="dev-pattern">
              <button data-v="mixed" class="on">Mixed</button><button data-v="loose">Loose</button><button data-v="runs">Runs</button><button data-v="stripes">Stripes</button><button data-v="rings">Rings</button><button data-v="drift">Drift</button></div></div>
            <div class="setting-row"><span>Play (both) 🏈🏀</span><div class="seg" id="dev-play">
              <button data-v="coach" class="on">Coach calls</button>${PLAYS.map(p => `<button data-v="${p}">${PLAY_INFO[p].emoji} ${esc(PLAY_INFO[p].name)}</button>`).join('')}</div></div>
            <p class="muted">Same commander, handheld Rapid Gun, magazine, movement rules and AI as yours. Put yourself in Auto to watch AI vs AI. Mixed = each side switches pattern at random about once a minute. Coach calls = each side's coach picks plays from the game situation; pick one play to lock both sides to it.</p>
          </div>
          <div class="panel">
            <h2>❤️ Vitals · GDM's (v0.3.99)</h2>
            <div class="setting-row"><span>Vitals shown</span><div class="seg" id="dev-vit-shown"><button data-v="basics">Basics</button><button data-v="all">All</button></div></div>
            <div class="setting-row"><span>Vitals style</span><div class="seg" id="dev-vit-style"><button data-v="list">List</button><button data-v="gauges">Gauges</button></div></div>
            <div class="setting-row"><span>Units</span><div class="seg" id="dev-vit-units"><button data-v="imperial">Imperial</button><button data-v="metric">Metric</button><button data-v="both">Both</button></div></div>
            <div class="dev-stats" id="dev-vit-live" data-match-only></div>
            <h3 data-match-only>Food &amp; drink (GDM Settings → FOOD &amp; DRINK, v0.3.100)</h3>
            <div class="dev-grid three" data-match-only id="dev-vit-food">
              <button data-vit="snack">Snack bar 150 mL</button><button data-vit="smallMeal">Small meal 400 mL</button><button data-vit="fullMeal">Full meal 700 mL</button>
              <button data-vit="sip">Sip 100 mL</button><button data-vit="bottle">Bottle 500 mL</button><button data-vit="canteen">Canteen 1 L</button>
              <button data-vit="hungry">Make hungry</button><button data-vit="thirsty">Make thirsty</button><button data-vit="bathroom">Bathroom</button>
              <button data-vit="needToGo">Need to go</button><button data-vit="needToGo2">Need to go #2</button><button data-vit="mustGo">Must go now</button>
              <button data-vit="tired">Make tired</button><button data-vit="sleep8">Sleep 8 hours</button><button data-vit="restock">Restock tables</button>
            </div>
            <div class="dev-stats" id="dev-vit-carried" data-match-only></div>
            <div class="setting-row"><span>Breathing volume</span><input type="range" min="0" max="100" step="5" id="dev-vit-breath"><b id="dev-vit-breath-out"></b></div>
            <h3>Training (earned by doing)</h3>
            <div class="dev-stats" id="dev-vit-training"></div>
            <div class="setting-row"><span>Training speed</span><div class="seg" id="dev-vit-trainspeed"><button data-v="1">1× (as in the game)</button><button data-v="10">10× (test)</button><button data-v="100">100× (test)</button></div></div>
            <button class="full" id="dev-vit-reset">Reset training</button>
            <p class="muted">GDM's Settings → HUD and TEST TOOLS. Basics: health, water, food and stamina; another (energy nearly gone, the bathroom near full...) takes a place while it is urgent. All: her heart, breathing and speed and all eleven stats. Make hungry / thirsty: her bar to 25%. Need to go: bladder 350 mL (#2: rectum 200 mL); Must go now: 520 mL. Make tired: her energy to 10%. Sleep 8 hours: everyone sleeps 8 game hours at once, and the game clock jumps 8 hours. v0.3.100: she eats or drinks over a few seconds and her food or water bar and her belly rise with it. The Snack bar, Bottle and Canteen are what she CARRIES, one of each, refilled at her reload table (GDM's are unlimited test buttons). Bathroom: she squats where she stands (5 s, 12 s with her bowels) and is emptied. From 85% full the 🚽 counts down; at 0:00 she goes wherever she is. Restock tables: every reload table's food and drink (GDM's fridge and pantry) filled back up. Breathing volume: GDM Settings → SOUND (her breathing, heard; under Sound effects). Training (fitness, Endurance, Recovery, Strength) is each character's, kept on this device.</p>
          </div>
          <div class="panel">
            <h2>Rapid Gun · handheld starting weapon (saved on this device)</h2>
            <div class="dev-tune" id="dev-rifle"></div>
            <p class="muted">Fire interval = wait between shots. Reload = refilling an empty magazine (also R / tap the ammo counter in Manual). Reserve ammo is unlimited. Every weapon has these stats in the Weapons tab.</p>
          </div>
          <div class="panel">
            <h2>Tuning · AI (saved on this device)</h2>
            <div class="dev-tune" id="dev-tune"></div>
            <button class="full" id="dev-tune-reset">Reset to defaults</button>
            <p class="muted">Distances are in tiles. Semi-Auto and Auto use these; the bot will use the same AI later.</p>
          </div>
          <div class="panel">
            <h2>Movement · Color Collision (experiment)</h2>
            <div class="seg" id="dev-collision">
              <button data-v="off">Off</button><button data-v="soft">Soft 40%</button><button data-v="strict">Strict</button><button data-v="dash">Strict + Dash</button></div>
            <p class="muted">Off: walk anywhere. Soft: enemy ground = 40% speed. Strict: enemy tiles are walls; paint a path wide enough for your body. If enemy paint lands under you, you get 2 s to walk off, then you're stuck until you shoot the ground under you. Dash: double-tap the joystick (Shift on PC), 5 s cooldown. Same rules for the bot later.</p>
          </div>
          <div class="panel">
            <h2>Starting stats · locked when a competition begins</h2>
            <div class="setting-row"><span>🍊 Your Paint ATK level (permanent)</span><div class="seg" id="dev-p-atk">${LEVEL_BTNS}</div></div>
            <div class="setting-row"><span>🍊 Your Tile HP level (permanent)</span><div class="seg" id="dev-p-hp">${LEVEL_BTNS}</div></div>
            <div class="setting-row"><span>🥬 Opponent Paint ATK level</span><div class="seg" id="dev-o-atk">${LEVEL_BTNS}</div></div>
            <div class="setting-row"><span>🥬 Opponent Tile HP level</span><div class="seg" id="dev-o-hp">${LEVEL_BTNS}</div></div>
            <div class="setting-row"><span>🍊 Your unit slots (v0.3.43)</span><div class="seg" id="dev-p-slots"><button data-v="2">2</button><button data-v="3">3</button><button data-v="4">4</button><button data-v="5">5 · all</button></div></div>
            <label class="setting-row"><span>🥬 Bot gets as many unit slots as you (off = all 5)</span><input class="switch" type="checkbox" id="dev-bot-slots"></label>
            <div class="dev-grid"><button id="dev-coins">+1,000 ⬢</button><button id="dev-prog-reset">Reset progression</button></div>
            <p class="muted">Used from the NEXT competition (the running one keeps what it started with). Your levels are the same ones bought on the Upgrades screen; ⬢ <span id="dev-wallet">0</span>.</p>
          </div>
          <div class="panel">
            <h2>Equipment &amp; competition rules (Phase 4)</h2>
            <label class="setting-row"><span>⚡ Capture Energy (+ϟ per tile converted)</span><input class="switch" type="checkbox" id="dev-capture"></label>
            <label class="setting-row"><span>Capture Energy per tile (ϟ)</span><input type="number" min="0" max="5" step="0.05" id="dev-capture-per"></label>
            <h3>⚡ Energy balance (defaults: start 5 · max 20 · 1/s · +0.1/tile · +0.1/s per 10 % · 10 slots)</h3>
            <label class="setting-row"><span>Starting energy (next match)</span><input type="number" min="0" max="200" step="1" id="dev-e-start"></label>
            <label class="setting-row"><span>Maximum energy</span><input type="number" min="1" max="500" step="1" id="dev-e-cap"></label>
            <label class="setting-row"><span>Passive energy per second (next match)</span><input type="number" min="0" max="20" step="0.1" id="dev-e-income"></label>
            <label class="setting-row"><span>Territory bonus per second, per full 10 % above 50 %</span><input type="number" min="0" max="5" step="0.05" id="dev-e-bonus"></label>
            <label class="setting-row"><span>Equipment capacity (slots per team)</span><input type="number" min="0" max="60" step="1" id="dev-capacity"></label>
            <label class="setting-row"><span>Win threshold (% at the end)</span><input type="number" min="50" max="100" step="0.5" id="dev-winpct"></label>
            <label class="setting-row"><span>Overtime (first to the threshold wins)</span><input class="switch" type="checkbox" id="dev-overtime"></label>
            <label class="setting-row"><span>Max overtime (s, then a draw)</span><input type="number" min="0" max="600" step="5" id="dev-maxot"></label>
            <label class="setting-row"><span>🍊 AI manages your equipment (deploy + retire, this match; Settings → Controls has them apart)</span><input class="switch" type="checkbox" id="dev-autodeploy"></label>
            <label class="setting-row"><span>🥬 Bot deploys equipment</span><input class="switch" type="checkbox" id="dev-botdeploy"></label>
            <div class="dev-grid" data-match-only><button id="dev-retire">Retire my newest equipment</button><button id="dev-retire-bot">Retire bot's newest</button></div>
            <label class="setting-row"><span>Show hit outlines (v0.3.72: exactly what shots hit — the model's base cyan, its turning head / barrel yellow)</span><input class="switch" type="checkbox" id="dev-outlines"></label>
            <label class="setting-row"><span>Character full turn (s for 360°; smaller turns in proportion — v0.3.50)</span><input type="number" min="0.5" max="10" step="0.1" id="dev-turn360"></label>
            <label class="setting-row"><span>Pregnant breathing size (× the builder's; 0 = none — v0.3.63)</span><input type="number" min="0" max="4" step="0.1" id="dev-breath"></label>
            <label class="setting-row"><span>Character body contact (arms 2 cm off the body — v0.3.48)</span><input class="switch" type="checkbox" id="dev-contact"></label>
            <p class="muted">Capacity, rules and Capture Energy apply right away (this device only, reset on reload). Turret / Cannon / Shield Wall numbers are in the Weapons tab → Fixed. <span id="dev-energy"></span> <span id="dev-eq-ai"></span></p>
          </div>
          <div class="panel" data-match-only>
            <h2>Mid-match override (testing only — breaks the lock)</h2>
            <div class="setting-row"><span>🍊 ATK</span><div class="seg" id="dev-atk">
              <button data-v="1" class="on">1</button><button data-v="2">2</button><button data-v="3">3</button><button data-v="5">5</button><button data-v="10">10</button></div></div>
            <div class="setting-row"><span>🥬 tile HP</span><div class="seg" id="dev-hp-2">
              <button data-v="1" class="on">1</button><button data-v="2">2</button><button data-v="3">3</button><button data-v="5">5</button><button data-v="10">10</button></div></div>
            <div class="setting-row"><span>🍊 tile HP</span><div class="seg" id="dev-hp-1">
              <button data-v="1" class="on">1</button><button data-v="2">2</button><button data-v="3">3</button><button data-v="5">5</button><button data-v="10">10</button></div></div>
            <label class="setting-row"><span>Instant reload</span><input type="checkbox" id="dev-instant"></label>
            <p class="muted">For testing only: real competitions never change stats mid-match. Tile HP changes apply to that team's existing tiles too. A shot loses each enemy tile's HP from its ATK as it flips it and stops when its power runs out.</p>
          </div>
          <div class="panel" data-match-only>
            <h2>Battlefield situations</h2>
            <div class="dev-grid">
              <button data-scn="split">Starting split</button><button data-scn="front">Random front</button>
              <button data-scn="scatter">Scatter 5%</button><button data-scn="quarters">2×2 quarters</button>
              <button data-scn="box">Box in a box</button><button data-scn="verify">Verify counts</button>
            </div>
            <label class="setting-row"><span>Orange share</span><input type="range" min="0" max="100" value="65" id="dev-share"><output id="dev-share-out">65%</output></label>
            <button class="full" id="dev-share-apply">Apply orange share</button>
          </div>
          <div class="panel" data-match-only>
            <h2>Paint brush</h2>
            <div class="setting-row"><span>Paint</span><div class="seg" id="dev-brush-team">
              <button data-v="off" class="on">Off</button><button data-v="1">🍊</button><button data-v="2">🥬</button><button data-v="0">Neutral</button></div></div>
            <div class="setting-row"><span>Brush size</span><div class="seg" id="dev-brush-size">
              <button data-v="1">1</button><button data-v="3" class="on">3</button><button data-v="7">7</button><button data-v="15">15</button></div></div>
            <p class="muted">With the brush on, tap or drag on the arena with one finger. Two fingers still zoom. Works in both views.</p>
          </div>
          <div class="panel" data-match-only>
            <h2>Clock</h2>
            <div class="setting-row"><span>Sim speed</span><div class="seg" id="dev-speed">
              <button data-v="0">Pause</button><button data-v="1" class="on">1×</button><button data-v="4">4×</button><button data-v="16">16×</button></div></div>
            <div class="dev-grid"><button data-time="10">Set 0:10</button><button data-time="60">Set 1:00</button><button data-time="420">Set 7:00</button></div>
            <button class="primary full" id="dev-end">End match now</button>
          </div>
        </div>

        <div class="dev-page" data-dev-page="progress">
          <div class="panel">
            <h2>Player progress</h2>
            <div class="dev-stats" id="dev-progress"></div>
            <div class="dev-grid">
              <button data-grant="xp:100">+100 EXP</button><button data-grant="xp:1000">+1,000 EXP</button>
              <button data-grant="gems:1000">+1,000 ◆</button><button data-grant="coins:10000">+10,000 ⬢</button>
            </div>
            <p class="muted">EXP per level and unlock levels are undecided values. The shell shows 100 EXP per level for now. Progress is saved on this device.</p>
          </div>
        </div>

        <div class="dev-page" data-dev-page="unlocks">
          <div class="panel"><h2>Automation unlocks</h2><div id="dev-unlocks"></div></div>
          <div class="notice">Stored now. Each switch starts affecting gameplay in the build step that adds that feature.</div>
        </div>

        <div class="dev-page" data-dev-page="weapons">
          <div class="panel"><h2>Equipment database</h2>
            <div class="seg" id="dev-eq-cat"></div>
            <div class="dev-eq-list" id="dev-eq-list"></div>
            <div id="dev-eq-editor"></div>
            <button class="full" id="dev-weapons-reset">Reset all equipment to default values</button></div>
          <div class="notice">Saved on this device. Live = in the game now · Card = has a battle card, works in Phase 4 · Future = planned, not built. Fire interval is fixed per weapon (never upgraded). Damage / HP are equipment-vs-equipment stats for later.</div>
        </div>

        <div class="dev-page" data-dev-page="view">
          <div class="panel">
            <h2>Camera</h2>
            <div class="setting-row"><span>View</span><div class="seg" id="dev-view">
              <button data-v="top">Top-down</button><button data-v="tactical">Tactical 3D</button></div></div>
            <label class="setting-row"><span>Model showcase (all 6 GLB models)</span><input class="switch" type="checkbox" id="dev-showcase"></label>
            <label class="setting-row"><span>Performance overlay</span><input class="switch" type="checkbox" id="dev-perf"></label>
          </div>
          <div class="panel">
            <h2>Human characters</h2>
            <p class="muted">Your characters' pregnancy and belly (their look in every competition), and the four test looks for Test Battle's “Advanced: test looks”. Full preview: <a href="characters.html" target="_blank" rel="noopener">characters.html</a></p>
            <div class="dev-stats" id="dev-h-info"></div>
            <div id="dev-h-controls"></div>
          </div>
          <div class="panel">
            <h2>Screen &amp; safe areas</h2>
            <div class="setting-row"><span>Simulate notch</span><div class="seg" id="dev-safe">
              <button data-v="off" class="on">Real</button><button data-v="portrait">iPhone ▯</button><button data-v="landscape">iPhone ▭</button></div></div>
            <p class="muted">Pretends this screen has an iPhone notch and home bar, to check layouts on PC.</p>
          </div>
          <div class="panel"><h2>Performance &amp; build</h2><div class="dev-stats" id="dev-info"></div></div>
        </div>
      </div>`;
    document.body.appendChild(this.root);
    // v0.3.91 the character sliders live here, out of the game's own Settings (moved, their controls still bound)
    const host = this.$('#dev-h-controls');
    for (const id of ['dev-my-characters', 'char-panel']) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.classList.remove('panel'); el.classList.add('dev-sub');
      const h = el.querySelector('h2'); if (h) { const h3 = document.createElement('h3'); h3.innerHTML = h.innerHTML; h.replaceWith(h3); }
      host.appendChild(el);
    }
    this.bind();
  }

  private bind(): void {
    const g = this.game;
    this.root.addEventListener('click', e => { if (e.target === this.root) this.close(); });
    this.$('[data-dev-close]').onclick = () => this.close();
    this.$$('[data-dev-tab]').forEach(b => b.onclick = () => { this.tab = b.dataset.devTab!; this.refresh(); });

    this.$$('[data-scn]').forEach(b => b.onclick = () => {
      const m = g.match; if (!m) return;
      const grid = m.grid;
      const actions: Record<string, () => void> = {
        split: () => Scenarios.startSplit(grid),
        front: () => Scenarios.frontLine(grid, 0.5, 1, Date.now() & 0xffff),
        scatter: () => Scenarios.scatter(grid, 0.05),
        quarters: () => Scenarios.quarters(grid),
        box: () => Scenarios.boxInBox(grid),
        verify: () => shell().toast(grid.verifyCounts() ? '✅ Tile counts match a full recount' : '❌ Count mismatch!')
      };
      actions[b.dataset.scn!]();
      this.refresh();
    });
    const share = this.$<HTMLInputElement>('#dev-share');
    share.oninput = () => { this.$('#dev-share-out').textContent = share.value + '%'; };
    this.$('#dev-share-apply').onclick = () => { if (g.match) { Scenarios.frontLine(g.match.grid, Number(share.value) / 100, 0.6, 11); this.refresh(); } };

    // v0.3.99 GDM's vitals: the card's choices, its test buttons, their training (ui/vitalsHud.ts)
    const vh = g.vitalsHud;
    this.$('#dev-vit-shown').onclick = e => { const v = (e.target as HTMLElement).dataset.v; if (v === 'basics' || v === 'all') { vh.setChoices({ shown: v }); this.refresh(); } };
    this.$('#dev-vit-style').onclick = e => { const v = (e.target as HTMLElement).dataset.v; if (v === 'list' || v === 'gauges') { vh.setChoices({ style: v }); this.refresh(); } };
    this.$('#dev-vit-units').onclick = e => { const v = (e.target as HTMLElement).dataset.v; if (v === 'imperial' || v === 'metric' || v === 'both') { vh.setChoices({ units: v }); this.refresh(); } };
    this.$$('[data-vit]').forEach(b => b.onclick = () => { if (g.match) { vh.test(g.match, b.dataset.vit as VitalsTest); this.refresh(); } });
    { const r = this.$('#dev-vit-breath') as HTMLInputElement; r.oninput = () => { vh.setBreathVolume(Number(r.value)); this.$('#dev-vit-breath-out').textContent = `${r.value}%`; }; }
    this.$('#dev-vit-trainspeed').onclick = e => { const v = (e.target as HTMLElement).dataset.v; if (v) { vh.training.speed = Number(v); this.refresh(); } };
    // (two taps, as GDM's: hours of training are never lost to a slip of the finger)
    { const b = this.$('#dev-vit-reset'); let armed = 0;
      b.onclick = () => {
        if (!armed) { b.textContent = 'Tap again to reset'; armed = window.setTimeout(() => { armed = 0; b.textContent = 'Reset training'; }, 3000); return; }
        window.clearTimeout(armed); armed = 0; b.textContent = 'Reset training';
        vh.training.reset(); shell().toast('Training reset: fitness 20, no upgrades'); this.refresh();
      }; }

    this.$('#dev-collision').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v as CollisionMode | undefined; if (!v) return;
      g.setCollisionMode(v);
      this.seg(this.$('#dev-collision'), v);
    };
    this.renderTuning();
    this.renderRifle();
    this.$('#dev-tune-reset').onclick = () => {
      resetTuning();
      this.renderTuning();
      shell().toast('Tuning reset');
    };

    this.$('#dev-bot').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v as 'auto' | 'semi' | 'manual' | undefined, m = g.match;
      if (!v || !m?.bot) return;
      m.bot.control = v; m.bot.moveX = m.bot.moveY = 0;
      this.seg(this.$('#dev-bot'), v);
    };

    this.$('#dev-play').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v, m = g.match;
      if (!v || !m) return;
      for (const c of m.commanders) c.ai.coach.lock = v === 'coach' ? null : v as Play;
      this.seg(this.$('#dev-play'), v);
    };

    this.$('#dev-pattern').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v, m = g.match;
      if (!v || !m) return;
      for (const c of m.commanders) c.ai.paint.lock = v === 'mixed' ? null : v as PaintPattern;
      this.seg(this.$('#dev-pattern'), v);
    };

    this.$('#dev-atk').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v, m = g.match; if (v === undefined || !m) return;
      m.stats[TEAM.ORANGE].atk = Number(v);
      this.seg(this.$('#dev-atk'), v);
    };
    for (const team of [TEAM.ORANGE, TEAM.LETTUCE] as TeamId[]) {
      this.$('#dev-hp-' + team).onclick = e => {
        const v = (e.target as HTMLElement).dataset.v, m = g.match; if (v === undefined || !m) return;
        m.setTileHp(team, Number(v), true);
        this.seg(this.$('#dev-hp-' + team), v);
      };
    }
    this.$<HTMLInputElement>('#dev-instant').onchange = e => {
      if (g.match) g.match.instantReload = (e.target as HTMLInputElement).checked;
    };

    this.$('#dev-brush-team').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v; if (v === undefined) return;
      g.devBrush.on = v !== 'off';
      if (g.devBrush.on) g.devBrush.team = Number(v) as TeamId;
      this.seg(this.$('#dev-brush-team'), v);
      shell().setStatus(g.devBrush.on ? 'Dev brush ON: tap or drag on the arena to paint.' : 'Dev brush off.');
    };
    this.$('#dev-brush-size').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v; if (v === undefined) return;
      g.devBrush.size = Number(v);
      this.seg(this.$('#dev-brush-size'), v);
    };
    this.$('#dev-speed').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v, m = g.match; if (v === undefined || !m) return;
      if (v === '0') m.paused = true; else { m.paused = false; m.speed = Number(v); }
      this.seg(this.$('#dev-speed'), v);
    };
    this.$$('[data-time]').forEach(b => b.onclick = () => { if (g.match) { g.match.timeLeft = Number(b.dataset.time); this.refresh(); } });
    this.$('#dev-end').onclick = () => { if (g.match) { this.close(); g.match.end('dev'); } };

    this.$$('[data-grant]').forEach(b => b.onclick = () => {
      const [key, amount] = b.dataset.grant!.split(':') as ['xp' | 'gems' | 'coins', string];
      shell().updateProgress(save => { save[key] = (save[key] || 0) + Number(amount); });
      shell().toast(b.textContent + ' granted');
      this.refresh();
    });

    this.$('#dev-weapons-reset').onclick = () => {
      resetWeaponOverrides();
      for (const id in WEAPON_DEFAULTS) WEAPONS[id] = { ...WEAPON_DEFAULTS[id] };
      this.renderWeapons(); this.renderRifle();
      shell().toast('Equipment reset to defaults');
    };
    this.$('#dev-eq-cat').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v as EquipmentCategory | undefined; if (!v) return;
      this.eqCat = v; this.eqId = equipmentIn(v)[0]; this.renderWeapons();
    };
    this.$('#dev-eq-list').onclick = e => {
      const v = (e.target as HTMLElement).closest<HTMLElement>('[data-eq]')?.dataset.eq; if (!v) return;
      this.eqId = v; this.renderWeapons();
    };

    // v0.3.27 equipment & rules
    const num = (sel: string, set: (v: number) => void) => {
      this.$<HTMLInputElement>(sel).onchange = e => { const v = Number((e.target as HTMLInputElement).value); if (isFinite(v) && v >= 0) set(v); };
    };
    num('#dev-capacity', v => { CONFIG.equipment.capacity = Math.floor(v); });
    // v0.3.31 energy balance (this device, reset on reload). Starting energy and
    // passive income are locked into a match when it starts; the rest apply at once.
    num('#dev-e-start', v => { CONFIG.points.start = v; });
    num('#dev-e-cap', v => { if (v < 1) return; CONFIG.points.cap = v; if (g.match) { g.match.pointCap = v; for (const t of [1, 2] as const) g.match.points[t] = Math.min(g.match.points[t], v); } });
    num('#dev-e-income', v => { CONFIG.points.baseIncome = v; });
    num('#dev-e-bonus', v => { CONFIG.points.bonusPer10 = v; });
    // v0.3.29 Capture Energy: from now on (the running match too)
    this.$<HTMLInputElement>('#dev-capture').onchange = e => {
      CONFIG.captureEnergy.on = (e.target as HTMLInputElement).checked;
      if (g.match) g.match.captureEnergy = CONFIG.captureEnergy.on;
    };
    num('#dev-capture-per', v => { CONFIG.captureEnergy.perTile = v; if (g.match) g.match.captureEnergyPerTile = v; });
    num('#dev-winpct', v => { CONFIG.rules.winPct = Math.min(100, Math.max(50, v)); });
    num('#dev-maxot', v => { CONFIG.rules.maxOvertime = v; });
    this.$<HTMLInputElement>('#dev-overtime').onchange = e => { CONFIG.rules.overtime = (e.target as HTMLInputElement).checked; };
    this.$<HTMLInputElement>('#dev-autodeploy').onchange = e => { if (g.match) { const on = (e.target as HTMLInputElement).checked; g.match.autoDeploy[TEAM.ORANGE] = on; g.match.autoRetire[TEAM.ORANGE] = on; } };
    this.$<HTMLInputElement>('#dev-botdeploy').onchange = e => { if (g.match) g.match.autoDeploy[TEAM.LETTUCE] = (e.target as HTMLInputElement).checked; };
    const retire = (team: TeamId) => {
      const m = g.match; if (!m) return;
      const mine = m.equipment.list.filter(e => e.team === team);
      if (mine.length) { m.equipment.retire(mine[mine.length - 1].uid); shell().toast('Retired: slot freed'); }
    };
    this.$('#dev-retire').onclick = () => retire(TEAM.ORANGE);
    const ol = this.$<HTMLInputElement>('#dev-outlines');
    ol.checked = g.field.equipmentView.showOutlines;
    ol.onchange = () => { g.field.equipmentView.showOutlines = ol.checked; };
    this.$('#dev-retire-bot').onclick = () => retire(TEAM.LETTUCE);
    const t360 = this.$<HTMLInputElement>('#dev-turn360');
    t360.value = String(TURN_SMOOTH.full);
    t360.onchange = () => { setTurnFull(Number(t360.value) || 3); t360.value = String(TURN_SMOOTH.full); };
    const br = this.$<HTMLInputElement>('#dev-breath');
    br.value = String(BREATH.scale);
    br.onchange = () => { setBreath(Number(br.value)); br.value = String(BREATH.scale); };
    const contact = this.$<HTMLInputElement>('#dev-contact');
    contact.checked = g.field.humans.bodyContact;
    contact.onchange = () => { g.field.humans.setBodyContact(contact.checked); };

    // v0.3.26 starting stats (permanent progression + opponent setup)
    const prog = g.progress;
    const lvSeg = (sel: string, get: () => number, set: (n: number) => void) => {
      this.$(sel).onclick = e => {
        const v = (e.target as HTMLElement).dataset.v; if (!v) return;
        set(Number(v)); this.seg(this.$(sel), String(get()));
      };
    };
    lvSeg('#dev-p-atk', () => prog.state.levels.paintAtk, n => prog.devSetLevel('paintAtk', n));
    lvSeg('#dev-p-hp', () => prog.state.levels.tileHp, n => prog.devSetLevel('tileHp', n));
    lvSeg('#dev-o-atk', () => loadOpponent().paintAtkLevel, n => saveOpponent({ ...loadOpponent(), paintAtkLevel: n }));
    lvSeg('#dev-o-hp', () => loadOpponent().tileHpLevel, n => saveOpponent({ ...loadOpponent(), tileHpLevel: n }));
    lvSeg('#dev-p-slots', () => prog.state.unitSlots, n => prog.devSetUnitSlots(n));
    const bs = this.$<HTMLInputElement>('#dev-bot-slots');
    bs.checked = CONFIG.unitSlots.botMatchesPlayer;
    bs.onchange = () => { CONFIG.unitSlots.botMatchesPlayer = bs.checked; shell().toast(bs.checked ? 'Bot: same unit slots as you (next battle)' : 'Bot: all 5 unit slots (next battle)'); };
    this.$('#dev-coins').onclick = () => { prog.devAddCoins(1000); this.refresh(); };
    this.$('#dev-prog-reset').onclick = () => { prog.devReset(); this.refresh(); shell().toast('Progression reset (level 1, 0 ⬢)'); };

    this.$('#dev-view').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v as 'top' | 'tactical' | undefined; if (!v) return;
      g.setView(v); this.seg(this.$('#dev-view'), v);
    };
    this.$<HTMLInputElement>('#dev-showcase').onchange = e => g.field.setShowcase((e.target as HTMLInputElement).checked);
    this.$<HTMLInputElement>('#dev-perf').onchange = e => g.perf.setOverlay((e.target as HTMLInputElement).checked);
    // (v0.3.91: the human characters' looks are in this View tab: Human characters)
    this.$('#dev-safe').onclick = e => {
      const v = (e.target as HTMLElement).dataset.v; if (!v) return;
      simulateSafeAreas(v === 'portrait' ? { top: 59, right: 0, bottom: 34, left: 0 }
        : v === 'landscape' ? { top: 0, right: 59, bottom: 21, left: 59 } : null);
      this.seg(this.$('#dev-safe'), v);
    };
  }

  private renderUnlocks(): void {
    const unlocks = shell().getProgress().unlocks || {};
    this.$('#dev-unlocks').innerHTML = UNLOCKS.map(([id, name, always]) =>
      `<label class="setting-row"><span>${esc(name)}</span><input class="switch" type="checkbox" data-unlock="${id}" ${always || unlocks[id] ? 'checked' : ''} ${always ? 'disabled' : ''}></label>`).join('');
    this.$$('[data-unlock]').forEach(el => (el as HTMLInputElement).onchange = () => {
      const on = (el as HTMLInputElement).checked;
      shell().updateProgress(save => { save.unlocks = { ...(save.unlocks || {}), [el.dataset.unlock!]: on }; });
    });
  }

  private renderTuning(): void {
    const rows: [string, string, number, number, number][] = [
      ['detectRange', 'Enemy detection range', 1, 60, 1],
      ['threatRange', 'Threat range', 1, 40, 1],
      ['preferMin', 'Preferred distance min', 0, 40, 1],
      ['preferMax', 'Preferred distance max', 1, 60, 1],
      ['advanceBeyond', 'Auto advances if farther than', 1, 60, 1],
      ['retargetEvery', 'Re-check targets every (s)', 0.05, 2, 0.05],
      ['thinkEvery', 'Change what it aims at every (s) — v0.3.64', 0, 15, 0.5],
      ['roamChance', 'Auto roam chance (0–1)', 0, 1, 0.05],
      ['accelTime', 'Speed-up time, all commanders (s)', 0, 2, 0.05],
      ['stopTime', 'Slow-down time, all commanders (s)', 0, 2, 0.05],
      ['smoothDraw', 'Smooth drawing between steps (1 on / 0 off)', 0, 1, 1],
      ['wanderAngle', 'AI walking sway (degrees)', 0, 90, 5],
      ['aimWobble', 'AI aim wobble (tiles)', 0, 2, 0.1],
      ['avoidOn', 'Tactical avoidance (1 on / 0 off)', 0, 1, 1],
      ['avoidStart', 'Avoid: start within (tiles)', 0, 60, 1],
      ['avoidUntil', 'Avoid: separate until (tiles)', 0, 80, 1],
      ['avoidStrength', 'Avoid: strength (0–2)', 0, 2, 0.1],
      ['turnStand', 'Auto turn speed standing (°/s) — v0.3.82', 10, 720, 10],
      ['turnWalk', 'Auto turn speed at half speed (°/s)', 10, 720, 10],
      ['turnFull', 'Auto turn speed at full speed (°/s)', 10, 720, 10],
      ['stayMin', 'Auto stays in an area at least (s) — v0.3.83', 0, 60, 1],
      ['stayMax', 'Auto stays in an area at most (s)', 0, 60, 1],
      ['playMin', 'Coach keeps a play at least (s)', 0, 60, 1]
    ];
    const val = (k: string) => TUNING[k as keyof Tuning];
    this.$('#dev-tune').innerHTML = rows.map(([k, label, min, max, step]) =>
      `<label class="setting-row"><span>${esc(label)}</span><input type="number" min="${min}" max="${max}" step="${step}" value="${esc(val(k))}" data-tune="${k}"></label>`).join('');
    this.$$('[data-tune]').forEach(el => {
      const inp = el as HTMLInputElement;
      inp.onchange = () => {
        const k = inp.dataset.tune!, v = Number(inp.value);
        if (!isFinite(v) || v < Number(inp.min) || v > Number(inp.max)) { inp.value = String(val(k)); return; }
        saveTuning(k as keyof Tuning, v);
      };
    });
  }

  /** Handheld Rapid Gun quick panel (Battle tab) — same numbers as the Weapons table. */
  private renderRifle(): void {
    this.$('#dev-rifle').innerHTML = GUN_ROWS.map(([k, label, step]) =>
      `<label class="setting-row"><span>${esc(label)}</span><input type="number" min="0" step="${step}" value="${esc(WEAPONS[STARTING_WEAPON][k])}" data-w="${STARTING_WEAPON}" data-k="${k}"></label>`).join('');
    this.bindWeaponInputs();
  }

  /**
   * v0.3.26 equipment editor: pick a category (Handheld / Movable / Fixed),
   * pick one item, edit its numbers in a phone-friendly list (no wide table).
   */
  private eqCat: EquipmentCategory = 'handheld';
  private eqId = STARTING_WEAPON;
  private renderWeapons(): void {
    const STATUS: Record<string, string> = { live: 'Live', card: 'Card', future: 'Future' };
    this.$('#dev-eq-cat').innerHTML = EQUIPMENT_CATEGORIES.map(c =>
      `<button data-v="${c.id}" class="${c.id === this.eqCat ? 'on' : ''}">${esc(c.name)} · ${equipmentIn(c.id).length}</button>`).join('');
    const ids = equipmentIn(this.eqCat);
    if (!ids.includes(this.eqId)) this.eqId = ids[0];
    this.$('#dev-eq-list').innerHTML = ids.map(id => {
      const w = WEAPONS[id];
      return `<button data-eq="${id}" class="${id === this.eqId ? 'on' : ''}"><strong>${esc(w.name)}</strong><small class="st-${w.status}">${STATUS[w.status]}${w.attacks ? '' : ' · support'}</small></button>`;
    }).join('');
    const w = WEAPONS[this.eqId];
    const rows: [keyof WeaponStats, string, number][] = [
      ['atk', 'Paint ATK (base; Global ATK level adds level − 1)', 1], ['magazine', 'Magazine (rounds, 0 = no reload)', 1],
      ['fireInterval', 'Fire interval (s, fixed)', 0.05], ['fireIntervalAtBase', 'Fire interval near base (s)', 0.05],
      ['fireJitter', 'Fire interval random spread', 0.05], ['reloadTime', 'Magazine reload (s)', 0.25],
      ['splash', 'Splash radius (tiles)', 1], ['range', 'Effective range (tiles)', 1], ['projectileSpeed', 'Shot speed', 50],
      ['cost', 'Deploy cost (battle points)', 1], ['slots', 'Equipment slots it takes', 1], ['footW', 'Footprint width (tiles)', 1], ['footH', 'Footprint depth (tiles)', 1],
      ['damage', 'Equipment damage per hit', 1], ['hp', 'Equipment HP', 1],
      ['unitShare', 'Shots at enemy units (%, 0 Painter · 30 Hybrid · 100 Hunter)', 5]];
    this.$('#dev-eq-editor').innerHTML = `<h3 class="dev-eq-title">${esc(w.name)} <small>${esc(w.category)} · ${STATUS[w.status]}${w.attacks ? '' : ' · support (never attacks)'}</small></h3>` +
      rows.map(([k, label, step]) =>
        `<label class="setting-row"><span>${esc(label)}</span><input type="number" min="0" step="${step}" value="${esc(w[k])}" data-w="${this.eqId}" data-k="${k}"></label>`).join('');
    this.bindWeaponInputs();
  }

  private bindWeaponInputs(): void {
    this.$$('[data-w]').forEach(el => {
      const inp = el as HTMLInputElement;
      inp.onchange = () => {
        const id = inp.dataset.w!, k = inp.dataset.k as keyof WeaponStats, v = Number(inp.value);
        if (!isFinite(v) || v < 0) { inp.value = String(WEAPONS[id][k]); return; }
        (WEAPONS[id] as unknown as Record<string, number>)[k] = v;
        // v0.3.29: a match locks its own copy of the table — the dev tool edits that copy too
        const md = this.game.match?.defs[id];
        if (md) (md as unknown as Record<string, number>)[k] = v;
        saveWeaponOverride(id, k, v);
        this.$$(`[data-w="${id}"][data-k="${k}"]`).forEach(o => { if (o !== inp) (o as HTMLInputElement).value = String(v); });
      };
    });
  }

  /** Live numbers, refreshed 4x a second while open. */
  private refresh(): void {
    const g = this.game, m = g.match, live = !!m && g.isActive();
    this.$$('[data-dev-tab]').forEach(b => b.classList.toggle('on', b.dataset.devTab === this.tab));
    this.seg(this.$('#dev-collision'), g.collisionMode);
    this.$$('[data-dev-page]').forEach(p => p.classList.toggle('active', p.dataset.devPage === this.tab));
    this.$$('[data-match-only]').forEach(el => el.classList.toggle('hidden', !live));
    this.$$('[data-needs-match]').forEach(el => el.classList.toggle('hidden', live));
    // v0.3.27 equipment & rules (don't overwrite a field while it's being typed in)
    const setIf = (sel: string, v: string | number | boolean) => {
      const el = this.$<HTMLInputElement>(sel);
      if (document.activeElement === el) return;
      if (typeof v === 'boolean') el.checked = v; else el.value = String(v);
    };
    setIf('#dev-capacity', CONFIG.equipment.capacity); setIf('#dev-winpct', CONFIG.rules.winPct);
    setIf('#dev-overtime', CONFIG.rules.overtime); setIf('#dev-maxot', CONFIG.rules.maxOvertime);
    setIf('#dev-capture', CONFIG.captureEnergy.on); setIf('#dev-capture-per', CONFIG.captureEnergy.perTile);
    setIf('#dev-e-start', CONFIG.points.start); setIf('#dev-e-cap', CONFIG.points.cap); setIf('#dev-e-income', CONFIG.points.baseIncome); setIf('#dev-e-bonus', CONFIG.points.bonusPer10);
    if (m) {
      const r = m.report, f = (n: number) => n.toFixed(1);
      this.$('#dev-energy').textContent = `Energy earned — 🍊 passive ${f(r.passive[1])} + capture ${f(r.capture[1])} · 🥬 passive ${f(r.passive[2])} + capture ${f(r.capture[2])}.`;
      setIf('#dev-autodeploy', m.autoDeploy[TEAM.ORANGE]); setIf('#dev-botdeploy', m.autoDeploy[TEAM.LETTUCE]);
      const c = (t: number, k: string) => m.equipment.list.filter(e => e.team === t && e.kind === k).length;
      this.$('#dev-eq-ai').textContent = `Now (turrets / cannons / walls): 🍊 ${c(1, 'rapidGunTurret')} / ${c(1, 'cannon')} / ${c(1, 'shieldWall')} (▦ ${m.equipment.slotsUsed(1)}) · 🥬 ${c(2, 'rapidGunTurret')} / ${c(2, 'cannon')} / ${c(2, 'shieldWall')} (▦ ${m.equipment.slotsUsed(2)}) · bot: ${m.equipAI[2].last || '—'}`;
    }

    // v0.3.99 GDM's vitals: the card's choices, the played one's vitals and training
    { const vh = g.vitalsHud;
      this.seg(this.$('#dev-vit-shown'), vh.choices.shown); this.seg(this.$('#dev-vit-style'), vh.choices.style); this.seg(this.$('#dev-vit-units'), vh.choices.units);
      this.seg(this.$('#dev-vit-trainspeed'), String(vh.training.speed));
      { const r = this.$('#dev-vit-breath') as HTMLInputElement; if (document.activeElement !== r) r.value = String(vh.breathVolume); this.$('#dev-vit-breath-out').textContent = `${vh.breathVolume}%`; }
      const t = vh.shownTraining;
      this.$('#dev-vit-training').innerHTML = t ? stat('Whose', t.who) + stat('Fitness', Math.round(t.values.fitness)) + stat('Endurance', `${Math.round(t.values.endurance)}%`) + stat('Recovery', `${Math.round(t.values.recovery)}%`) + stat('Strength', `${Math.round(t.values.strength)}%`) : stat('Training', 'shown once a match is on');
      if (live && m) {
        const pl = m.player, r = pl.vitals.reading, pc = (v: number) => `${Math.round(v * 100)}%`;
        this.$('#dev-vit-live').innerHTML = stat('Pace', `${pl.pace.name || 'standing'} · ${pl.pace.speed.toFixed(2)} m/s`) + stat('Heart / breathing', `${r.heartRate.toFixed(0)} bpm · ${r.breathsPerMinute.toFixed(0)} br/min`) +
          stat('Stamina / pool', `${pc(r.stamina)} / ${pc(r.staminaPool)}`) + stat('Effort / capacity', `${pc(r.effort)} / ${r.capacity.toFixed(2)}`) +
          stat('Energy (sleepiness · fatigue)', `${pc(r.energy)} (${pc(r.sleepiness)} · ${pc(r.fatigue)})`) + stat('Stomach / bladder', `${r.stomachMl.toFixed(0)} mL · ${pc(r.bathroom)}`) +
          stat('Weeks pregnant', pl.vitals.weeksPregnant.toFixed(1)) + stat('Winded', pl.pace.holdLeft > 0 ? `${pl.pace.windedFor.toFixed(1)} s (bent ${pc(pl.windedWeight)})` : pl.pace.winded ? `getting paces back (${pl.pace.regained})` : 'no') +
          stat('Fear / threat', `${pc(r.fear)} / ${pc(pl.threat)}`) + stat('Eating', pl.eating.seconds > 0 ? `${pl.eating.food.toFixed(0)} mL food · ${pl.eating.water.toFixed(0)} mL water · ${pl.eating.seconds.toFixed(1)} s` : 'no') +
          stat('Bathroom', pl.bathroomLeft > 0 ? `squatting ${pl.bathroomLeft.toFixed(1)} s` : pl.mustGoNow ? 'must go now' : r.bathroomEta !== null ? `goes in ${r.bathroomEta.toFixed(0)} s` : 'no') +
          stat('Game clock', m.clock.text);
        this.$('#dev-vit-carried').innerHTML = stat('Carried', `🍫 ${pl.carried.snack} · 🧴 ${pl.carried.bottle} · 🥤 ${pl.carried.canteen}`);
        this.$$('#dev-vit-food [data-vit="snack"], #dev-vit-food [data-vit="bottle"], #dev-vit-food [data-vit="canteen"]').forEach(b => { (b as HTMLButtonElement).disabled = (pl.carried[b.dataset.vit as 'snack'] ?? 0) <= 0; });
      }
    }

    // v0.3.26 starting stats
    const pg = g.progress.state, op = loadOpponent();
    this.seg(this.$('#dev-p-atk'), String(pg.levels.paintAtk)); this.seg(this.$('#dev-p-hp'), String(pg.levels.tileHp)); this.seg(this.$('#dev-p-slots'), String(pg.unitSlots));
    this.seg(this.$('#dev-o-atk'), String(op.paintAtkLevel)); this.seg(this.$('#dev-o-hp'), String(op.tileHpLevel));
    this.$('#dev-wallet').textContent = pg.coins.toLocaleString();

    if (live && m) {
      this.seg(this.$('#dev-atk'), String(m.stats[TEAM.ORANGE].atk));
      if (m.bot) this.seg(this.$('#dev-bot'), m.bot.control);
      this.seg(this.$('#dev-hp-1'), String(m.stats[TEAM.ORANGE].tileHp));
      this.seg(this.$('#dev-hp-2'), String(m.stats[TEAM.LETTUCE].tileHp));
      this.$<HTMLInputElement>('#dev-instant').checked = m.instantReload;
      const sc = m.scoreCounts(), p = m.percents(), t = m.timeLeft;
      this.$('#dev-live').innerHTML =
        stat('Orange tiles', `${sc.orange.toLocaleString()} (${(sc.orange / sc.total * 100).toFixed(2)}%)`) +
        stat('Lettuce tiles', `${sc.lettuce.toLocaleString()} (${(sc.lettuce / sc.total * 100).toFixed(2)}%)`) +
        stat('Neutral tiles', sc.neutral.toLocaleString()) +
        stat('Paintable tiles', `${sc.total.toLocaleString()} (bases excluded)`) + stat('HUD shows', `${p.orange}% – ${p.lettuce}%`) +
        stat('Time left', `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`) +
        stat('Battle points', `🍊 ${m.points[1].toFixed(1)} (+${m.pointIncome(1).toFixed(1)}/s) · 🥬 ${m.points[2].toFixed(1)} (+${m.pointIncome(2).toFixed(1)}/s)`) +
        stat('Locked levels', `🍊 ATK ${m.loadouts[1].paintAtkLevel} · HP ${m.loadouts[1].tileHpLevel} · 🥬 ATK ${m.loadouts[2].paintAtkLevel} · HP ${m.loadouts[2].tileHpLevel}`) +
        stat('🍊 ATK / tile HP', `${m.stats[1].atk} / ${m.stats[1].tileHp}`) +
        stat('🥬 tile HP', m.stats[2].tileHp) +
        stat('Ammo', m.weapon.reloading ? `reloading ${m.weapon.reloadLeft.toFixed(1)} s` : `${m.weapon.ammo} / ${m.weapon.magazine}`) +
        stat('Next shot', m.reload > 0 ? m.reload.toFixed(2) + ' s' : 'ready') +
        stat('Last wait', m.weapon.lastInterval.toFixed(2) + ' s') +
        stat('Shots in flight', m.projectiles.length) +
        stat('Plays', m.commanders.map(c => (c.team === 1 ? '🍊 ' : '🥬 ') + PLAY_INFO[c.ai.coach.play].emoji + ' ' + PLAY_INFO[c.ai.coach.play].name + (c.ai.coach.lock ? ' (locked)' : ` (${Math.round(m.elapsed - c.ai.coach.since)}s)`)).join(' · ')) +
        stat('Patterns', m.commanders.map(c => (c.team === 1 ? '🍊 ' : '🥬 ') + c.ai.paint.pattern + (c.ai.paint.lock ? '' : ` (${Math.ceil(c.ai.paint.timer)}s)`)).join(' · ')) +
        (m.bot ? stat('🥬 Bot', `${m.bot.control} · ${m.bot.ai.state} · ${m.bot.weapon.reloading ? 'reloading' : m.bot.weapon.ammo + '/' + m.bot.weapon.magazine}`) : '') +
        stat('Control', m.mode + (m.mode !== 'manual' ? ` · ${m.player.ai.kind || 'no target'}` : '')) +
        stat('AI state', m.mode === 'auto' ? `${m.player.ai.state} · front ${isFinite(m.player.ai.frontTiles) ? m.player.ai.frontTiles.toFixed(1) : '–'} tiles` : '–') +
        stat('Movement', m.collisionMode + (m.mover.trapped ? ' · TRAPPED' : m.mover.grace.size ? ' · grace' : '')) +
        stat('Sim ticks', m.ticks.toLocaleString()) + stat('FPS', g.perf.fps) + stat('Draw calls', g.perf.drawCalls);
    }
    const pr = shell().getProgress();
    this.$('#dev-progress').innerHTML = stat('Level', Math.floor(pr.xp / 100) + 1) + stat('EXP', pr.xp.toLocaleString()) +
      stat('Research ◆', pr.gems.toLocaleString()) + stat('Coins ⬢', pr.coins.toLocaleString());

    const rig = g.field.rig, perf = g.perf, mem = perf.memoryMb();
    this.seg(this.$('#dev-view'), g.view);
    this.$<HTMLInputElement>('#dev-showcase').checked = g.field.showcaseOn;
    this.$<HTMLInputElement>('#dev-perf').checked = perf.overlayOn;
    {
      const hs = g.field.humans.settings, hu = g.field.humans;
      this.$('#dev-h-info').innerHTML = stat('Drawn', !hs.on ? 'robots (off)' : hu.active ? 'humans' : hu.failed.length ? 'robots (failed: ' + hu.failed.join(', ') + ')' : 'robots (loading…)') +
        stat('Downloaded', hu.loadedMb.toFixed(2) + ' MB');
    }
    this.$('#dev-info').innerHTML = stat('Version', 'v' + VERSION) +
      stat('FPS', perf.fps) + stat('Worst frame', perf.worstMs.toFixed(0) + ' ms') +
      stat('Render time', perf.renderMs.toFixed(2) + ' ms') + stat('Draw calls', perf.drawCalls) +
      stat('Triangles', perf.triangles.toLocaleString()) + (mem !== null ? stat('JS memory', mem + ' MB') : '') +
      stat('Pixel ratio', g.field.renderer.getPixelRatio()) +
      stat('Quality', String(shell().getSettings().quality || 'High')) +
      stat('Screen', screenLine()) +
      stat('Safe areas', readSafeAreas()) +
      stat('Arena box', `${Math.round(rig.viewW)} × ${Math.round(rig.viewH)}`) +
      stat('Zoom', `${rig.zoom.toFixed(2)}× (max ${rig.maxZoom.toFixed(2)}×)`) +
      stat('Tile on screen', (CONFIG.grid.tile * rig.scale).toFixed(1) + ' px') +
      stat('Camera follow', rig.following ? 'following' : 'disconnected') +
      stat('Models', g.field.models.failed.length ? 'fallback: ' + g.field.models.failed.join(', ') : g.field.models.ready ? 'all loaded' : 'loading…');
  }

  open(): void {
    if (!this.root) this.build();
    this.renderUnlocks();
    this.renderWeapons();
    const m = this.game.match;
    if (m) this.seg(this.$('#dev-speed'), m.paused ? '0' : String(m.speed));
    this.refresh();
    this.root.classList.add('open');
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.refresh(), 250);
  }

  close(): void {
    if (!this.root) return;
    this.root.classList.remove('open');
    clearInterval(this.timer);
  }
}
