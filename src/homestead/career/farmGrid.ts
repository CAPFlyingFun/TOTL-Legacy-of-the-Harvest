/* =====================================================================
   homestead/career/farmGrid.ts — THE FARM'S STRATEGY GRID: ITS 100 SECTIONS, WHAT EACH IS AND WHETHER IT IS OPEN
   (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.2 Farm Gameplay, Joshua's decisions on Trello 00.04).

   In the 🗺️ strategy view (CareerContext.strategyOn) the 1 km² farm's 10 × 10 grid of 100 m sections (farmLayout.ts,
   Layout A) is laid over the ground, colour-coded by what the career may do there in Chapter 1:
     ACTIVE                 cyan: the section(s) holding the three starter raised beds, the only production unlocked
     LOCKED FOR DEVELOPMENT amber with a lock: the agricultural land (the field blocks, the greenhouses, the expansion
                            land) — owned and free to walk, but not to farm until a later chapter
     OWNED / EXPLORABLE     a subtle outline: the homestead, the workshop and services, the scenic land and its reservoir
     IN DEVELOPMENT         green (v0.3.133, Trello 03.13): the first field once its development is paid for in Chapter 2;
                            its card, while it is still locked, is where it is paid (economy.ts developField)
   Tapping a section opens a small card: its grid name as the team's own map has it (A1…J10; Lettuce's map turned half
   round, as farmScene.ts labels it), what it is in Layout A, its state, and for a locked one its future use. The first
   time the grid is opened in a visit raises the story trigger 'grid-opened'.

   CHEAP: one merged line mesh (each section's inset outline, draped over the scenic hills), one instanced mesh of tiles
   (the locked and active sections' fills), one of lock icons, one small outline for the tapped section; drawn only while
   the strategy view is open, over everything (no depth test: the orchard's canopy must not hide it).
   ===================================================================== */
import * as THREE from 'three';
import type { CareerContext } from './careerLink';
import { FARM, RESERVOIR, heightAt, reservoirDepth, sectionAt, sectionBox, sectionLabel, zoneOf, type Faction, type ZoneCode } from '../world/farm/farmLayout';
import { cropDef } from '../../career/economyConfig';
import { CHAPTER2_GOALS, FIRST_FIELD } from '../../career/chapterConfig';
import { developField, fieldBlock } from '../../career/economy';
import { money } from '../../career/ui/format';
import { storyTrigger } from '../../career/story/storyTypes';
import { placeArea } from './planterLayout';
import { bedName } from '../../career/ui/format';

// ---- PURE (tests/careerFarm.test.ts) ----------------------------------------------------------------------------------------

/** v0.3.133 sent to open the first field's card (the Tasks drawer's "Show the field"; the map view is opened by the sender) */
export const FARM_FIELD_EVENT = 'totl:farm-field';

export type SectionState = 'active' | 'locked' | 'owned' | 'developing';

/** Chapter 1: the agricultural zones, locked for development (Joshua, Trello 00.04: "locked for development, not exploration"). */
export const LOCKED_ZONES: readonly ZoneCode[] = ['O', 'L', 'G', 'E'];

/** A section's key in a set: "column,row" (Orange's map's numbering, as farmLayout.ts `sectionAt`). */
export const sectionKey = (column: number, row: number): string => `${column},${row}`;

/** The sections the starter beds stand in (any corner of a bed: the beds may straddle a line). */
export function activeSections(places: readonly { x0: number; z0: number; x1: number; z1: number }[]): Set<string> {
  const out = new Set<string>();
  for (const p of places) {
    for (const [x, z] of [[p.x0, p.z0], [p.x1, p.z0], [p.x0, p.z1], [p.x1, p.z1]] as const) {
      const s = sectionAt(x, z);
      if (s) out.add(sectionKey(s.column, s.row));
    }
  }
  return out;
}

/** v0.3.133 is this the first field's section? */
export const isFirstField = (column: number, row: number): boolean => column === FIRST_FIELD.column && row === FIRST_FIELD.row;

/** A section's state (`field`: the first field's development has been paid for). */
export function sectionState(column: number, row: number, active: ReadonlySet<string>, field = false): SectionState {
  if (active.has(sectionKey(column, row))) return 'active';
  if (field && isFirstField(column, row)) return 'developing';
  return LOCKED_ZONES.includes(zoneOf(column, row)) ? 'locked' : 'owned';
}

