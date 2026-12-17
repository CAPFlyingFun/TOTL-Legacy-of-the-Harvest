/* =====================================================================
   homestead/career/trainingModule.ts — MINI PAINT IN THE WORKSHOP'S HALL (v0.3.130, Trello 03.12 §7).

   A CareerModule. At a BOUGHT station's spot in the training hall (the Precision Range's firing line, the Coverage Pad's
   plinth, the Timed Run's start — the full course starts there too once built) a 🎯 PRACTICE button shows. It opens a
   small card: which marker (any owned copy of a switched-on type that is not being cleaned), which outfit (casual or the
   competition suit), Start. Then:
     • the one played draws that marker (HomeBody.practice: armed only here) in the chosen outfit;
     • TAP (or hold) on the view to aim there and fire: the marker's own fixed fire interval, its upgraded magazine, its
       condition (the same whole-unit accumulator as the League); empty, ↻ REFILL takes the reload-table routine time;
     • the targets / the pad's 36 tiles / the gates are drawn here; the attempt itself is career/equipment/practice.ts
       (the arena's own paint rules);
     • the end: the personal best kept (per station and marker), the tier reached, and the one-time Bronze / Silver / Gold
       Shards paid (equipmentShop.ts earnAchievement: each tier once a career, lower tiers with a higher one).
   Free and unlimited; no wear; no League money. Leaving the hall (or Stop) ends it; the marker is put away and her home
   outfit given back.
   ===================================================================== */
import * as THREE from 'three';
import type { CareerContext, CareerModule } from './careerLink';
import { WORKSHOP_LOCAL, workshopToWorld, worldToWorkshop } from '../world/farm/workshopInterior';
import { EQUIPMENT, type MarkerType, type StationId } from '../../career/equipment/equipmentConfig';
import { carriedBy, copyOf, isCleaning, levelOf, statsAt, type MarkerCopy } from '../../career/equipment/equipment';
import { earnAchievement, equipmentOf, markerName } from '../../career/equipment/equipmentShop';
import { Practice } from '../../career/equipment/practice';
import { coveragePar, keepRecord, recordKey, recordsOf, scoreSeconds, tierOf, type Attempt, type CourseId } from '../../career/equipment/training';
import { WEAPONS } from '../../sim/config';
import { sharedProgression } from '../../progression/progression';
import { isCharacterId, type CharacterId } from '../../characters/profiles';

type XZ = { x: number; z: number };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const tap = (b: HTMLElement, fn: () => void): void => { b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); }); };
const NAMES: Record<CourseId, string> = { precision: 'Precision Range', coverage: 'Coverage Pad', timedRun: 'Timed Run', course: 'Full Course' };
const TIERS = ['No medal yet', '🥉 Bronze', '🥈 Silver', '🥇 Gold'];
/** GAME TUNING: how near a station's spot the 🎯 button shows (m); a shot's height above the floor (m) */
const NEAR = 2.2, SHOT_Y = 1.25;

/** A station's own frame in the workshop's metres: where the shooter's (0,0) is and which way −z points. */
const FIRING = WORKSHOP_LOCAL.precisionFiringLine, PAD = WORKSHOP_LOCAL.coveragePlinth, RUN = WORKSHOP_LOCAL.timedRunStart;
/** where one stands to start the coverage pad: on the plinth, south of the 2.3 m pad */
const PAD_START = { x: PAD.x, z: PAD.z + 2.6 };
/** precision: the shooter on the firing line facing west (practice −z = workshop −x; practice x = workshop z) */
const precisionToLocal = (p: XZ): XZ => ({ x: FIRING.x + p.z, z: FIRING.z + p.x });
const localToPrecision = (l: XZ): XZ => ({ x: l.z - FIRING.z, z: l.x - FIRING.x });
/** coverage: the pad's middle on the plinth spot (same axes) */
const padToLocal = (p: XZ): XZ => ({ x: PAD.x + p.x, z: PAD.z + p.z });
const localToPad = (l: XZ): XZ => ({ x: l.x - PAD.x, z: l.z - PAD.z });
/** the timed run and the course: the workshop's own metres */
const RUN_TARGETS: XZ[] = [{ x: 17.6, z: 6.0 }, { x: 15.1, z: 11.4 }, { x: 12.1, z: 6.0 }, { x: 10.6, z: 11.9 }, { x: 9.1, z: 11.4 }, { x: 8.1, z: 6.1 }];
const RUN_GATES: XZ[] = [{ x: 15.1, z: 8.7 }, { x: 12.1, z: 8.7 }, { x: 8.4, z: 8.7 }, { x: 18.7, z: 8.7 }];
const COURSE_TARGETS: XZ[] = [...RUN_TARGETS, { x: 3.5, z: 1.6 }, { x: 6.5, z: 2.5 }, { x: 4.8, z: 3.4 }, { x: 9.5, z: 1.4 }];
const COURSE_GATES: XZ[] = [{ x: 15.1, z: 8.7 }, { x: 12.1, z: 8.7 }, { x: 8.4, z: 8.7 }, { x: 2.0, z: 2.5 }, { x: 19.4, z: 2.5 }];
const GATE_R = 3.4;

