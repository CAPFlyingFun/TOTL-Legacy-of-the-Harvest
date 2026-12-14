/* =====================================================================
   v0.3.92 THE HQ COMMAND TOWER'S LOOK (sim/tower.ts has its rules and the
   numbers both share: TOWER_LOCAL, roomFloor, launcherHeight).

   Above the HQ's canopy roof: three columns and the glass elevator shaft
   carry a glass command room (5 m up, 2.7 m to its ceiling, 3 m square),
   with a console and joystick, a seat, faction light strips, and on its
   roof the turning paint launcher and the team badge. The lift's cab rides
   the shaft with sliding glass doors.

   Built with the construction kit (construct.ts): parts that meet overlap
   one inside the other or stand off by ZF gaps; nothing shares a plane;
   the cab floor stands ZF.gap(5 mm) over each landing (≤ 5 cm: stepped on,
   no jump). tests/zfight.test.ts audits it.

   Named parts the battlefield moves each frame: 'cab' (its height),
   'doorL' / 'doorR' (sliding), 'launcherYaw' (turning), 'seat' (slid back
   for a bigger belly), 'towerRoof' (fades: userData.mats).
   Few materials, shared; ~60 meshes a tower.
   ===================================================================== */
import * as THREE from 'three';
import { TEAM, type TeamId } from '../sim/config';
import { TOWER, TOWER_LOCAL, roomFloor, launcherTilt, type Tower } from '../sim/tower';
import { bellyFront } from '../sim/bodies';
import type { Commander } from '../sim/commander';
import { ZF } from './construct';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const U = 62 / 1.7;
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 24);

const METAL = new THREE.MeshStandardMaterial({ color: 0x1f2f3d, roughness: 0.5, metalness: 0.55 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x141d26, roughness: 0.6, metalness: 0.4 });
const FLOOR = new THREE.MeshStandardMaterial({ color: 0x2a3b4b, roughness: 0.7, metalness: 0.3 });
const SEAT = new THREE.MeshStandardMaterial({ color: 0x232a31, roughness: 0.85, metalness: 0.05 });
const GLASS = new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide });
const SCREEN = new THREE.MeshBasicMaterial({ color: 0x0d3a52 });
const glowOf = new Map<number, THREE.MeshBasicMaterial>();
const teamGlow = (team: TeamId) => {
  const c = team === TEAM.ORANGE ? 0xffa53a : 0x8fe650;
  let m = glowOf.get(c);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); glowOf.set(c, m); }
  return m;
};

/** v0.3.104 what every tower shares (kept when a match's tower is let go: render/release.ts) */
export function isTowerShared(x: object): boolean {
  return x === BOX || x === CYL || x === METAL || x === DARK || x === FLOOR || x === SEAT || x === GLASS || x === SCREEN || [...glowOf.values()].includes(x as THREE.MeshBasicMaterial);
}

