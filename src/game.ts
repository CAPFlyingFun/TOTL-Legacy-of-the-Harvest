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
import { Match, type MatchOptions, type MatchResult } from './sim/match';
import { Battlefield, type Quality } from './render/battlefield';
import type { ViewMode } from './render/cameraRig';
import { ArenaInput } from './input/arenaInput';
import { shell } from './shell/shellApi';
import { PerfMonitor } from './perf';

const VIEW_KEY = 'tovl-view';

export class Game {
  match: Match | null = null;
  readonly field: Battlefield;
  readonly perf = new PerfMonitor();
  view: ViewMode = 'top';
  devBrush = { on: false, team: TEAM.ORANGE as TeamId, size: 3 };
  private last = performance.now();
  private hudKey = '';
  private devOpener: (() => void) | null = null;

  constructor() {
    const canvas = document.getElementById('arena3d') as HTMLCanvasElement;
    this.field = new Battlefield(canvas);
    try { if (localStorage.getItem(VIEW_KEY) === 'tactical') this.view = 'tactical'; } catch { /* no storage */ }
    this.field.setView(this.view);

    new ArenaInput(canvas, this.field.rig, {
      isActive: () => this.isActive() && shell().currentScreen() === 'battle',
      onBrush: (w, phase) => this.brush(w, phase),
      onHover: w => this.hover(w),
      onCamera: () => {},
      onKey: k => this.key(k)
    });

    shell().registerEngine(this);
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
    const s = shell().getQuickSetup();
    this.start({ duration: s.duration, difficulty: s.difficulty, mode: s.mode, label: 'QUICK / 1v1' });
  }

  start(opts: MatchOptions): void {
    this.match = new Match(opts);
    this.match.onEnd(r => this.finish(r));
    this.field.setMatch(this.match);
    this.field.rig.fit();
    this.hudKey = '';
    this.last = performance.now();
    shell().beginRealBattle({ label: this.match.label });
    this.updateViewButton();
    this.startView();
    this.pushHud(true);
    shell().emit('engine-match-start', { duration: this.match.duration, difficulty: this.match.difficulty, mode: this.match.mode });
  }

  /** Portrait phones start zoomed to the grid width around the commander (v0.2.1). */
  private startView(): void {
    this.field.resize();
    if (CONFIG.camera.startAtGridWidthInPortrait && innerHeight > innerWidth) {
      const c = this.match!.commander;
      this.field.rig.fitGridWidth(c.x, c.y);
    }
  }

  private finish(r: MatchResult): void {
    const title = r.winner === 'orange' ? 'Victory' : r.winner === 'lettuce' ? 'Defeat' : 'Draw';
    shell().showResults({ title, orange: r.orange, lettuce: r.lettuce, reason: r.reason });
    shell().emit('engine-match-end', r);
  }

  /* ---------------- frame loop ---------------- */
  private loop(now: number): void {
    const dt = Math.min(0.25, (now - this.last) / 1000 || 0);
    this.last = now;
    if (this.isActive() && shell().currentScreen() === 'battle' && !document.hidden) {
      const m = this.match!;
      m.update(dt);
      const s = shell().getSettings();
      this.field.setColorblind(!!s.colorblind);
      this.field.setQuality((s.quality as Quality) || 'High');
      this.field.rig.follow(m.commander.x, m.commander.y, dt);
      this.field.render(dt);
      this.pushHud(false);
      this.perf.frame(now, this.field.stats);
    }
    requestAnimationFrame(t => this.loop(t));
  }

  /** Only touch the HUD DOM when a shown value changed. */
  private pushHud(force: boolean): void {
    if (!this.match) return;
    const s = this.match.snapshot();
    const key = [s.time, s.orange, s.lettuce, s.points, s.mode, s.paused].join('|');
    if (!force && key === this.hudKey) return;
    this.hudKey = key;
    shell().renderBattle(s);
  }

  /* ---------------- called by the shell ---------------- */
  render(): void { /* the frame loop draws every frame */ }
  pause(v: boolean): void { if (this.match) { this.match.paused = v; this.last = performance.now(); this.pushHud(true); } }
  end(reason: 'surrender' | 'dev' = 'surrender'): void { this.match?.end(reason); }
  abandon(): void { this.match = null; this.field.setMatch(null); }
  zoomIn(): void { this.field.rig.zoomCenter(CONFIG.camera.buttonStep); }
  zoomOut(): void { this.field.rig.zoomCenter(1 / CONFIG.camera.buttonStep); }
  fit(): void { this.field.rig.fit(); }
  cycleMode(): void {
    if (!this.match) return;
    const modes = ['manual', 'assisted', 'auto'] as const;
    this.match.mode = modes[(modes.indexOf(this.match.mode) + 1) % 3];
    this.pushHud(true);
  }
  onCardSelect(): void { shell().setStatus('Weapon cards go live in Step 4. Try pinch zoom, the 3D button and the 🛠 Dev menu.'); }
  onFire(): void { shell().setStatus('Aiming and the sniper arrive in Step 2.'); }
  onJoystick(): void { shell().setStatus('Commander movement arrives in Step 2.'); }
  openDev(): void { this.devOpener?.(); }

  /** Top-down ⇄ tactical. Same battlefield, simulation and models. */
  toggleView(): void { this.setView(this.view === 'top' ? 'tactical' : 'top'); }
  setView(v: ViewMode): void {
    this.view = v;
    this.field.setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ }
    this.updateViewButton();
    shell().setStatus(v === 'top' ? 'Top-down view.' : 'Tactical 3D view.');
  }
  private updateViewButton(): void {
    const b = document.getElementById('view-toggle');
    if (b) b.textContent = this.view === 'top' ? '3D' : '2D';
  }

  private key(k: string): void {
    if (k === '+' || k === '=') this.zoomIn();
    else if (k === '-' || k === '_') this.zoomOut();
    else if (k === 'f' || k === 'F' || k === '0') this.fit();
    else if (k === 'v' || k === 'V') this.toggleView();
    else if (k === '`') this.openDev();
  }

  /* ---------------- developer paint brush ---------------- */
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
    if (!this.devBrush.on || !w) { this.field.setBrush(null); return; }
    this.field.setBrush({ x: w.x, y: w.y, radius: (this.devBrush.size / 2) * CONFIG.grid.tile, team: this.devBrush.team });
  }
}
