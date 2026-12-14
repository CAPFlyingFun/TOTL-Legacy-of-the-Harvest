/* =====================================================================
   The reload tables on screen (v0.3.75): the fixed ones (each base, the
   side walls), every table's tanks and glows while someone uses it (the
   card ones are drawn by equipmentView.ts), and — for the player, while
   their gun is low — JOSHUA'S MARKER (public/assets/models/marker.obj,
   his own diamond, "like Sims 4's") floating over the nearest table in
   the team's colour (orange / lettuce green), spinning and bobbing, and a
   trail of glowing arrows on the floor leading there.
   ===================================================================== */
import { release } from './release';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { TEAM, type TeamId } from '../sim/config';
import type { Match } from '../sim/match';
import type { ReloadTable } from '../sim/reloadTables';
import { UNITS_PER_METRE } from '../characters/humanMath';
import { buildReloadTable, animateTable, tableSize } from './reloadTableModel';

const U = UNITS_PER_METRE;

/** GAME TUNING */
export const TABLE_HINT = {
  /** the marker: how high above the floor its lower point is (m, over the table), how tall (m), how far it bobs (m)
   *  and how fast (per s), how fast it spins (radians per s) */
  height: 1.25, size: 0.42, bob: 0.06, bobSpeed: 2.2, spin: 1.4,
  /** the floor arrows: apart (m), how many at most, how far from her the first one is (m), how fast they run (m/s) */
  arrowGap: 0.9, arrows: 7, start: 0.7, run: 0.9,
};

/** Joshua's marker (a 12-sided diamond, 2.2 units tall, its lower point at y 0.4), loaded once and shared. */
let markerGeo: THREE.BufferGeometry | null = null, markerLoading = false;
function loadMarker(): void {
  if (markerGeo || markerLoading) return;
  markerLoading = true;
  new OBJLoader().load(import.meta.env.BASE_URL + 'assets/models/marker.obj', (obj) => {
    obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !markerGeo) markerGeo = m.geometry; });
    if (markerGeo) {
      markerGeo.computeBoundingBox();
      const bb = markerGeo.boundingBox!, h = bb.max.y - bb.min.y;
      markerGeo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);   // (its lower point at 0)
      markerGeo.scale(1 / h, 1 / h, 1 / h);                                                        // (1 tall)
      markerGeo.computeVertexNormals();
    }
  }, undefined, () => { markerLoading = false; });
}
const markerColor = (team: TeamId) => (team === TEAM.ORANGE ? 0xff8a1e : 0x76d13a);

export class ReloadTablesView {
  readonly group = new THREE.Group();
  private fixed = new Map<number, THREE.Group>();
  private marker: THREE.Group | null = null;
  private markerTeam: TeamId | null = null;
  private arrows: THREE.Mesh[] = [];
  private arrowMat: THREE.MeshBasicMaterial | null = null;
  private clock = 0;

  /** Build the fixed tables of this match (once per match). */
  setMatch(m: Match | null): void {
    for (const g of this.fixed.values()) { this.group.remove(g); release(g); }   // (v0.3.104 its glows' materials)
    this.fixed.clear();
    if (!m) return;
    for (const t of m.tables) {
      const { width, depth } = tableSize(t.w, t.h, t.facing);
      const g = buildReloadTable(t.team, width, depth);
      g.position.set(t.x, 0, t.y); g.rotation.y = -t.facing;
      this.group.add(g); this.fixed.set(t.id, g);
    }
  }

  /**
   * Each frame: every table's tanks and glows from who is using it; the player's marker and floor arrows.
   * `cardObject(uid)` gives a card table's drawn model (equipmentView.ts).
   */
  sync(m: Match, dt: number, cardObject: (uid: number) => THREE.Object3D | null): void {
    this.clock += dt;
    const using = new Map<number, number>();
    for (const c of m.commanders) if (c.table.phase === 'using' && c.table.at) using.set(c.table.at.id, c.table.t);
    for (const [id, g] of this.fixed) animateTable(g, using.get(id) ?? null, this.clock);
    for (const e of m.equipment.list) if (e.kind === 'reloadTable') {
      const o = cardObject(e.uid)?.getObjectByName('table');
      if (o) animateTable(o, using.get(e.uid) ?? null, this.clock);
    }
    // the player's way to a table (not while Auto drives: it goes there by itself)
    const me = m.player, hint = me.control !== 'auto' && me.table.phase === 'none' ? me.table.hint : null;
    this.showHint(hint, me.entity.x, me.entity.y, me.team);
  }

  private showHint(t: ReloadTable | null, px: number, py: number, team: TeamId): void {
    const H = TABLE_HINT;
    if (!t) { if (this.marker) this.marker.visible = false; for (const a of this.arrows) a.visible = false; return; }
    // Joshua's marker over the table, in the team's colour: spinning, bobbing, glowing
    loadMarker();
    if (markerGeo && (!this.marker || this.markerTeam !== team)) {
      if (this.marker) this.group.remove(this.marker);
      const c = markerColor(team), g = new THREE.Group();
      const body = new THREE.Mesh(markerGeo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, metalness: 0.25, roughness: 0.3, flatShading: true }));
      const glow = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide }));
      glow.scale.setScalar(1.18); glow.position.y = -0.09;
      body.renderOrder = glow.renderOrder = 40;
      g.add(body, glow);
      this.marker = g; this.markerTeam = team; this.group.add(g);
      this.arrowMat = new THREE.MeshBasicMaterial({ color: team === TEAM.ORANGE ? 0xff9a3a : 0x86e04a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      for (const a of this.arrows) a.material = this.arrowMat;
    }
    if (!this.arrowMat) this.arrowMat = new THREE.MeshBasicMaterial({ color: team === TEAM.ORANGE ? 0xff9a3a : 0x86e04a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    if (this.marker) {
      this.marker.scale.setScalar(H.size * U);
      this.marker.position.set(t.x, (H.height + H.bob * Math.sin(this.clock * H.bobSpeed)) * U, t.y);   // (over the table: about head height)
      this.marker.rotation.y = this.clock * H.spin;
      this.marker.visible = true;
    }
    // the arrows on the floor, from her toward the table's spot, running along
    const dx = t.spot.x - px, dy = t.spot.y - py, d = Math.hypot(dx, dy);
    const ux = dx / (d || 1), uy = dy / (d || 1), yaw = Math.atan2(ux, uy);
    const gap = H.arrowGap * U, phase = ((this.clock * H.run * U) % gap);
    while (this.arrows.length < H.arrows) {
      const shape = new THREE.Shape(); shape.moveTo(0, 7); shape.lineTo(6, -1); shape.lineTo(3, -1); shape.lineTo(0, 3); shape.lineTo(-3, -1); shape.lineTo(-6, -1); shape.closePath();
      const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
      const a = new THREE.Mesh(geo, this.arrowMat!); a.renderOrder = 12; this.group.add(a); this.arrows.push(a);
    }
    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i], along = H.start * U + i * gap + phase;
      a.visible = along < d - 0.6 * U;
      if (!a.visible) continue;
      a.position.set(px + ux * along, 0.6, py + uy * along);
      a.rotation.y = yaw + Math.PI;   // (the shape points along +z after its turn; this points it along the way)
      const fade = Math.min(1, along / (H.start * U * 1.5)) * Math.min(1, (d - along) / (1.2 * U));
      a.scale.setScalar(0.8 + 0.2 * fade);
    }
    if (this.arrowMat) this.arrowMat.opacity = 0.85;
  }
}