interface Live {
  course: CourseId; copy: MarkerCopy; p: Practice;
  group: THREE.Group; targets: THREE.Mesh[]; tiles: THREE.InstancedMesh | null; gate: THREE.Mesh | null;
  tracers: { line: THREE.Line; t: number }[];
  hud: HTMLElement; overlay: HTMLElement; aimAt: XZ | null; holding: boolean;
}

class TrainingModule implements CareerModule {
  readonly id = 'training';
  private button: HTMLButtonElement | null = null;
  private card: HTMLDivElement | null = null;
  private live: Live | null = null;
  private here: StationId | null = null;
  private choice: { course: CourseId; copy: string | null; outfit: 'home' | 'combat' } = { course: 'precision', copy: null, outfit: 'combat' };
  private hudT = 0;
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  open(ctx: CareerContext): void {
    const b = (this.button = document.createElement('button'));
    b.type = 'button'; b.className = 'hs-button hs-league hs-workshop hs-practice';
    b.innerHTML = '🎯<small>PRACTICE</small>';
    b.hidden = true;
    tap(b, () => this.toggleCard(ctx));
    ctx.ui.appendChild(b);
  }

  frame(dt: number, ctx: CareerContext): void {
    const e = equipmentOf(ctx.economy);
    if (this.live) { this.step(dt, ctx); return; }
    // which bought station is she at?
    const l = worldToWorkshop(ctx.playerAt().x, ctx.playerAt().z);
    const at = (s: XZ): boolean => Math.hypot(l.x - s.x, l.z - s.z) <= NEAR;
    const st = e.facilities.stations;
    this.here = !e.workshopOpen ? null : st.precision && at(FIRING) ? 'precision' : st.coverage && at(PAD_START) ? 'coverage' : st.timedRun && at(RUN) ? 'timedRun' : null;
    if (this.button) {
      this.button.hidden = !this.here;
      const ws = ctx.rail ? null : ctx.ui.querySelector('.hs-workshop:not(.hs-practice)') as HTMLElement | null;   // (v0.3.131 the Side Rail: by its CSS, over the prompt)
      if (ws) { this.button.style.right = ws.style.right; this.button.style.top = `${(parseFloat(ws.style.top) || 0) + 52}px`; }
    }
    if (!this.here && this.card) this.closeCard();
  }

  close(ctx: CareerContext): void {
    if (this.live) this.end(ctx, false);
    this.closeCard();
    this.button?.remove(); this.button = null;
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    this.mats = []; this.geos = [];
  }

