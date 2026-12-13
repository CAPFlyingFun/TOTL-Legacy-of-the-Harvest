// ============================================================================
// homeProps.ts -- WHAT THEY HOLD AT HOME, MADE IN CODE (Joshua, 2026-11-26: "Let's prioritize making John and Mary feel
// alive"; "I want you to do the poses and animations as it's game specific"): a glass of water, a juice box with its
// straw, a glass of milk, a water bottle and a sports drink, a sandwich, an apple, a banana, a granola bar, a cookie, a
// cheese stick, a bag of trail mix, and the meals: a plate of pasta, a ready meal's tray, a bowl of salad, and a fork.
// Nothing is downloaded: each is a few plain shapes (a blockout, as the house is), sharing a handful of materials.
//
// EACH PROP'S OWN FRAME (so one rule brings any of them to her lips, homeLife.ts):
//   +Y  its top (a glass's rim, a bottle's neck, a sandwich's top corner);
//   -Z  the side that faces HER (the near rim of a glass: the one her lips meet), +Z away from her;
//   +X  her left, as she holds it in front of her.
// Its GRIP says where a hand holds it: a point on the line the hand closes round (`at`, along `axis`), how thick it is
// there (`radius`), and the shape her fingers close onto (heroine/fast/fingerTouch.ts: a cylinder, a sphere or a box).
// Its BITE is the point that goes to her lips: the near rim, the bottle's mouth, the straw's tip, the fork's tines, the
// sandwich's top corner. How it is taken (`use`): SIPPED (tipped toward her, more as it empties), through a STRAW
// (hardly tipped), BITTEN (held up to her mouth), or eaten with the FORK (a plate or bowl, the fork to her lips).
// `eaten(share)` shows how much is gone: a glass's or bottle's level falls, a bar or banana grows shorter from the top,
// an apple smaller, a plate's food lower.
// ============================================================================
import * as THREE from 'three';
import type { GripShape } from '@ccbs/actor/handGrip';

/** How an item is taken to her mouth (homeLife.ts runs each its own way). */
export type PropUse = 'sip' | 'straw' | 'bite' | 'fork';

/** A prop, made: its object, how it is held, where it meets her lips, and how much of it is gone. */
export interface Prop {
  readonly id: string;
  readonly object: THREE.Group;
  readonly use: PropUse;
  /** where a hand holds it, in its own frame (see the top of this file) */
  readonly grip: {
    readonly at: THREE.Vector3;
    readonly axis: THREE.Vector3;
    readonly radius: number;
    /** what her fingers close onto, in its own frame (null: an open hand under it, as under a plate) */
    readonly shape: GripShape | null;
  };
  /** the point that goes to her lips, in its own frame */
  readonly bite: THREE.Vector3;
  /** how far it is tipped back toward her at her lips, degrees: as it is started, and once it is nearly gone */
  readonly tilt: readonly [number, number];
  /** how far it reaches out from its middle, metres (a plate's rim: where it is laid on the table) */
  readonly wide: number;
  /** 0 whole .. 1 all gone (a glass's level, a bar's length) */
  eaten(share: number): void;
  dispose(): void;
}

// ---- THE MATERIALS (made once, shared by every prop) ---------------------------------------------------------------

