// ============================================================================
// homeProps.ts -- WHAT THEY HOLD AT HOME, MADE IN CODE (Joshua, 2026-11-26: "Let's prioritize making John and Mary feel
// alive"; "I want you to do the poses and animations as it's game specific"): a glass of water, a juice box with its
// straw, a glass of milk, a water bottle and a sports drink, a sandwich, an apple, a banana, a granola bar, a cookie, a
// cheese stick, a bag of trail mix, and the meals: a plate of pasta, a ready meal's tray, a bowl of salad, and a fork.
// Nothing is downloaded. v0.3.115 REAL PROCEDURAL FOOD (Joshua, 2026-12-14: "let's add real procedural food for now"):
// each made in code as the real thing is shaped -- an apple turned on a lathe with its dimples, streaks and stem, a
// ridged banana peeled back, a sandwich of crusted bread, lettuce, tomato, ham and cheese, a cookie with its chips, a
// nest of spaghetti in sauce with meatballs, a ready meal's rice, curry and broccoli, a tossed salad -- its colour in its
// own points (a few shared materials, each prop one or two meshes). Every prop keeps the size, grip and bite point the
// blockout had, so her hands and lips meet it as before.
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
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
// (v0.3.115 food is coloured in its points: one matte and one glossy food material carry every colour)

const M = {
  food: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 }),
  glossy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xdcecf4, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.3, depthWrite: false }),
  water: new THREE.MeshStandardMaterial({ color: 0x9cd3f0, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false }),
  milk: new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.3 }),
  bottle: new THREE.MeshStandardMaterial({ color: 0xc8e8f8, roughness: 0.08, transparent: true, opacity: 0.4, depthWrite: false }),
  sport: new THREE.MeshStandardMaterial({ color: 0x35c6e0, roughness: 0.15, transparent: true, opacity: 0.72, depthWrite: false }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd2d6dc, roughness: 0.3, metalness: 0.6 }),
};

/** A mesh of one geometry and material, placed in its prop's frame, casting and taking shadows. */
function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** The prop's parts' geometries let go (the materials are shared and kept; a label's picture is its own). */
function disposeOf(group: THREE.Group): void {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat.userData?.own) { mat.map?.dispose(); mat.dispose(); }
  });
}

/** A prop with its fields; `eaten` and the grip filled in by each maker. */
function prop(id: string, use: PropUse, object: THREE.Group, grip: Prop['grip'], bite: THREE.Vector3, tilt: readonly [number, number], eaten: (share: number) => void, wide = 0.05): Prop {
  object.name = `prop ${id}`;
  return { id, object, use, grip, bite, tilt, wide, eaten, dispose: () => disposeOf(object) };
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);

// ---- THE TOOLS: seeded chance, a little noise, colour in the points, pieces merged ---------------------------------

/** A seeded random number 0..1 (mulberry32): the same prop looks the same every time. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth value noise in 3D, about -1..1 (a hashed lattice, eased between). */
function noise(x: number, y: number, z: number): number {
  const h = (i: number, j: number, k: number): number => {
    let n = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) & 0xffff) / 0x7fff - 1;
  };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(xf), w = s(yf), q = s(zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), w),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), w), q);
}

type Paint = THREE.ColorRepresentation | ((p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void);
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();

/**
 * A FOOD PIECE: the geometry unindexed, its points moved (`shape`, optional, then the normals worked out again), and
 * coloured (`paint`: one colour, or a colour for each point from where it is and which way it faces). Ready to merge.
 */
function piece(g: THREE.BufferGeometry, paint: Paint, shape?: (p: THREE.Vector3, n: THREE.Vector3) => void): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  if (geo !== g) g.dispose();
  geo.deleteAttribute('uv');
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  if (shape) {
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      _p.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i);
      shape(_p, _n);
      pos.setXYZ(i, _p.x, _p.y, _p.z);
    }
    // (normals again, smooth across shared points: merged by place, worked out, then laid back)
    geo = smoothNormals(geo);
  } else if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const one = typeof paint === 'function' ? null : new THREE.Color(paint);
  for (let i = 0; i < pos.count; i++) {
    if (one) _c.copy(one);
    else { _p.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i); (paint as (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void)(_p, _n, _c); }
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Smooth normals on an unindexed geometry: each corner the average of every face meeting at its place. */
function smoothNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const sum = new Map<string, THREE.Vector3>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    fn.subVectors(c, b).cross(a.clone().sub(b));
    for (let k = 0; k < 3; k++) { const id = key(i + k); const s = sum.get(id); if (s) s.add(fn); else sum.set(id, fn.clone()); }
  }
  const nor = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const n = sum.get(key(i))!.clone().normalize();
    nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return geo;
}