/** A section's name on a team's own map (Lettuce's turned half round, as farmScene.ts labels it). */
export function teamLabel(column: number, row: number, team: Faction): string {
  return team === 'lettuce' ? sectionLabel(FARM.columns - 1 - column, FARM.rows - 1 - row) : sectionLabel(column, row);
}

/** Does any of the reservoir lie in this section? */
function hasReservoir(column: number, row: number): boolean {
  const b = sectionBox(column, row);
  const x = Math.max(b.x0, Math.min(b.x1, RESERVOIR.x)), z = Math.max(b.z0, Math.min(b.z1, RESERVOIR.z));
  return reservoirDepth(x, z) > 0;
}

/** What a section is in Layout A (for the team: Orange's field blocks are orange orchards, Lettuce's lettuce fields). */
export function sectionWhat(column: number, row: number, team: Faction): { name: string; detail: string } {
  const field = team === 'lettuce' ? 'Lettuce field' : 'Orange orchard';
  switch (zoneOf(column, row)) {
    case 'O': return { name: field, detail: 'Primary field block' };
    case 'L': return { name: field, detail: 'Secondary field block' };
    case 'G': return { name: 'Greenhouses', detail: 'Greenhouse row' };
    case 'H': return { name: 'Homestead', detail: 'The farmhouse, its plot and the starter development' };
    case 'M': return { name: 'Workshop & services', detail: 'Workshop, tractor garage and silos' };
    case 'W': return hasReservoir(column, row) ? { name: 'Scenic land', detail: 'Meadows round the reservoir' } : { name: 'Scenic land', detail: 'Meadows and gentle hills' };
    case 'E': return { name: 'Expansion land', detail: 'Future expansion' };
  }
}

/** A section's card: its name, what it is, its state, and a locked one's future use. */
export function sectionInfo(column: number, row: number, team: Faction, active: ReadonlySet<string>, field = false): { label: string; name: string; detail: string; state: SectionState; stateText: string; future: string | null } {
  const what = sectionWhat(column, row, team), state = sectionState(column, row, active, field);
  const stateText = state === 'active' ? 'Active · your starter raised beds' : state === 'developing' ? 'In development · your first field' : state === 'locked' ? 'Locked for development · free to explore' : 'Owned · free to explore';
  return { label: teamLabel(column, row, team), ...what, state, stateText, future: state === 'locked' && !isFirstField(column, row) ? `${what.name} — development in a later chapter` : state === 'developing' ? 'Planting opens in Chapter 3' : null };
}

// ---- DRAWN ------------------------------------------------------------------------------------------------------------------

/** GAME TUNING: each section's outline this far inside its edges (metres: clear of the ground's own grid line). */
const INSET = 3;
/** GAME TUNING: how high over the ground the overlay floats (metres; drawn over everything anyway). */
const LIFT = 0.4;
/** The states' colours (the HUD's cyan, an amber, a subtle blue-grey) and how strong each outline and fill are. */
const COLOUR: Record<SectionState, { line: number; lineA: number; fill: number; fillA: number }> = {
  active: { line: 0x5ff5e6, lineA: 1, fill: 0x3fe0d0, fillA: 0.32 },
  locked: { line: 0xffb43a, lineA: 0.9, fill: 0xffa21e, fillA: 0.18 },
  developing: { line: 0x9dff6a, lineA: 1, fill: 0x7bea4a, fillA: 0.34 },
  owned: { line: 0xbfe6f2, lineA: 0.35, fill: 0, fillA: 0 },
};

/** A padlock, drawn in code (amber, a dark keyhole). */
function lockTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 8;
  g.strokeStyle = '#ffc45a'; g.lineWidth = 13; g.lineCap = 'round';
  g.beginPath(); g.arc(64, 52, 24, Math.PI, 0); g.lineTo(88, 66); g.moveTo(40, 52); g.lineTo(40, 66); g.stroke();
  g.fillStyle = '#ffb43a';
  g.beginPath(); g.roundRect(24, 62, 80, 54, 12); g.fill();
  g.shadowBlur = 0;
  g.fillStyle = '#3a2208';
  g.beginPath(); g.arc(64, 82, 9, 0, Math.PI * 2); g.fill();
  g.fillRect(60, 84, 8, 18);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