const M = {
  glass: new THREE.MeshStandardMaterial({ color: 0xdcecf4, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false }),
  water: new THREE.MeshStandardMaterial({ color: 0x9cd3f0, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false }),
  milk: new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.35 }),
  juiceBox: new THREE.MeshStandardMaterial({ color: 0xf29a2e, roughness: 0.55 }),
  juiceTop: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  straw: new THREE.MeshStandardMaterial({ color: 0xe8455a, roughness: 0.4 }),
  bottle: new THREE.MeshStandardMaterial({ color: 0xbfe3f5, roughness: 0.1, transparent: true, opacity: 0.45, depthWrite: false }),
  cap: new THREE.MeshStandardMaterial({ color: 0x2f7fd8, roughness: 0.4 }),
  sport: new THREE.MeshStandardMaterial({ color: 0x35c6e0, roughness: 0.15, transparent: true, opacity: 0.7, depthWrite: false }),
  label: new THREE.MeshStandardMaterial({ color: 0x1d2433, roughness: 0.5 }),
  bread: new THREE.MeshStandardMaterial({ color: 0xe2b77a, roughness: 0.85 }),
  crust: new THREE.MeshStandardMaterial({ color: 0xa8682f, roughness: 0.8 }),
  filling: new THREE.MeshStandardMaterial({ color: 0x7cb342, roughness: 0.7 }),
  ham: new THREE.MeshStandardMaterial({ color: 0xe48b8b, roughness: 0.6 }),
  apple: new THREE.MeshStandardMaterial({ color: 0xc8262e, roughness: 0.35 }),
  stem: new THREE.MeshStandardMaterial({ color: 0x5b3a1e, roughness: 0.8 }),
  banana: new THREE.MeshStandardMaterial({ color: 0xf2d33b, roughness: 0.55 }),
  bananaTip: new THREE.MeshStandardMaterial({ color: 0x4d3a1a, roughness: 0.7 }),
  wrapper: new THREE.MeshStandardMaterial({ color: 0x6a3fb5, roughness: 0.45 }),
  cookie: new THREE.MeshStandardMaterial({ color: 0xc8904a, roughness: 0.85 }),
  chip: new THREE.MeshStandardMaterial({ color: 0x3b2413, roughness: 0.8 }),
  cheese: new THREE.MeshStandardMaterial({ color: 0xf3d36b, roughness: 0.6 }),
  bag: new THREE.MeshStandardMaterial({ color: 0x3f9c5a, roughness: 0.5 }),
  plate: new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.3 }),
  tray: new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5 }),
  pasta: new THREE.MeshStandardMaterial({ color: 0xe9c46a, roughness: 0.7 }),
  sauce: new THREE.MeshStandardMaterial({ color: 0xb8321f, roughness: 0.6 }),
  rice: new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.8 }),
  greens: new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.75 }),
  tomato: new THREE.MeshStandardMaterial({ color: 0xd93a2b, roughness: 0.5 }),
  bowl: new THREE.MeshStandardMaterial({ color: 0x8ab6d6, roughness: 0.35 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.25, metalness: 0.85 }),
};

/** A mesh of one geometry and material, placed in its prop's frame, casting and taking shadows. */
function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A glass's outline as a lathe (its base and its wall, open at the top), radius `r`, height `h`. */
function glassShape(r: number, h: number): THREE.LatheGeometry {
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.86, 0), new THREE.Vector2(r * 0.9, 0.006), new THREE.Vector2(r, h), new THREE.Vector2(r - 0.002, h)];
  return new THREE.LatheGeometry(pts, 20);
}

/** The prop's parts' geometries let go (the materials are shared and kept). */
function disposeOf(group: THREE.Group): void {
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
}

/** A prop with its fields; `eaten` and the grip filled in by each maker. */
function prop(id: string, use: PropUse, object: THREE.Group, grip: Prop['grip'], bite: THREE.Vector3, tilt: readonly [number, number], eaten: (share: number) => void, wide = 0.05): Prop {
  object.name = `prop ${id}`;
  return { id, object, use, grip, bite, tilt, wide, eaten, dispose: () => disposeOf(object) };
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);

// ---- THE MAKERS --------------------------------------------------------------------------------------------------------

/** A GLASS of water or milk: 12 cm tall, 7 cm across; its level falls as it is drunk. */
function makeGlass(id: string, fill: THREE.Material): Prop {
  const r = 0.034, h = 0.12;
  const g = new THREE.Group();
  g.add(part(glassShape(r, h), M.glass));
  const liquid = part(new THREE.CylinderGeometry(r * 0.9, r * 0.84, 1, 18), fill, 0, 0, 0);
  g.add(liquid);
  const level = (share: number): void => {
    const top = 0.006 + (h - 0.025) * Math.max(0.04, 1 - share);
    liquid.scale.set(1, top - 0.006, 1);
    liquid.position.y = 0.006 + (top - 0.006) / 2;
  };
  level(0);
  return prop(id, 'sip', g, { at: v(0, 0.05, 0), axis: UP, radius: r, shape: { kind: 'cylinder', a: [0, 0, 0], b: [0, h, 0], radius: r } }, v(0, h, -r), [22, 58], level);
}

/** A JUICE BOX with its straw (sipped through the straw, hardly tipped). */
function makeJuiceBox(): Prop {
  const w = 0.055, h = 0.095, d = 0.038;
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(w, h, d), M.juiceBox, 0, h / 2, 0));
  g.add(part(new THREE.BoxGeometry(w * 0.9, 0.004, d * 0.9), M.juiceTop, 0, h + 0.002, 0));
  // (the straw out of its top, leaning toward her)
  const straw = part(new THREE.CylinderGeometry(0.003, 0.003, 0.07, 6), M.straw);
  straw.position.set(0.01, h + 0.03, -0.008);
  straw.rotation.x = -0.35;
  g.add(straw);
  const tip = v(0.01, h + 0.03 + 0.035 * Math.cos(0.35), -0.008 - 0.035 * Math.sin(0.35));
  return prop('juice', 'straw', g, { at: v(0, 0.045, 0), axis: UP, radius: d / 2, shape: { kind: 'box', centre: [0, h / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [w / 2, h / 2, d / 2] } }, tip, [4, 12], () => {});
}

