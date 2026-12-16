/* =====================================================================
   characters.html — the isolated preview of the human characters.
   ---------------------------------------------------------------------
   Nothing of the match runs here: a floor, a few characters moving round
   circles at a chosen speed, aiming and firing with the REAL weapon timers
   (sim/weapon.ts, so a magazine empties and reloads as in a match), and
   the readout a phone test needs (frame time, draw calls, triangles,
   graphics memory estimate).

   For scripts: window.charPreview (hold, step, set, picture, stats).
   ===================================================================== */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HumanLibrary, type HumanId } from './characters/library';
import { HumanCharacter } from './characters/humanCharacter';
import { teamPalette, UNITS_PER_METRE, type HumanPalette } from './characters/humanMath';
import { pixelsPerMetre } from './render/humanUnits';
import { Weapon } from './sim/weapon';
import { CONFIG } from './sim/config';
import { cleanAppearance, type Appearance } from './characters/appearance/appearance';

interface Options {
  count: number; who: 'mix' | HumanId; pregnant: boolean; belly: number; weapon: string;
  speed: number | 'sim'; aim: 'center' | 'move' | 'sweep'; fire: boolean;
  view: 'top' | 'tactical' | 'close' | 'free'; zoom: number; lod: 'auto' | 'near' | 'far';
  /** a palette for every character instead of its team's (tests) */
  palette: HumanPalette | null;
}
const opts: Options = { count: 2, who: 'mix', pregnant: false, belly: 0, weapon: 'rapidGun', speed: 'sim', aim: 'center', fire: true, view: 'tactical', zoom: 1, lod: 'auto', palette: null };
const asked = new URLSearchParams(location.search);
for (const [k, v] of asked) {
  if (!(k in opts)) continue;
  const cur = (opts as unknown as Record<string, unknown>)[k];
  (opts as unknown as Record<string, unknown>)[k] = typeof cur === 'number' ? Number(v) : typeof cur === 'boolean' ? v === 'on' || v === 'true' : v === 'sim' && k === 'speed' ? 'sim' : k === 'speed' ? Number(v) : v;
}

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x081523);
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
const scene = new THREE.Scene();
{ // TOTL's lights: a small studio environment, a hemisphere and one sun, no shadow maps
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x1c2b3a, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  sun.position.set(-500, 1200, 400);
  scene.add(sun);
}
// the floor: dark tiles, TOTL's 14-unit grid
{
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#10263a'; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = '#1d3a55'; x.lineWidth = 2; x.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1200 / CONFIG.grid.tile, 1200 / CONFIG.grid.tile); t.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t }));
  scene.add(floor);
}
const target = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 3, 24), new THREE.MeshBasicMaterial({ color: 0xffe14a }));
target.position.y = 1.5;
scene.add(target);

const top = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
const persp = new THREE.PerspectiveCamera(40, 1, 1, 6000);
let camera: THREE.Camera = persp;

const library = new HumanLibrary(import.meta.env.BASE_URL);
const shadow = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!; const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return { geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material: new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }) };
})();

interface Runner { ch: HumanCharacter; team: number; weapon: Weapon; centre: THREE.Vector2; phase: number; radius: number; x: number; y: number; aim: number }
let runners: Runner[] = [];
let clock = 0;
/** v0.3.103 characters a script stood here with an appearance (`charPreview.stand`): still, facing `aim` */
const standing: { ch: HumanCharacter; x: number; y: number; aim: number; ppm?: number | null; detail?: number; sharp?: boolean }[] = [];

/** who and which team the i-th character is: both genders on both teams */
function castOf(i: number): { who: HumanId; team: number } {
  const team = i % 2 === 0 ? 1 : 2;
  const who: HumanId = opts.who !== 'mix' ? opts.who : (['mary', 'john', 'john', 'mary'] as const)[i % 4];
  return { who, team };
}