/** a box from (x0, y0, z0) to (x1, y1, z1) */
function box(g: THREE.Object3D, mat: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, name = ''): THREE.Mesh {
  const b = new THREE.Mesh(BOX, mat);
  b.scale.set(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (name) b.name = name;
  g.add(b);
  return b;
}

/** the canopy roof's height (render/models.ts) */
export interface TowerOpts { team: TeamId; roofTop: number; badge: THREE.Material | null; /** (tests: keep each part its own mesh, for the z-fighting audit) */ merge?: boolean }

/**
 * The tower, in the tower's own frame (x across, −z toward the field; y up from the ground). The caller turns it round
 * for Team Lettuce.
 */
export function buildTower(o: TowerOpts): THREE.Group {
  const g = new THREE.Group(); g.name = 'tower';
  const L = TOWER_LOCAL, H = roomFloor(), top = H + TOWER.ceilingM * U, R = L.roomHalf, s = L.shaft, glow = teamGlow(o.team);
  const gap = ZF.gap(ZF.PANEL), small = ZF.gap(ZF.SMALL);

  // ---- columns from the canopy roof to the room's floor (they start inside the roof slab and end inside the floor)
  const slabBottom = H - 8;
  for (const [x, z] of [[-35, -35], [35, -35], [35, 35]]) box(g, METAL, x - 5.5, x + 5.5, o.roofTop - 4, slabBottom + 3, z - 5.5, z + 5.5);

  // ---- the elevator shaft: four corner posts, glass on its three closed sides, openings at both landings on its front
  const post = 2.4, base = 5;
  for (const [x, z] of [[s.x0, s.z0], [s.x1, s.z0], [s.x0, s.z1], [s.x1, s.z1]]) box(g, DARK, x - post / 2, x + post / 2, base, top - 1, z - post / 2, z + post / 2);
  const gx0 = s.x0 + post / 2 + gap, gx1 = s.x1 - post / 2 - gap, gz0 = s.z0 + post / 2 + gap, gz1 = s.z1 - post / 2 - gap;
  box(g, GLASS, gx0, gx1, base + small, top - 1 - small, s.z1 - 0.4, s.z1 + 0.4);        // back
  box(g, GLASS, s.x0 - 0.4, s.x0 + 0.4, base + small, top - 1 - small, gz0, gz1);        // outer side
  box(g, GLASS, s.x1 - 0.4, s.x1 + 0.4, base + small, top - 1 - small, gz0, gz1);        // inner side
  // front: glass between the ground opening (2.2 m) and the room's floor, and over the room's opening
  const door = 2.2 * U;
  box(g, GLASS, gx0, gx1, base + door + small, slabBottom - small, s.z0 - 0.4, s.z0 + 0.4);
  box(g, GLASS, gx0, gx1, H + door + small, top - 1 - small, s.z0 - 0.4, s.z0 + 0.4);
  // faction light strips up the two front posts
  for (const x of [s.x0, s.x1]) box(g, glow, x - 0.5, x + 0.5, base + 6, top - 8, s.z0 - post / 2 - small - 0.6, s.z0 - post / 2 - small);

  // ---- the cab: its floor ZF.gap(5 mm) over each landing; glass on three sides; two sliding doors on its front
  const cab = new THREE.Group(); cab.name = 'cab';
  const cx0 = s.x0 + post / 2 + 0.8, cx1 = s.x1 - post / 2 - 0.8, cz0 = s.z0 + post / 2 + 0.8, cz1 = s.z1 - post / 2 - 0.8, ch = 2.25 * U;
  box(cab, FLOOR, cx0, cx1, -3, 0, cz0, cz1);                                  // floor: top at the cab's y (0)
  box(cab, METAL, cx0, cx1, ch, ch + 2.5, cz0, cz1);                           // roof
  box(cab, glow, cx0 + 1.5, cx1 - 1.5, ch - 1.0, ch - small, cz0 + 1.5, cz0 + 2.5);   // light strip under the roof
  box(cab, GLASS, cx0 + small, cx1 - small, small, ch - small, cz1 - 1.2, cz1 - 0.4);   // back
  box(cab, GLASS, cx0 + 0.4, cx0 + 1.2, small, ch - small, cz0 + 2 + small, cz1 - 1.2 - small);   // sides
  box(cab, GLASS, cx1 - 1.2, cx1 - 0.4, small, ch - small, cz0 + 2 + small, cz1 - 1.2 - small);
  const half = (cx1 - cx0) / 2;
  for (const side of ['L', 'R'] as const) {
    const d = new THREE.Group(); d.name = `door${side}`;
    const sgn = side === 'L' ? -1 : 1;
    // (the two leaves stop a hair short of each other: no shared faces where they meet)
    box(d, GLASS, sgn * small, sgn * (half - small), small, ch - small, cz0 + 0.6, cz0 + 1.4);
    box(d, glow, sgn * small * 0.3, sgn * (small + 0.8), small * 2, ch - small * 2, cz0 + 0.4, cz0 + 1.6);   // its lit edge (where they meet)
    d.position.x = (cx0 + cx1) / 2;
    d.userData.half = half; d.userData.sgn = sgn;
    cab.add(d);
  }
  // (over the HQ floor's art, which lies 0.3 above its floor)
  const ground = base + 0.3 + ZF.gap(ZF.PANEL);
  cab.position.y = ground;
  cab.userData.ground = ground; cab.userData.top = H + ZF.gap(ZF.PANEL);
  g.add(cab);

  // ---- the room: its floor round the shaft, glass walls with a dark frame, the console, the seat, the ceiling
  // (the floor's top is the room's floor, H; it is built round the shaft's hole)
  for (const [x0, x1, z0, z1] of [[-R, R, -R, s.z0], [s.x1, R, s.z0, R], [-R, s.x0, s.z0, R], [s.x0, s.x1, s.z1, R]]) box(g, FLOOR, x0, x1, slabBottom, H, z0, z1);
  box(g, DARK, -R - 1, R + 1, slabBottom - 2, slabBottom + small, -R - 1, R + 1);   // the slab's underside trim (wider: no shared side faces)
  for (const [x, z] of [[-R, -R], [R, -R], [-R, R], [R, R]]) box(g, DARK, x - 2, x + 2, H - 1.5, top + 1.5, z - 2, z + 2);   // corner frame posts
  for (const [x0, x1, z0, z1] of [[-R + 2 + gap, R - 2 - gap, -R - 0.4, -R + 0.4], [-R + 2 + gap, R - 2 - gap, R - 0.4, R + 0.4], [-R - 0.4, -R + 0.4, -R + 2 + gap, R - 2 - gap], [R - 0.4, R + 0.4, -R + 2 + gap, R - 2 - gap]]) {
    box(g, GLASS, x0, x1, H + 4 + small, top - 3 - small, z0, z1);
    box(g, DARK, x0, x1, H - 1, H + 4, z0 - 0.6, z1 + 0.6);           // sill
    box(g, DARK, x0, x1, top - 3, top + 1, z0 - 0.6, z1 + 0.6);       // head
  }
  // the console (in front of the seat) with its screens and the joystick on its right
  // (a desk: its top at 0.74 m on a pedestal at its back, so her knees go under it)
  const cz = L.console.z, cw = 40, deskTop = H + 0.74 * U;
  box(g, METAL, L.seat.x - cw / 2, L.seat.x + cw / 2, deskTop - 1.6, deskTop, cz - 7, cz + 5);
  box(g, DARK, L.seat.x - cw / 2 + 2, L.seat.x + cw / 2 - 2, H - 1, deskTop - 1.6 + small, cz - 6.5, cz - 2.5);
  const screen = box(g, SCREEN, L.seat.x - cw / 2 + 3, L.seat.x + cw / 2 - 3, H + 0.74 * U + 0.5, H + 0.74 * U + 13, cz - 5.6, cz - 5.0);
  screen.rotation.x = -0.25;
  box(g, glow, L.seat.x - cw / 2 + 2, L.seat.x + cw / 2 - 2, H + 0.74 * U - 0.8, H + 0.74 * U - small, cz + 5 + small, cz + 5.5 + small);   // lit front edge
  // the seat (slid back for a bigger belly: 'seat'.position.z), its post standing on the floor
  const seat = new THREE.Group(); seat.name = 'seat';
  const sh = 0.46 * U;
  box(seat, METAL, -1.6, 1.6, 0, sh - 3, -1.6, 1.6);                     // post
  box(seat, SEAT, -8.5, 8.5, sh - 3, sh, -8, 8);                          // cushion (its top at the sitting height)
  box(seat, SEAT, -8.5, 8.5, sh + 1, sh + 22, 8.4, 10.6);                 // back
  box(seat, METAL, -8.8, 8.8, sh - 3.6, sh - 3 - small, -8.3, 8.3);       // the cushion's frame (under it)
  // v0.3.94 (Joshua: her sitting looked wrong; the console was out of her reach, more so past her belly) A GUNNER'S
  //   SEAT: armrests either side, the joystick on the right one's front (a side stick), the left one a rest for her hand.
  //   They slide with the seat, so a bigger belly never puts them out of reach.
  const arm = 0.2 * U;   // (armrest top over the cushion)
  for (const sg of [-1, 1]) {
    box(seat, METAL, sg * 9.2, sg * 9.2 + sg * 3.2, sh + arm - 1.6, sh + arm, -7, 7);             // the rest
    box(seat, DARK, sg * 9.8, sg * 9.8 + sg * 2, sh - 3.3, sh + arm - 1.6 + small, 4, 6.5);       // its post (into the rest)
  }
  const stick = new THREE.Group(); stick.name = 'joystick';
  const sb = new THREE.Mesh(CYL, DARK); sb.scale.set(1.8, 1.2, 1.8); sb.position.y = 0.6; stick.add(sb);
  const ss = new THREE.Mesh(CYL, METAL); ss.scale.set(0.7, 5, 0.7); ss.position.y = 3.2; stick.add(ss);
  const sk = new THREE.Mesh(CYL, glow); sk.scale.set(1.2, 2.2, 1.2); sk.position.y = 6.6; stick.add(sk);
  stick.position.set(10.8, sh + arm + small, -4.5);
  seat.add(stick);
  const restL = new THREE.Object3D(); restL.name = 'restL'; restL.position.set(-10.8, sh + arm + 1.2, -3.5); seat.add(restL);
  seat.position.set(L.seat.x, H + small, L.seat.z);
  seat.userData.z = L.seat.z; seat.userData.height = sh;
  g.add(seat);

  // ---- the ceiling and the roof (fades over your character: 'towerRoof'), the badge and the rooftop launcher
  const roof = new THREE.Group(); roof.name = 'towerRoof';
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x24384a, roughness: 0.55, metalness: 0.45, transparent: true });
  const rimMat = new THREE.MeshBasicMaterial({ color: glow.color, transparent: true });
  box(roof, slabMat, -R - 3, R + 3, top + 1 + small, top + 8, -R - 3, R + 3);
  for (const sgn of [-1, 1]) {
    box(roof, rimMat, -R - 5, R + 5, top + 4, top + 7, sgn * (R + 3) - 1, sgn * (R + 3) + 1);
    box(roof, rimMat, sgn * (R + 3) - 1, sgn * (R + 3) + 1, top + 4, top + 7, -R - 2, R + 2);   // (ends where the others begin)
  }
  const mats: THREE.Material[] = [slabMat, rimMat];
  if (o.badge) {
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(2 * R, 2 * R).rotateX(-Math.PI / 2), o.badge);
    badge.position.y = top + 8 + ZF.gap(ZF.LARGE);
    roof.add(badge); mats.push(o.badge);
  }
  roof.userData.mats = mats;
  g.add(roof);
  // the launcher: a ring on the roof, the turning head with its barrel (its muzzle TOWER_LOCAL.launcher.reach out)
  // (v0.3.94 Joshua: raised about 1 m on a mast; its barrel tilts down to where it fires)
  const roofTop = top + 8 + ZF.gap(ZF.LARGE) * 2, mast = TOWER.launcherMastM * U;
  const mastM = new THREE.Mesh(CYL, METAL); mastM.scale.set(8, mast + 3, 8); mastM.position.set(L.launcher.x, roofTop + mast / 2 - 0.5, L.launcher.z); g.add(mastM);   // (its ends inside the roof and the ring)
  const ringY = roofTop + mast;
  const band = new THREE.Mesh(CYL, glow); band.scale.set(8.6, 3, 8.6); band.position.set(L.launcher.x, roofTop + mast * 0.5, L.launcher.z); g.add(band);   // (a lit band round the mast: wider, no shared faces)
  const ring = new THREE.Mesh(CYL, DARK); ring.scale.set(15, 4, 15); ring.position.set(L.launcher.x, ringY + 2, L.launcher.z); g.add(ring);
  const yaw = new THREE.Group(); yaw.name = 'launcherYaw'; yaw.position.set(L.launcher.x, ringY + 4, L.launcher.z);
  box(yaw, METAL, -9, 9, 0.5, 11, -9, 9);
  box(yaw, glow, -9.4, 9.4, 4, 6, -9.4, 9.4);   // its lit band (wider: no shared faces)
  const pitch = new THREE.Group(); pitch.name = 'launcherPitch'; pitch.position.set(0, 7, 0); yaw.add(pitch);
  const barrel = new THREE.Mesh(CYL, DARK); barrel.scale.set(2.6, L.launcher.reach - 4, 2.6); barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -(L.launcher.reach - 4) / 2 - 4); pitch.add(barrel);
  const tip = new THREE.Mesh(CYL, glow); tip.scale.set(3.2, 2, 3.2); tip.rotation.x = Math.PI / 2; tip.position.set(0, 0, -L.launcher.reach + 0.4);   // (past the barrel's end: no shared face)
  pitch.add(tip);
  const muzzle = new THREE.Object3D(); muzzle.name = 'launcherMuzzle'; muzzle.position.set(0, 0, -L.launcher.reach - 0.8); pitch.add(muzzle);   // (where its shots leave)
  g.add(yaw);
  if (o.merge !== false) { mergeStatic(g); mergeStatic(cab); }
  return g;
}