/** A piece moved, turned and sized in its prop's frame (before merging). */
function placed(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.BufferGeometry {
  g.applyMatrix4(new THREE.Matrix4().compose(v(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v(sx, sy, sz)));
  return g;
}

/** Pieces merged into one mesh of one material (one draw). */
function merged(pieces: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const geo = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  return part(geo, material);
}

/** A colour mixed: `a` toward `b` by `t`, into `out`. */
const mix = (out: THREE.Color, a: number, b: number, t: number): THREE.Color => out.setHex(a).lerp(_c2.setHex(b), Math.min(1, Math.max(0, t)));
const _c2 = new THREE.Color();

/** A label's picture, drawn once on a canvas (a juice box's, a bottle's): its own material, let go with the prop. */
function labelMaterial(draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 128, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  draw(c, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.45, ...opts });
  m.userData.own = true;
  return m;
}

/** A tube along `curve` whose radius may change along it and round it (`radius(s, angle)`), each point coloured. */
function sweep(curve: THREE.Curve<THREE.Vector3>, along: number, round: number, radius: (s: number, a: number) => number, paint: Paint, capEnds = true): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(along, false);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    const s = i / along, c = curve.getPointAt(s), N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= round; j++) {
      const a = (j / round) * Math.PI * 2, r = radius(s, a);
      pos.push(c.x + r * (Math.cos(a) * N.x + Math.sin(a) * B.x), c.y + r * (Math.cos(a) * N.y + Math.sin(a) * B.y), c.z + r * (Math.cos(a) * N.z + Math.sin(a) * B.z));
    }
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < round; j++) {
    const a = i * (round + 1) + j, b = a + round + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (capEnds) for (const [i, flip] of [[0, true], [along, false]] as const) {
    const c = curve.getPointAt(i / along), centre = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    for (let j = 0; j < round; j++) { const a = i * (round + 1) + j; if (flip) idx.push(centre, a + 1, a); else idx.push(centre, a, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  g.dispose();
  out.computeVertexNormals();
  return piece(smoothNormals(out), paint);
}

// ---- THE MAKERS --------------------------------------------------------------------------------------------------------

/** A glass's outline as a lathe: a thick base, a wall flaring a little to its rim, open at the top. */
function glassShape(r: number, h: number): THREE.LatheGeometry {
  const pts = [v(0, 0, 0), v(r * 0.84, 0, 0), v(r * 0.88, 0.004, 0), v(r * 0.9, 0.012, 0), v(r * 0.93, 0.03, 0), v(r, h, 0), v(r - 0.0022, h, 0), v(r * 0.9 - 0.002, 0.03, 0), v(r * 0.84 - 0.002, 0.014, 0), v(0, 0.014, 0)]
    .map((p) => new THREE.Vector2(p.x, p.y));
  return new THREE.LatheGeometry(pts, 32);
}

/** A GLASS of water or milk: 12 cm tall, 7 cm across; its level falls as it is drunk (milk leaves a film). */
function makeGlass(id: string, fill: THREE.Material): Prop {
  const r = 0.034, h = 0.12;
  const g = new THREE.Group();
  g.add(part(glassShape(r, h), M.glass));
  const liquid = part(new THREE.CylinderGeometry(r * 0.9, r * 0.86, 1, 28), fill, 0, 0, 0);
  g.add(liquid);
  const level = (share: number): void => {
    const top = 0.014 + (h - 0.028) * Math.max(0.04, 1 - share);
    liquid.scale.set(1 + 0.08 * (top / h), top - 0.014, 1 + 0.08 * (top / h));
    liquid.position.y = 0.014 + (top - 0.014) / 2;
  };
  level(0);
  return prop(id, 'sip', g, { at: v(0, 0.05, 0), axis: UP, radius: r, shape: { kind: 'cylinder', a: [0, 0, 0], b: [0, h, 0], radius: r } }, v(0, h, -r), [22, 58], level);
}

/** A JUICE BOX with its bendy straw (sipped through the straw, hardly tipped): its carton printed with an orange. */
function makeJuiceBox(): Prop {
  const w = 0.055, h = 0.095, d = 0.038;
  const g = new THREE.Group();
  const carton = labelMaterial((c, W, H) => {
    const grad = c.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#ffb347'); grad.addColorStop(1, '#f07c12');
    c.fillStyle = grad; c.fillRect(0, 0, W, H);
    for (const x of [W * 0.5]) {   // (each face shows the whole picture)
      c.fillStyle = '#ff8c1a'; c.beginPath(); c.arc(x, H * 0.56, H * 0.22, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffd08a'; c.beginPath(); c.arc(x - H * 0.06, H * 0.5, H * 0.06, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#3f9c3a'; c.beginPath(); c.ellipse(x + H * 0.08, H * 0.32, H * 0.1, H * 0.045, -0.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffffff'; c.font = `bold ${Math.round(H * 0.16)}px sans-serif`; c.textAlign = 'center'; c.fillText('ORANGE', x, H * 0.92);
    }
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(0, 0, W, H * 0.1);
  }, 128, 128, { roughness: 0.55 });
  const box = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  // (front and back show the printed fronts; the sides the gradient: the box's own picture coordinates, scaled over it)
  g.add(part(box, carton, 0, h / 2, 0));
  g.add(merged([
    piece(placed(new THREE.BoxGeometry(w * 0.98, 0.004, d * 0.98), 0, h + 0.002, 0), 0xf4f1ea),
    // (the folded flaps at its top corners)
    piece(placed(new THREE.BoxGeometry(0.004, 0.012, d * 0.9), -w / 2 - 0.001, h - 0.006, 0, 0, 0, 0.35), 0xf6a345),
    piece(placed(new THREE.BoxGeometry(0.004, 0.012, d * 0.9), w / 2 + 0.001, h - 0.006, 0, 0, 0, -0.35), 0xf6a345),
  ], M.food));
  // (the straw: out of its top, up, bent at its concertina, toward her; white with a red stripe)
  const s0 = v(0.01, h - 0.005, -0.002), s1 = v(0.01, h + 0.045, -0.002), s2 = v(0.01, h + 0.058, -0.015), s3 = v(0.01, h + 0.062, -0.031);
  const strawCurve = new THREE.CatmullRomCurve3([s0, s1, s2, s3], false, 'centripetal');
  g.add(part(sweep(strawCurve, 24, 8, (s) => 0.003 * (s > 0.62 && s < 0.82 ? 1 + 0.12 * Math.sin(s * 160) : 1),
    (p, _n, c) => { c.setHex(Math.sin((p.y + p.z) * 260) > 0.3 ? 0xe8455a : 0xfafafa); }, false), M.glossy));
  return prop('juice', 'straw', g, { at: v(0, 0.045, 0), axis: UP, radius: d / 2, shape: { kind: 'box', centre: [0, h / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [w / 2, h / 2, d / 2] } }, s3.clone(), [4, 12], () => {});
}

/** A BOTTLE (water, or a sports drink): 21 cm tall, ridged, a ribbed cap, a printed label; tipped back to drink. */
function makeBottle(id: string, liquid: THREE.Material): Prop {
  const r = 0.033, sport = id === 'sportsDrink';
  const g = new THREE.Group();
  const outline: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
  for (let i = 0; i <= 40; i++) {
    const y = 0.002 + (0.15 * i) / 40;
    // (its base's feet, then rings round it every 2 cm, a waist where the hand holds a sports drink)
    let x = r * (i < 2 ? 0.88 + 0.06 * i : 1);
    x -= 0.0012 * Math.max(0, Math.cos((y - 0.03) * 314));
    if (sport) x -= 0.004 * Math.exp(-(((y - 0.075) / 0.025) ** 2));
    outline.push(new THREE.Vector2(x, y));
  }
  for (const [x, y] of [[r * 0.9, 0.165], [r * 0.6, 0.183], [0.0145, 0.196], [0.0145, 0.212], [0.0125, 0.212]] as const) outline.push(new THREE.Vector2(x, y));
  g.add(part(new THREE.LatheGeometry(outline, 28), M.bottle));
  const fillMesh = part(new THREE.CylinderGeometry(r * 0.9, r * 0.86, 1, 22), liquid);
  g.add(fillMesh);
  // (the cap: ribbed round its side)
  g.add(merged([piece(new THREE.CylinderGeometry(0.0158, 0.0158, 0.016, 36, 1), sport ? 0xf26b1d : 0x2f7fd8, (p) => {
    const a = Math.atan2(p.z, p.x), rr = Math.hypot(p.x, p.z);
    if (rr > 0.01) { const k = 1 + 0.05 * Math.sign(Math.sin(a * 18)); p.x *= k; p.z *= k; }
    p.y += 0.212;
  })], M.glossy));
  const label = labelMaterial((c, W, H) => {
    c.fillStyle = sport ? '#1d2433' : '#e9f6fc'; c.fillRect(0, 0, W, H);
    c.fillStyle = sport ? '#f26b1d' : '#2f7fd8';
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, H * (0.55 + i * 0.1)); for (let x = 0; x <= W; x += 8) c.lineTo(x, H * (0.55 + i * 0.1) + Math.sin(x / 18 + i) * 5); c.lineTo(W, H); c.lineTo(0, H); c.fill(); c.globalAlpha = 0.6; }
    c.globalAlpha = 1;
    c.fillStyle = sport ? '#ffffff' : '#14548f'; c.font = `bold italic ${Math.round(H * 0.24)}px sans-serif`; c.textAlign = 'center';
    for (const x of [W * 0.25, W * 0.75]) c.fillText(sport ? 'VOLT' : 'SPRING', x, H * 0.42);
  }, 256, 96, { roughness: 0.35 });
  g.add(part(new THREE.CylinderGeometry(r * 1.012, r * 1.012, 0.05, 28, 1, true), label, 0, 0.08, 0));
  const level = (share: number): void => {
    const top = 0.01 + 0.135 * Math.max(0.05, 1 - share);
    fillMesh.scale.set(1, top - 0.008, 1);
    fillMesh.position.y = 0.008 + (top - 0.008) / 2;
  };
  level(0);
  return prop(id, 'sip', g, { at: v(0, 0.075, 0), axis: UP, radius: r, shape: { kind: 'cylinder', a: [0, 0, 0], b: [0, 0.15, 0], radius: r } }, v(0, 0.212, -0.012), [48, 80], level);
}

/**
 * HALF A SANDWICH held upright, its bread facing her sides: 10 cm square, 3.5 cm thick, its cut edge up -- two slices
 * of crusted bread with lettuce frilled out past them, tomato, ham and cheese between; shorter as it is eaten.
 */
function makeSandwich(): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const s = 0.1, t = 0.035, rnd = seeded(11);
  const pieces: THREE.BufferGeometry[] = [];
  // (a slice: a rounded square, its top domed, bevelled all round; crust brown where it faces round, crumb on its faces)
  const slice = (x: number): THREE.BufferGeometry => {
    const sh = new THREE.Shape(), q = s / 2, rr = 0.012;
    sh.moveTo(-q + rr, -q); sh.lineTo(q - rr, -q); sh.quadraticCurveTo(q, -q, q, -q + rr); sh.lineTo(q, q - rr * 2);
    sh.quadraticCurveTo(q, q + 0.006, q - rr * 2.5, q + 0.004); sh.lineTo(-q + rr * 2.5, q + 0.004); sh.quadraticCurveTo(-q, q + 0.006, -q, q - rr * 2);
    sh.lineTo(-q, -q + rr); sh.quadraticCurveTo(-q, -q, -q + rr, -q);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.009, bevelEnabled: true, bevelThickness: 0.0018, bevelSize: 0.0022, bevelSegments: 2, curveSegments: 6 });
    geo.translate(0, 0, -0.0045);
    geo.rotateY(Math.PI / 2);   // (its faces to her sides: X)
    return piece(placed(geo, x, s / 2, 0), (p, n, c) => {
      const side = Math.abs(n.x) < 0.75;
      const k = noise(p.y * 220, p.z * 220, x * 50);
      if (side) mix(c, 0xa86a2c, 0x7a4518, 0.5 + 0.5 * k);
      else mix(c, 0xf1d9a8, 0xe0bf86, 0.5 + 0.5 * noise(p.y * 400, p.z * 400, 3));
    });
  };
  pieces.push(slice(-t / 2 + 0.0055), slice(t / 2 - 0.0055));
  // (lettuce: a frilled sheet a little bigger than the bread, its edge waved)
  const leaf = new THREE.PlaneGeometry(s * 1.08, s * 1.04, 18, 18);
  leaf.rotateY(Math.PI / 2);
  pieces.push(piece(leaf, (p, _n, c) => mix(c, 0x9ccc4a, 0x5e9a2a, 0.5 + 0.5 * noise(p.y * 90, p.z * 90, 1)), (p) => {
    const edge = Math.max(Math.abs(p.y), Math.abs(p.z)) / (s / 2);
    p.x = -0.0045 + 0.0035 * Math.sin(p.y * 260 + p.z * 140) * Math.max(0, edge - 0.6) * 2.5;
    p.y += s / 2;
  }));
  // (tomato slices, ham, a slice of cheese with a corner out)
  for (const [y, z] of [[0.068, 0.022], [0.034, -0.02], [0.07, -0.028]] as const) {
    const tom = new THREE.CylinderGeometry(0.019, 0.019, 0.004, 18);
    tom.rotateZ(Math.PI / 2);
    pieces.push(piece(placed(tom, -0.0005, y, z), (p, _n, c) => {
      const rr = Math.hypot(p.y - y, p.z - z);
      if (rr < 0.006) c.setHex(0xf06a4a); else if (rr > 0.016) c.setHex(0xc8241a); else c.setHex(Math.sin(Math.atan2(p.y - y, p.z - z) * 3) > 0.6 ? 0xf3a07c : 0xdc3a26);
    }));
  }
  const ham = new THREE.BoxGeometry(0.003, s * 0.95, s * 0.96, 1, 10, 10);
  pieces.push(piece(ham, (p, _n, c) => mix(c, 0xeaa0a0, 0xd77f86, 0.5 + 0.5 * noise(p.y * 160, p.z * 160, 5)), (p) => { p.x += 0.0035 + 0.001 * Math.sin(p.z * 120); p.y += s / 2; p.z += 0.001 * Math.sin(p.y * 90); }));
  const cheese = new THREE.BoxGeometry(0.0022, s * 0.9, s * 0.9);
  pieces.push(piece(placed(cheese, 0.0068, s / 2 + 0.006, 0.004, 0.18), 0xf5c74a));
  for (let i = 0; i < 6; i++) pieces.push(piece(placed(new THREE.SphereGeometry(0.0016, 5, 4), -0.006 + rnd() * 0.004, 0.02 + rnd() * 0.07, -0.04 + rnd() * 0.08), 0x2f5a1c));   // (cracked pepper)
  body.add(merged(pieces, M.food));
  g.add(body);
  return prop('sandwich', 'bite', g, { at: v(0, 0.035, 0), axis: UP, radius: t / 2, shape: { kind: 'box', centre: [0, s / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [t / 2, s / 2, s / 2] } }, v(0, s, -s / 2), [8, 20],
    (share) => { body.scale.y = 1 - 0.75 * share; });
}

/** AN APPLE in her palm: 8 cm across, turned on a lathe with its dimples, red with yellow streaks, a stem and a leaf. */
function makeApple(): Prop {
  const g = new THREE.Group();
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI;
    let x = 0.041 * Math.sin(a) * (1 - 0.07 * Math.cos(a)), y = 0.037 * (1 - Math.cos(a));
    y += 0.009 * Math.exp(-((a / 0.42) ** 2)) - 0.011 * Math.exp(-(((Math.PI - a) / 0.42) ** 2));   // (its dimples)
    if (i === 0 || i === 28) x = 0;
    prof.push(new THREE.Vector2(x, y));
  }
  const apple = piece(new THREE.LatheGeometry(prof, 32), (p, n, c) => {
    const a = Math.atan2(p.z, p.x), streak = noise(Math.cos(a) * 9, Math.sin(a) * 9, p.y * 30);
    mix(c, 0xb3141f, 0xe33a2c, 0.5 + 0.5 * noise(p.x * 60, p.y * 60, p.z * 60));
    if (streak > 0.25) c.lerp(_c2.setHex(0xe8b43a), Math.min(0.6, (streak - 0.25) * 1.6));
    if (p.y > 0.06 && Math.hypot(p.x, p.z) < 0.012) c.lerp(_c2.setHex(0x9a8a2e), 0.6);   // (round its stem)
    void n;
  });
  const fruit = new THREE.Group();
  fruit.add(part(apple, M.glossy));
  g.add(fruit);
  const stemCurve = new THREE.QuadraticBezierCurve3(v(0, 0.06, 0), v(0.002, 0.075, 0), v(0.007, 0.088, 0.002));
  const leaf = new THREE.Shape();
  leaf.moveTo(0, 0); leaf.quadraticCurveTo(0.009, 0.006, 0.022, 0); leaf.quadraticCurveTo(0.009, -0.006, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leaf, 6);
  const top = new THREE.Group();
  top.add(merged([
    sweep(stemCurve, 6, 5, (s) => 0.0021 * (1 - 0.3 * s), 0x5b3a1e),
    piece(placed(leafGeo, 0.004, 0.08, 0.001, -1.2, 0.4, 0.3), (p, _n, c) => mix(c, 0x3f8f2f, 0x6dbb3f, p.x / 0.022)),
  ], M.food));
  g.add(top);
  return prop('apple', 'bite', g, { at: v(0, 0.04, 0), axis: UP, radius: 0.04, shape: { kind: 'sphere', centre: [0, 0.04, 0], radius: 0.04 } }, v(0, 0.05, -0.039), [0, 10],
    (share) => { const k = 1 - 0.45 * share; fruit.scale.set(k, k, k); top.position.y = 0.075 * (k - 1); top.scale.setScalar(Math.max(0.6, k)); });
}

/** A BANANA, peeled at its top: five-sided, curved, 17 cm; its peel hanging in three strips, its flesh showing. */
function makeBanana(): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const curve = new THREE.QuadraticBezierCurve3(v(0, 0, 0), v(0, 0.09, 0.035), v(0, 0.17, 0));
  const PEELED = 0.7;
  // (the peel: up to where it was peeled; ridged, green at its stalk, brown-tipped, freckled)
  const peel = sweep(curve, 30, 15, (s, a) => {
    if (s > PEELED) return 0.0001;
    const taper = s < 0.08 ? 0.45 + 0.55 * (s / 0.08) : 1;
    return 0.0172 * taper * (1 + 0.055 * Math.cos(a * 5));
  }, (p, _n, c) => {
    const s = p.y / 0.17;
    mix(c, 0x9cb83a, 0xf2d33b, Math.min(1, s * 4));
    if (noise(p.x * 500, p.y * 500, p.z * 500) > 0.7) c.lerp(_c2.setHex(0x7a5a24), 0.5);
    if (s < 0.03) c.setHex(0x3e3016);
  });
  const flesh = sweep(new THREE.QuadraticBezierCurve3(curve.getPointAt(PEELED - 0.04), curve.getPointAt(0.86), curve.getPointAt(1)), 12, 12,
    (s) => 0.0148 * (s < 0.8 ? 1 : Math.sqrt(Math.max(0.05, 1 - (s - 0.8) / 0.2))), (p, _n, c) => mix(c, 0xf4ecc6, 0xe8dca0, 0.5 + 0.5 * noise(p.x * 300, p.y * 300, p.z * 300)));
  // (the three strips of peel hanging down from where it was peeled, curled out)
  const at = curve.getPointAt(PEELED), strips: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.4, out = v(Math.cos(a), 0, Math.sin(a));
    const stripCurve = new THREE.CubicBezierCurve3(at.clone().addScaledVector(out, 0.015), at.clone().addScaledVector(out, 0.03).add(v(0, 0.01, 0)),
      at.clone().addScaledVector(out, 0.04).add(v(0, -0.02, 0)), at.clone().addScaledVector(out, 0.032).add(v(0, -0.05, 0)));
    strips.push(sweep(stripCurve, 10, 6, (s, b) => (0.0075 * (1 - 0.5 * s)) * (Math.abs(Math.sin(b)) * 0.25 + 0.75), (p, _n, c) => mix(c, 0xf2d33b, 0xf7efc8, noise(p.x * 200, p.y * 200, 1) > 0 ? 0.15 : 0)));
    strips[k].scale(1, 1, 1);
  }
  body.add(merged([peel, flesh, ...strips], M.food));
  g.add(body);
  return prop('banana', 'bite', g, { at: v(0, 0.04, 0.008), axis: UP, radius: 0.017, shape: { kind: 'cylinder', a: [0, 0, 0.002], b: [0, 0.085, 0.017], radius: 0.017 } }, v(0, 0.17, -0.012), [10, 22],
    (share) => { body.scale.y = 1 - 0.7 * share; });
}

