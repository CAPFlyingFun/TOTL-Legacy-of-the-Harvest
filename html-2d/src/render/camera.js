/* =====================================================================
   Camera — turns world pixels (the 1024 x 1920 room) into screen pixels.
   ---------------------------------------------------------------------
   zoom = 1   → "Fit": the whole room is visible.
   zoom > 1   → zoomed in; the camera follows the commander until you
                pan by hand (two fingers / right-drag). Fit re-enables it.

   (cx, cy) is the world point shown in the middle of the screen.
   scale    = fitScale * zoom = screen pixels per world pixel.
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.Camera = class Camera {
  constructor(worldW, worldH) {
    this.worldW = worldW;
    this.worldH = worldH;
    this.viewW = 1;
    this.viewH = 1;
    this.fitScale = 1;
    this.zoom = 1;
    this.maxZoom = 2.5;
    this.cx = worldW / 2;
    this.cy = worldH / 2;
    this.following = true;
    this.changed = true; // tells the renderer to redraw
  }

  get scale() { return this.fitScale * this.zoom; }

  /* Call whenever the arena box changes size (rotation, resize). */
  setViewport(w, h) {
    if (w === this.viewW && h === this.viewH) return;
    this.viewW = Math.max(1, w);
    this.viewH = Math.max(1, h);
    const cfg = TOVL.CONFIG.camera, pad = cfg.padding * 2;
    this.fitScale = Math.min((this.viewW - pad) / this.worldW, (this.viewH - pad) / this.worldH);
    // Allow zooming until a tile is maxTileScreenPx wide (but at least minMaxZoom).
    const tile = TOVL.CONFIG.grid.tile;
    this.maxZoom = Math.max(cfg.minMaxZoom, cfg.maxTileScreenPx / (tile * this.fitScale));
    this.zoom = Math.min(this.zoom, this.maxZoom);
    this.clamp();
    this.changed = true;
  }

  worldToScreen(x, y) {
    const s = this.scale;
    return { x: (x - this.cx) * s + this.viewW / 2, y: (y - this.cy) * s + this.viewH / 2 };
  }

  screenToWorld(sx, sy) {
    const s = this.scale;
    return { x: (sx - this.viewW / 2) / s + this.cx, y: (sy - this.viewH / 2) / s + this.cy };
  }

  /* Zoom by a factor while keeping the world point under (sx, sy) still —
     that's what makes pinch zoom feel "glued" to your fingers. */
  zoomAt(factor, sx, sy) {
    const before = this.screenToWorld(sx, sy);
    this.zoom = Math.min(this.maxZoom, Math.max(1, this.zoom * factor));
    const after = this.screenToWorld(sx, sy);
    this.cx += before.x - after.x;
    this.cy += before.y - after.y;
    this.clamp();
    this.changed = true;
  }

  /* Zoom toward the screen centre (buttons). Keeps following if on. */
  zoomCenter(factor) { this.zoomAt(factor, this.viewW / 2, this.viewH / 2); }

  /* Move the view by a screen-pixel amount (manual pan stops following). */
  panBy(dxScreen, dyScreen) {
    const s = this.scale;
    this.cx -= dxScreen / s;
    this.cy -= dyScreen / s;
    this.following = false;
    this.clamp();
    this.changed = true;
  }

  fit() {
    this.zoom = 1;
    this.cx = this.worldW / 2;
    this.cy = this.worldH / 2;
    this.following = true;
    this.changed = true;
  }

  /* Zoom so the territory grid (plus its bevel) fills the screen's width,
     centred on (tx, ty). Used for the portrait starting view. */
  fitGridWidth(tx, ty) {
    const g = TOVL.CONFIG.grid, pad = TOVL.CONFIG.camera.padding * 2;
    const gridW = g.cols * g.tile + 16; // grid + 8 px bevel each side
    this.zoom = Math.min(this.maxZoom, Math.max(1, (this.viewW - pad) / gridW / this.fitScale));
    this.cx = tx; this.cy = ty;
    this.following = true;
    this.clamp();
    this.changed = true;
  }

  /* Glide toward a target (the commander) when zoomed in and following. */
  follow(tx, ty, dt) {
    if (!this.following || this.zoom <= 1.001) return;
    const k = 1 - Math.exp(-TOVL.CONFIG.camera.followSpeed * dt);
    const nx = this.cx + (tx - this.cx) * k, ny = this.cy + (ty - this.cy) * k;
    if (Math.abs(nx - this.cx) < 0.01 && Math.abs(ny - this.cy) < 0.01) return;
    this.cx = nx; this.cy = ny;
    this.clamp();
    this.changed = true;
  }

  /* Keep the room on screen: centre it on any axis where it is smaller than
     the screen, otherwise stop its edges from sliding past the screen edges. */
  clamp() {
    const s = this.scale, halfW = this.viewW / 2 / s, halfH = this.viewH / 2 / s;
    const pad = TOVL.CONFIG.camera.padding / s;
    if (this.worldW + pad * 2 <= halfW * 2) this.cx = this.worldW / 2;
    else this.cx = Math.min(this.worldW + pad - halfW, Math.max(halfW - pad, this.cx));
    if (this.worldH + pad * 2 <= halfH * 2) this.cy = this.worldH / 2;
    else this.cy = Math.min(this.worldH + pad - halfH, Math.max(halfH - pad, this.cy));
  }
};
