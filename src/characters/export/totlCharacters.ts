// ============================================================================
// totlCharacters.ts -- Mary and John for TOTL: Legacy, in plain three.js.
//
// Everything TOTL needs to wear the exported characters (see README.md): load one, make as many copies as are on the
// field, dress each in a team's palette, set Mary's belly, and play her clips. Nothing from Galaxy Defenders or the
// Character Builder: three.js and its own GLTFLoader, MeshoptDecoder and SkeletonUtils only.
//
//   const mary = await loadTotlCharacter('characters/mary.glb', 'characters/mary-palette-mask.png');
//   const runner = mary.instance('brightOrange');      // Team Orange
//   scene.add(runner.root);
//   runner.setBelly(60);                               // 0..200 %
//   runner.setPregnant(true);                          // pregnancy on or off: its own setting, not the belly's
//   runner.play('jog');                                // idle, walk, jog, run, sprint
//   // each frame:  runner.update(dt);
//
// THE PALETTE SWAP (the same as GDM's: outfitMaterial.ts `palette`). The suit was baked once in its own accent colour.
// Its palette mask says, texel by texel, how much of the colour picture is that accent (0..1, its soft edges too). In
// linear light a texel is   mask x accent + (1 - mask) x what is next to it,   so adding   mask x (new - accent)   gives
// exactly   mask x new + (1 - mask) x what is next to it:   one texture read and one line of shader. The boots' accent and
// the emblem's mark are plain materials whose colour is set to the new one (`accent`, `emblem-mark`), and John's soles
// one in a dark shade of it (`accent-sole`: each sRGB channel x 0.3, as GDM shades them).
// ============================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/** THE PALETTES (palettes.json has the same, for code that is not TypeScript). The accent colour each wears. */
export const TOTL_PALETTES = {
  electricBlue: { name: 'Electric Blue', accent: '#1a6dff' },
  brightOrange: { name: 'Bright Orange', accent: '#ff7a00' },
  red: { name: 'Red', accent: '#e0141c' },
  neonGreen: { name: 'Neon Green', accent: '#39ff14' },
  hunterGreen: { name: 'Hunter Green', accent: '#3a6b42' },
  purple: { name: 'Purple', accent: '#8b3dff' },
  gold: { name: 'Gold', accent: '#e0a92a' },
  whiteSilver: { name: 'White / Silver', accent: '#dde2ea' },
  blackStealth: { name: 'Black / Stealth', accent: '#3b3e46' },
} as const;
export type TotlPalette = keyof typeof TOTL_PALETTES;

/** One character on the field: its own copy of the skeleton, materials and clips' player. */
export interface TotlInstance {
  readonly root: THREE.Object3D;
  /** Wear a palette (its name, or any '#rrggbb'); null: the suit's own colours. */
  setPalette(palette: TotlPalette | string | null): void;
  /** Her belly, 0-200 % (Mary only; John has none: nothing happens). */
  setBelly(percent: number): void;
  /**
   * PREGNANCY ON OR OFF, its own setting beside the belly (as in the Character Builder and GDM: a belly can be round
   * without a baby). Pregnant, her womb presses her navel out as her belly grows: MEASURED on Mary, the most any point
   * moves is 0 mm at 0 %, 0.9 at 25, 6 at 50, 12 at 75, 15 at 100 and 16 from 125 % (her navel and the skin round it).
   */
  setPregnant(on: boolean): void;
  /**
   * Play a clip (idle, walk, jog, run, sprint), faded in over `fade` seconds from what was playing. Mary's clips were taken
   * at bellies 0, 100 and 200 % (a big belly walks with a shorter stride, her knees round it): the set nearest her belly
   * is played, and changed over (faded) when `setBelly` moves her nearer another.
   */
  play(name: string, fade?: number): void;
  /** Each frame. */
  update(dt: number): void;
  /** The bone named `name` (hand_R, hand_L, head...: README.md lists them), to hang things from. */
  bone(name: string): THREE.Bone | null;
}

export interface TotlCharacter {
  /** The clips by name, with the ground speed each was made at (metres a second: move the character at it). */
  readonly clips: Record<string, THREE.AnimationClip>;
  readonly speeds: Record<string, number>;
  /** The belly keys (percent; empty for John). */
  readonly bellies: readonly number[];
  /** The belly keys that have a pregnancy target (`pregnant_N`; empty for John). */
  readonly pregnantBellies: readonly number[];
  /** The bellies the clips were taken at (percent; [0] for John): `walk` at the first, `walk@100` and so on. */
  readonly clipBellies: readonly number[];
  instance(palette?: TotlPalette | string | null): TotlInstance;
}