/** A BOTTLE (water, or a sports drink): 21 cm tall; tipped well back to drink, more as it empties. */
function makeBottle(id: string, liquid: THREE.Material): Prop {
  const r = 0.033;
  const g = new THREE.Group();
  const outline = [v(0, 0, 0), v(r * 0.9, 0, 0), v(r, 0.01, 0), v(r, 0.15, 0), v(r * 0.55, 0.185, 0), v(0.014, 0.2, 0), v(0.014, 0.212, 0), v(0.012, 0.212, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  g.add(part(new THREE.LatheGeometry(outline, 18), M.bottle));
  const fillMesh = part(new THREE.CylinderGeometry(r * 0.92, r * 0.88, 1, 16), liquid);
  g.add(fillMesh);
  g.add(part(new THREE.CylinderGeometry(r * 1.01, r * 1.01, 0.05, 18, 1, true), M.label, 0, 0.08, 0));
  const level = (share: number): void => {
    const top = 0.01 + 0.135 * Math.max(0.05, 1 - share);
    fillMesh.scale.set(1, top - 0.008, 1);
    fillMesh.position.y = 0.008 + (top - 0.008) / 2;
  };
  level(0);
  return prop(id, 'sip', g, { at: v(0, 0.075, 0), axis: UP, radius: r, shape: { kind: 'cylinder', a: [0, 0, 0], b: [0, 0.15, 0], radius: r } }, v(0, 0.212, -0.012), [48, 80], level);
}

/** HALF A SANDWICH held upright, its bread facing her sides: 10 cm square, 3.5 cm thick; shorter as it is eaten. */
function makeSandwich(): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const s = 0.1, t = 0.035;
  for (const x of [-t / 2 + 0.006, t / 2 - 0.006]) body.add(part(new THREE.BoxGeometry(0.012, s, s), M.bread, x, s / 2, 0));
  body.add(part(new THREE.BoxGeometry(0.008, s * 0.96, s * 0.98), M.filling, -0.003, s / 2, 0));
  body.add(part(new THREE.BoxGeometry(0.006, s * 0.94, s * 0.96), M.ham, 0.004, s / 2, 0));
  body.add(part(new THREE.BoxGeometry(t * 0.96, 0.008, s), M.crust, 0, 0.004, 0));
  g.add(body);
  return prop('sandwich', 'bite', g, { at: v(0, 0.035, 0), axis: UP, radius: t / 2, shape: { kind: 'box', centre: [0, s / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [t / 2, s / 2, s / 2] } }, v(0, s, -s / 2), [8, 20],
    (share) => { body.scale.y = 1 - 0.75 * share; });
}

/** AN APPLE in her palm: 8 cm across, smaller as it is eaten. */
function makeApple(): Prop {
  const g = new THREE.Group();
  const fruit = part(new THREE.SphereGeometry(0.04, 16, 12), M.apple, 0, 0.04, 0);
  fruit.scale.set(1, 0.92, 1);
  g.add(fruit);
  const stem = part(new THREE.CylinderGeometry(0.002, 0.002, 0.018, 5), M.stem, 0, 0.083, 0);
  g.add(stem);
  return prop('apple', 'bite', g, { at: v(0, 0.04, 0), axis: UP, radius: 0.04, shape: { kind: 'sphere', centre: [0, 0.04, 0], radius: 0.04 } }, v(0, 0.05, -0.039), [0, 10],
    (share) => { const k = 1 - 0.45 * share; fruit.scale.set(k, 0.92 * k, k); fruit.position.y = 0.04 * k; stem.position.y = 0.083 * k; });
}

/** A BANANA, peeled at its top: a curved tube 17 cm long; shorter as it is eaten. */
function makeBanana(): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const curve = new THREE.QuadraticBezierCurve3(v(0, 0, 0), v(0, 0.09, 0.035), v(0, 0.17, 0));
  body.add(part(new THREE.TubeGeometry(curve, 12, 0.016, 8, false), M.banana));
  body.add(part(new THREE.SphereGeometry(0.016, 8, 6), M.pasta, 0, 0.17, 0));
  body.add(part(new THREE.CylinderGeometry(0.005, 0.008, 0.02, 6), M.bananaTip, 0, -0.008, 0));
  g.add(body);
  return prop('banana', 'bite', g, { at: v(0, 0.04, 0.008), axis: UP, radius: 0.017, shape: { kind: 'cylinder', a: [0, 0, 0.002], b: [0, 0.085, 0.017], radius: 0.017 } }, v(0, 0.17, -0.012), [10, 22],
    (share) => { body.scale.y = 1 - 0.7 * share; });
}

/** A BAR in its wrapper (granola) or a CHEESE STICK: held upright, bitten from the top; shorter as it is eaten. */
function makeBar(id: 'granola' | 'cheese'): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const cheese = id === 'cheese';
  const h = 0.11;
  if (cheese) body.add(part(new THREE.CylinderGeometry(0.011, 0.011, h, 10), M.cheese, 0, h / 2, 0));
  else body.add(part(new THREE.BoxGeometry(0.035, h, 0.013), M.wrapper, 0, h / 2, 0));
  g.add(body);
  const r = cheese ? 0.011 : 0.0065;
  return prop(id, 'bite', g, { at: v(0, 0.03, 0), axis: UP, radius: cheese ? 0.011 : 0.0065, shape: cheese ? { kind: 'cylinder', a: [0, 0, 0], b: [0, h, 0], radius: 0.011 } : { kind: 'box', centre: [0, h / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.0175, h / 2, 0.0065] } }, v(0, h, -r), [6, 18],
    (share) => { body.scale.y = 1 - 0.7 * share; });
}

