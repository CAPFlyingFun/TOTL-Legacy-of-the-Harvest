/* =====================================================================
   ArenaRenderer — draws the match onto the shell's <canvas id="arena">.
   ---------------------------------------------------------------------
   Speed trick: the 60 x 128 territory grid is kept in a tiny 60 x 128
   pixel image (1 pixel = 1 tile). Each frame that image is stretched to
   840 x 1792 world pixels with smoothing OFF, so it stays crisp. When a
   tile changes, only that one pixel is rewritten. Drawing 7,680 tiles
   becomes a single drawImage() call — very cheap on an iPhone.

   The renderer only READS the match. It never changes game state.
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.ArenaRenderer = class ArenaRenderer {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = camera;
    this.match = null;
    this.colorblind = false;
    this.showGrid = true;
    this.brush = null;      // dev paint brush preview {x, y, radius, team}
    this.needsRender = true;
    this.stats = { renderMs: 0, frames: 0 };

    const g = TOVL.CONFIG.grid;
    this.tileCanvas = document.createElement('canvas');
    this.tileCanvas.width = g.cols;
    this.tileCanvas.height = g.rows;
    this.tileCtx = this.tileCanvas.getContext('2d');
    this.tileImage = this.tileCtx.createImageData(g.cols, g.rows);

    // A fixed random shade per tile (same look as ChatGPT's mock arena).
    this.shade = new Float32Array(g.cols * g.rows);
    for (let i = 0; i < this.shade.length; i++) {
      const n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      this.shade[i] = n - Math.floor(n);
    }
    this._buildPalette();
  }

  setMatch(match) {
    this.match = match;
    if (match) match.grid.markAllDirty();
    this.needsRender = true;
  }

  setColorblind(on) {
    if (on === this.colorblind) return;
    this.colorblind = on;
    this._buildPalette();
    if (this.match) this.match.grid.markAllDirty();
    this.needsRender = true;
  }

  /* Pre-compute an RGB colour for every tile, for each team, so updating
     a tile is just copying 3 numbers. Colours match the shell's mock. */
  _buildPalette() {
    const n = this.shade.length, cb = this.colorblind;
    this.palette = [new Uint8Array(n * 3), new Uint8Array(n * 3), new Uint8Array(n * 3)];
    for (let i = 0; i < n; i++) {
      const q = this.shade[i];
      const neutral = hsl(208, 22, 20 + q * 4);
      const orange = cb ? hsl(34, 85, 46 + q * 7) : hsl(25, 91, 46 + q * 8);
      const lettuce = cb ? hsl(207, 77, 42 + q * 8) : hsl(98, 61, 35 + q * 8);
      [neutral, orange, lettuce].forEach((rgb, t) => this.palette[t].set(rgb, i * 3));
    }
  }

  /* Copy changed tiles from the grid into the small tile image. */
  _syncTiles() {
    const grid = this.match.grid, data = this.tileImage.data, pal = this.palette;
    const writeTile = i => {
      const p = pal[grid.owner[i]], o = i * 4, s = i * 3;
      data[o] = p[s]; data[o + 1] = p[s + 1]; data[o + 2] = p[s + 2]; data[o + 3] = 255;
    };
    return grid.consumeDirty((all, list) => {
      if (all) for (let i = 0; i < grid.size; i++) writeTile(i);
      else for (let k = 0; k < list.length; k++) writeTile(list[k]);
      this.tileCtx.putImageData(this.tileImage, 0, 0);
    });
  }

  /* Match canvas resolution to its on-screen size (sharp on Retina). */
  _resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2); // cap at 2x to save battery
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.needsRender = true;
    }
    this.camera.setViewport(r.width, r.height);
    return { w: r.width, h: r.height, dpr };
  }

  /* Draw only if something changed. Returns true if it drew. */
  render(force = false) {
    if (!this.match) return false;
    const view = this._resize();
    if (!view) return false;
    const tilesChanged = this._syncTiles();
    if (!force && !this.needsRender && !tilesChanged && !this.camera.changed) return false;
    const t0 = performance.now();
    this.needsRender = false;
    this.camera.changed = false;

    const ctx = this.ctx, cam = this.camera, s = cam.scale, { dpr } = view;
    const cfg = TOVL.CONFIG, g = cfg.grid, room = cfg.room;

    // Background
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#081523';
    ctx.fillRect(0, 0, view.w, view.h);

    // Switch to world coordinates
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (view.w / 2 - cam.cx * s), dpr * (view.h / 2 - cam.cy * s));

    this._drawRoom(ctx, room, g, s);

    // Territory tiles: one stretched image
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.tileCanvas, g.originX, g.originY, g.cols * g.tile, g.rows * g.tile);

    // Grid lines fade in as you zoom
    const tilePx = g.tile * s;
    if (this.showGrid && tilePx >= 3.5) this._drawGridLines(ctx, g, s, Math.min(0.35, (tilePx - 3.5) * 0.06));

    this.match.bases.forEach(b => this._drawBase(ctx, b, g));
    this._drawCommander(ctx, this.match.commander);
    if (this.brush) this._drawBrush(ctx);

    this.stats.renderMs = performance.now() - t0;
    this.stats.frames++;
    return true;
  }

  /* Metal room frame around the grid (placeholder art until ChatGPT's). */
  _drawRoom(ctx, room, g, s) {
    const gw = g.cols * g.tile, gh = g.rows * g.tile;
    const grad = ctx.createLinearGradient(0, 0, room.width, room.height);
    grad.addColorStop(0, '#22405a');
    grad.addColorStop(1, '#0c1b2b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, room.width, room.height);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#456985';
    ctx.strokeRect(1.5, 1.5, room.width - 3, room.height - 3);

    // Side wall pillars (just shapes for now)
    ctx.fillStyle = '#173048';
    for (let y = 150; y < room.height - 120; y += 260) {
      ctx.fillRect(18, y, g.originX - 36, 120);
      ctx.fillRect(room.width - g.originX + 18, y, g.originX - 36, 120);
    }
    ctx.fillStyle = '#38d9fa55';
    for (let y = 150; y < room.height - 120; y += 260) {
      ctx.fillRect(g.originX - 14, y + 20, 4, 80);
      ctx.fillRect(room.width - g.originX + 10, y + 20, 4, 80);
    }

    // Inset bevel around the grid
    ctx.fillStyle = '#050d16';
    ctx.fillRect(g.originX - 8, g.originY - 8, gw + 16, gh + 16);
    ctx.strokeStyle = '#62849a';
    ctx.lineWidth = Math.max(2, 1.5 / s);
    ctx.strokeRect(g.originX - 8, g.originY - 8, gw + 16, gh + 16);
  }

  _drawGridLines(ctx, g, s, alpha) {
    const x0 = g.originX, y0 = g.originY, w = g.cols * g.tile, h = g.rows * g.tile;
    ctx.strokeStyle = `rgba(8,22,36,${alpha.toFixed(3)})`;
    ctx.lineWidth = 1 / s; // always 1 screen pixel
    ctx.beginPath();
    for (let c = 1; c < g.cols; c++) { const x = x0 + c * g.tile; ctx.moveTo(x, y0); ctx.lineTo(x, y0 + h); }
    for (let r = 1; r < g.rows; r++) { const y = y0 + r * g.tile; ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y); }
    ctx.stroke();
  }

  _teamColors(team) {
    const cb = this.colorblind;
    return team === TOVL.TEAM.ORANGE
      ? { main: cb ? '#ffb347' : '#ff9d2b', dark: '#87421d', glow: '#ffb94a' }
      : { main: cb ? '#42aeff' : '#8ce548', dark: cb ? '#0e4f82' : '#335b24', glow: cb ? '#64c4ff' : '#9ae955' };
  }

  /* Base pad: metal plate, team-coloured core, lightning emblem. */
  _drawBase(ctx, b, g) {
    const x = g.originX + b.col * g.tile, y = g.originY + b.row * g.tile, w = b.w * g.tile, h = b.h * g.tile;
    const c = this._teamColors(b.team);
    ctx.fillStyle = '#0006';
    ctx.fillRect(x + 4, y + 6, w, h);
    const plate = ctx.createLinearGradient(x, y, x + w, y + h);
    plate.addColorStop(0, '#5d7a91');
    plate.addColorStop(1, '#1d3346');
    ctx.fillStyle = plate;
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 3;
    ctx.strokeStyle = c.glow;
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    // core
    const cx = x + w / 2, cy = y + h / 2, rad = Math.min(w, h) * 0.34;
    const core = ctx.createRadialGradient(cx - rad * .3, cy - rad * .3, 1, cx, cy, rad);
    core.addColorStop(0, '#eaf7ff');
    core.addColorStop(.35, c.main);
    core.addColorStop(1, c.dark);
    ctx.fillStyle = core;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
    // lightning bolt
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx + rad * .15, cy - rad * .75);
    ctx.lineTo(cx - rad * .45, cy + rad * .1);
    ctx.lineTo(cx - rad * .02, cy + rad * .1);
    ctx.lineTo(cx - rad * .2, cy + rad * .75);
    ctx.lineTo(cx + rad * .45, cy - rad * .12);
    ctx.lineTo(cx + rad * .02, cy - rad * .12);
    ctx.closePath();
    ctx.fill();
  }

  /* Commander: same style as the shell's soldier sprite, in world pixels. */
  _drawCommander(ctx, u) {
    const size = u.r * 2, c = this._teamColors(u.team);
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.fillStyle = '#0006';
    ctx.beginPath(); ctx.ellipse(3, 6, size * .7, size * .5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff4bd';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, size * .83, 0, Math.PI * 2); ctx.stroke();
    ctx.rotate(-Math.PI / 2); // facing up the field
    const grad = ctx.createLinearGradient(-size * .5, -size * .5, size * .6, size * .6);
    grad.addColorStop(0, '#d5e5ed'); grad.addColorStop(.28, c.main); grad.addColorStop(1, c.dark);
    ctx.fillStyle = '#23313d';
    ctx.fillRect(-size * .33, -size * .5, size * .24, size);
    ctx.fillRect(-size * .02, -size * .5, size * .24, size);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(0, 0, size * .5, size * .42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#213040';
    ctx.fillRect(size * .03, -size * .35, size * .19, size * .7);
    ctx.fillStyle = '#a4bbc9';
    ctx.fillRect(size * .18, -size * .1, size * .7, size * .2); // sniper barrel
    ctx.restore();
    // HP bar
    ctx.fillStyle = '#101c23';
    ctx.fillRect(u.x - size * .6, u.y - size * 1.05, size * 1.2, 5);
    ctx.fillStyle = '#a1ef64';
    ctx.fillRect(u.x - size * .6, u.y - size * 1.05, size * 1.2 * (u.hp / u.maxHp), 4);
  }

  _drawBrush(ctx) {
    const b = this.brush;
    ctx.strokeStyle = b.team === 1 ? '#ffb94a' : b.team === 2 ? '#9ae955' : '#c4d5e2';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
};

/* HSL → [r, g, b] (0-255). Small helper so colours match the CSS. */
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
