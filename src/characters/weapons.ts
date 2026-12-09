/* =====================================================================
   Handheld weapons for the human characters — models and how they are held.
   ---------------------------------------------------------------------
   Each weapon is its OWN model, separate from the character (the loadout
   picks the weapon; the character only holds it). Built in code from a few
   simple shapes, merged into one mesh (its parts coloured on its points),
   so a weapon is 2 draw calls (the magazine apart, for the reload).

   A weapon's frame (metres):  +Z  along the barrel (forward)
                               +Y  up
                               +X  the weapon's LEFT side
   (the same as a three.js model facing +Z), and these named points:

     grip      where the right (trigger) hand's palm closes round it
     support   where the left hand's palm holds it (foregrip, handguard, carry handle)
     muzzle    where the shots leave
     mag       where the magazine goes in (the reload's support-hand stop)
     anchor    the point placed on the body by the HOLD:
                 shoulder      the stock's butt in the right shoulder pocket
                 hip           the rear grip at the right hip (Mini Gun)
                 overShoulder  the tube resting on top of the right shoulder

   Each hand's palm direction (`n`, where the palm faces) and finger
   direction (`d`, straight fingers, before they curl) are given in the same
   frame; humanCharacter.ts turns the hand so they match, then curls the
   fingers by the angles in `curl`.

   Stats (damage, magazine, reload time…) stay in sim/config.ts: nothing
   here changes how a weapon plays.
   ===================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type HoldStyle = 'shoulder' | 'hip' | 'overShoulder';
type V3 = readonly [number, number, number];

/** How a hand holds: palm facing `n`, straight fingers along `d` (weapon frame), and each finger's curl (degrees per joint). */
export interface HandHold {
  readonly n: V3;
  readonly d: V3;
  /** degrees for joints 1, 2, 3 of the index finger, the other three fingers, and the thumb */
  readonly curl: { readonly index: V3; readonly fingers: V3; readonly thumb: V3 };
}

export interface WeaponDef {
  readonly id: string;
  readonly name: string;
  readonly hold: HoldStyle;
  readonly points: { readonly grip: V3; readonly support: V3; readonly muzzle: V3; readonly mag: V3; readonly anchor: V3 };
  readonly right: HandHold;
  readonly left: HandHold;
  /** how far the weapon kicks back per shot (metres) */
  readonly kick: number;
  /** build its model (metres, the frame above); `accent` is the team's palette colour */
  build(materials: WeaponMaterials): THREE.Group;
}

/** The weapon's material (colours on its points) and each part's colour (linear), and a plain dark one for the magazine. */
export interface WeaponMaterials {
  readonly painted: THREE.Material;
  readonly body: THREE.Material;
  readonly colours: { readonly body: THREE.Color; readonly metal: THREE.Color; readonly accent: THREE.Color };
}

const deg = Math.PI / 180;
/** grip rake: a pistol grip leans back 15 degrees at its foot */
const RAKE = 15 * deg;

// ---- the ways a hand can hold (shared by the weapons) ----
/** the right hand round a pistol grip: palm toward the weapon's left side, fingers forward round the front, index on the trigger */
const PISTOL_GRIP: HandHold = {
  n: [1, 0, 0], d: [0, -Math.sin(RAKE), Math.cos(RAKE)],
  curl: { index: [28, 42, 22], fingers: [72, 88, 55], thumb: [18, 35, 25] },
};
/** the left hand on a vertical foregrip: palm toward the weapon's right, fingers forward round its front */
const VERTICAL_GRIP: HandHold = {
  n: [-1, 0, 0], d: [0, -0.1, 0.995],
  curl: { index: [62, 78, 50], fingers: [68, 84, 52], thumb: [15, 30, 22] },
};
/** the left hand under a handguard or pump: palm up and in, fingers across under it, curling up its far side */
const HANDGUARD: HandHold = {
  n: [-0.35, 0.94, 0], d: [-0.94, -0.35, 0],
  curl: { index: [50, 62, 40], fingers: [55, 68, 45], thumb: [10, 22, 18] },
};
/** the left hand over a carry handle: palm down, fingers across it, curling round under */
const TOP_HANDLE: HandHold = {
  n: [0, -1, 0], d: [-1, 0, 0],
  curl: { index: [66, 80, 50], fingers: [70, 84, 52], thumb: [20, 35, 25] },
};