export class FarmGrid {
  private readonly group = new THREE.Group();
  private readonly active: Set<string>;
  private lines!: THREE.LineSegments;
  private tiles!: THREE.InstancedMesh;
  private locks!: THREE.InstancedMesh;
  private readonly pick: THREE.Mesh;
  private readonly card: HTMLDivElement;
  private readonly cardBody: HTMLDivElement;
  private readonly cardTitle: HTMLElement;
  private readonly cardChip: HTMLElement;
  private wasOn = false;
  private told = false;
  private time = 0;
  /** the section whose card is open (column, row), or null */
  private shown: { column: number; row: number } | null = null;

  constructor(private readonly ctx: CareerContext) {
    // (v0.3.124 the active sections: those the residential plot's planting area is in -- planters may stand anywhere in it)
    this.active = activeSections([placeArea()]);
    this.group.name = 'career farm grid';
    this.group.visible = false;
    this.drawSections();
    // THE TAPPED SECTION, lit up (a flat white tile over its own, pulsing; moved to it on a tap)
    const pickGeo = new THREE.PlaneGeometry(FARM.cell - INSET * 2, FARM.cell - INSET * 2);
    pickGeo.rotateX(-Math.PI / 2);
    this.pick = new THREE.Mesh(pickGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthTest: false, depthWrite: false }));
    this.pick.renderOrder = 30;
    this.pick.visible = false;
    this.pick.frustumCulled = false;
    this.group.add(this.pick);
    ctx.world.add(this.group);
    // THE SECTION CARD (the bed card's look)
    this.card = el('div', 'fm-card fm-section');
    this.card.hidden = true;
    this.card.addEventListener('pointerdown', (e) => e.stopPropagation());
    const head = el('div', 'fm-card-head', this.card);
    this.cardTitle = el('b', 'fm-card-title', head);
    this.cardChip = el('span', 'fm-chip', head);
    const x = el('button', 'fm-x', head, '×');
    x.type = 'button'; x.setAttribute('aria-label', 'Close');
    x.addEventListener('pointerdown', (e) => e.stopPropagation());
    x.addEventListener('click', (e) => { e.stopPropagation(); this.closeCard(); });
    this.cardBody = el('div', 'fm-card-body', this.card);
    ctx.ui.appendChild(this.card);
    addEventListener(FARM_FIELD_EVENT, this.onField);
  }

  /** v0.3.133 the Tasks drawer's "Show the field": its card, once the map view is up */
  private readonly onField = (): void => { this.askField = true; };
  private askField = false;

  /** The sections' outlines, fills and locks as the career has them now (drawn again when the field's development is paid for). */
  private drawSections(): void {
    const ctx = this.ctx, field = !!ctx.economy.field;
    // THE OUTLINES: every section's inset rectangle, draped (10 m steps) over the scenic hills, one merged mesh
    const pos: number[] = [], col: number[] = [];
    const c = new THREE.Color();
    for (let r = 0; r < FARM.rows; r++) for (let k = 0; k < FARM.columns; k++) {
      const s = sectionState(k, r, this.active, field), b = sectionBox(k, r), look = COLOUR[s];
      c.setHex(look.line);
      const x0 = b.x0 + INSET, x1 = b.x1 - INSET, z0 = b.z0 + INSET, z1 = b.z1 - INSET;
      const corners: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      for (let e = 0; e < 4; e++) {
        const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 10);
        for (let j = 0; j < n; j++) {
          const t0 = j / n, t1 = (j + 1) / n;
          for (const t of [t0, t1]) {
            const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
            pos.push(x, heightAt(x, z) + LIFT, z);
            col.push(c.r, c.g, c.b, look.lineA);
          }
        }
      }
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    this.lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false }));
    this.lines.renderOrder = 30;
    this.lines.frustumCulled = false;
    // THE FILLS (locked and active sections) and THE LOCKS (locked ones), instanced
    const filled: { k: number; r: number; s: SectionState }[] = [];
    for (let r = 0; r < FARM.rows; r++) for (let k = 0; k < FARM.columns; k++) {
      const s = sectionState(k, r, this.active, field);
      if (COLOUR[s].fillA > 0) filled.push({ k, r, s });
    }
    const tileGeo = new THREE.PlaneGeometry(1, 1);
    tileGeo.rotateX(-Math.PI / 2);
    // (each tile's own strength in its colour's brightness: additive-free, one material; active stronger than locked)
    this.tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.24, depthTest: false, depthWrite: false }), filled.length);
    const m = new THREE.Matrix4();
    filled.forEach((f, i) => {
      const b = sectionBox(f.k, f.r), size = FARM.cell - INSET * 2;
      m.makeScale(size, 1, size).setPosition((b.x0 + b.x1) / 2, LIFT * 0.5, (b.z0 + b.z1) / 2);
      this.tiles.setMatrixAt(i, m);
      this.tiles.setColorAt(i, c.setHex(COLOUR[f.s].fill).multiplyScalar(COLOUR[f.s].fillA / 0.24));
    });
    this.tiles.renderOrder = 29;
    this.tiles.frustumCulled = false;
    const locked = filled.filter((f) => f.s === 'locked');
    const lockGeo = new THREE.PlaneGeometry(24, 24);
    lockGeo.rotateX(-Math.PI / 2);
    // (on Lettuce's map, north is turned half round: the lock turned with it, so it stands upright on the screen)
    if (ctx.team === 'lettuce') lockGeo.rotateY(Math.PI);
    this.locks = new THREE.InstancedMesh(lockGeo, new THREE.MeshBasicMaterial({ map: lockTexture(), transparent: true, depthTest: false, depthWrite: false }), locked.length);
    locked.forEach((f, i) => {
      const b = sectionBox(f.k, f.r);
      // (a little below the middle as the map is seen, clear of the section's label at its top: farmScene.ts)
      this.locks.setMatrixAt(i, m.makeTranslation((b.x0 + b.x1) / 2, LIFT, (b.z0 + b.z1) / 2 + (ctx.team === 'lettuce' ? -12 : 12)));
    });
    this.locks.renderOrder = 31;
    this.locks.frustumCulled = false;
    this.group.add(this.tiles, this.lines, this.locks);
  }

  /** v0.3.133 The field's development was paid for: its section's new look (and its open card's). */
  refresh(): void {
    for (const o of [this.lines, this.tiles, this.locks]) freeMesh(o);
    this.tiles.dispose(); this.locks.dispose();
    this.drawSections();
    if (this.shown) this.openCard(this.shown.column, this.shown.row);
  }

  frame(dt: number): void {
    this.time += dt;
    const on = this.ctx.strategyOn();
    if (on !== this.wasOn) {
      this.wasOn = on;
      this.group.visible = on;
      if (on && !this.told) { this.told = true; storyTrigger({ type: 'grid-opened' }); }
      if (!on) this.closeCard();
    }
    if (on && this.askField) { this.askField = false; this.openCard(FIRST_FIELD.column, FIRST_FIELD.row); }
    if (on && this.pick.visible) (this.pick.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.1 * Math.sin(this.time * 4);
  }

  /** A tap in the strategy view (its ray from the camera): the section under it, its card. */
  tap(ray: THREE.Ray): void {
    const p = groundHit(ray);
    const s = p && sectionAt(p.x, p.z);
    if (!s) { this.closeCard(); return; }
    this.openCard(s.column, s.row);
  }

  openCard(column: number, row: number): void {
    const eco = this.ctx.economy, info = sectionInfo(column, row, this.ctx.team, this.active, !!eco.field);
    this.shown = { column, row };
    this.card.dataset.state = info.state;
    this.cardTitle.textContent = `Section ${info.label}`;
    this.cardChip.textContent = info.state === 'active' ? 'ACTIVE' : info.state === 'locked' ? '🔒 LOCKED' : info.state === 'developing' ? 'IN DEVELOPMENT' : 'OWNED';
    this.cardBody.replaceChildren();
    el('b', 'fm-sec-name', this.cardBody, info.name);
    el('div', 'fm-sec-detail', this.cardBody, info.detail);
    el('div', `fm-sec-state is-${info.state}`, this.cardBody, info.stateText);
    if (info.future) el('div', 'fm-sec-future', this.cardBody, info.future);
    if (info.state === 'locked' && isFirstField(column, row)) this.fieldOffer();
    if (info.state === 'active') {
      // (v0.3.124 what the planters in this section hold now)
      const box = sectionBox(column, row);
      const here = this.ctx.economy.planters.filter((b) => b.x >= box.x0 && b.x < box.x1 && b.z >= box.z0 && b.z < box.z1);
      const beds = here.slice(0, 6).map((b) => `${bedName(b.id)}: ${b.crop ? `${cropDef(b.crop).icon} ${cropDef(b.crop).name}` : 'empty'}`);
      el('div', 'fm-sec-detail', this.cardBody, here.length ? `${beds.join(' · ')}${here.length > 6 ? ` · +${here.length - 6} more` : ''}` : 'No planters here yet: build them from the Farm Office.');
    }
    this.card.hidden = false;
    // (the tapped section lit up)
    const b = sectionBox(column, row);
    this.pick.position.set((b.x0 + b.x1) / 2, LIFT * 0.6, (b.z0 + b.z1) / 2);
    this.pick.visible = true;
  }

  /** v0.3.133 THE FIRST FIELD, still locked: what it needs and, once it can be, the way to pay for it (Trello 03.13). */
  private fieldOffer(): void {
    const ctx = this.ctx, e = ctx.economy, why = fieldBlock(e), G = CHAPTER2_GOALS;
    if (why === 'chapter') { el('div', 'fm-sec-future', this.cardBody, `Your first field · opens in Chapter ${FIRST_FIELD.chapter}`); return; }
    const need = el('div', 'fm-sec-future', this.cardBody);
    el('b', 'fm-field-name', need, '🌾 Your first field');
    const line = (ok: boolean, text: string): void => { el('div', ok ? 'is-ok' : '', need, `${ok ? '✓' : '·'} ${text}`); };
    line(e.planters.length >= G.planters, `${Math.min(e.planters.length, G.planters)}/${G.planters} planters`);
    line(e.bots.length >= G.bots, `${Math.min(e.bots.length, G.bots)}/${G.bots} Farming Bots`);
    const b = el('button', 'fm-field-pay', this.cardBody);
    b.type = 'button';
    b.disabled = why !== null;
    b.textContent = why === 'farm' ? `${money(FIRST_FIELD.price)} · grow the farm first` : why === 'cash' ? `${money(FIRST_FIELD.price)} · need ${money(FIRST_FIELD.price - e.cash)} more` : `Develop · ${money(FIRST_FIELD.price)}`;
    b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!developField(e)) return;
      ctx.saveNow();
      ctx.notice('🌾 Your first field is in development', 2.4);
      storyTrigger({ type: 'field-developed' });
      this.refresh();
    });
  }

  closeCard(): void {
    this.shown = null;
    this.card.hidden = true;
    this.pick.visible = false;
  }

  /** For the browser check: whether it is shown and the open card's section. */
  debug(): { visible: boolean; shown: string | null } {
    return { visible: this.group.visible, shown: this.shown ? teamLabel(this.shown.column, this.shown.row, this.ctx.team) : null };
  }

  dispose(): void {
    removeEventListener(FARM_FIELD_EVENT, this.onField);
    this.card.remove();
    this.group.removeFromParent();
    for (const o of [this.lines, this.tiles, this.locks, this.pick]) freeMesh(o);
    this.tiles.dispose(); this.locks.dispose();
    this.group.clear();
  }
}

/** One of the overlay's meshes taken out and freed. */
function freeMesh(o: THREE.LineSegments | THREE.Mesh): void {
  o.removeFromParent();
  o.geometry.dispose();
  const mat = o.material as THREE.Material & { map?: THREE.Texture | null };
  mat.map?.dispose();
  mat.dispose();
}

/** Where a ray from the camera meets the ground (the farm's heights: two refinements from the flat ground). */
export function groundHit(ray: THREE.Ray): { x: number; z: number } | null {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  if (!ray.intersectPlane(plane, hit)) return null;
  for (let i = 0; i < 2; i++) {
    plane.constant = -heightAt(hit.x, hit.z);
    if (!ray.intersectPlane(plane, hit)) break;
  }
  return { x: hit.x, z: hit.z };
}
