/* =====================================================================
   v0.3.59 THE PRE-BATTLE SCREEN'S 3D (Joshua's three designs × portrait /
   landscape, ChatGPT's write-up): the competitors of the match about to
   start, standing on the chosen picture.

   No copies: the match's OWN characters (HumanUnits: their model, team
   catsuit, hair, look, pregnancy and belly, weapon) are lent to this scene
   for the moment it is drawn, then put straight back where they were. The
   same renderer, the same canvas (moved over the loading screen while it
   shows: matchLoading.ts / battlefield.ts), the game's own frame loop: one
   picture a frame, never two.

   The picture: the background (cover-fitted, never stretched: the same
   framing as the loading screen's CSS art under it), Team Orange on the left
   and Team Lettuce on the right turned a little to each other, guns carried
   low, an orange rim light from the left, a green one from the right, cyan
   from the middle, soft contact shadows (their own). The camera is placed so
   their feet stand on each picture's floor at its horizon (STAND below).
   Cinematic (Settings): a slow push-in, the background zooming with it
   (v0.3.65: exactly, about the horizon; no sideways sway: they slid).

   Made for more later (2v2, more teams, faces and names, the league…):
   `draw` takes any number of competitors by team, spread across each side.
   ===================================================================== */
import * as THREE from 'three';
import { UNITS_PER_METRE } from '../characters/humanMath';

export type PreDesign = 'championship' | 'rival' | 'arch';
export type PreBg = 'random' | PreDesign;
export type Orient = 'portrait' | 'landscape';
export const PRE_DESIGNS: readonly PreDesign[] = ['championship', 'rival', 'arch'];
export const PRE_NAMES: Record<PreDesign, string> = { championship: 'Championship', rival: 'Rival Showdown', arch: 'A.R.C.H. Briefing' };
/** the picture for a design and orientation (public/assets/prebattle, kept on the device by the app's own cache) */
export const preUrl = (d: PreDesign, o: Orient): string => `assets/prebattle/${d}-${o}.webp`;
export const orientOf = (w: number, h: number): Orient => (h > w ? 'portrait' : 'landscape');

/**
 * GAME TUNING: where the competitors stand on each picture (shares of the SCREEN, 0 = top / left):
 *   feet     their feet, from the top
 *   tall     a 1.7 m competitor's height
 *   horizon  the picture's horizon (its floor's vanishing line): sets how high the camera is, so the floor matches
 *   apart    between the two sides' centres, a share of the screen's width
 *   turn     how far each turns in to the other (radians)
 */
export interface Stand { feet: number; tall: number; horizon: number; apart: number; turn: number }
export const STAND: Record<PreDesign, Record<Orient, Stand>> = {
  championship: {
    portrait: { feet: 0.735, tall: 0.33, horizon: 0.5, apart: 0.5, turn: 0.7 },
    landscape: { feet: 0.87, tall: 0.6, horizon: 0.47, apart: 0.58, turn: 0.7 }
  },
  rival: {
    portrait: { feet: 0.735, tall: 0.33, horizon: 0.55, apart: 0.5, turn: 0.7 },
    landscape: { feet: 0.87, tall: 0.6, horizon: 0.5, apart: 0.58, turn: 0.7 }
  },
  arch: {
    portrait: { feet: 0.735, tall: 0.33, horizon: 0.6, apart: 0.5, turn: 0.7 },
    landscape: { feet: 0.87, tall: 0.6, horizon: 0.58, apart: 0.58, turn: 0.7 }
  }
};
/** GAME TUNING: the cinematic push-in (how much closer by the end, over how many seconds; the background zooms with it) */
export const PRE_CINE = { push: 0.05, over: 8 } as const;

const U = UNITS_PER_METRE, HEIGHT = 1.7, FOV = 30;
const ease = (t: number) => t * t * (3 - 2 * t);

/** One competitor lent to the picture. */
export interface PreCompetitor { root: THREE.Object3D; team: number }