// ---- shape helpers (each returns a geometry placed in the weapon frame) ----
function box(w: number, h: number, l: number, x: number, y: number, z: number, rx = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, l);
  if (rx) g.rotateX(rx);
  return g.translate(x, y, z);
}
/** a cylinder along +Z from z0 to z1 */
function tube(r: number, z0: number, z1: number, x = 0, y = 0, sides = 10): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, z1 - z0, sides).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2);
}
/** a pistol grip: a box hanging from (y, z) down `h`, raked back */
function grip(y: number, z: number, h: number, w = 0.032, l = 0.042): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, l).translate(0, -h / 2, 0).rotateX(-RAKE).translate(0, y, z);
}
/**
 * Merge every piece into ONE mesh, its parts told apart by colour painted on its points (dark body, grey metal, the
 * team's accent): one draw call a weapon, and one more for the magazine, apart so the reload can carry it.
 */
function assemble(parts: Record<'body' | 'metal' | 'accent', THREE.BufferGeometry[]>, m: WeaponMaterials, mag: THREE.BufferGeometry | null): THREE.Group {
  const g = new THREE.Group();
  const painted: THREE.BufferGeometry[] = [];
  for (const key of ['body', 'metal', 'accent'] as const) {
    const colour = m.colours[key];
    for (const piece of parts[key]) {
      const flat = piece.toNonIndexed();
      piece.dispose();
      flat.deleteAttribute('uv');
      const n = flat.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.set([colour.r, colour.g, colour.b], i * 3);
      flat.setAttribute('color', new THREE.BufferAttribute(c, 3));
      painted.push(flat);
    }
  }
  const merged = mergeGeometries(painted, false);
  for (const x of painted) x.dispose();
  if (merged) { const mesh = new THREE.Mesh(merged, m.painted); mesh.name = 'weapon-body'; g.add(mesh); }
  if (mag) { const mm = new THREE.Mesh(mag, m.body); mm.name = 'magazine'; g.add(mm); }
  return g;
}