/**
 * v0.3.92 PERFORMANCE: the parts that never move, merged into one mesh per material (each tower ~60 parts → ~10 draw
 * calls). Moving parts stay their own (the cab and its doors, the seat, the launcher, the fading roof).
 */
function mergeStatic(parent: THREE.Object3D): void {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of parent.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) continue;
    let l = byMat.get(m.material); if (!l) byMat.set(m.material, l = []); l.push(m);
  }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const geos = list.map(m => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    for (const m of list) parent.remove(m);
    const one = new THREE.Mesh(merged, mat); one.name = 'merged';
    parent.add(one);
  }
}

/** Move a tower's lift, doors, launcher and seat (each frame). `yaw` the launcher's TOTL angle; `mirror` the tower's. */
export function poseTower(t: THREE.Object3D, liftY: number, doors: number, yaw: number, mirror: number, seatBack: number, dist = 400): void {
  const cab = t.getObjectByName('cab');
  if (cab) {
    const H = roomFloor(), k = H > 0 ? liftY / H : 0;
    cab.position.y = cab.userData.ground + (cab.userData.top - cab.userData.ground) * k;
    for (const n of ['doorL', 'doorR']) { const d = cab.getObjectByName(n); if (d) d.position.x = (TOWER_LOCAL.shaft.x0 + TOWER_LOCAL.shaft.x1) / 2 + d.userData.sgn * d.userData.half * 0.95 * doors; }
  }
  const y = t.getObjectByName('launcherYaw');
  if (y) y.rotation.y = -yaw + (mirror < 0 ? -Math.PI : 0);
  const p = t.getObjectByName('launcherPitch');
  if (p) p.rotation.x = -launcherTilt(dist);   // (v0.3.94: tipped down at where it aims)
  const s = t.getObjectByName('seat');
  if (s) s.position.z = s.userData.z + seatBack;
}

