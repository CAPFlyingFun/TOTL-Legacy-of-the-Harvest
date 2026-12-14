/* =====================================================================
   The reload table (v0.3.75) — sim/reloadTables.ts has the rules.

   A sci-fi table about kitchen-table height (0.78 m) with a glowing
   team-colour edge, four legs, and on top TWO HOLDERS (Joshua: "one to
   discard and another to reload"), each with a glass tank behind it:
     • her LEFT, the DRAIN holder: a dark well; its tank's grey old paint
       drains away while the gun sits on it
     • her RIGHT, the FILL holder: a team-colour well; its tank of fresh
       team paint pours into the gun
   The gun sits on a holder just as it is held to aim straight ahead
   (upright, barrel away across the table, its magazine down in the
   holder's well), so her hands stay on its own two grips the whole time
   and nothing about her wrists has to twist.
   Table frame: x her right, y up, −z away from her (as a turret's barrel).
   It is turned by `rotation.y = −facing` and stood at the table's centre.
   (Built for one gun a holder now; room is left for a second, smaller gun
   on each later.)
   ===================================================================== */
import * as THREE from 'three';
import { decal as zDecal, ZF } from './construct';
import { CONFIG, TEAM, type TeamId } from '../sim/config';
import { UNITS_PER_METRE } from '../characters/humanMath';
import { own } from './release';
import { routineStep } from '../sim/reloadTables';

const U = UNITS_PER_METRE;

/** GAME TUNING (metres) */
export const TABLE_LOOK = {
  height: 0.78,
  /** top thickness, leg thickness, leg inset */
  thick: 0.035, leg: 0.05, inset: 0.05,
  /** the holders: side to side from the middle (drain on her left, fill on her right), toward her from the middle
   *  (near her edge: in her reach), size (v0.3.76: a slim cradle round the magazine only, 8 cm deep: the hand on the
   *  pistol grip hangs off its back instead of sinking into it) */
  holderSide: 0.1, holderIn: 0.3, holderW: 0.11, holderH: 0.42, holderD: 0.08,
  /** the gun on a holder: its own origin this far above the holder's top (its magazine stands down in the well) */
  gunAbove: 0.09,
  /** and this far toward her (its magazine is 3 cm ahead of its origin: that is what goes over the well) */
  gunBack: 0.03,
  /** each tank: behind its holder, radius, height */
  tankBack: 0.2, tankR: 0.045, tankH: 0.2,
  /** lifting the gun from one holder to the other: how high it arcs */
  arc: 0.07,
};

const teamColor = (t: TeamId) => (t === TEAM.ORANGE ? 0xff8a1e : 0x76d13a);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
const CYL_SOLID = new THREE.CylinderGeometry(1, 1, 1, 20);
const RING = new THREE.RingGeometry(0.62, 1, 28);
RING.rotateX(-Math.PI / 2);
const BODY = new THREE.MeshStandardMaterial({ color: 0x26323e, metalness: 0.45, roughness: 0.45 });
const LEGS = new THREE.MeshStandardMaterial({ color: 0x1a222b, metalness: 0.55, roughness: 0.5 });
const GLASS = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.22, metalness: 0.1, roughness: 0.05, depthWrite: false });
const OLD_PAINT = new THREE.MeshStandardMaterial({ color: 0x5f5a50, roughness: 0.6 });
const DRAIN_WELL = new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.9 });
const MATS = new Map<number, { edge: THREE.Material; paint: THREE.Material; well: THREE.Material }>();
function mats(team: TeamId) {
  let m = MATS.get(team);
  if (!m) {
    const c = teamColor(team);
    m = {
      edge: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 }),
      paint: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, roughness: 0.35 }),
      well: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.5 }),
    };
    MATS.set(team, m);
  }
  return m;
}