async function rebuild(): Promise<void> {
  for (const r of runners) r.ch.dispose();
  runners = [];
  const cast = Array.from({ length: opts.count }, (_, i) => castOf(i));
  await Promise.all([...new Set(cast.map((c) => c.who))].map((w) => library.load(w)));
  const ring = opts.count <= 1 ? 0 : opts.count <= 2 ? 70 : opts.count <= 6 ? 140 : 190;
  cast.forEach((c, i) => {
    const a = (i / Math.max(1, opts.count)) * Math.PI * 2;
    const ch = new HumanCharacter(library.get(c.who)!, { palette: opts.palette ?? teamPalette(c.team), pregnant: opts.pregnant, belly: opts.belly, weapon: opts.weapon }, shadow);
    scene.add(ch.root);
    runners.push({ ch, team: c.team, weapon: new Weapon(opts.weapon), centre: new THREE.Vector2(Math.cos(a) * ring, Math.sin(a) * ring), phase: a, radius: 45, x: 0, y: 0, aim: 0 });
  });
  frame(0);
}

/** the speed in room units a second */
function unitsPerSecond(): number { return opts.speed === 'sim' ? CONFIG.commander.speed : opts.speed * UNITS_PER_METRE; }

/** the free camera (scripts): from, at and field of view, room units */
const free = { from: new THREE.Vector3(150, 60, 150), at: new THREE.Vector3(0, 38, 0), fov: 30 };
function placeCamera(): void {
  const w = innerWidth, h = innerHeight, aspect = w / h;
  if (opts.view === 'free') {
    persp.aspect = aspect; persp.fov = free.fov; persp.updateProjectionMatrix();
    persp.position.copy(free.from); persp.lookAt(free.at);
    camera = persp;
  } else if (opts.view === 'top') {
    const half = 330 / opts.zoom;
    top.left = -half * Math.min(1, aspect); top.right = half * Math.min(1, aspect);
    top.top = half / Math.max(1, aspect); top.bottom = -half / Math.max(1, aspect);
    top.position.set(0, 2000, 0); top.up.set(0, 0, -1); top.lookAt(0, 0, 0); top.updateProjectionMatrix();
    camera = top;
  } else if (opts.view === 'tactical') {
    persp.aspect = aspect; persp.fov = 40; persp.updateProjectionMatrix();
    const dist = (aspect < 1 ? 1500 : 900) / opts.zoom;
    persp.position.set(0, dist * Math.sin(1.0), dist * Math.cos(1.0)); persp.lookAt(0, 0, 0);
    camera = persp;
  } else {
    const r = runners[0];
    persp.aspect = aspect; persp.fov = 35; persp.updateProjectionMatrix();
    const px = r ? r.x : 0, py = r ? r.y : 0, d = 150 / opts.zoom;
    persp.position.set(px + d * 0.8, 70, py + d * 0.75); persp.lookAt(px, 38, py);
    camera = persp;
  }
  camera.updateMatrixWorld(true);
}

let held = false;
const timing = { updateMs: 0, renderMs: 0 };
function frame(dt: number): void {
  clock += dt;
  const ups = unitsPerSecond();
  const t0 = performance.now();
  for (const r of runners) {
    // round its own circle at the speed asked
    if (ups > 0) r.phase += (ups / r.radius) * dt;
    r.x = r.centre.x + Math.cos(r.phase) * r.radius;
    r.y = r.centre.y + Math.sin(r.phase) * r.radius;
    const moveFacing = Math.atan2(-Math.sin(r.phase), Math.cos(r.phase));   // (the circle's way, as a TOTL facing: atan2(vx, -vy))
    r.aim = opts.aim === 'center' ? Math.atan2(0 - r.x, -(0 - r.y)) : opts.aim === 'move' ? (ups > 0 ? moveFacing : r.aim) : clock * 0.9;
    // the real weapon timers
    r.weapon.tick(dt);
    let shot = false;
    if (opts.fire && r.weapon.canFire()) { r.weapon.consume(false); shot = true; }
    const ppm = opts.lod === 'near' ? null : opts.lod === 'far' ? 0 : pixelsPerMetre(r.x, r.y, camera, innerWidth, innerHeight);
    r.ch.update({ dt, x: r.x, y: r.y, aim: r.aim, shot, reload: r.weapon.reloading ? r.weapon.reloadProgress : null, pixelsPerMetre: ppm });
  }
  for (const s of standing) s.ch.update({ dt, x: s.x, y: s.y, aim: s.aim, shot: false, reload: null, ...(s.detail !== undefined ? { detail: s.detail } : {}), pixelsPerMetre: s.ppm !== undefined ? s.ppm : opts.lod === 'near' ? null : opts.lod === 'far' ? 0 : pixelsPerMetre(s.x, s.y, camera, innerWidth, innerHeight) });
  const t1 = performance.now();
  placeCamera();
  renderer.render(scene, camera);
  const t2 = performance.now();
  timing.updateMs += ((t1 - t0) - timing.updateMs) * 0.1;
  timing.renderMs += ((t2 - t1) - timing.renderMs) * 0.1;
}

