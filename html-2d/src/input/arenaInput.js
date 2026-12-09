/* =====================================================================
   ArenaInput — touch, mouse and keyboard on the arena canvas.
   ---------------------------------------------------------------------
   Touch (iPhone):
     • 2 fingers  → pinch to zoom + drag to pan (together)
     • 1 finger   → reserved for aiming (Step 2); paints in dev brush mode
   Mouse (PC):
     • wheel             → zoom toward the cursor
     • right/middle drag → pan
     • left click        → reserved for aiming; paints in dev brush mode
   Keyboard (PC): + / − zoom, F or 0 = Fit, ` (backtick) = developer menu

   This file only turns gestures into camera moves or callbacks. It holds
   no game rules.
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.ArenaInput = class ArenaInput {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {TOVL.Camera} camera
   * @param {object} hooks
   *   isActive()            → true while a real match is on screen
   *   onBrush(world, phase) → dev paint brush (phase 'down'|'move'|'up'); return true if it used the pointer
   *   onHover(world|null)   → pointer moved over the arena (for the brush outline)
   *   onCamera()            → camera changed by the player
   *   onKey(key)            → shortcut keys
   */
  constructor(canvas, camera, hooks) {
    this.canvas = canvas;
    this.camera = camera;
    this.hooks = hooks;
    this.pointers = new Map(); // pointerId -> {x, y} in canvas css px
    this.gesture = null;       // two-finger gesture state
    this.mousePan = null;      // right/middle mouse drag
    this.brushing = false;

    const on = (el, ev, fn, opt) => el.addEventListener(ev, fn, opt);
    on(canvas, 'pointerdown', e => this._down(e));
    on(canvas, 'pointermove', e => this._move(e));
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => on(canvas, ev, e => this._up(e)));
    on(canvas, 'pointerleave', () => this.hooks.onHover && this.hooks.onHover(null));
    on(canvas, 'wheel', e => this._wheel(e), { passive: false });
    on(canvas, 'contextmenu', e => { if (this.hooks.isActive()) e.preventDefault(); });
    on(window, 'keydown', e => this._key(e));

    // iOS Safari has its own pinch "gesture" events that zoom the whole page.
    // Block them while the arena is live so only the canvas zooms.
    ['gesturestart', 'gesturechange', 'gestureend'].forEach(ev =>
      on(document, ev, e => { if (this.hooks.isActive()) e.preventDefault(); }, { passive: false }));
  }

  _local(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _down(e) {
    if (!this.hooks.isActive()) return;
    const p = this._local(e);
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, p);

    // Mouse: right or middle button drags the camera
    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
      e.preventDefault();
      this.mousePan = { id: e.pointerId, x: p.x, y: p.y };
      return;
    }

    if (this.pointers.size >= 2) {
      // Second finger landed: cancel any brush stroke, start pinch/pan
      if (this.brushing) { this.brushing = false; this.hooks.onBrush(null, 'up'); }
      this._startGesture();
      return;
    }

    // Single pointer: dev brush gets it first; otherwise nothing yet (aim = Step 2)
    if (this.hooks.onBrush(this.camera.screenToWorld(p.x, p.y), 'down')) this.brushing = true;
  }

  _move(e) {
    const p = this._local(e);
    if (this.hooks.onHover && e.pointerType === 'mouse') this.hooks.onHover(this.camera.screenToWorld(p.x, p.y));
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, p);

    if (this.mousePan && this.mousePan.id === e.pointerId) {
      this.camera.panBy(p.x - this.mousePan.x, p.y - this.mousePan.y);
      this.mousePan.x = p.x; this.mousePan.y = p.y;
      this.hooks.onCamera();
      return;
    }

    if (this.gesture && this.pointers.size >= 2) { this._updateGesture(); return; }
    if (this.brushing) this.hooks.onBrush(this.camera.screenToWorld(p.x, p.y), 'move');
  }

  _up(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.mousePan && this.mousePan.id === e.pointerId) this.mousePan = null;
    if (this.brushing && this.pointers.size === 0) { this.brushing = false; this.hooks.onBrush(null, 'up'); }
    if (this.pointers.size < 2) this.gesture = null;
    else this._startGesture(); // 3 fingers → 2: restart cleanly
  }

  /* Remember finger distance + midpoint when the pinch begins. */
  _startGesture() {
    const [a, b] = [...this.pointers.values()];
    this.gesture = { dist: Math.hypot(b.x - a.x, b.y - a.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  /* Each move: zoom by how much the fingers spread, pan by how far the
     midpoint travelled. Done incrementally so it never "jumps". */
  _updateGesture() {
    const [a, b] = [...this.pointers.values()];
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const g = this.gesture;
    this.camera.panBy(mx - g.mx, my - g.my);
    this.camera.zoomAt(dist / g.dist, mx, my);
    g.dist = dist; g.mx = mx; g.my = my;
    this.hooks.onCamera();
  }

  _wheel(e) {
    if (!this.hooks.isActive()) return;
    e.preventDefault();
    const p = this._local(e), step = TOVL.CONFIG.camera.wheelStep;
    // Trackpad pinch on a Mac arrives as wheel + ctrlKey with small deltas.
    const factor = e.ctrlKey ? Math.exp(-e.deltaY * 0.01) : (e.deltaY < 0 ? step : 1 / step);
    this.camera.zoomAt(factor, p.x, p.y);
    this.camera.following = false;
    this.hooks.onCamera();
  }

  _key(e) {
    if (!this.hooks.isActive() || e.target.matches('input, select, textarea')) return;
    const k = e.key;
    if (k === '+' || k === '=' || k === '-' || k === '_' || k === 'f' || k === 'F' || k === '0' || k === '`') {
      e.preventDefault();
      this.hooks.onKey(k);
    }
  }
};