  // ---- THE SETUP CARD ----
  private closeCard(): void { this.card?.remove(); this.card = null; this.button?.classList.remove('is-on'); }
  private toggleCard(ctx: CareerContext): void {
    if (this.card) { this.closeCard(); return; }
    if (!this.here) return;
    this.choice.course = this.here;
    const e = equipmentOf(ctx.economy), who = ctx.playerId?.();
    const mine = who && isCharacterId(who) ? carriedBy(e, who as CharacterId, Date.now()) : null;
    const ok = (id: string | null): boolean => { const c = copyOf(e, id); return !!c && EQUIPMENT.markers[c.type].active && !isCleaning(c, Date.now()); };
    // (practice may use any owned copy that is not being cleaned: hers first)
    if (!ok(this.choice.copy)) this.choice.copy = mine?.id ?? e.copies.find((c) => ok(c.id))?.id ?? null;
    this.drawCard(ctx);
  }
  private drawCard(ctx: CareerContext): void {
    this.card?.remove();
    const e = equipmentOf(ctx.economy), now = Date.now(), card = (this.card = el('div', 'lg-card ws-card'));
    card.append(el('div', 'lg-eyebrow', '🎯 Mini Paint practice'));
    // station (and the course, from the timed run, once built)
    const courses: CourseId[] = [this.here!];
    if (this.here === 'timedRun' && e.facilities.course) courses.push('course');
    const row = (label: string, opts: [string, string, boolean][], pick: (v: string) => void): void => {
      const r = el('div', 'lg-up'), info = el('div', 'lg-up-info'); info.append(el('b', '', label)); r.append(info);
      const box = el('div', 'lg-buy'); box.style.flexDirection = 'row'; box.style.flexWrap = 'wrap';
      for (const [v, t, on] of opts) { const b = el('button', `lg-buy-btn${on ? ' is-shards' : ''}`, t); b.type = 'button'; tap(b, () => { pick(v); this.drawCard(ctx); }); box.append(b); }
      r.append(box); card.append(r);
    };
    if (courses.length > 1) row('Run', courses.map((c) => [c, NAMES[c], this.choice.course === c]), (v) => { this.choice.course = v as CourseId; });
    else card.append(el('div', 'lg-title', NAMES[this.choice.course]));
    const usableCopies = e.copies.filter((c) => EQUIPMENT.markers[c.type].active && !isCleaning(c, now));
    row('Marker', usableCopies.map((c) => [c.id, `${markerName(c.type)}${c.starterOf ? ` (${c.starterOf.endsWith('aurora') ? 'Aurora' : 'Nathan'})` : ''}`, this.choice.copy === c.id]), (v) => { this.choice.copy = v; });
    row('Outfit', [['home', 'Casual', this.choice.outfit === 'home'], ['combat', 'Competition', this.choice.outfit === 'combat']], (v) => { this.choice.outfit = v as 'home' | 'combat'; });
    const copy = copyOf(e, this.choice.copy);
    if (copy) {
      const best = recordsOf(e)[recordKey(this.choice.course, copy.type)] as Attempt | undefined;
      card.append(el('p', 'lg-rule', this.rulesText(this.choice.course, copy.type)));
      card.append(el('p', 'lg-rule', best ? `Best with the ${markerName(copy.type)}: ${this.scoreText(best)} · ${TIERS[tierOf(best)]}` : 'No record yet with this marker.'));
    } else card.append(el('p', 'lg-closed', 'No marker free right now (one is being cleaned?).'));
    const earned = e.achievements[this.choice.course] ?? 0;
    card.append(el('p', 'lg-rule', `Rewards earned here: ${earned ? TIERS[earned] : 'none yet'} (Bronze / Silver / Gold pay ⬢ Shards once each).`));
    const actions = el('div', 'lg-actions');
    const go = el('button', 'lg-enter', '▶ Start'); go.type = 'button'; go.disabled = !copy;
    tap(go, () => { if (copy) this.start(ctx, this.choice.course, copy); });
    const no = el('button', '', 'Close'); no.type = 'button'; tap(no, () => this.closeCard());
    actions.append(go, no); card.append(actions);
    for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) card.addEventListener(t, (ev) => ev.stopPropagation());
    ctx.ui.appendChild(card);
    this.button?.classList.add('is-on');
  }
  private rulesText(c: CourseId, t: MarkerType): string {
    const T = EQUIPMENT.training;
    if (c === 'precision') return `Paint ${T.precision.targets} targets with ${T.precision.shots} shots. Bronze ${T.precision.tiers[0]}, Silver ${T.precision.tiers[1]}, Gold ${T.precision.tiers[2]} targets. Tap (or hold) where to shoot.`;
    if (c === 'coverage') { const par = coveragePar(t, sharedProgression()?.state.levels.paintAtk ?? 1); return `Paint all 36 tiles of the pad. Par ${par} shots: Gold at par, Silver within ${par + T.coverage.over[1]}, Bronze within ${par + T.coverage.over[0]}.`; }
    if (c === 'timedRun') return `Run through the gates and back to the start, painting the ${T.timedRun.targets} targets. +${T.timedRun.penaltySeconds} s for each one missed. Gold ${T.timedRun.tiers[2]} s, Silver ${T.timedRun.tiers[1]} s, Bronze ${T.timedRun.tiers[0]} s.`;
    return `The whole hall: the run, then the lane to the firing line, painting every target. +${T.course.penaltySeconds} s a miss. Gold ${T.course.tiers[2]} s, Silver ${T.course.tiers[1]} s, Bronze ${T.course.tiers[0]} s.`;
  }
  private scoreText(a: Attempt): string {
    if (a.course === 'precision') return `${a.hits}/10 in ${a.seconds.toFixed(1)} s`;
    if (a.course === 'coverage') return a.shots !== undefined ? `${a.shots} shots (${a.seconds.toFixed(1)} s)` : 'not finished';
    return `${scoreSeconds(a).toFixed(1)} s (${a.missed ?? 0} missed)`;
  }

  // ---- PLAYING ----
  private mat(color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...opts }); this.mats.push(m); return m;
  }
  private teamColor(ctx: CareerContext): number { return ctx.team === 'lettuce' ? 0x6fdc3a : 0xff8a1f; }

  private start(ctx: CareerContext, course: CourseId, copy: MarkerCopy): void {
    this.closeCard();
    const e = equipmentOf(ctx.economy), base = WEAPONS[copy.type];
    const level = levelOf(e, copy.type), mag = statsAt(copy.type, level, { magazine: base.magazine, reloadTime: base.reloadTime }).magazine;
    const paintAtkLevel = sharedProgression()?.state.levels.paintAtk ?? 1;
    const m = { type: copy.type, magazine: mag, level, conditionBp: copy.condition, paintAtkLevel };
    const layout = course === 'timedRun' ? { targets: RUN_TARGETS, gates: RUN_GATES } : course === 'course' ? { targets: COURSE_TARGETS, gates: COURSE_GATES } : {};
    const p = new Practice(course, m, layout);
    for (const g of p.gates) g.r = GATE_R;
    // the scene's pieces: targets, the pad's tiles, the next gate's ring
    const group = new THREE.Group(); group.name = 'mini-paint';
    const disc = new THREE.CylinderGeometry(0.3, 0.3, 0.06, 20); disc.rotateX(Math.PI / 2); this.geos.push(disc);
    const white = this.mat(0xf4f4f0), ringMat = this.mat(0xff3d5a);
    const targets: THREE.Mesh[] = [];
    const toLocal = course === 'precision' ? precisionToLocal : (q: XZ) => q;
    for (const t of p.targets) {
      const l = toLocal(t), w = workshopToWorld(l.x, l.z);
      const m2 = new THREE.Mesh(disc, white.clone()); this.mats.push(m2.material as THREE.Material);
      m2.position.set(w.x, SHOT_Y, w.z);
      // (facing where it is shot from)
      m2.lookAt(course === 'precision' ? workshopToWorld(FIRING.x, FIRING.z).x : w.x + 1, SHOT_Y, course === 'precision' ? workshopToWorld(FIRING.x, FIRING.z).z : w.z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 20), ringMat); this.geos.push(ring.geometry);
      m2.add(ring);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, SHOT_Y, 6), this.mat(0x4a5566)); this.geos.push(post.geometry);
      post.position.set(w.x, SHOT_Y / 2, w.z);
      group.add(m2, post); targets.push(m2);
    }
    let tiles: THREE.InstancedMesh | null = null;
    if (course === 'coverage') {
      const T = 14 / 36.5, g = new THREE.BoxGeometry(T * 0.94, 0.03, T * 0.94); this.geos.push(g);
      tiles = new THREE.InstancedMesh(g, this.mat(0xffffff), 36);
      const mtx = new THREE.Matrix4(), grey = new THREE.Color(0xb9c2cc);
      for (let i = 0; i < 36; i++) {
        const c = i % 6, r = Math.floor(i / 6), l = padToLocal({ x: (c - 2.5) * T, z: (r - 2.5) * T }), w = workshopToWorld(l.x, l.z);
        mtx.makeTranslation(w.x, 0.14, w.z); tiles.setMatrixAt(i, mtx); tiles.setColorAt(i, grey);
      }
      group.add(tiles);
    }
    let gate: THREE.Mesh | null = null;
    if (p.gates.length) {
      const ringG = new THREE.TorusGeometry(1.1, 0.06, 8, 32); ringG.rotateY(Math.PI / 2); this.geos.push(ringG);
      gate = new THREE.Mesh(ringG, this.mat(0x4fe3ff, { emissive: 0x2fb8d6, emissiveIntensity: 1.2 }));
      group.add(gate);
    }
    ctx.world.add(group);
    // the HUD and the overlay that takes the taps (under the HUD's own buttons)
    const hud = el('div', 'lg-card ws-practice-hud');
    const overlay = el('div', 'ws-practice-touch');
    ctx.ui.prepend(overlay);
    ctx.ui.appendChild(hud);
    this.live = { course, copy, p, group, targets, tiles, gate, tracers: [], hud, overlay, aimAt: null, holding: false };
    const aim = (ev: PointerEvent): void => { const at = this.pick(ctx, ev); if (at && this.live) this.live.aimAt = at; };
    overlay.addEventListener('pointerdown', (ev) => { ev.preventDefault(); if (!this.live) return; this.live.holding = true; aim(ev); });
    overlay.addEventListener('pointermove', (ev) => { if (this.live?.holding) aim(ev); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) overlay.addEventListener(t, () => { if (this.live) this.live.holding = false; });
    // (facing down the lane, the pad, or the run's way: west)
    const me = worldToWorkshop(ctx.playerAt().x, ctx.playerAt().z);
    const face = course === 'coverage' ? Math.atan2(PAD.x - me.x, PAD.z - me.z) : -Math.PI / 2;
    ctx.practiceBody?.({ weapon: copy.type, place: this.choice.outfit, face });
    p.start();
    this.drawHud(ctx);
  }

  /** The point on the shot's height a tap points at (world metres). */
  private pick(ctx: CareerContext, ev: PointerEvent): XZ | null {
    const cam = ctx.camera() as THREE.PerspectiveCamera, r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, cam);
    // (the pad: the tile tapped on the floor; targets: at their height)
    const y = this.live?.course === 'coverage' ? 0.15 : SHOT_Y;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x, z: hit.z };
  }

  private step(dt: number, ctx: CareerContext): void {
    const L = this.live!, p = L.p, me = ctx.playerAt(), l = worldToWorkshop(me.x, me.z);
    p.step(dt);
    if (L.course === 'timedRun' || L.course === 'course') p.moveTo(l.x, l.z);
    // aim and fire while held
    if (L.aimAt) {
      const yaw = Math.atan2(L.aimAt.x - me.x, L.aimAt.z - me.z);
      const shot = L.holding && p.canFire();
      ctx.practiceAim?.(yaw, shot);
      if (shot) {
        const a = worldToWorkshop(L.aimAt.x, L.aimAt.z);
        const conv = L.course === 'precision' ? localToPrecision : L.course === 'coverage' ? localToPad : (q: XZ) => q;
        const from = conv(l), to = conv(a);
        const res = p.fire(from.x, from.z, to.x - from.x, to.z - from.z);
        if (res) this.shotDrawn(ctx, me, L.aimAt, res);
      }
    }
    // tracers fade
    for (const t of L.tracers) { t.t -= dt; (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.t / 0.25); }
    for (const t of L.tracers.filter((x) => x.t <= 0)) { L.group.remove(t.line); t.line.geometry.dispose(); }
    L.tracers = L.tracers.filter((x) => x.t > 0);
    // the next gate
    if (L.gate) {
      const g = p.gates[p.gatesPassed];
      L.gate.visible = !!g;
      if (g) { const w = workshopToWorld(g.x, g.z); L.gate.position.set(w.x, 1.2, w.z); }
    }
    // gone out of the hall: stopped
    if (l.z > 14.0 || !ctx.playerAt()) p.stop();
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.2; this.drawHud(ctx); }
    if (p.finished) this.end(ctx, true);
  }

  private shotDrawn(ctx: CareerContext, from: XZ, to: XZ, res: { target: number; flipped: number }): void {
    const L = this.live!, team = new THREE.Color(this.teamColor(ctx));
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(from.x, SHOT_Y, from.z), new THREE.Vector3(to.x, SHOT_Y, to.z)]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: team, transparent: true, opacity: 1 }));
    this.mats.push(line.material as THREE.Material);
    L.group.add(line); L.tracers.push({ line, t: 0.25 });
    if (res.target >= 0) (L.targets[res.target].material as THREE.MeshStandardMaterial).color.copy(team);
    if (L.tiles && L.p.pad) {
      // the pad's tiles: her colour where painted
      const g2 = L.p.pad, P0 = 17;
      for (let i = 0; i < 36; i++) {
        const c = i % 6, r = Math.floor(i / 6);
        if (g2.owner[g2.index(P0 + c, P0 + r)] === 1) L.tiles.setColorAt(i, team);
      }
      if (L.tiles.instanceColor) L.tiles.instanceColor.needsUpdate = true;
    }
  }

  private drawHud(ctx: CareerContext): void {
    const L = this.live; if (!L) return;
    const p = L.p, hud = L.hud;
    hud.replaceChildren();
    hud.append(el('div', 'lg-eyebrow', `🎯 ${NAMES[L.course]} · ${markerName(L.copy.type)}`));
    const facts = el('div', 'lg-facts');
    const fact = (v: string, label: string): void => { const f = el('div', 'lg-fact'); f.append(el('b', '', v), el('span', '', label)); facts.append(f); };
    fact(p.t.toFixed(1), 'seconds');
    fact(`${p.ammo}/${p.m.magazine}`, p.refill > 0 ? 'refilling' : 'ammo');
    if (L.course === 'precision') fact(`${p.hits}/${p.targets.length}`, `${p.shotLimit - p.shots} shots left`);
    else if (L.course === 'coverage') fact(`${36 - p.padLeft}/36`, `${p.shots} shots · par ${p.par}`);
    else fact(`${p.gatesPassed}/${p.gates.length}`, `gates · ${p.hits}/${p.targets.length} targets`);
    hud.append(facts);
    const actions = el('div', 'lg-actions');
    if (p.ammo < p.m.magazine && p.refill <= 0) { const r = el('button', '', '↻ Refill'); r.type = 'button'; tap(r, () => L.p.startRefill()); actions.append(r); }
    const stop = el('button', '', '■ Stop'); stop.type = 'button'; tap(stop, () => { L.p.stop(); this.end(ctx, true); });
    actions.append(stop); hud.append(actions);
    for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) hud.addEventListener(t, (ev) => ev.stopPropagation());
  }

  /** The attempt over: kept, rewarded, put away. */
  private end(ctx: CareerContext, report: boolean): void {
    const L = this.live; if (!L) return;
    this.live = null;
    ctx.practiceBody?.(null);
    ctx.world.remove(L.group);
    for (const t of L.tracers) t.line.geometry.dispose();
    L.hud.remove(); L.overlay.remove();
    if (!report) return;
    const e = equipmentOf(ctx.economy), a = L.p.result();
    const best = keepRecord(e, a), tier = tierOf(a);
    const paid = tier > 0 ? earnAchievement(ctx.economy, L.course, tier) : 0;
    ctx.saveNow();
    const card = (this.card = el('div', 'lg-card ws-card'));
    card.append(el('div', 'lg-eyebrow', `🎯 ${NAMES[L.course]} · ${markerName(L.copy.type)}`));
    card.append(el('div', 'lg-title', this.scoreText(a)));
    card.append(el('p', 'lg-rule', `${TIERS[tier]}${best ? ' · ⭐ New personal best!' : ''}${paid ? ` · ⬢ +${paid} Shards` : ''}`));
    const actions = el('div', 'lg-actions');
    const again = el('button', 'lg-enter', '↺ Again'); again.type = 'button';
    tap(again, () => { const c = copyOf(equipmentOf(ctx.economy), L.copy.id); if (c && !isCleaning(c, Date.now())) this.start(ctx, L.course, c); else this.closeCard(); });
    const done = el('button', '', 'Done'); done.type = 'button'; tap(done, () => this.closeCard());
    actions.append(again, done); card.append(actions);
    for (const t of ['pointerdown', 'touchstart', 'wheel'] as const) card.addEventListener(t, (ev) => ev.stopPropagation());
    ctx.ui.appendChild(card);
  }
}

export const trainingModule: CareerModule = new TrainingModule();