/** Load a character: its GLB and its palette mask (both from exports/totl-legacy/). */
export async function loadTotlCharacter(glbUrl: string, maskUrl: string): Promise<TotlCharacter> {
  const loader = new GLTFLoader();
  // (only needed if the GLB was packed with gltfpack: harmless otherwise)
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(glbUrl);
  const mask = await new THREE.TextureLoader().loadAsync(maskUrl);
  // (laid on as the colour picture is: glTF pictures are not turned; the mask is plain numbers, not a colour)
  mask.flipY = false;
  mask.colorSpace = THREE.NoColorSpace;
  mask.needsUpdate = true;
  const clips: Record<string, THREE.AnimationClip> = {};
  for (const clip of gltf.animations) clips[clip.name] = clip;
  const speeds: Record<string, number> = { idle: 0, walk: 1.1, jog: 2.64, run: 4.18, sprint: 6.05 };
  const clipBellies = [0, ...new Set(Object.keys(clips).filter((n) => n.includes('@')).map((n) => Number(n.split('@')[1])))].sort((a, b) => a - b);
  // (her belly and pregnancy keys, from every mesh that has targets: the body has both, the emblem's pieces only the belly's)
  const bellyKeys = new Set<number>([0]), pregnantKeys = new Set<number>();
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary) {
      for (const name of Object.keys(mesh.morphTargetDictionary)) {
        if (name.startsWith('belly_')) bellyKeys.add(Number(name.slice(6)));
        if (name.startsWith('pregnant_')) pregnantKeys.add(Number(name.slice(9)));
      }
    }
    mesh.frustumCulled = false;   // (a skinned character's box is where it was bound, not where it is posed)
  });
  const bellies = [...bellyKeys].sort((a, b) => a - b), pregnantBellies = [...pregnantKeys].sort((a, b) => a - b);
  if (bellies.length === 1) bellies.length = 0;   // (no belly targets: John)
  return {
    clips, speeds, bellies, pregnantBellies, clipBellies,
    instance(palette = null): TotlInstance {
      const root = SkeletonUtils.clone(gltf.scene);
      // its own materials (a team's palette is per character)
      const bodies: THREE.MeshStandardMaterial[] = [], accents: THREE.MeshStandardMaterial[] = [], soles: THREE.MeshStandardMaterial[] = [], morphMeshes: THREE.Mesh[] = [];
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = (mesh.material as THREE.MeshStandardMaterial).clone();
        mesh.material = material;
        if (material.name === 'body') bodies.push(withPaletteSwap(material, mask));
        if (material.name === 'accent' || material.name === 'emblem-mark') accents.push(material);
        if (material.name === 'accent-sole') soles.push(material);
        if (mesh.morphTargetDictionary) morphMeshes.push(mesh);
      });
      const mixer = new THREE.AnimationMixer(root);
      let playing: THREE.AnimationAction | null = null;
      // (what was asked to play, and her belly now: together they say which clip)
      let wanted = 'idle', belly = 0, pregnant = false;
      const clipFor = (name: string): THREE.AnimationClip | undefined => {
        const near = clipBellies.reduce((best, k) => (Math.abs(k - belly) < Math.abs(best - belly) ? k : best), clipBellies[0]);
        return (near === clipBellies[0] ? undefined : clips[`${name}@${near}`]) ?? clips[name];
      };
      // HER SHAPE: the two belly keys either side of her belly (each target is the whole change at its key, so a blend of
      // the two is the shape between), and pregnant, the same two keys' pregnancy targets with the same weights (a key
      // with none has no difference there)
      const layShape = (): void => {
        for (const mesh of morphMeshes) {
          const influences = mesh.morphTargetInfluences!, dictionary = mesh.morphTargetDictionary!;
          influences.fill(0);
          const put = (name: string, w: number) => { const at = dictionary[name]; if (at !== undefined) influences[at] = w; };
          for (let i = 0; i < bellies.length - 1; i++) {
            const lo = bellies[i], hi = bellies[i + 1];
            if (belly < lo || belly > hi) continue;
            const t = (belly - lo) / (hi - lo);
            if (i > 0) put(`belly_${lo}`, 1 - t);
            put(`belly_${hi}`, t);
            if (pregnant) { put(`pregnant_${lo}`, 1 - t); put(`pregnant_${hi}`, t); }
            break;
          }
        }
      };
      const bonesByName = new Map<string, THREE.Bone>();
      root.traverse((o) => { if ((o as THREE.Bone).isBone) bonesByName.set(o.name, o as THREE.Bone); });
      const self: TotlInstance = {
        root,
        setPalette(p) {
          // (the suit's own accent: written in the body material's extras by the export)
          const own = (bodies[0]?.userData.accent as string | undefined) ?? '#ffffff';
          const want = p === null ? own : (p in TOTL_PALETTES ? TOTL_PALETTES[p as TotlPalette].accent : p);
          // (three.js colours are linear: the shift is added in linear light, as GDM's shader adds it)
          const a = new THREE.Color(own), b = new THREE.Color(want);
          for (const material of bodies) (material.userData.paletteShift as THREE.Vector3).set(b.r - a.r, b.g - a.g, b.b - a.b);
          for (const accent of accents) accent.color.set(want);
          for (const sole of soles) sole.color.set(shadeOf(want, SOLE_SHADE));
        },
        setBelly(percent) {
          if (bellies.length < 2) return;
          belly = Math.max(bellies[0], Math.min(bellies[bellies.length - 1], percent));
          // (her clips for this belly, faded in if they are not the ones playing)
          const clip = clipFor(wanted);
          if (clip && playing && playing.getClip() !== clip) self.play(wanted, 0.4);
          layShape();
        },
        setPregnant(on) { pregnant = on; layShape(); },
        play(name, fade = 0.25) {
          const clip = clipFor(name);
          if (!clip) return;
          wanted = name;
          const next = mixer.clipAction(clip);
          if (next === playing) return;
          next.reset().play();
          if (playing) next.crossFadeFrom(playing, fade, true);
          playing = next;
        },
        update(dt) { mixer.update(dt); },
        bone(name) { return bonesByName.get(name) ?? null; },
      };
      self.setPalette(palette);
      self.play('idle', 0);
      return self;
    },
  };
}