/** the cab's floor height at the ground landing and at the room (over the HQ floor's art / the room floor, by ZF) */
export const cabGround = () => 5 + 0.3 + ZF.gap(ZF.PANEL);
export const cabTop = () => roomFloor() + ZF.gap(ZF.PANEL);

/**
 * v0.3.92 where a competitor's feet are in the tower (room units up): on the cab's floor inside the shaft, else the
 * room's floor up there, else the HQ's floor (stepping in / out at the bottom). Her feet follow the floor she is on.
 */
export function towerFeet(cm: Commander, T: Tower, x: number, y: number): number {
  const H = roomFloor(), f = T.frame, lx = (x - f.x) * f.m, lz = (y - f.y) * f.m, s = TOWER_LOCAL.shaft;
  if (lx > s.x0 && lx < s.x1 && lz > s.z0 && lz < s.z1) return cabGround() + (cabTop() - cabGround()) * (T.lift.y / H);
  return (cm.entity.z ?? 0) >= H - 0.01 ? H : 5;
}

/** v0.3.92 THE SEAT ADJUSTS to her: slid back (room units) as far as her belly reaches past a flat front (0.2 m) */
export function seatBackOf(look: { character: string; pregnant: boolean; belly: number }): number {
  if (look.character !== 'mary' || !look.pregnant) return 0;
  return Math.max(0, bellyFront(look.belly) - 0.2) * (62 / 1.7);
}