/** A GRANOLA BAR torn open at its top (oats and honey showing), or a CHEESE STICK peeled from its wrapper. */
function makeBar(id: 'granola' | 'cheese'): Prop {
  const g = new THREE.Group(), body = new THREE.Group();
  const cheese = id === 'cheese';
  const h = 0.11, rnd = seeded(cheese ? 5 : 7);
  const pieces: THREE.BufferGeometry[] = [];
  if (cheese) {
    const stick = new THREE.CapsuleGeometry(0.011, h - 0.022, 6, 16);
    pieces.push(piece(placed(stick, 0, h / 2, 0), (p, _n, c) => mix(c, 0xfbf1d2, 0xf1dd9a, 0.5 + 0.5 * Math.sin(Math.atan2(p.z, p.x) * 14 + noise(p.y * 200, 0, 0)))));
    // (its wrapper, peeled down round its bottom: a crumpled clear-yellow sleeve)
    pieces.push(piece(new THREE.CylinderGeometry(0.0125, 0.0125, 0.045, 16, 6, true), 0xe7d56a, (p) => {
      const k = 1 + 0.12 * noise(p.x * 400, p.y * 300, p.z * 400); p.x *= k; p.z *= k; p.y += 0.022;
    }));
  } else {
    // (the bar: oats and honey, lumpy, its top bitten end showing out of the torn wrapper)
    const bar = new THREE.BoxGeometry(0.032, h, 0.011, 4, 22, 2);
    pieces.push(piece(bar, (p, _n, c) => {
      mix(c, 0xc9924a, 0xe8c27a, 0.5 + 0.5 * noise(p.x * 500, p.y * 500, p.z * 500));
      if (noise(p.x * 900 + 3, p.y * 900, p.z * 900) > 0.55) c.setHex(0x6b3a1f);   // (a raisin, a chocolate chip)
    }, (p) => { const k = noise(p.x * 400, p.y * 400, p.z * 400) * 0.0012; p.x += k; p.z += k; p.y += h / 2; }));
    // (the wrapper over its lower two thirds, a printed band, its bottom crimped; torn at its top)
    const wrap = new THREE.BoxGeometry(0.036, h * 0.68, 0.0145, 6, 20, 2);
    pieces.push(piece(wrap, (p, _n, c) => {
      const y = p.y + h * 0.34;
      if (y < 0.012) c.setHex(0x8e7bc8); else if (Math.abs(y - 0.045) < 0.009) c.setHex(0xf3c53a); else mix(c, 0x5a2fa6, 0x6e44c0, 0.5 + 0.5 * Math.sin(p.x * 300));
    }, (p) => {
      const y = p.y + h * 0.34;
      if (y < 0.012) p.z *= 0.35 + 0.1 * Math.sign(Math.sin(p.x * 900));   // (crimped flat)
      if (y > h * 0.62) { p.x *= 1 + 0.15 * noise(p.x * 600, y * 600, 2); p.y += 0.004 * noise(p.x * 800, 7, 7); }   // (torn)
      p.y += h * 0.34;
    }));
    void rnd;
  }
  body.add(merged(pieces, M.food));
  g.add(body);
  const r = cheese ? 0.011 : 0.0065;
  return prop(id, 'bite', g, { at: v(0, 0.03, 0), axis: UP, radius: cheese ? 0.011 : 0.0065, shape: cheese ? { kind: 'cylinder', a: [0, 0, 0], b: [0, h, 0], radius: 0.011 } : { kind: 'box', centre: [0, h / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.0175, h / 2, 0.0065] } }, v(0, h, -r), [6, 18],
    (share) => { body.scale.y = 1 - 0.7 * share; });
}

