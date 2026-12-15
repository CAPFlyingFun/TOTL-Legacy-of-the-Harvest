// ============================================================================
// artMaterials.ts -- THE SOLARPUNK YARD'S OWN MATERIALS AND ITS MERGING (v0.3.119, TOTL card C1.4 "Environment & Art").
//
// Joshua's brief: make the landscaping and the agricultural areas "considerably more futuristic -- Solarpunk mixed with
// TOTL's HD Retro Sci-Fi style": abundant greenery woven through clean technology (solar canopies, living planters,
// rain channels, drip lines, softly glowing path edges), bright, optimistic and tidy.
//
// Almost everything in the yard is drawn in the Homestead's OWN materials (homesteadMaterials.ts: the pearl panel, the
// champagne and graphite alloys, the neon, the soil, the leaves), merged into the house's batches, so the yard adds no
// new textures and hardly any draws. Only what the house has no recipe for is made here, once, and shared:
//   flower    the pollinator strips' blossoms: ONE material, each blossom's colour carried by its points (vertex
//             colours), so six colours of flower are still one draw
//   hedge     the sculpted hedges and the green wall: a deeper, smoother green than the trees' faceted leaves
//   water     the rain garden, the rill and the planters' reservoirs: clear cyan with a little glow of its own
//   mist      the sprinklers' and misters' spray: faint, see-through, never writes depth
//   solar     the pergola's solar roof: deep blue cells with silver lines (a 64 px picture drawn here)
//   pool      the soft light pooled under the orange trees: a round glow added over the grass (no real light)
// No real-time lights and no shadows: the glow is each material's own (emissive), as the house's neon is.
// `ArtBatch` merges every piece of one art material into one mesh (one draw), as the Homestead's Batch does, but keeps
// the points' colours (the Homestead's Batch drops every attribute but position, normal and uv).
// ============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The yard's own materials (v0.3.119). */
export type ArtName = 'flower' | 'hedge' | 'water' | 'mist' | 'solar' | 'pool';
export const ART_NAMES: readonly ArtName[] = ['flower', 'hedge', 'water', 'mist', 'solar', 'pool'];
export const isArtName = (name: string): name is ArtName => (ART_NAMES as readonly string[]).includes(name);

/** THE POLLINATOR STRIPS' COLOURS (GAME TUNING): pink, violet, sunny yellow, cream, soft orange, sky blue. */
export const FLOWER_COLOURS = [0xff7fb0, 0xa77bff, 0xffd23f, 0xfff4e0, 0xff9a3c, 0x6fb7ff] as const;

/** The solar cells: deep blue glass over cells with fine silver lines (64 px, half a metre a repeat). */
function solarPicture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#18294d'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#21407c';
  for (const [x, y] of [[3, 3], [35, 3], [3, 35], [35, 35]]) c.fillRect(x, y, 26, 26);
  c.fillStyle = '#a9b8cf'; c.fillRect(0, 31, 64, 2); c.fillRect(31, 0, 64, 2);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.anisotropy = 4;
  return t;
}

/** The pooled light under a tree: a soft round glow, brightest in its middle (64 px). */
function poolPicture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(150, 240, 255, 0.3)');
  g.addColorStop(0.45, 'rgba(90, 220, 250, 0.12)');
  g.addColorStop(1, 'rgba(60, 200, 240, 0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One of the yard's materials, made when first used. */
function makeArtMaterial(name: ArtName): THREE.Material {
  switch (name) {
    case 'flower': return new THREE.MeshStandardMaterial({ name: 'yard flower', vertexColors: true, roughness: 0.7, flatShading: true, emissive: 0x1a1016, emissiveIntensity: 1 });
    case 'hedge': return new THREE.MeshStandardMaterial({ name: 'yard hedge', color: 0x3f8f3a, roughness: 0.85 });
    case 'water': return new THREE.MeshStandardMaterial({ name: 'yard water', color: 0x3fb8d8, roughness: 0.08, metalness: 0.1, emissive: 0x0b5f78, emissiveIntensity: 1, transparent: true, opacity: 0.82, depthWrite: false });
    case 'mist': return new THREE.MeshBasicMaterial({ name: 'yard mist', color: 0xd9f6ff, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
    case 'solar': return new THREE.MeshStandardMaterial({ name: 'yard solar', map: solarPicture(), roughness: 0.25, metalness: 0.35 });
    case 'pool': return new THREE.MeshBasicMaterial({ name: 'yard light pool', map: poolPicture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
}

/** Texture places in metres across each face (as the Homestead's pieces have them). */
function metreUV(g: THREE.BufferGeometry): void {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); }
    else if (ay >= az) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
    else { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * EVERY PIECE OF ONE ART MATERIAL MERGED INTO ONE MESH (one draw). A piece added with a colour has every point painted
 * it (the flowers); the others are painted white, so a material that reads colours could share them.
 */
export class ArtBatch {
  private readonly parts = new Map<ArtName, THREE.BufferGeometry[]>();
  private readonly paint = new THREE.Color();

  /** Add a piece already in the world (or in `frame`); `colour` paints its points (the flowers' material reads them). */
  add(name: ArtName, g: THREE.BufferGeometry, frame?: THREE.Matrix4, colour?: number): void {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    if (!n.attributes.normal) n.computeVertexNormals();
    // (the pool's glow keeps its own round picture's places; everything else is laid by the metre)
    if (name !== 'pool' || !n.attributes.uv) metreUV(n);
    if (frame) n.applyMatrix4(frame);
    for (const key of Object.keys(n.attributes)) if (key !== 'position' && key !== 'normal' && key !== 'uv') n.deleteAttribute(key);
    this.paint.set(colour ?? 0xffffff);
    const rgb = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) { rgb[i] = this.paint.r; rgb[i + 1] = this.paint.g; rgb[i + 2] = this.paint.b; }
    n.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    n.clearGroups();
    const list = this.parts.get(name) ?? [];
    list.push(n);
    this.parts.set(name, list);
  }

  /** The merged meshes into `group`; returns the materials made (each made once, for the see-through and letting go). */
  build(group: THREE.Group): THREE.Material[] {
    const made: THREE.Material[] = [];
    for (const [name, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const material = makeArtMaterial(name);
      made.push(material);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `yard ${name}`;
      mesh.matrixAutoUpdate = false;
      // (see-through things after everything solid; the light pools and the mist last of all)
      if (material.transparent) mesh.renderOrder = name === 'water' ? 6 : 11;
      mesh.receiveShadow = name === 'hedge';
      group.add(mesh);
    }
    this.parts.clear();
    return made;
  }
}