/** John's soles: a dark shade of the accent, each of its sRGB channels times this (GDM's gear.ts `shadeOf`). */
const SOLE_SHADE = 0.3;
function shadeOf(hex: string, share: number): string {
  const v = parseInt(hex.slice(1), 16);
  return '#' + [16, 8, 0].map((b) => Math.round(((v >> b) & 255) * share).toString(16).padStart(2, '0')).join('');
}

/**
 * THE PALETTE SWAP on a body material: right after its colour picture is read, the mask's share of each texel moved from
 * the suit's accent to the new colour (`userData.paletteShift`, linear). The shader is the same for every character and
 * palette (one compiled program); only the numbers differ.
 */
export function withPaletteSwap(material: THREE.MeshStandardMaterial, mask: THREE.Texture): THREE.MeshStandardMaterial {
  const shift = new THREE.Vector3();
  material.userData.paletteShift = shift;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.paletteMask = { value: mask };
    shader.uniforms.paletteShift = { value: shift };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D paletteMask;\nuniform vec3 paletteShift;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = max(diffuseColor.rgb + texture2D(paletteMask, vMapUv).r * paletteShift, vec3(0.0));');
  };
  material.customProgramCacheKey = () => 'totl-palette-swap';
  return material;
}

// ============================================================================
// THE LIVE VERSION (mary-live.glb; README "The live version"). Joshua, 2026-12-10: a woman with pregnancy on runs "the
// real live model" (the Character Builder's live body, run out of sight as GDM and PocketForge run it), one with it off
// this light one; "add all the points". mary-live.glb is mary.glb with EVERY ONE of her body file's body shapes as well
// (targets `body:<name>`, all at 0) and each point's number in the builder's body file (TEXCOORD_1, split: x + 1024 y).
//
// GDM's way, and this one's: the live body gives a weight for each of its body shapes (and moves a few points itself:
// her navel pushed out, a kick's bump); her drawn body takes them as
//     position = base + sum of  shape x (weight now - weight at her base)  + (live point now - live point at base)
// MIXED ON THE PROCESSOR, ONLY WHEN THE LIVE BODY'S SHAPE CHANGES: kept as targets on the graphics chip, her 40-odd
// shapes would be about 30 MB more of graphics memory for a character. So `takeBodyShapes` takes every target off her
// body mesh BEFORE it is first drawn (the emblem keeps its belly targets: `setBelly` still moves it and picks her clips)
// and gives her body its own copy of her points (other copies of the character are not touched).
//
//   const mary = await loadTotlCharacter('characters/mary-live.glb', 'characters/mary-palette-mask.png');
//   const meta = await (await fetch('characters/mary.json')).json();
//   const her = mary.instance('brightOrange');
//   const shapes = takeBodyShapes(her, meta.live);      // before scene.add(her.root)
//   // the live body opened at her base (belly 0 %, pregnancy off): keep its points as `pointsAtBase`, then whenever its
//   // shape changes:  shapes.apply(liveWeightsNow, livePointsNow, pointsAtBase)
// ============================================================================