/** A CHOCOLATE CHIP COOKIE on its edge, held at its bottom: 7 cm across, its edge rough, its top cracked, chips set in. */
function makeCookie(): Prop {
  const g = new THREE.Group(), body = new THREE.Group(), rnd = seeded(3);
  const disc = new THREE.CylinderGeometry(0.035, 0.035, 0.011, 40, 3);
  const pieces: THREE.BufferGeometry[] = [piece(disc, (p, n, c) => {
    const edge = Math.hypot(p.x, p.z) / 0.035;
    mix(c, 0xd9a35a, 0x9c6326, Math.max(edge - 0.55, 0) * 1.8 + 0.25 * noise(p.x * 300, p.y * 300, p.z * 300));
    if (Math.abs(n.y) > 0.5 && noise(p.x * 160, 0, p.z * 160) > 0.45) c.lerp(_c2.setHex(0xf0cf8e), 0.5);   // (its cracks' pale crumb)
  }, (p) => {
    const a = Math.atan2(p.z, p.x), rr = Math.hypot(p.x, p.z);
    const k = 1 + 0.07 * noise(Math.cos(a) * 4, Math.sin(a) * 4, 0.5);
    p.x *= k; p.z *= k;
    const dome = Math.max(0, 1 - (rr / 0.035) ** 2);
    p.y = p.y * (0.55 + 0.45 * dome) + Math.sign(p.y) * 0.0012 * noise(p.x * 250, p.y, p.z * 250);
  })];
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.029, side = i % 2 ? 1 : -1;
    pieces.push(piece(placed(new THREE.DodecahedronGeometry(0.0042, 0), Math.cos(a) * rr, side * 0.0042, Math.sin(a) * rr, rnd() * 3, rnd() * 3, 0, 1, 0.7, 1), rnd() > 0.5 ? 0x3b2413 : 0x4a2c17));
  }
  const cookie = merged(pieces, M.food);
  cookie.rotation.z = Math.PI / 2;   // (its flat faces to her sides)
  cookie.position.y = 0.035;
  body.add(cookie);
  g.add(body);
  return prop('cookies', 'bite', g, { at: v(0, 0.02, 0), axis: UP, radius: 0.0055, shape: { kind: 'box', centre: [0, 0.035, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.0055, 0.035, 0.035] } }, v(0, 0.058, -0.022), [6, 16],
    (share) => { body.scale.set(1, 1 - 0.6 * share, 1 - 0.3 * share); });
}