/** A rough graphics-memory estimate (MB): every geometry's attributes and morph table, every picture with its mipmaps. */
function gpuEstimate(): { geometryMb: number; textureMb: number } {
  const geos = new Set<THREE.BufferGeometry>(), texs = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    geos.add(mesh.geometry);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) texs.add(v as THREE.Texture);
    }
  });
  let g = 0;
  for (const geo of geos) {
    for (const a of Object.values(geo.attributes)) g += (a as THREE.BufferAttribute).array.byteLength;
    if (geo.index) g += geo.index.array.byteLength;
    const morph = geo.morphAttributes.position?.length ?? 0;
    // three's morph table: RGBA float texels, one per point per target per morphed attribute (position, normal)
    if (morph) g += geo.attributes.position.count * morph * (geo.morphAttributes.normal ? 2 : 1) * 16;
  }
  let t = 0;
  for (const tex of texs) {
    const img = tex.image as { width?: number; height?: number } | undefined;
    if (img?.width && img.height) t += img.width * img.height * 4 * (tex.generateMipmaps ? 4 / 3 : 1);
  }
  t += library.get('mary') ? 1024 * 1024 * 4 / 3 : 0;   // (the palette masks: shader uniforms, not material maps; one channel)
  t += library.get('john') ? 1024 * 1024 * 4 / 3 : 0;
  return { geometryMb: g / 1048576, textureMb: t / 1048576 };
}

function stats(): Record<string, unknown> {
  const info = renderer.info, mem = gpuEstimate();
  return {
    characters: runners.length, drawCalls: info.render.calls, triangles: info.render.triangles,
    geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? 0,
    updateMs: +timing.updateMs.toFixed(2), renderMs: +timing.renderMs.toFixed(2),
    gpuGeometryMb: +mem.geometryMb.toFixed(1), gpuTextureMb: +mem.textureMb.toFixed(1), downloadedMb: +(library.loadedBytes / 1048576).toFixed(2),
    shown: runners.slice(0, 2).map((r) => ({ ...r.ch.shown })),
  };
}

// ---- the panel ----
const panel = document.getElementById('panel')!;
const statsEl = document.getElementById('stats')!;
function lightSegs(): void {
  panel.querySelectorAll<HTMLElement>('.seg').forEach((seg) => {
    const key = seg.dataset.key as keyof Options;
    let v = String(opts[key]);
    if (key === 'pregnant' || key === 'fire') v = opts[key] ? 'on' : 'off';
    seg.querySelectorAll<HTMLElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  });
  (document.getElementById('belly') as HTMLInputElement).value = String(opts.belly);
  document.getElementById('belly-out')!.textContent = opts.belly + '%';
  (document.getElementById('zoom') as HTMLInputElement).value = String(opts.zoom);
}
function set(patch: Partial<Options>): void {
  const before = { ...opts };
  Object.assign(opts, patch);
  if (opts.count !== before.count || opts.who !== before.who || opts.palette !== before.palette) void rebuild();
  else for (const r of runners) {
    r.ch.setLook({ pregnant: opts.pregnant, belly: opts.belly, weapon: opts.weapon });
    if (opts.weapon !== before.weapon) r.weapon = new Weapon(opts.weapon);
  }
  lightSegs();
}
panel.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  if (b.id === 'toggle') { panel.classList.toggle('hidden'); b.textContent = panel.classList.contains('hidden') ? '+' : '–'; return; }
  const key = (b.parentElement as HTMLElement).dataset.key as keyof Options | undefined, v = b.dataset.v;
  if (!key || v === undefined) return;
  const value = key === 'count' ? Number(v) : key === 'pregnant' || key === 'fire' ? v === 'on' : key === 'speed' ? (v === 'sim' ? 'sim' : Number(v)) : v;
  set({ [key]: value } as Partial<Options>);
});
document.getElementById('belly')!.addEventListener('input', (e) => set({ belly: Number((e.target as HTMLInputElement).value) }));
document.getElementById('zoom')!.addEventListener('input', (e) => set({ zoom: Number((e.target as HTMLInputElement).value) }));

