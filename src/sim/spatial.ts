/* =====================================================================
   SpatialHash — fast "what's near this point?" lookups.
   The room is cut into square buckets; a query only checks the few
   buckets around the point instead of every unit.
   ===================================================================== */
export interface Spatial { x: number; y: number; r: number }

export class SpatialHash<T extends Spatial> {
  private buckets = new Map<string, Set<T>>();
  private where = new Map<T, string[]>();
  constructor(readonly cell: number) {}

  private keysFor(e: T): string[] {
    const c = this.cell, keys: string[] = [];
    const x0 = Math.floor((e.x - e.r) / c), x1 = Math.floor((e.x + e.r) / c);
    const y0 = Math.floor((e.y - e.r) / c), y1 = Math.floor((e.y + e.r) / c);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) keys.push(x + ',' + y);
    return keys;
  }

  insert(e: T): void {
    const keys = this.keysFor(e);
    for (const k of keys) {
      let b = this.buckets.get(k);
      if (!b) this.buckets.set(k, (b = new Set()));
      b.add(e);
    }
    this.where.set(e, keys);
  }

  remove(e: T): void {
    const keys = this.where.get(e);
    if (!keys) return;
    for (const k of keys) {
      const b = this.buckets.get(k);
      if (b) { b.delete(e); if (!b.size) this.buckets.delete(k); }
    }
    this.where.delete(e);
  }

  /** Call after an entity moves. */
  update(e: T): void { this.remove(e); this.insert(e); }

  /** fn(entity) once for every entity touching the circle. */
  query(x: number, y: number, radius: number, fn: (e: T) => void): void {
    const c = this.cell, seen = new Set<T>();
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
}