/** A BAG OF TRAIL MIX, a soft pouch open at its top: nuts, raisins and candies heaped in its mouth. */
function makeTrailMix(): Prop {
  const g = new THREE.Group(), rnd = seeded(9);
  const pieces: THREE.BufferGeometry[] = [];
  const bag = new THREE.BoxGeometry(0.075, 0.11, 0.03, 10, 14, 4);
  pieces.push(piece(bag, (p, _n, c) => {
    const y = p.y;
    if (y > 0.1) c.setHex(0xd7e8d0); else if (y < 0.012) c.setHex(0x2f7c46);
    else if (Math.hypot(p.x, y - 0.055) < 0.02) c.setHex(0xf3c53a); else mix(c, 0x3f9c5a, 0x358a4d, 0.5 + 0.5 * noise(p.x * 200, y * 200, p.z * 200));
  }, (p) => {
    const y = p.y + 0.055, bulge = Math.sin(Math.PI * Math.min(1, Math.max(0, y / 0.11)));
    p.z *= 0.55 + 0.6 * bulge;
    if (y > 0.1) p.x *= 1.03 + 0.04 * noise(p.x * 400, 1, 1);
    p.y = y + 0.0015 * noise(p.x * 300, y * 300, p.z * 300);
  }));
  const kinds = [0xb07a45, 0xd9a966, 0x3a2016, 0xe8453a, 0x2f7fd8, 0xf2c83a, 0x6b3f22];
  for (let i = 0; i < 22; i++) {
    const kind = kinds[Math.floor(rnd() * kinds.length)], round = kind === 0xe8453a || kind === 0x2f7fd8 || kind === 0xf2c83a;
    const geo = round ? new THREE.SphereGeometry(0.0055, 8, 6) : new THREE.IcosahedronGeometry(0.0055, 1);
    pieces.push(piece(placed(geo, (rnd() - 0.5) * 0.06, 0.104 + rnd() * 0.012, (rnd() - 0.5) * 0.014, rnd() * 3, rnd() * 3, rnd() * 3, round ? 1 : 1.3, round ? 0.55 : 0.75, round ? 1 : 0.8), kind));
  }
  g.add(merged(pieces, M.food));
  return prop('trailMix', 'sip', g, { at: v(0, 0.035, 0), axis: UP, radius: 0.0375, shape: { kind: 'box', centre: [0, 0.055, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [0.0375, 0.055, 0.015] } }, v(0, 0.11, -0.014), [35, 60], () => {});
}

/**
 * A FORK: its tines' tips at its origin pointing toward her (-Z), its handle running away (+Z) to 19 cm; a real fork's
 * outline -- four tapered tines, a curved neck, a handle widening to its rounded end -- held by its handle.
 */
function makeFork(): Prop {
  const g = new THREE.Group();
  // (its outline seen from above, X across, Y along it from the tines' tips (0) to the handle's end (0.19))
  const sh = new THREE.Shape();
  const tineW = 0.0024, gap = 0.0026, tines = 4, headW = tines * tineW + (tines - 1) * gap;
  sh.moveTo(-headW / 2, 0.003);
  for (let i = 0; i < tines; i++) {
    const x0 = -headW / 2 + i * (tineW + gap);
    sh.lineTo(x0 + tineW * 0.3, 0); sh.lineTo(x0 + tineW * 0.7, 0); sh.lineTo(x0 + tineW, 0.003);
    if (i < tines - 1) { sh.lineTo(x0 + tineW, 0.03); sh.quadraticCurveTo(x0 + tineW + gap / 2, 0.033, x0 + tineW + gap, 0.03); sh.lineTo(x0 + tineW + gap, 0.003); }
  }
  sh.lineTo(headW / 2, 0.04); sh.quadraticCurveTo(headW / 2, 0.05, 0.0035, 0.06); sh.lineTo(0.0032, 0.085);
  sh.quadraticCurveTo(0.0055, 0.16, 0.0062, 0.18); sh.quadraticCurveTo(0.0062, 0.19, 0, 0.19); sh.quadraticCurveTo(-0.0062, 0.19, -0.0062, 0.18);
  sh.quadraticCurveTo(-0.0055, 0.16, -0.0032, 0.085); sh.lineTo(-0.0035, 0.06); sh.quadraticCurveTo(-headW / 2, 0.05, -headW / 2, 0.04); sh.lineTo(-headW / 2, 0.003);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.0016, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0004, bevelSegments: 1, curveSegments: 4 });
  geo.translate(0, 0, -0.0008);
  geo.rotateX(Math.PI / 2);   // (its outline flat: Y along it becomes +Z, away from her)
  // (its tines curved up a little and its handle bowed, as a fork is)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    pos.setY(i, pos.getY(i) + (z < 0.04 ? 0.004 * (1 - z / 0.04) ** 2 : 0) + 0.006 * Math.sin(Math.PI * Math.min(1, Math.max(0, (z - 0.06) / 0.13))));
  }
  geo.computeVertexNormals();
  g.add(part(geo, M.steel));
  // (a bite on it, while there is food to eat: a few short strands of pasta in sauce: shown and hidden by homeLife.ts)
  const bite = merged([
    ...[0, 1, 2].map((k) => sweep(new THREE.CatmullRomCurve3([v(-0.008 + k * 0.007, 0.004, 0.004), v(-0.004 + k * 0.006, 0.008, 0.012), v(-0.007 + k * 0.007, 0.005, 0.022)]), 6, 5, () => 0.0022, 0xe9c46a)),
    piece(placed(new THREE.SphereGeometry(0.006, 8, 6), 0, 0.007, 0.013, 0, 0, 0, 1.2, 0.5, 1.2), 0xb8321f),
  ], M.glossy);
  bite.name = 'bite';
  g.add(bite);
  return prop('fork', 'fork', g, { at: v(0, 0, 0.15), axis: v(0, 0, 1), radius: 0.008, shape: { kind: 'cylinder', a: [0, 0, 0.09], b: [0, 0, 0.19], radius: 0.007 } }, v(0, 0.002, 0), [-30, -30], () => {});
}

