/* =====================================================================
   The reload tables on screen (v0.3.75): the fixed ones (each base, the
   side walls), every table's tanks and glows while someone uses it (the
   card ones are drawn by equipmentView.ts), and — for the player, while
   their gun is low — a glowing 🍊 (Team Orange) or 🥬 (Team Lettuce)
   floating over the nearest table (Joshua: "like Sims 4's diamond") and a
   trail of glowing arrows on the floor leading there.
   ===================================================================== */
import * as THREE from 'three';
import { TEAM, type TeamId } from '../sim/config';
import type { Match } from '../sim/match';
import type { ReloadTable } from '../sim/reloadTables';
import { UNITS_PER_METRE } from '../characters/humanMath';
import { buildReloadTable, animateTable, tableSize } from './reloadTableModel';

const U = UNITS_PER_METRE;

/** GAME TUNING */
export const TABLE_HINT = {
  /** the marker: how high above the floor (m, over the table), its size (m), how far it bobs (m) and how fast (per s) */
  height: 1.55, size: 0.42, bob: 0.06, bobSpeed: 2.2,
  /** the floor arrows: apart (m), how many at most, how far from her the first one is (m), how fast they run (m/s) */
  arrowGap: 0.9, arrows: 7, start: 0.7, run: 0.9,
};

function fruitTexture(team: TeamId): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const col = team === TEAM.ORANGE ? '255,138,30' : '118,209,58';
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, `rgba(${col},0.55)`); grad.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  g.font = '78px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(team === TEAM.ORANGE ? '🍊' : '🥬', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ReloadTablesView {
  readonly group = new THREE.Group();
  private fixed = new Map<number, THREE.Group>();
  private marker: THREE.Sprite | null = null;
  private markerTeam: TeamId | null = null;
  private arrows: THREE.Mesh[] = [];
  private arrowMat: THREE.MeshBasicMaterial | null = null;
  private clock = 0;

  /** Build the fixed tables of this match (once per match). */
  setMatch(m: Match | null): void {
    for (const g of this.fixed.values()) this.group.remove(g);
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
    // the floating fruit over the table
    if (!this.marker || this.markerTeam !== team) {
      if (this.marker) { this.group.remove(this.marker); (this.marker.material as THREE.SpriteMaterial).map?.dispose(); }
      this.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: fruitTexture(team), transparent: true, depthWrite: false, depthTest: false }));
      this.marker.renderOrder = 40; this.markerTeam = team;
      this.group.add(this.marker);
      this.arrowMat = new THREE.MeshBasicMaterial({ color: team === TEAM.ORANGE ? 0xff9a3a : 0x86e04a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      for (const a of this.arrows) a.material = this.arrowMat;
    }
    const s = H.size * U * (1 + 0.06 * Math.sin(this.clock * 4));
    this.marker.scale.set(s, s, 1);
    this.marker.position.set(t.x, (H.height + H.bob * Math.sin(this.clock * H.bobSpeed)) * U, t.y);   // (over the table: about head height)
    this.marker.visible = true;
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