/** One table, `w` × `d` room units (its width side to side as she stands at it, its depth away from her). */
export function buildReloadTable(team: TeamId, w: number, d: number, ghost?: THREE.Material): THREE.Group {
  const L = TABLE_LOOK, g = new THREE.Group(), m = mats(team);
  const pick = (real: THREE.Material) => ghost ?? real;
  const box = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, name = '') => {
    const b = new THREE.Mesh(BOX, pick(mat)); b.scale.set(sx, sy, sz); b.position.set(x, y, z); if (name) b.name = name; g.add(b); return b;
  };
  const top = L.height * U, th = L.thick * U, W = w * 0.96, D = d * 0.96;
  box(BODY, W, th, D, 0, top - th / 2, 0);
  box(m.edge, W + 0.6, 0.45, D + 0.6, 0, top - th - 0.2, 0);   // the glowing edge just under the top
  const lh = top - th, li = L.inset * U, lw = L.leg * U;
  // (v0.3.91 construct.ts: the legs reach up INTO the top, so their ends never lie in the plane of the edge strip)
  const legH = lh + th / 2;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(LEGS, lw, legH, lw, sx * (W / 2 - li), legH / 2, sz * (D / 2 - li));
  box(LEGS, W - 2 * li, 0.6, D * 0.55, 0, lh * 0.18, 0);        // a low brace
  // the two holders and their tanks
  for (const side of ['drain', 'fill'] as const) {
    const x = (side === 'drain' ? -1 : 1) * L.holderSide * U, hz = L.holderIn * U, hw = L.holderW * U, hh = L.holderH * U, hd = L.holderD * U;
    box(BODY, hw, hh, hd, x, top + hh / 2, hz);
    box(side === 'drain' ? DRAIN_WELL : m.well, hw * 0.55, 0.3, hd * 0.5, x, top + hh + 0.12, hz, `${side}Well`);
    // (v0.3.104 each table's glow has its own material, let go with the table: render/release.ts; a ghost wears the ghost's)
    const glowMat = ghost ? null : zDecal(new THREE.MeshBasicMaterial({ color: side === 'drain' ? 0xb8c4cc : teamColor(team), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), 2);
    const glow = new THREE.Mesh(RING, ghost ?? glowMat!);
    own(g, glowMat);
    // (v0.3.91 construct.ts: clear of the well's top, and a decal)
    glow.scale.setScalar(hw * 0.75); glow.position.set(x, top + hh + 0.27 + ZF.gap(ZF.SMALL), hz); glow.name = `${side}Glow`; g.add(glow);
    // the tank behind it: glass, and the paint inside (its height = how full)
    const tz = hz - L.tankBack * U, tr = L.tankR * U, tH = L.tankH * U;   // (behind its holder)
    const glass = new THREE.Mesh(CYL, pick(GLASS)); glass.scale.set(tr, tH, tr); glass.position.set(x, top + tH / 2, tz); g.add(glass);
    const cap = new THREE.Mesh(CYL_SOLID, pick(LEGS)); cap.scale.set(tr * 1.12, 0.8, tr * 1.12); cap.position.set(x, top + tH + 0.4, tz); g.add(cap);
    const paint = new THREE.Mesh(CYL_SOLID, pick(side === 'drain' ? OLD_PAINT : m.paint));
    paint.scale.set(tr * 0.86, tH, tr * 0.86); paint.position.set(x, top + tH / 2, tz); paint.name = `${side}Paint`; g.add(paint);
    // a pipe from the tank to the holder
    const pipe = (hz - hd / 2) - (tz + tr);
    if (pipe > 0) box(LEGS, 0.9, 0.9, pipe, x, top + 2.2, tz + tr + pipe / 2);
  }
  setLevels(g, 0.15, 0.95);
  return g;
}

/** How full each tank looks (0..1): the old paint drained in, the fresh paint left to give. */
export function setLevels(g: THREE.Object3D, drain: number, fill: number): void {
  const L = TABLE_LOOK, top = L.height * U, tH = L.tankH * U;
  for (const [name, k] of [['drainPaint', drain], ['fillPaint', fill]] as const) {
    const p = g.getObjectByName(name); if (!p) continue;
    const h = Math.max(0.02, Math.min(1, k)) * tH * 0.94;
    p.scale.y = h; p.position.y = top + h / 2 + 0.2;
  }
}

/** Light a holder's ring (0..1). */
export function setGlow(g: THREE.Object3D, side: 'drain' | 'fill', k: number): void {
  const r = g.getObjectByName(`${side}Glow`) as THREE.Mesh | undefined;
  if (r) (r.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.min(1, k)) * 0.9;
}

/**
 * Show what a table is doing: nobody at it, or a character `t` seconds into the routine (sim ROUTINE: place, drain,
 * shift, fill, lift). The drain tank fills with old paint while the gun drains; the fill tank goes down and back up
 * as it fills the gun (it is never empty: unlimited paint).
 */
export function animateTable(g: THREE.Object3D, t: number | null, clock: number): void {
  if (t === null) { setLevels(g, 0.15, 0.95); setGlow(g, 'drain', 0); setGlow(g, 'fill', 0); return; }
  const { step, k } = routineStep(t), pulse = 0.65 + 0.35 * Math.sin(clock * 9);
  setGlow(g, 'drain', step === 'drain' ? pulse : step === 'place' ? k * 0.5 : 0);
  setGlow(g, 'fill', step === 'fill' ? pulse : step === 'shift' ? k * 0.5 : 0);
  const drained = step === 'place' ? 0 : step === 'drain' ? k : 1;
  const given = step === 'fill' ? Math.sin(Math.PI * k) * 0.35 : 0;
  setLevels(g, 0.15 + 0.5 * drained * (step === 'lift' ? 1 - k : 1), 0.95 - given);
}

/**
 * Where the gun's own origin goes on a holder, and how it is turned, in the ROOM (room units), for a table centred at
 * (x, y) used facing `facing`. Same frame as a weapon (its +Z along the aim, +Y up, +X her left).
 */
export function gunOnHolder(x: number, y: number, facing: number, side: 'drain' | 'fill', lift = 0): { pos: THREE.Vector3; q: THREE.Quaternion } {
  const L = TABLE_LOOK, f = new THREE.Vector3(Math.sin(facing), 0, -Math.cos(facing)), up = new THREE.Vector3(0, 1, 0);
  const left = new THREE.Vector3().crossVectors(up, f).normalize(), right = left.clone().negate();
  const sx = (side === 'drain' ? -1 : 1) * L.holderSide;
  const pos = new THREE.Vector3(x, 0, y)
    .addScaledVector(right, sx * U)
    .addScaledVector(f, -(L.holderIn + L.gunBack) * U)
    .addScaledVector(up, (L.height + L.holderH + L.gunAbove + lift) * U);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, f));
  return { pos, q };
}

/** The table's size as she stands at it (width side to side, depth away), room units, from its footprint and facing. */
export function tableSize(w: number, h: number, facing: number): { width: number; depth: number } {
  const T = CONFIG.grid.tile, across = Math.abs(Math.sin(facing)) > 0.5;
  return across ? { width: h * T, depth: w * T } : { width: w * T, depth: h * T };
}
