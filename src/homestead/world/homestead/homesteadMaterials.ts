// ============================================================================
// homesteadMaterials.ts -- THE HOMESTEAD LAB'S MATERIALS, from ChatGPT's material pack for Revision B (Joshua,
// 2026-12-09: "Here is an additional texture and material pack ChatGPT created for our Homestead Lab... The
// materials.json file includes architectural material assignments and individual assignments for all 28 furniture
// objects... Please prioritize mobile performance by sharing materials, using emissive surfaces for decorative lighting
// and avoiding unnecessary high-resolution textures").
//
// data/materials-revB.json is the pack's materials.json AS IT CAME (never edited): its 20 MeshStandardMaterial recipes,
// which recipe each part of the house uses (`architecture`) and each of the 28 pieces' parts (`furniture_by_geometry_id`).
// Its pictures (11 base colours and 9 normal maps, 512 x 512, tiling) are in public/homestead/textures/:
//   base colours  the pack's WebP files as they came
//   normal maps   the pack's PNGs made WebP (quality 92): 2.2 MB of PNG became 0.5 MB. The three upholstery weaves
//                 shared one normal map, byte for byte, so it is one file and ONE texture (weave_normal.webp).
// ONE material per recipe, made once and shared by every mesh that uses it (and every texture by its material), so the
// whole house is about 25 draws. Each picture is decoded at the World textures size (Settings -> WORLD: 512 on a phone,
// so as it came; 256 makes them smaller) through GDM's own texture sizes (core/textureSizes.ts), and remade if that
// setting changes. The meshes' UVs are in METRES (homesteadScene.ts `metreUVs`), so a texture repeats every
// `tileSize_m` (its `repeat` is 1 / tileSize_m), as the pack asks.
//
// METALS: the champagne and graphite alloys (metalness 0.72 and 0.68) need something to reflect, which GDM has nowhere
// (the islands and homes are lit by a sky light and the sun only). So the metallic and glossy recipes get ONE small
// shared environment: three.js's RoomEnvironment (a neutral lit room) prefiltered once (PMREM, 256 px), on those
// materials only (not the scene's: the characters keep their look), at a reflection strength GAME TUNING below.
// ============================================================================
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { sizedPictureAsync } from '../../core/textureSizes';
import pack from './data/materials-revB.json';

/** One of the pack's recipes, as its JSON has it. */
interface Recipe {
  readonly name: string;
  readonly color: string;
  readonly map?: string;
  readonly normalMap?: string;
  readonly normalScale?: readonly [number, number];
  readonly roughness: number;
  readonly metalness: number;
  readonly tileSize_m?: readonly [number, number];
  readonly emissive?: string;
  readonly emissiveIntensity?: number;
  readonly transparent?: boolean;
  readonly opacity?: number;
  readonly depthWrite?: boolean;
}
/** The pack (data/materials-revB.json). */
export const PACK = pack as unknown as {
  readonly revision: string;
  readonly materials: Readonly<Record<string, Recipe>>;
  readonly architecture: Readonly<Record<string, string>>;
  readonly furniture_by_geometry_id: Readonly<Record<string, Readonly<Record<string, string | readonly string[]>>>>;
};

/** The pack's recipe names. */
export type PackName = 'pearl_panel' | 'champagne_brushed' | 'graphite_brushed' | 'stone_tile' | 'wood' | 'cream_weave' | 'orange_weave'
  | 'green_weave' | 'rug' | 'bath_tile' | 'porch_paver' | 'glass' | 'neon_orange' | 'neon_cyan' | 'neon_green' | 'screen' | 'sanitary'
  | 'rubber' | 'linen' | 'ceiling_diffuser';

/**
 * THE GAME'S OWN, beside the pack's: a countertop in the stone tile's tint, smooth (the pack: "Avoid applying floor
 * grout to kitchen counters: use the stone tint as a smooth solid countertop variant"); the ceiling (the pearl panel
 * facing down: a little light of its own, as GDM's home ceilings have, or it reads dark grey from below); the plot's
 * grass, soil, leaves, bark and oranges; the terminal's and the media screen's picture (`display`, drawn in code); a
 * mirror (no reflections in the game to show: a pale glossy grey reads as glass); the frosted bathroom window.
 */