/** What mary.json says of the live version (`live`). */
export interface TotlLiveMeta {
  /** Each body shape's weight at her base shape (belly 0 %, pregnancy off), as GDM had it. */
  readonly baseWeights: Readonly<Record<string, number>>;
  /** The shapes GDM moves itself with her motion (belly tilt, bob, sway; breast bob): left out of `apply` unless asked. */
  readonly motion: readonly string[];
  /** The live body's own point moves (its body file's space) into this file's: a 3 x 3, column-major. */
  readonly toExport: readonly number[];
  /** The live body's own normals (its body file's axes) into this file's: a 3 x 3, column-major (the normal matrix). */
  readonly normalToExport?: readonly number[];
  /** Each point's number in the body file is TEXCOORD_1.x + sourceSplit x TEXCOORD_1.y (1024; missing before v0.2.203). */
  readonly sourceSplit?: number;
}

export interface TotlBodyShapes {
  /** The body shapes, by the builder's own names. */
  readonly names: readonly string[];
  /** Each of her points' number in the builder's body file (TEXCOORD_1, kept split: x + 1024 y; see `takeBodyShapes`). */
  readonly sourceIndex: Uint32Array;
  /** Bytes the shapes take in the page (only the points each one moves are kept). */
  readonly bytes: number;
  /**
   * Shape her body from the live body: each body shape's weight now (by name; one not given stays at its base), and,
   * if given, the live body's own points now and at her base (every point of its body file, x y z: GDM's liveBody.ts
   * `takeShape` reads them). `withMotion` takes the four motion shapes too (GDM leaves them to its own motion).
   */
  apply(weightsNow: Readonly<Record<string, number>>, pointsNow?: ArrayLike<number> | null, pointsAtBase?: ArrayLike<number> | null, withMotion?: boolean): void;
}

/** An attribute's values as plain floats (a packed file's may be stored as small whole numbers). */
function floatsOf(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const out = new Float32Array(attribute.count * 3);
  for (let i = 0; i < attribute.count; i++) { out[i * 3] = attribute.getX(i); out[i * 3 + 1] = attribute.getY(i); out[i * 3 + 2] = attribute.getZ(i); }
  return out;
}

