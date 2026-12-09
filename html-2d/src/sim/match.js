/* =====================================================================
   Match — one battle's simulation (the "rules of the game").
   ---------------------------------------------------------------------
   IMPORTANT DESIGN RULE: this file never touches the page, the canvas or
   the UI. It only holds numbers and rules. The renderer READS a match,
   and the UI shows its snapshot(). That separation is what lets us move
   to TypeScript + Three.js later without rewriting the game logic.

   Fixed timestep: the phone may draw at 60, 120 or 30 fps, but the game
   always advances in identical 1/30-second steps. update(realSeconds)
   just decides how many of those steps to run.
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.Match = class Match {
  /**
   * @param {object} opts
   *   duration   seconds the match lasts (default 7 min)
   *   difficulty 'Easy' | 'Normal' | 'Hard' (stored for the bot in Step 6)
   *   mode       'manual' | 'assisted' | 'auto' control mode
   *   label      text for the HUD pill, e.g. 'QUICK / 1v1'
   */
  constructor(opts = {}) {
    const cfg = TOVL.CONFIG;
    this.cfg = cfg;
    this.duration = opts.duration || cfg.match.defaultDuration;
    this.difficulty = opts.difficulty || 'Normal';
    this.mode = opts.mode || 'manual';
    this.label = opts.label || 'QUICK / 1v1';

    this.timeLeft = this.duration;   // seconds remaining (float)
    this.elapsed = 0;                // seconds played
    this.ticks = 0;                  // simulation steps run
    this.phase = 'running';          // 'running' | 'ended'
    this.paused = false;
    this.speed = 1;                  // dev menu can fast-forward (x4, x16)
    this.result = null;              // filled in when the match ends

    this._step = 1 / cfg.match.stepHz;
    this._acc = 0;
    this._listeners = {};

    /* ---- Territory grid ---- */
    const g = cfg.grid;
    this.grid = new TOVL.TileGrid(g.cols, g.rows);
    this.grid.fillStartSplit(cfg.tile.startHp);

    /* ---- Points (display only in Step 1) ---- */
    this.points = { [TOVL.TEAM.ORANGE]: cfg.points.start, [TOVL.TEAM.LETTUCE]: cfg.points.start };
    this.pointCap = cfg.points.cap;

    /* ---- Entities: bases + commander, indexed for nearby lookups ---- */
    this.spatial = new TOVL.SpatialHash(112); // 8 tiles per bucket
    this.entities = [];
    this.bases = cfg.bases.map((b, n) => this._addEntity({
      id: 'base-' + n,
      kind: 'base',
      team: b.team,
      col: b.col, row: b.row, w: b.w, h: b.h,
      // world-pixel centre and radius
      x: g.originX + (b.col + b.w / 2) * g.tile,
      y: g.originY + (b.row + b.h / 2) * g.tile,
      r: Math.max(b.w, b.h) * g.tile / 2,
      destructible: false // bases can't be destroyed in the prototype
    }));

    const home = this.bases.find(b => b.team === TOVL.TEAM.ORANGE);
    this.commander = this._addEntity({
      id: 'commander',
      kind: 'commander',
      team: TOVL.TEAM.ORANGE,
      x: home.x,
      y: home.y - (home.h / 2 + cfg.commander.rowsAboveBase) * g.tile,
      r: cfg.commander.radius,
      hp: TOVL.WEAPONS.sniper.hp,
      maxHp: TOVL.WEAPONS.sniper.hp
    });
  }

  _addEntity(e) {
    this.entities.push(e);
    this.spatial.insert(e);
    return e;
  }

  /* Tiny event system: match.on('end', fn) */
  on(name, fn) { (this._listeners[name] = this._listeners[name] || []).push(fn); }
  _emit(name, data) { (this._listeners[name] || []).forEach(fn => fn(data)); }

  /* Called once per drawn frame with real elapsed seconds. */
  update(realDt) {
    if (this.phase !== 'running' || this.paused) return;
    this._acc += Math.min(realDt, 0.25) * this.speed;
    let steps = 0;
    const maxSteps = this.cfg.match.maxCatchUpSteps * this.speed;
    while (this._acc >= this._step && steps < maxSteps) {
      this._fixedStep(this._step);
      this._acc -= this._step;
      steps++;
      if (this.phase !== 'running') break;
    }
    if (steps >= maxSteps) this._acc = 0; // phone stalled: drop the backlog
  }

  /* One identical slice of game time. All future rules go in here. */
  _fixedStep(dt) {
    this.ticks++;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) this.end('time');
  }

  /* Score as fractions 0..1 of the whole grid. */
  shares() { return this.grid.shares(); }

  /* Whole-number percentages for the HUD that always add up correctly. */
  percents() {
    const c = this.grid.counts, n = this.grid.size;
    const orange = Math.round(c[TOVL.TEAM.ORANGE] / n * 100);
    const neutral = Math.round(c[TOVL.TEAM.NEUTRAL] / n * 100);
    const lettuce = c[TOVL.TEAM.NEUTRAL] === 0 ? 100 - orange : Math.round(c[TOVL.TEAM.LETTUCE] / n * 100);
    return { orange, lettuce, neutral };
  }

  end(reason = 'time') {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    const c = this.grid.counts;
    const o = c[TOVL.TEAM.ORANGE], l = c[TOVL.TEAM.LETTUCE];
    this.result = {
      reason,                                   // 'time' | 'surrender' | 'dev'
      winner: o > l ? 'orange' : l > o ? 'lettuce' : 'draw',
      orangeTiles: o, lettuceTiles: l,
      ...this.percents(),
      elapsed: this.elapsed
    };
    this._emit('end', this.result);
  }

  /* Plain data the UI shell shows. Nothing here is a live reference. */
  snapshot() {
    const p = this.percents();
    return {
      time: Math.ceil(this.timeLeft),
      orange: p.orange,
      lettuce: p.lettuce,
      points: this.points[TOVL.TEAM.ORANGE],
      cap: this.pointCap,
      mode: this.mode,
      paused: this.paused,
      phase: this.phase
    };
  }
};