export type GameName = 'counterTop' | 'ceiling' | 'grass' | 'meadow' | 'soil' | 'leaf' | 'bark' | 'orange' | 'display' | 'mirror' | 'hills' | 'frosted';
export type MaterialName = PackName | GameName;

/** GAME TUNING: how strongly the metals and glossy recipes reflect the shared environment (0 none). */
export const REFLECTION = { metal: 0.85, glossy: 0.35 } as const;

/** The materials, made once: one per recipe. */
export interface HomesteadMaterials {
  readonly get: (name: MaterialName) => THREE.Material;
  readonly all: readonly THREE.Material[];
  /** every texture made (for the readout's count and for letting go) */
  readonly textures: readonly THREE.Texture[];
  /** let go of every material, texture and the environment */
  dispose(): void;
}

/**
 * MAKES THE MATERIALS, their pictures loaded one at a time (as GDM loads, v0.2.151: nothing overlaps). `base` is the
 * game's base address (import.meta.env.BASE_URL). `renderer` prefilters the metals' environment.
 */
export async function makeHomesteadMaterials(base: string, renderer: THREE.WebGLRenderer, step?: (what: string) => void): Promise<HomesteadMaterials> {
  const made = new Map<MaterialName, THREE.Material>();
  const textures: THREE.Texture[] = [];
  const shared = new Map<string, THREE.Texture>();
  // (the metals' environment: one small prefiltered room, made once)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  // (its render target kept, to let go of whole: disposing only its texture left the graphics texture behind, one each
  //  visit to the Homestead, TOTL 2026-12-13)
  const environmentTarget = pmrem.fromScene(room, 0.04);
  const environment = environmentTarget.texture;
  room.dispose();
  pmrem.dispose();

  /** A picture of the pack, at the World textures size; the three weaves' normal map is one picture, made once. */
  const picture = async (file: string, colour: boolean, tile: readonly [number, number]): Promise<THREE.Texture> => {
    // (the pack's PNG normal maps are WebP here; the weaves' three identical ones are one)
    const name = file.replace(/^textures\//, '').replace(/(cream|green|orange)_weave_normal/, 'weave_normal').replace(/\.png$/, '.webp');
    const key = `${name} ${tile.join('x')}`;
    const had = shared.get(key);
    if (had) return had;
    const texture = await sizedPictureAsync(`${base}homestead/textures/${name}`, 'world', (t) => {
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      // (the meshes' UVs are metres: one repeat every tileSize_m)
      t.repeat.set(1 / tile[0], 1 / tile[1]);
    });
    shared.set(key, texture);
    textures.push(texture);
    return texture;
  };

  for (const [name, r] of Object.entries(PACK.materials) as [PackName, Recipe][]) {
    step?.(r.name);
    const tile = r.tileSize_m ?? [1, 1];
    const m = new THREE.MeshStandardMaterial({
      name: `homestead ${name}`,
      color: new THREE.Color(r.color),
      roughness: r.roughness,
      metalness: r.metalness,
      ...(r.emissive ? { emissive: new THREE.Color(r.emissive), emissiveIntensity: r.emissiveIntensity ?? 1 } : {}),
      ...(r.transparent ? { transparent: true, opacity: r.opacity ?? 1, depthWrite: r.depthWrite ?? false } : {}),
    });
    if (r.map) m.map = await picture(r.map, true, tile);
    if (r.normalMap) {
      m.normalMap = await picture(r.normalMap, false, tile);
      m.normalScale.set(r.normalScale?.[0] ?? 1, r.normalScale?.[1] ?? 1);
    }
    // GLOW WITHOUT TONE MAPPING: GDM draws its maps without tone mapping (only the prologue's cave has it), and there a
    // glow at the pack's strength (2.0 for the neon) burns past white: the orange neon came out YELLOW (its lit colour
    // and its glow added up past full red and most of full green). So a glowing recipe glows at strength 1 (its own
    // emissive colour, exactly: the neon orange is the pack's #ff841d) and its lit colour is turned down to a tenth (a
    // diffuser's to half), so the light falling on it no longer washes the colour out. With tone mapping, as the pack.
    if (r.emissive && renderer.toneMapping === THREE.NoToneMapping) {
      m.emissiveIntensity = Math.min(1, m.emissiveIntensity);
      m.color.multiplyScalar(name === 'ceiling_diffuser' ? 0.5 : 0.1);
    }
    // (the metals reflect the shared room; the glossy ceramics and glass a little)
    if (r.metalness >= 0.5) { m.envMap = environment; m.envMapIntensity = REFLECTION.metal; }
    else if (r.roughness <= 0.4 && !r.emissive) { m.envMap = environment; m.envMapIntensity = REFLECTION.glossy; }
    made.set(name, m);
  }
  // (glass is drawn after everything solid: three.js sorts transparent meshes last)
  const std = (name: GameName, p: THREE.MeshStandardMaterialParameters): void => { made.set(name, new THREE.MeshStandardMaterial({ name: `homestead ${name}`, ...p })); };
  std('counterTop', { color: 0xd8cbb8, roughness: 0.3, metalness: 0.03, envMap: environment, envMapIntensity: REFLECTION.glossy });
  // (the ceiling: the pearl panel's own picture, facing down, lit a little by itself)
  const pearl = made.get('pearl_panel') as THREE.MeshStandardMaterial;
  std('ceiling', { color: 0xffffff, map: pearl.map, normalMap: pearl.normalMap, normalScale: pearl.normalScale.clone(), roughness: 0.55, emissive: new THREE.Color(0xa8a399), emissiveIntensity: 1 });
  std('grass', { color: 0x5d8f3c, roughness: 1 });
  std('meadow', { color: 0x6d9a45, roughness: 1 });
  std('hills', { color: 0x5f8a4a, roughness: 1 });
  std('soil', { color: 0x4b3424, roughness: 1 });
  std('leaf', { color: 0x3f7a2e, roughness: 0.9, flatShading: true });
  std('bark', { color: 0x6b4a32, roughness: 0.95 });
  std('orange', { color: 0xf28a1c, roughness: 0.6, emissive: new THREE.Color(0x3a1600), emissiveIntensity: 1 });
  std('mirror', { color: 0xc9d3da, roughness: 0.06, metalness: 0.3, envMap: environment, envMapIntensity: 1 });
  // (the bathroom's frosted window W10: the glass recipe, milkier, so it hides what is behind it)
  std('frosted', { color: 0xe6f1f3, roughness: 0.6, transparent: true, opacity: 0.9, depthWrite: false });
  made.set('display', new THREE.MeshBasicMaterial({ name: 'homestead display', map: farmDisplay(), toneMapped: false }));

  const all = [...made.values()];
  return {
    get: (name) => {
      const m = made.get(name);
      if (!m) throw new Error(`Homestead: no material '${name}'`);
      return m;
    },
    all,
    textures,
    dispose() {
      for (const m of all) m.dispose();
      for (const t of textures) t.dispose();
      ((made.get('display') as THREE.MeshBasicMaterial).map)?.dispose();
      environmentTarget.dispose();
    },
  };
}

/**
 * THE FARM TERMINAL'S AND THE MEDIA SCREEN'S PICTURE, drawn in code (nothing downloaded): a sky over rows of crops and an
 * orange sun, the hills behind, and a thin cyan read-out along its foot (Concept B's office screen shows its fields).
 * 256 x 144, about 0.2 MB on the graphics chip.
 */
function farmDisplay(): THREE.Texture {
  const w = 256, h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, h * 0.55);
  sky.addColorStop(0, '#5fb6f2'); sky.addColorStop(1, '#cfeaf7');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffb347'; g.beginPath(); g.arc(w * 0.78, h * 0.22, 14, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#7fa66a'; g.beginPath(); g.moveTo(0, h * 0.55);
  for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.5 - 10 * Math.sin(x * 0.04) - 6 * Math.sin(x * 0.11));
  g.lineTo(w, h * 0.6); g.lineTo(0, h * 0.6); g.fill();
  // (the fields: rows of crops narrowing toward the hills)
  for (let r = 0; r < 9; r++) {
    const y0 = h * 0.55 + r * r * 1.1 + r * 3, y1 = y0 + 2 + r * 0.8;
    g.fillStyle = r % 2 ? '#4e8c2f' : '#7fbf3f';
    g.fillRect(0, y0, w, y1 - y0 + 3);
  }
  g.fillStyle = 'rgba(56, 217, 250, 0.85)'; g.fillRect(8, h - 10, w * 0.55, 3);
  g.fillStyle = 'rgba(255, 155, 40, 0.9)'; g.fillRect(w * 0.6, h - 10, w * 0.3, 3);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