/** Take the live version's body shapes off one character's body (see above); call before it is first drawn. */
export function takeBodyShapes(instance: TotlInstance, live: TotlLiveMeta): TotlBodyShapes {
  let body: THREE.SkinnedMesh | null = null;
  instance.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && (m.material as THREE.Material).name === 'body') body = m; });
  if (!body) throw new Error('takeBodyShapes: no body mesh (its material is named "body")');
  const mesh = body as THREE.SkinnedMesh;
  // (its own points: the copies of a character share one geometry)
  const geometry = mesh.geometry.clone();
  mesh.geometry = geometry;
  const dictionary = mesh.morphTargetDictionary ?? {};
  const moves = geometry.morphAttributes.position ?? [], turns = geometry.morphAttributes.normal ?? [];
  // (each shape kept SPARSE: only the points it moves or turns, their numbers and their moves; most shapes move a part
  //  of her, a breast or her belly, so this is a fraction of every point times every shape)
  const names: string[] = [], shapePoints: Uint32Array[] = [], shapeMoves: Float32Array[] = [], shapeTurns: Float32Array[] = [];
  let bytes = 0;
  for (const [name, at] of Object.entries(dictionary).sort((a, b) => a[1] - b[1])) {
    if (!name.startsWith('body:')) continue;
    const allMoves = floatsOf(moves[at]), allTurns = turns[at] ? floatsOf(turns[at]) : new Float32Array(allMoves.length);
    const kept: number[] = [];
    for (let v = 0; v < allMoves.length / 3; v++) {
      const k = v * 3;
      if (allMoves[k] || allMoves[k + 1] || allMoves[k + 2] || allTurns[k] || allTurns[k + 1] || allTurns[k + 2]) kept.push(v);
    }
    const points = Uint32Array.from(kept), mv = new Float32Array(kept.length * 3), tn = new Float32Array(kept.length * 3);
    kept.forEach((v, i) => { for (let c = 0; c < 3; c++) { mv[i * 3 + c] = allMoves[v * 3 + c]; tn[i * 3 + c] = allTurns[v * 3 + c]; } });
    names.push(name.slice(5));
    shapePoints.push(points); shapeMoves.push(mv); shapeTurns.push(tn);
    bytes += points.byteLength + mv.byteLength + tn.byteLength;
  }
  if (names.length === 0) throw new Error('takeBodyShapes: no body: targets (load the -live.glb)');
  // EVERY TARGET OFF HER BODY (the belly's too: the live body's shape is the belly now); never sent to the chip
  geometry.morphAttributes = {};
  mesh.morphTargetDictionary = {};
  mesh.morphTargetInfluences = [];
  // her points and directions as plain numbers she is drawn from (rewritten by `apply`)
  const base = floatsOf(geometry.getAttribute('position')), baseNormal = floatsOf(geometry.getAttribute('normal'));
  const position = new THREE.BufferAttribute(base.slice(), 3), normal = new THREE.BufferAttribute(baseNormal.slice(), 3);
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  // each point's number in the builder's body file, kept SPLIT IN TWO (x the last ten bits, y the rest: GDM v0.2.203),
  // as gltfpack keeps a texture layout's floats to about 12 bits and a whole number over 4096 came back rounded. A file
  // from before (live.sourceSplit missing) had it in x alone: read it so, though most of its numbers are off.
  const index = geometry.getAttribute('uv1');
  const split = live.sourceSplit ?? 0;
  const sourceIndex = new Uint32Array(position.count);
  for (let i = 0; i < position.count && index; i++) sourceIndex[i] = Math.round(index.getX(i) + split * index.getY(i));
  geometry.deleteAttribute('uv1');   // (no material reads it)
  const m = live.toExport;
  const motion = new Set(live.motion);
  return {
    names, sourceIndex, bytes,
    apply(weightsNow, pointsNow, pointsAtBase, withMotion = false) {
      const P = position.array as Float32Array, N = normal.array as Float32Array;
      P.set(base);
      N.set(baseNormal);
      names.forEach((name, s) => {
        if (!withMotion && motion.has(name)) return;
        const change = (weightsNow[name] ?? live.baseWeights[name] ?? 0) - (live.baseWeights[name] ?? 0);
        if (Math.abs(change) < 1e-5) return;
        const points = shapePoints[s], mv = shapeMoves[s], tn = shapeTurns[s];
        for (let i = 0; i < points.length; i++) {
          const k = points[i] * 3, j = i * 3;
          P[k] += mv[j] * change; P[k + 1] += mv[j + 1] * change; P[k + 2] += mv[j + 2] * change;
          N[k] += tn[j] * change; N[k + 1] += tn[j + 1] * change; N[k + 2] += tn[j + 2] * change;
        }
      });
      // (the points the live body moves itself, from its own body file's numbering into hers)
      if (pointsNow && pointsAtBase) {
        for (let v = 0; v < sourceIndex.length; v++) {
          const s = sourceIndex[v] * 3;
          const dx = pointsNow[s] - pointsAtBase[s], dy = pointsNow[s + 1] - pointsAtBase[s + 1], dz = pointsNow[s + 2] - pointsAtBase[s + 2];
          if (dx === 0 && dy === 0 && dz === 0) continue;
          P[v * 3] += m[0] * dx + m[3] * dy + m[6] * dz;
          P[v * 3 + 1] += m[1] * dx + m[4] * dy + m[7] * dz;
          P[v * 3 + 2] += m[2] * dx + m[5] * dy + m[8] * dz;
        }
      }
      for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; }
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
  };
}