/** A COOKIE on its edge, held at its bottom: 7 cm across. */
function makeCookie(): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const disc = part(new THREE.CylinderGeometry(0.035, 0.035, 0.011, 16), M.cookie, 0, 0.035, 0);
  disc.rotation.z = Math.PI / 2;   // (its flat faces to her sides)
  body.add(disc);
  for (const [y, z] of [[0.05, 0.01], [0.03, -0.012], [0.02, 0.014], [0.046, -0.02]] as const) body.add(part(new THREE.SphereGeometry(0.004, 5, 4), M.chip, 0.006, y, z));
  g.add(body);
  return prop('cookies', 'bite', g, { at: v(0, 0.02, 0), axis: UP, radius: 0.0055, shape: { kind: 'box', centre: [0, 0.035, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.0055, 0.035, 0.035] } }, v(0, 0.058, -0.022), [6, 16],
    (share) => { body.scale.set(1, 1 - 0.6 * share, 1 - 0.3 * share); });
}

/** A BAG OF TRAIL MIX, open at its top: tipped toward her mouth as she eats from it. */
function makeTrailMix(): Prop {
  const g = new THREE.Group();
  g.add(part(new THREE.BoxGeometry(0.075, 0.11, 0.03), M.bag, 0, 0.055, 0));
  g.add(part(new THREE.BoxGeometry(0.06, 0.004, 0.02), M.chip, 0, 0.11, 0));
  return prop('trailMix', 'sip', g, { at: v(0, 0.035, 0), axis: UP, radius: 0.0375, shape: { kind: 'box', centre: [0, 0.055, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.0375, 0.055, 0.015] } }, v(0, 0.11, -0.014), [35, 60], () => {});
}

/**
 * A FORK: its tines' tips at its origin pointing toward her (-Z), its handle running away (+Z) to 19 cm; held by its
 * handle (her fist round it, as a child holds one: a blockout's grip).
 */
function makeFork(): Prop {
  const g = new THREE.Group();
  const handle = part(new THREE.BoxGeometry(0.009, 0.004, 0.13), M.steel, 0, 0, 0.12);
  g.add(handle);
  g.add(part(new THREE.BoxGeometry(0.022, 0.003, 0.02), M.steel, 0, 0, 0.045));
  for (const x of [-0.0075, -0.0025, 0.0025, 0.0075]) g.add(part(new THREE.BoxGeometry(0.0022, 0.0022, 0.035), M.steel, x, 0, 0.0175));
  // (a bite on it, while there is food to eat: shown and hidden by homeLife.ts)
  const bite = part(new THREE.SphereGeometry(0.011, 8, 6), M.pasta, 0, 0.005, 0.012);
  bite.name = 'bite';
  bite.scale.set(1.1, 0.7, 1.2);
  g.add(bite);
  return prop('fork', 'fork', g, { at: v(0, 0, 0.15), axis: v(0, 0, 1), radius: 0.008, shape: { kind: 'cylinder', a: [0, 0, 0.09], b: [0, 0, 0.19], radius: 0.007 } }, v(0, 0.002, 0), [-30, -30], () => {});
}