/** THE WEAPONS, by TOTL's ids (sim/config.ts WEAPONS). */
export const HUMAN_WEAPONS: Record<string, WeaponDef> = {
  // A compact SMG: short collapsed stock, vertical foregrip. Everyone starts with it.
  rapidGun: {
    id: 'rapidGun', name: 'Rapid Gun', hold: 'shoulder', kick: 0.012,
    points: { grip: [0, -0.055, -0.05], support: [0, -0.07, 0.1], muzzle: [0, 0.012, 0.4], mag: [0, -0.035, 0.03], anchor: [0, 0.0, -0.26] },
    right: PISTOL_GRIP, left: VERTICAL_GRIP,
    build(m) {
      return assemble({
        body: [box(0.05, 0.075, 0.38, 0, 0.0, 0.05), box(0.04, 0.045, 0.1, 0, -0.004, -0.19), box(0.044, 0.08, 0.025, 0, -0.01, -0.25), grip(-0.03, -0.045, 0.1), box(0.03, 0.085, 0.03, 0, -0.075, 0.1)],
        metal: [tube(0.011, 0.24, 0.4, 0, 0.012), box(0.012, 0.02, 0.12, 0, 0.048, 0.02), box(0.02, 0.012, 0.04, 0, -0.035, -0.005)],
        accent: [box(0.052, 0.012, 0.3, 0, 0.022, 0.07), box(0.046, 0.01, 0.08, 0, -0.008, -0.19)],
      }, m, box(0.028, 0.13, 0.034, 0, -0.095, 0.03, -0.12));
    },
  },
  // A long rifle: full stock, handguard support.
  rifle: {
    id: 'rifle', name: 'Rifle', hold: 'shoulder', kick: 0.02,
    points: { grip: [0, -0.06, -0.02], support: [0, -0.045, 0.26], muzzle: [0, 0.012, 0.86], mag: [0, -0.04, 0.12], anchor: [0, -0.01, -0.36] },
    right: PISTOL_GRIP, left: HANDGUARD,
    build(m) {
      return assemble({
        body: [box(0.05, 0.08, 0.36, 0, 0.0, 0.11), box(0.04, 0.09, 0.24, 0, -0.02, -0.23), grip(-0.035, -0.02, 0.1), tube(0.026, 0.2, 0.6, 0, 0.0, 12)],
        metal: [tube(0.01, 0.6, 0.86, 0, 0.012), box(0.014, 0.035, 0.2, 0, 0.06, 0.12)],
        accent: [box(0.052, 0.012, 0.3, 0, 0.026, 0.12), box(0.042, 0.012, 0.16, 0, 0.022, -0.23), tube(0.028, 0.56, 0.6, 0, 0, 12)],
      }, m, box(0.03, 0.14, 0.05, 0, -0.1, 0.12, -0.2));
    },
  },
  // A pump scatter gun: thick barrel, pump under it.
  scatterGun: {
    id: 'scatterGun', name: 'Scatter Gun', hold: 'shoulder', kick: 0.035,
    points: { grip: [0, -0.06, -0.03], support: [0, -0.06, 0.3], muzzle: [0, 0.01, 0.78], mag: [0, -0.05, 0.12], anchor: [0, -0.01, -0.35] },
    right: PISTOL_GRIP, left: HANDGUARD,
    build(m) {
      return assemble({
        body: [box(0.056, 0.085, 0.3, 0, 0.0, 0.08), box(0.045, 0.095, 0.22, 0, -0.02, -0.23), grip(-0.035, -0.03, 0.1), tube(0.03, 0.22, 0.4, 0, -0.045, 12)],
        metal: [tube(0.019, 0.22, 0.78, 0, 0.012, 12), tube(0.012, 0.22, 0.7, 0, -0.035, 8)],
        accent: [box(0.058, 0.014, 0.24, 0, 0.028, 0.08), tube(0.032, 0.25, 0.28, 0, -0.045, 12), tube(0.032, 0.34, 0.37, 0, -0.045, 12)],
      }, m, box(0.04, 0.05, 0.08, 0, -0.06, 0.12));
    },
  },
  // A rotary Mini Gun held at the hip: rear grip and a top carry handle, ammo box on its left.
  miniGun: {
    id: 'miniGun', name: 'Mini Gun', hold: 'hip', kick: 0.006,
    points: { grip: [0, -0.07, -0.26], support: [0, 0.12, 0.02], muzzle: [0, 0.0, 0.62], mag: [0.09, -0.02, -0.05], anchor: [0, -0.07, -0.26] },
    right: PISTOL_GRIP, left: TOP_HANDLE,
    build(m) {
      const barrels: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; barrels.push(tube(0.009, 0.1, 0.62, Math.cos(a) * 0.03, Math.sin(a) * 0.03, 6)); }
      return assemble({
        body: [box(0.11, 0.12, 0.3, 0, 0.0, -0.08), grip(-0.05, -0.26, 0.1, 0.034, 0.045), box(0.02, 0.06, 0.02, 0, 0.09, -0.05), box(0.02, 0.06, 0.02, 0, 0.09, 0.09)],
        metal: [...barrels, tube(0.045, 0.06, 0.12, 0, 0, 12), tube(0.04, 0.5, 0.54, 0, 0, 12), tube(0.012, -0.05, 0.13, 0, 0.12, 8)],
        accent: [box(0.112, 0.02, 0.2, 0, 0.045, -0.08), box(0.114, 0.02, 0.04, 0, -0.03, 0.04)],
      }, m, box(0.07, 0.13, 0.16, 0.095, -0.03, -0.06));
    },
  },
  // A shoulder-fired Paint Launcher: a wide tube on the right shoulder, two grips under it.
  paintLauncher: {
    id: 'paintLauncher', name: 'Paint Launcher', hold: 'overShoulder', kick: 0.03,
    points: { grip: [0, -0.15, 0.06], support: [0, -0.14, 0.34], muzzle: [0, 0.0, 0.66], mag: [0, 0.02, -0.36], anchor: [0, -0.075, -0.06] },
    right: PISTOL_GRIP, left: VERTICAL_GRIP,
    build(m) {
      return assemble({
        body: [tube(0.072, -0.36, 0.62, 0, 0, 14), grip(-0.07, 0.07, 0.1), box(0.03, 0.09, 0.03, 0, -0.115, 0.34), box(0.03, 0.06, 0.08, 0, 0.09, 0.05)],
        metal: [tube(0.078, 0.58, 0.66, 0, 0, 14), tube(0.078, -0.4, -0.34, 0, 0, 14), box(0.02, 0.03, 0.06, 0.07, 0.04, 0.05)],
        accent: [tube(0.074, 0.1, 0.2, 0, 0, 14), tube(0.074, 0.4, 0.46, 0, 0, 14)],
      }, m, tube(0.05, -0.5, -0.36, 0, 0, 10));
    },
  },
};

/** The weapon for a TOTL weapon id (an unknown id: the Rapid Gun). */
export function weaponDef(id: string): WeaponDef {
  return HUMAN_WEAPONS[id] ?? HUMAN_WEAPONS.rapidGun;
}

/** The ids, in TOTL's order. */
export const HUMAN_WEAPON_IDS = Object.keys(HUMAN_WEAPONS);
