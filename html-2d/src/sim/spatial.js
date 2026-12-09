/* =====================================================================
   SpatialHash — fast "what's near this point?" lookups.
   ---------------------------------------------------------------------
   Instead of checking every unit against every other unit (which gets
   slow with 100+ units), the room is cut into square buckets. To find
   things near a point we only look in the few buckets around it.

   Step 1 only registers the bases and the commander, but turrets,
   minions and projectiles will all use this from Step 4 on.

   Entities need: { id, x, y, r } in world pixels (r = radius).
   ===================================================================== */
window.TOVL = window.TOVL || {};

TOVL.SpatialHash = class SpatialHash {
  constructor(cellSize) {
    this.cell = cellSize;
    this.buckets = new Map(); // "cx,cy" -> Set of entities
    this.where = new Map();   // entity -> list of bucket keys it is in
  }

  _keysFor(e) {
    const c = this.cell, keys = [];
    const x0 = Math.floor((e.x - e.r) / c), x1 = Math.floor((e.x + e.r) / c);
    const y0 = Math.floor((e.y - e.r) / c), y1 = Math.floor((e.y + e.r) / c);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) keys.push(x + ',' + y);
    return keys;
  }

  insert(e) {
    const keys = this._keysFor(e);
    for (const k of keys) {
      let b = this.buckets.get(k);
      if (!b) this.buckets.set(k, (b = new Set()));
      b.add(e);
    }
    this.where.set(e, keys);
  }

  remove(e) {
    const keys = this.where.get(e);
    if (!keys) return;
    for (const k of keys) {
      const b = this.buckets.get(k);
      if (b) { b.delete(e); if (!b.size) this.buckets.delete(k); }
    }
    this.where.delete(e);
  }

  /* Call after an entity moves. */
  update(e) { this.remove(e); this.insert(e); }

  /* Calls fn(entity) once for every entity touching the circle (x, y, radius). */
  query(x, y, radius, fn) {
    const c = this.cell, seen = new Set();
    const x0 = Math.floor((x - radius) / c), x1 = Math.floor((x + radius) / c);
    const y0 = Math.floor((y - radius) / c), y1 = Math.floor((y + radius) / c);
    for (let by = y0; by <= y1; by++) for (let bx = x0; bx <= x1; bx++) {
      const b = this.buckets.get(bx + ',' + by);
      if (!b) continue;
      for (const e of b) {
        if (seen.has(e)) continue;
        seen.add(e);
        const dx = e.x - x, dy = e.y - y, rr = radius + e.r;
        if (dx * dx + dy * dy <= rr * rr) fn(e);
      }
    }
  }
};
