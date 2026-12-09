/* =====================================================================
   Game — glue between the approved UI shell and the real engine.
   ---------------------------------------------------------------------
   Who does what:
     Match (sim/)          → the rules and numbers. No page access.
     ArenaRenderer (render/) → draws a Match on the canvas.
     Camera (render/)      → zoom / pan / follow.
     ArenaInput (input/)   → fingers, mouse, keys → camera or callbacks.
     TeamOrangeShell       → ChatGPT's UI: menus, HUD, dialogs.
     Game (this file)      → starts matches, runs the frame loop, and
                             pushes snapshots to the shell's HUD.

   The shell calls into us through the "engine slot" it exposes:
   TeamOrangeShell.registerEngine(TOVL.Game).
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.Game = {
  match: null,
  camera: null,
  renderer: null,
  input: null,
  _last: 0,
  _hudKey: '',
  _fps: { value: 0, frames: 0, t: 0 },
  _brushStroke: null,
  devBrush: { team: 0, size: 3, on: false }, // dev paint tool settings
  devOverlay: false,

  get shell() { return window.TeamOrangeShell; },

  init() {
    const room = TOVL.CONFIG.room;
    const canvas = document.getElementById('arena');
    this.camera = new TOVL.Camera(room.width, room.height);
    this.renderer = new TOVL.ArenaRenderer(canvas, this.camera);
    this.input = new TOVL.ArenaInput(canvas, this.camera, {
      isActive: () => this.isActive() && this.shell.currentScreen() === 'battle',
      onBrush: (w, phase) => this._brush(w, phase),
      onHover: w => this._hover(w),
      onCamera: () => { this.renderer.needsRender = true; },
      onKey: k => this._key(k)
    });
    this.shell.registerEngine(this);
    const v = document.getElementById('build-version');
    if (v) v.textContent = 'v' + TOVL.VERSION;
    addEventListener('resize', () => { this.renderer.needsRender = true; });
    requestAnimationFrame(t => this._loop(t));
  },

  /* True while a real (non-demo) match is loaded. */
  isActive() { return !!this.match && this.shell.battleSource() === 'real'; },

  /* Quick Battle "Start battle" button. Reads the setup screen choices. */
  startQuickBattle() {
    const s = this.shell.getQuickSetup();
    this.start({ duration: s.duration, difficulty: s.difficulty, mode: s.mode, label: 'QUICK / 1v1' });
  },

  start(opts) {
    this.match = new TOVL.Match(opts);
    this.match.on('end', result => this._finish(result));
    this.renderer.setMatch(this.match);
    this.camera.fit();
    this._hudKey = '';
    this._last = performance.now();
    this.shell.beginRealBattle({ label: this.match.label, version: TOVL.VERSION });
    this._startView();
    this._pushHud(true);
    this.shell.emit('engine-match-start', { duration: this.match.duration, difficulty: this.match.difficulty, mode: this.match.mode });
  },

  /* Starting camera: on a portrait phone, zoom to the grid's width around
     the commander (see CONFIG.camera.startAtGridWidthInPortrait). The arena
     box only has its real size once the battle screen is showing, so we
     measure it first. */
  _startView() {
    this.renderer.render(true); // sizes the canvas + camera viewport
    const portrait = innerHeight > innerWidth;
    if (TOVL.CONFIG.camera.startAtGridWidthInPortrait && portrait) {
      const c = this.match.commander;
      this.camera.fitGridWidth(c.x, c.y);
      this.renderer.needsRender = true;
    }
  },

  /* ---------------- frame loop ---------------- */
  _loop(now) {
    const dt = Math.min(0.25, (now - this._last) / 1000 || 0);
    this._last = now;
    const onScreen = this.isActive() && this.shell.currentScreen() === 'battle' && !document.hidden;
    if (onScreen) {
      const m = this.match;
      m.update(dt);
      this.camera.follow(m.commander.x, m.commander.y, dt);
      this.renderer.setColorblind(!!this.shell.getSettings().colorblind);
      this.renderer.render();
      this._pushHud(false);
      // FPS counter for the dev menu
      this._fps.frames++;
      if (now - this._fps.t >= 1000) { this._fps.value = this._fps.frames; this._fps.frames = 0; this._fps.t = now; }
    }
    requestAnimationFrame(t => this._loop(t));
  },

  /* Only touch the HUD DOM when a shown value actually changed. */
  _pushHud(force) {
    if (!this.match) return;
    const s = this.match.snapshot();
    const key = [s.time, s.orange, s.lettuce, s.points, s.mode, s.paused].join('|');
    if (!force && key === this._hudKey) return;
    this._hudKey = key;
    this.shell.renderBattle(s);
  },

  /* ---------------- calls from the shell ---------------- */
  render() { if (this.renderer) { this.renderer.needsRender = true; this.renderer.render(); } },
  pause(v) { if (this.match) { this.match.paused = v; this._last = performance.now(); this._pushHud(true); } },
  end(reason = 'surrender') { if (this.match) this.match.end(reason); },
  abandon() { this.match = null; this.renderer.setMatch(null); },
  zoomIn() { this.camera.zoomCenter(TOVL.CONFIG.camera.buttonStep); this.renderer.needsRender = true; },
  zoomOut() { this.camera.zoomCenter(1 / TOVL.CONFIG.camera.buttonStep); this.renderer.needsRender = true; },
  fit() { this.camera.fit(); this.renderer.needsRender = true; },
  cycleMode() {
    const modes = ['manual', 'assisted', 'auto'];
    this.match.mode = modes[(modes.indexOf(this.match.mode) + 1) % 3];
    this._pushHud(true);
  },
  onCardSelect() { this.shell.setStatus('Weapon cards go live in Step 4. Try pinch zoom and the 🛠 Dev menu.'); },
  onFire() { this.shell.setStatus('Aiming and the sniper arrive in Step 2.'); },
  onJoystick() { this.shell.setStatus('Commander movement arrives in Step 2.'); },

  _finish(r) {
    const title = r.winner === 'orange' ? 'Victory' : r.winner === 'lettuce' ? 'Defeat' : 'Draw';
    this.shell.showResults({ title, orange: r.orange, lettuce: r.lettuce, reason: r.reason });
    this.shell.emit('engine-match-end', r);
  },

  _key(k) {
    if (k === '+' || k === '=') this.zoomIn();
    else if (k === '-' || k === '_') this.zoomOut();
    else if (k === 'f' || k === 'F' || k === '0') this.fit();
    else if (k === '`') TOVL.DevMenu && TOVL.DevMenu.open();
  },

  /* ---------------- developer paint brush ---------------- */
  _brush(world, phase) {
    if (!this.devBrush.on || !this.match) return false;
    if (phase === 'up' || !world) { this._brushStroke = null; return true; }
    this._paintAt(world.x, world.y);
    return true;
  },

  _hover(world) {
    if (!this.devBrush.on || !world) {
      if (this.renderer.brush) { this.renderer.brush = null; this.renderer.needsRender = true; }
      return;
    }
    const g = TOVL.CONFIG.grid;
    this.renderer.brush = { x: world.x, y: world.y, radius: (this.devBrush.size / 2) * g.tile, team: this.devBrush.team };
    this.renderer.needsRender = true;
  },

  /* Paint a square of tiles (size x size) centred under the pointer. */
  _paintAt(wx, wy) {
    const g = TOVL.CONFIG.grid, grid = this.match.grid;
    const col = Math.floor((wx - g.originX) / g.tile), row = Math.floor((wy - g.originY) / g.tile);
    const half = Math.floor(this.devBrush.size / 2);
    for (let r = row - half; r <= row + half; r++)
      for (let c = col - half; c <= col + half; c++)
        grid.setCell(c, r, this.devBrush.team, TOVL.CONFIG.tile.startHp);
    this._hover({ x: wx, y: wy });
  }
};

/* Start once the page (and the shell) are ready. */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => TOVL.Game.init());
else TOVL.Game.init();