function fit(): void { renderer.setSize(innerWidth, innerHeight, false); }
addEventListener('resize', fit);
fit();
lightSegs();

let last = performance.now(), shownAt = 0;
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!held) frame(dt);
  if (now - shownAt > 400) {
    shownAt = now;
    const s = stats();
    statsEl.textContent = `${s.characters} characters · ${s.drawCalls} draws\n${(s.triangles as number).toLocaleString()} triangles\nupdate ${s.updateMs} ms · render ${s.renderMs} ms\nGPU ~${s.gpuGeometryMb} MB mesh + ${s.gpuTextureMb} MB pictures\ndownloaded ${s.downloadedMb} MB\n${runners[0] ? `${runners[0].ch.shown.clip} ×${runners[0].ch.shown.timeScale.toFixed(2)} · twist ${runners[0].ch.shown.twistDeg}° · ${runners[0].ch.shown.near ? 'near' : 'far'}${runners[0].ch.shown.reloadStage ? ' · reload ' + runners[0].ch.shown.reloadStage : ''}` : ''}`;
  }
  requestAnimationFrame(loop);
}
rebuild().then(() => {
  (window as unknown as Record<string, unknown>).charPreview = {
    THREE, renderer, scene, opts, runners: () => runners, library,
    hold: (on: boolean) => { held = on; },
    /** run `frames` frames of `dt` seconds, drawing each (the last one shown) */
    step: (frames: number, dt = 1 / 30) => { for (let k = 0; k < frames; k++) frame(dt); return stats(); },
    set: async (patch: Partial<Options>) => { set(patch); await new Promise((r) => setTimeout(r, 0)); await rebuildDone(); },
    picture: () => { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/jpeg', 0.9); },
    stats,
    camera: () => camera,
    /** v0.3.103 stand a character with an appearance (GDM's form) at (x, y), facing `aim`; its HumanCharacter back */
    stand: async (who: HumanId, appearance: Partial<Appearance> | null, x = 0, y = 0, aim = Math.PI, palette?: string, body: { belly?: number; pregnant?: boolean; live?: boolean; place?: 'home' | 'combat' } = {}) => {
      // (v0.3.127 tests: her belly, pregnancy and the live body too)
      const asset = await library.load(who, !!body.live);
      const a = appearance ? cleanAppearance(appearance, who === 'john') : null;
      const ch = new HumanCharacter(asset, { palette: palette ?? teamPalette(1), pregnant: !!body.pregnant, belly: body.belly ?? 0, weapon: opts.weapon, appearance: a, place: body.place }, shadow);
      scene.add(ch.root);
      ch.faceAll(aim);
      standing.push({ ch, x, y, aim });
      return ch;
    },
    /** v0.3.127 the clothing library's outfits in memory now (outfits/outfitWear.ts) */
    outfitsLoaded: () => import('./characters/outfits/outfitWear').then((m) => m.outfitsLoaded()),
    /** v0.3.127 a standing character drawn as if this many pixels a metre (its detail level; null: the highest; undefined: by the camera) */
    detail: (ch: HumanCharacter, ppm: number | null | undefined, detail?: number) => { const s = standing.find((x) => x.ch === ch); if (s) { s.ppm = ppm; s.detail = detail; } },
    clearStanding: () => { for (const s of standing) s.ch.dispose(); standing.length = 0; },
    /** the free camera: from (x, height, y) at (x, height, y), field of view */
    look: (from: number[], at: number[], fov = 30) => { opts.view = 'free'; free.from.fromArray(from); free.at.fromArray(at); free.fov = fov; },
  };
  requestAnimationFrame(loop);
}).catch((e) => { statsEl.textContent = String(e?.stack ?? e); (window as unknown as Record<string, unknown>).charPreviewError = String(e?.stack ?? e); });

/** wait until a rebuild asked for has finished (the loads are cached, so this is quick) */
async function rebuildDone(): Promise<void> {
  for (let i = 0; i < 200 && runners.length !== opts.count; i++) await new Promise((r) => setTimeout(r, 25));
}
