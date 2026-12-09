/* =====================================================================
   Scenarios — preset battlefield layouts for testing (dev menu) and,
   later, for campaign missions and other room layouts.
   Pure functions on a TileGrid: no page access.
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.Scenarios = (() => {
  const T = () => TOVL.TEAM;
  const hp = () => TOVL.CONFIG.tile.startHp;

  /* Small seeded random generator, so a scenario is repeatable. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Fill row by row: orange from the left up to width[r], lettuce after. */
  function applyWidths(grid, widths) {
    for (let r = 0; r < grid.rows; r++)
      for (let c = 0; c < grid.cols; c++)
        grid.setCell(c, r, c < widths[r] ? T().ORANGE : T().LETTUCE, hp());
  }

  return {
    /* The normal match start: left half orange, right half lettuce. */
    startSplit(grid) { grid.fillStartSplit(hp()); },

    /* A wavy front line where Orange owns EXACTLY `share` (0..1) of the grid. */
    frontLine(grid, share, roughness = 0.5, seed = 7) {
      const rand = rng(seed), cols = grid.cols, rows = grid.rows;
      const target = Math.round(share * grid.size);
      const base = share * cols, amp = roughness * 9;
      const p1 = rand() * 6.28, p2 = rand() * 6.28;
      const widths = new Array(rows);
      let sum = 0;
      for (let r = 0; r < rows; r++) {
        const wave = Math.sin(r * 0.11 + p1) * amp + Math.sin(r * 0.37 + p2) * amp * 0.4 + (rand() - 0.5) * amp * 0.5;
        widths[r] = Math.max(0, Math.min(cols, Math.round(base + wave)));
        sum += widths[r];
      }
      // Nudge rows one tile at a time until the total is exact.
      let diff = target - sum, r = 0, guard = rows * cols * 2;
      while (diff !== 0 && guard-- > 0) {
        const i = r++ % rows;
        if (diff > 0 && widths[i] < cols) { widths[i]++; diff--; }
        else if (diff < 0 && widths[i] > 0) { widths[i]--; diff++; }
      }
      applyWidths(grid, widths);
    },

    /* Flip a random fraction of tiles to the other team. */
    scatter(grid, fraction = 0.05, seed = Date.now()) {
      const rand = rng(seed), n = Math.round(grid.size * fraction);
      for (let k = 0; k < n; k++) {
        const i = Math.floor(rand() * grid.size), o = grid.owner[i];
        grid.setTile(i, o === T().ORANGE ? T().LETTUCE : T().ORANGE, hp());
      }
    },

    /* 2 x 2 checkered quarters (preview of a future room layout). */
    quarters(grid) {
      const hc = grid.cols / 2, hr = grid.rows / 2;
      for (let r = 0; r < grid.rows; r++)
        for (let c = 0; c < grid.cols; c++)
          grid.setCell(c, r, (c < hc) === (r < hr) ? T().ORANGE : T().LETTUCE, hp());
    },

    /* Box-in-a-box (preview of a future room layout). */
    boxInBox(grid) {
      const mc = grid.cols * 0.25, mr = grid.rows * 0.25;
      for (let r = 0; r < grid.rows; r++)
        for (let c = 0; c < grid.cols; c++) {
          const inner = c >= mc && c < grid.cols - mc && r >= mr && r < grid.rows - mr;
          grid.setCell(c, r, inner ? T().LETTUCE : T().ORANGE, hp());
        }
    }
  };
})();