export class PreBattleStage {
  /** true while the pre-battle screen draws in the game's place */
  on = false;
  private design: PreDesign = 'championship';
  private cine = true;
  private t = 0;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1 * U, 60 * U);
  private readonly tex: Partial<Record<Orient, THREE.Texture>> = {};
  private readonly loading = new Set<string>();
  /** the tuning table (live, for the Developer console) */
  readonly table = STAND;
  /** the picture for this orientation is in (the screen shows the 3D only then: the CSS art under it otherwise) */
  ready = false;
  /** competitors drawn in the last frame */
  shown = 0;
  private readonly saved: { parent: THREE.Object3D | null; p: THREE.Vector3; r: THREE.Euler }[] = [];

  constructor(environment: THREE.Texture | null) {
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.35;
    const m = (x: number, y: number, z: number) => new THREE.Vector3(x * U, y * U, z * U);
    const add = (l: THREE.DirectionalLight, at: THREE.Vector3) => {
      l.position.copy(at); l.target.position.copy(m(0, 1, 0)); l.layers.enableAll(); this.scene.add(l, l.target);
    };
    const sky = new THREE.HemisphereLight(0xdfe9ff, 0x1d2a38, 0.9);
    sky.layers.enableAll();
    this.scene.add(sky);
    add(new THREE.DirectionalLight(0xfff3e4, 1.5), m(0.6, 3, 5));       // key, from the front
    add(new THREE.DirectionalLight(0xff8a2a, 3.2), m(-5, 2.4, -2.5));    // Team Orange's rim, from the left
    add(new THREE.DirectionalLight(0x84ff4e, 3.2), m(5, 2.4, -2.5));     // Team Lettuce's rim, from the right
    add(new THREE.DirectionalLight(0x4fe3ff, 1.4), m(0, 4.5, -4));       // A.R.C.H. cyan, from the middle
    this.camera.layers.enableAll();
  }

  /** Start showing a design (the same one through any rotation). */
  begin(design: PreDesign, cinematic: boolean): void {
    this.design = design; this.cine = cinematic; this.t = 0; this.on = true;
    for (const k of Object.keys(this.tex) as Orient[]) { this.tex[k]?.dispose(); delete this.tex[k]; }
    this.loading.clear();
    this.ready = false;
  }
  /** Stop: the pictures let go (the characters were never kept). */
  end(): void {
    this.on = false; this.ready = false; this.shown = 0;
    for (const k of Object.keys(this.tex) as Orient[]) { this.tex[k]?.dispose(); delete this.tex[k]; }
    this.scene.background = null;
  }

  /** the picture for this orientation: loaded once, when first wanted */
  private picture(o: Orient): THREE.Texture | null {
    const have = this.tex[o];
    if (have) return have;
    const url = preUrl(this.design, o);
    if (!this.loading.has(url)) {
      this.loading.add(url);
      const d = this.design;
      new THREE.TextureLoader().load(url, (t) => {
        if (!this.on || d !== this.design) { t.dispose(); return; }
        t.colorSpace = THREE.SRGBColorSpace;
        t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
        this.tex[o] = t;
      }, undefined, () => { /* the CSS art stays */ });
    }
    return null;
  }

  /** where a design's competitors stand at this size (for the name plates: matchLoading.ts) */
  static stand(design: PreDesign, w: number, h: number): Stand { return STAND[design][orientOf(w, h)]; }

  /**
   * Draw the picture with these competitors (the renderer's whole canvas). Returns false when it couldn't (the game
   * draws as usual then).
   */
  draw(r: THREE.WebGLRenderer, list: readonly PreCompetitor[], dt: number): boolean {
    if (!this.on) return false;
    const size = r.getSize(new THREE.Vector2()), W = size.x, H = size.y;
    if (!W || !H) return false;
    this.t += dt;
    const o = orientOf(W, H), st = STAND[this.design][o], tex = this.picture(o);
    this.ready = !!tex;
    const k = this.cine ? ease(Math.min(1, this.t / PRE_CINE.over)) : 0;
    // the background, cover-fitted (and easing in a little with the cinematic camera)
    if (tex) {
      const img = tex.image as { width: number; height: number }, ia = img.width / img.height, va = W / H;
      // (v0.3.65: the background zooms exactly as the camera pushes in, so they stay on its floor: zoomed less, they
      //  slid across it)
      const zoom = 1 / (1 - PRE_CINE.push * k);
      // cover-fitted, then zoomed about the picture's horizon point (where the camera's push-in grows things from), so
      // the floor under their feet stays put
      const rx = va > ia ? 1 : va / ia, ry = va > ia ? ia / va : 1, ox = (1 - rx) / 2, oy = (1 - ry) / 2;
      const hv = 1 - st.horizon;   // (the horizon on the screen, from the bottom: texture v runs upward)
      tex.repeat.set(rx / zoom, ry / zoom);
      tex.offset.set(ox + 0.5 * (rx - rx / zoom), oy + hv * (ry - ry / zoom));
      this.scene.background = tex;
    } else this.scene.background = null;
    // the camera: a 1.7 m competitor `tall` of the screen, feet at `feet`, the floor's horizon at `horizon`
    const cam = this.camera, tn = Math.tan((FOV * Math.PI) / 360);
    const dist0 = HEIGHT / (2 * tn * st.tall), dist = dist0 * (1 - PRE_CINE.push * k);
    const eye = Math.max(0.2, (st.feet - st.horizon) * 2 * dist0 * tn);   // (v0.3.65: from where it started: the camera only moves forward, so their feet and the floor zoom together)
    const shift = st.horizon - 0.5;
    cam.aspect = W / H;
    cam.position.set(0, eye * U, dist * U);   // (v0.3.65: no sideways sway: it slid them ~60 px across the picture)
    cam.lookAt(cam.position.x, eye * U, 0);
    cam.setViewOffset(W, H, 0, -shift * H, W, H);
    cam.updateProjectionMatrix();
    // the competitors: each side's spread round its centre (one each in a 1v1)
    const half = (st.apart / 2) * 2 * (HEIGHT / (2 * tn * st.tall)) * tn * (W / H);
    const sides = new Map<number, PreCompetitor[]>();
    for (const c of list) (sides.get(c.team) ?? sides.set(c.team, []).get(c.team)!).push(c);
    const teams = [...sides.keys()].sort((a, b) => a - b);   // (TEAM.ORANGE = 1 left, TEAM.LETTUCE = 2 right)
    this.saved.length = 0;
    teams.forEach((team, ti) => {
      const side = teams.length === 1 ? 0 : ti === 0 ? -1 : 1, group = sides.get(team)!;
      group.forEach((c, i) => {
        const root = c.root;
        this.saved.push({ parent: root.parent, p: root.position.clone(), r: root.rotation.clone() });
        const spread = (i - (group.length - 1) / 2) * 0.75;
        if (group.length === 2) {
          // (v0.3.88 2v2: the first a little in from her place, the second just outside her and a step behind: side by
          //  side they were cut by the screen's edge or ran into the other team's)
          const out = side || 1;
          root.position.set((side * half + (i === 0 ? -0.18 : 0.32) * out) * U, 0, (i === 0 ? 0 : -0.75) * U);
        } else root.position.set((side * half + spread * (side || 1)) * U, 0, -Math.abs(spread) * 0.6 * U);
        root.rotation.set(0, -side * st.turn, 0);
        this.scene.add(root);
      });
    });
    this.shown = list.length;
    r.info.reset();
    r.autoClear = false;
    r.clear();
    r.render(this.scene, cam);
    // ... and every competitor straight back where it was
    let n = 0;
    for (const team of teams) for (const c of sides.get(team)!) {
      const s = this.saved[n++];
      if (s.parent) s.parent.add(c.root); else this.scene.remove(c.root);
      // (her turn put back as the same Euler angles, not as a quaternion: a 160° turn read back from one comes out as
      //  "flip, 20°, flip", and her next frame sets only the 20° part: she faced the other way every other frame, her
      //  gun and arms flashing back and forth. v0.3.62)
      c.root.position.copy(s.p); c.root.rotation.copy(s.r);
      // (and her world positions with it: drawing her here left them in this picture's space, and her next frame read
      //  them: her gun flipped between two places every frame. v0.3.62)
      c.root.updateMatrixWorld(true);
      //  ... and her skin's bone matrices (drawing sets them; her body contact reads them next frame)
      c.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.update(); });
    }
    cam.clearViewOffset();
    return true;
  }
}