/** A MEAL in front of her: a plate of pasta, a ready meal's tray, or a bowl of salad; its food lower as it is eaten. */
function makeMeal(id: 'pasta' | 'readyMeal' | 'salad'): Prop {
  const g = new THREE.Group(), food = new THREE.Group();
  let radius = 0.12, rimTop = 0.02;
  if (id === 'pasta') {
    g.add(part(new THREE.CylinderGeometry(0.13, 0.09, 0.018, 24), M.plate, 0, 0.009, 0));
    const mound = part(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.pasta, 0, 0.016, 0);
    mound.scale.set(1, 0.45, 1);
    food.add(mound);
    const sauce = part(new THREE.SphereGeometry(0.045, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.sauce, 0, 0.032, 0);
    sauce.scale.set(1, 0.35, 1);
    food.add(sauce);
    radius = 0.13; rimTop = 0.018;
  } else if (id === 'readyMeal') {
    g.add(part(new THREE.BoxGeometry(0.22, 0.03, 0.16), M.tray, 0, 0.015, 0));
    food.add(part(new THREE.BoxGeometry(0.12, 0.02, 0.13), M.rice, -0.04, 0.03, 0));
    food.add(part(new THREE.BoxGeometry(0.07, 0.022, 0.13), M.sauce, 0.065, 0.031, 0));
    radius = 0.11; rimTop = 0.03;
  } else {
    g.add(part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.085, 0.05), new THREE.Vector2(0.088, 0.055), new THREE.Vector2(0.083, 0.055)], 20), M.bowl));
    const leaves = part(new THREE.SphereGeometry(0.07, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.greens, 0, 0.03, 0);
    leaves.scale.set(1, 0.5, 1);
    food.add(leaves);
    for (const [x, z] of [[0.03, 0.01], [-0.025, 0.02], [0.005, -0.03]] as const) food.add(part(new THREE.SphereGeometry(0.012, 8, 6), M.tomato, x, 0.055, z));
    radius = 0.088; rimTop = 0.055;
  }
  g.add(food);
  // (held from underneath, flat on her palm, when carried: its grip is its underside)
  // (its shape a thin slab: her fingers lie straight along its underside, and her arm keeps hold of it rather than being
  //  moved off her belly with an empty hand: armClear.ts)
  const under = id === 'readyMeal' ? 0.03 : id === 'salad' ? 0.02 : 0.018;
  return prop(id, 'fork', g, { at: v(0, 0, 0), axis: v(1, 0, 0), radius: 0, shape: { kind: 'box', centre: [0, under / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [radius, under / 2, radius] } }, v(0, rimTop + 0.01, 0), [0, 0],
    (share) => { food.scale.set(1, Math.max(0.15, 1 - share), 1); food.visible = share < 0.97; }, radius);
}

/** THE PROP FOR AN ITEM of the fridge or pantry (mind/food.ts ids), or a glass of water at a sink (null). */
export function makeProp(itemId: string | null): Prop {
  switch (itemId) {
    case 'apple': return makeApple();
    case 'cheese': return makeBar('cheese');
    case 'granola': return makeBar('granola');
    case 'sandwich': return makeSandwich();
    case 'banana': return makeBanana();
    case 'cookies': return makeCookie();
    case 'trailMix': return makeTrailMix();
    case 'juice': return makeJuiceBox();
    case 'milk': return makeGlass('milk', M.milk);
    case 'water': return makeBottle('water', M.water);
    case 'sportsDrink': return makeBottle('sportsDrink', M.sport);
    case 'pasta': return makeMeal('pasta');
    case 'readyMeal': return makeMeal('readyMeal');
    case 'salad': return makeMeal('salad');
    default: return makeGlass('glass', M.water);
  }
}

/** The fork for a meal. */
export function makeForkProp(): Prop { return makeFork(); }

/** A meal eaten from a plate, tray or bowl with a fork (the rest are held and taken to her mouth themselves). */
export function isMeal(itemId: string | null): boolean { return itemId === 'pasta' || itemId === 'readyMeal' || itemId === 'salad'; }

/** The water running from a tap into a glass: a thin column, shown while she fills it (homeLife.ts). */
export function makeTapStream(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 6, 1, true), M.water);
  m.name = 'tap stream';
  return m;
}