/** A dinner plate turned on a lathe: its foot, its well and a rim with a thin band round it; `r` across, glazed. */
function plateGeo(r: number, band: number): THREE.BufferGeometry {
  const prof = [[0, 0.004], [r * 0.55, 0.004], [r * 0.58, 0], [r * 0.62, 0], [r * 0.66, 0.006], [r * 0.72, 0.008], [r * 0.92, 0.015], [r, 0.018], [r * 1.005, 0.0168], [r * 0.93, 0.0125], [r * 0.72, 0.0045], [r * 0.66, 0.0035], [0, 0.0035]]
    .map(([x, y]) => new THREE.Vector2(x, y + 0.001));
  return piece(new THREE.LatheGeometry(prof, 48), (p, _n, c) => { const rr = Math.hypot(p.x, p.z) / r; c.setHex(rr > 0.86 && rr < 0.9 ? band : 0xf7f6f2); });
}

/** A MEAL in front of her: a plate of spaghetti and meatballs, a ready meal's tray, or a tossed salad; lower as it is eaten. */
function makeMeal(id: 'pasta' | 'readyMeal' | 'salad'): Prop {
  const g = new THREE.Group(), food = new THREE.Group(), rnd = seeded(id.length * 31);
  let radius = 0.12, rimTop = 0.02;
  const glossy: THREE.BufferGeometry[] = [], matte: THREE.BufferGeometry[] = [];
  if (id === 'pasta') {
    g.add(part(plateGeo(0.13, 0x2f6fb0), M.glossy));
    // (a nest of spaghetti: strands wound round in a low mound)
    for (let i = 0; i < 46; i++) {
      const pts: THREE.Vector3[] = [], turns = 1.2 + rnd() * 1.5, a0 = rnd() * Math.PI * 2, r0 = 0.015 + rnd() * 0.05;
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, a = a0 + t * turns * Math.PI * 2, rr = r0 + (rnd() - 0.5) * 0.02;
        pts.push(v(Math.cos(a) * rr, 0.008 + 0.024 * Math.max(0, 1 - (rr / 0.075) ** 2) + rnd() * 0.006, Math.sin(a) * rr));
      }
      matte.push(sweep(new THREE.CatmullRomCurve3(pts), 22, 4, () => 0.0019, (p, _n, c) => mix(c, 0xeccb7a, 0xdcb35c, 0.5 + 0.5 * noise(p.x * 200, p.y * 200, p.z * 200))));
    }
    // (sauce over its middle, meatballs in it, basil, a dusting of parmesan)
    glossy.push(piece(new THREE.SphereGeometry(0.048, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xb8321f, (p) => {
      const k = 1 + 0.18 * noise(p.x * 60, p.y * 60, p.z * 60); p.x *= k; p.z *= k; p.y = 0.024 + p.y * 0.32;
    }));
    for (const [x, z] of [[0.018, 0.012], [-0.02, 0.006], [0.0, -0.022]] as const) {
      glossy.push(piece(placed(new THREE.IcosahedronGeometry(0.0145, 2), x, 0.04, z), (p, _n, c) => mix(c, 0x6b3a22, 0x8a4f2e, 0.5 + 0.5 * noise(p.x * 400, p.y * 400, p.z * 400)), (p) => { const k = 1 + 0.08 * noise(p.x * 300, p.y * 300, p.z * 300); p.x = x + (p.x - x) * k; p.y = 0.04 + (p.y - 0.04) * k; p.z = z + (p.z - z) * k; }));
    }
    const basil = new THREE.Shape(); basil.moveTo(0, 0); basil.quadraticCurveTo(0.008, 0.007, 0.02, 0); basil.quadraticCurveTo(0.008, -0.007, 0, 0);
    for (const [x, z, r] of [[0.006, 0.0, 0.4], [-0.004, -0.008, 2.2]] as const) matte.push(piece(placed(new THREE.ShapeGeometry(basil, 5), x, 0.056, z, -Math.PI / 2 + 0.3, r, 0), 0x2f8a2a));
    for (let i = 0; i < 30; i++) matte.push(piece(placed(new THREE.BoxGeometry(0.0018, 0.0012, 0.0018), (rnd() - 0.5) * 0.06, 0.05 + rnd() * 0.008, (rnd() - 0.5) * 0.06, rnd(), rnd(), rnd()), 0xf6f1dc));
    radius = 0.13; rimTop = 0.018;
  } else if (id === 'readyMeal') {
    // (a black plastic tray, two wells: rice, and a curry with broccoli and carrot)
    const tray: THREE.BufferGeometry[] = [];
    tray.push(piece(placed(new THREE.BoxGeometry(0.22, 0.004, 0.16), 0, 0.002, 0), 0x1d2026));
    for (const [x, z, w, d] of [[0, 0.078, 0.22, 0.004], [0, -0.078, 0.22, 0.004], [0.108, 0, 0.004, 0.16], [-0.108, 0, 0.004, 0.16], [0.02, 0, 0.004, 0.156]] as const) {
      tray.push(piece(placed(new THREE.BoxGeometry(w, 0.03, d), x, 0.015, z), 0x23272e));
    }
    // (its rim: a lip round the top of its walls)
    for (const [x, z, w, d] of [[0, 0.081, 0.23, 0.008], [0, -0.081, 0.23, 0.008], [0.111, 0, 0.008, 0.17], [-0.111, 0, 0.008, 0.17]] as const) {
      tray.push(piece(placed(new THREE.BoxGeometry(w, 0.0025, d), x, 0.031, z), 0x2b2f36));
    }
    g.add(merged(tray, M.glossy));
    // (rice: a grainy, heaped bed)
    const rice = new THREE.PlaneGeometry(0.122, 0.148, 30, 36);
    rice.rotateX(-Math.PI / 2);
    matte.push(piece(rice, (p, _n, c) => mix(c, 0xf6f2e6, 0xe6dfc8, 0.5 + 0.5 * noise(p.x * 900, 0, p.z * 900)), (p) => {
      p.y = 0.006 + 0.016 * Math.cos(Math.min(1, Math.hypot(p.x / 0.07, p.z / 0.085)) * Math.PI / 2) + 0.0018 * noise(p.x * 700, 0, p.z * 700); p.x -= 0.043;
    }));
    // (curry: a glossy pool with lumps; broccoli florets and carrot coins in it)
    const curry = new THREE.PlaneGeometry(0.082, 0.148, 20, 30);
    curry.rotateX(-Math.PI / 2);
    glossy.push(piece(curry, (p, _n, c) => mix(c, 0xc8661c, 0xa84c12, 0.5 + 0.5 * noise(p.x * 200, 0, p.z * 200)), (p) => {
      p.y = 0.012 + 0.006 * noise(p.x * 160, 0, p.z * 160) + 0.003; p.x += 0.064;
    }));
    for (const [x, z] of [[0.05, 0.04], [0.08, -0.03], [0.055, -0.045]] as const) {
      matte.push(piece(placed(new THREE.CylinderGeometry(0.003, 0.004, 0.012, 6), x, 0.019, z), 0x8fbf5a));
      for (let k = 0; k < 6; k++) matte.push(piece(placed(new THREE.IcosahedronGeometry(0.0055, 1), x + (rnd() - 0.5) * 0.012, 0.027 + rnd() * 0.004, z + (rnd() - 0.5) * 0.012), (p, _n, c) => mix(c, 0x2f6e22, 0x4f9a3a, 0.5 + 0.5 * noise(p.x * 900, p.y * 900, p.z * 900))));
    }
    for (const [x, z] of [[0.07, 0.01], [0.09, 0.05], [0.045, -0.01], [0.085, -0.06]] as const) {
      matte.push(piece(placed(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 12), x, 0.018, z, 0.3, 0, 0.2), (p, _n, c) => { c.setHex(Math.hypot(p.x - x, p.z - z) < 0.004 ? 0xf8a04a : 0xe8761c); }));
    }
    radius = 0.11; rimTop = 0.03;
  } else {
    // (a glazed bowl; leaves of lettuce and radicchio tossed, cherry tomatoes, cucumber, croutons, feta)
    const bowlProf = [[0, 0], [0.05, 0], [0.07, 0.02], [0.085, 0.05], [0.088, 0.056], [0.084, 0.056], [0.081, 0.051], [0.066, 0.022], [0.047, 0.005], [0, 0.005]].map(([x, y]) => new THREE.Vector2(x, y));
    g.add(part(piece(new THREE.LatheGeometry(bowlProf, 40), (p, _n, c) => mix(c, 0x3e7fae, 0x8ab6d6, p.y / 0.056)), M.glossy));
    for (let i = 0; i < 34; i++) {
      const leaf = new THREE.PlaneGeometry(0.055, 0.04, 10, 8), purple = rnd() > 0.78;
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.05, lift = 0.006 + rnd() * 0.01;
      const turn = new THREE.Euler(-Math.PI / 2 + (rnd() - 0.5) * 0.9, a, (rnd() - 0.5) * 0.6, 'YXZ'), q = new THREE.Vector3();   // (laid flat, tipped a little, turned round)
      matte.push(piece(leaf, (p, _n, c) => {
        const rib = Math.abs(p.y) < 0.0018;
        if (purple) mix(c, 0x7a1f3d, 0xd9c7cc, rib ? 0.9 : 0.2 * (0.5 + 0.5 * noise(p.x * 300, p.y * 300, i)));
        else mix(c, 0x5f9e33, 0xb6d96a, rib ? 0.9 : 0.5 + 0.5 * noise(p.x * 200, p.y * 200, i));
      }, (p) => {
        const edge = Math.hypot(p.x / 0.0275, p.y / 0.02);
        p.z = 0.0035 * Math.sin(p.x * 400 + i) * Math.max(0, edge - 0.5) + 0.005 * (p.y / 0.02) ** 2;
        if (edge > 1) { p.x *= 1 / edge; p.y *= 1 / edge; }
        q.set(p.x, p.y, p.z).applyEuler(turn);
        p.set(q.x + Math.cos(a) * rr, 0.026 + q.y + (1 - rr / 0.045) * 0.016 + lift, q.z + Math.sin(a) * rr);
      }));
    }
    for (const [x, z] of [[0.03, 0.01], [-0.025, 0.02], [0.005, -0.03], [-0.03, -0.018]] as const) glossy.push(piece(placed(new THREE.SphereGeometry(0.011, 14, 10), x, 0.054, z), (p, _n, c) => { c.setHex(p.y > 0.063 && Math.hypot(p.x - x, p.z - z) < 0.003 ? 0x4f7a2a : 0xd93a2b); }));
    for (let i = 0; i < 5; i++) {
      const x = (rnd() - 0.5) * 0.06, z = (rnd() - 0.5) * 0.06;
      matte.push(piece(placed(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 16), x, 0.05 + rnd() * 0.006, z, rnd() - 0.5, 0, rnd() - 0.5), (p, _n, c) => { const rr = Math.hypot(p.x - x, p.z - z); c.setHex(rr > 0.0095 ? 0x2f6b22 : rr > 0.004 ? 0xd6e8b0 : 0xeaf2cc); }));
    }
    for (let i = 0; i < 7; i++) matte.push(piece(placed(new THREE.BoxGeometry(0.008, 0.008, 0.008, 2, 2, 2), (rnd() - 0.5) * 0.06, 0.055 + rnd() * 0.006, (rnd() - 0.5) * 0.06, rnd() * 3, rnd() * 3, 0), (p, _n, c) => mix(c, 0xc98a3c, 0xe6b36a, 0.5 + 0.5 * noise(p.x * 900, p.y * 900, p.z * 900)), (p) => { const k = 1 + 0.15 * noise(p.x * 700, p.y * 700, p.z * 700); p.multiplyScalar(k); }));
    for (let i = 0; i < 10; i++) matte.push(piece(placed(new THREE.IcosahedronGeometry(0.003, 0), (rnd() - 0.5) * 0.05, 0.058 + rnd() * 0.004, (rnd() - 0.5) * 0.05, rnd() * 3, rnd() * 3, 0), 0xf8f6ee));
    radius = 0.088; rimTop = 0.055;
  }
  if (matte.length) food.add(merged(matte, M.food));
  if (glossy.length) food.add(merged(glossy, M.glossy));
  g.add(food);
  // (held from underneath, flat on her palm, when carried: its grip is its underside)
  // (its shape a thin slab: her fingers lie straight along its underside, and her arm keeps hold of it rather than being
  //  moved off her belly with an empty hand: armClear.ts)
  const under = id === 'readyMeal' ? 0.03 : id === 'salad' ? 0.02 : 0.018;
  return prop(id, 'fork', g, { at: v(0, 0, 0), axis: v(1, 0, 0), radius: 0, shape: { kind: 'box', centre: [0, under / 2, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], half: [radius, under / 2, radius] } }, v(0, rimTop + 0.01, 0), [0, 0],
    (share) => { food.scale.set(1 - 0.25 * share, Math.max(0.15, 1 - share), 1 - 0.25 * share); food.visible = share < 0.97; }, radius);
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
