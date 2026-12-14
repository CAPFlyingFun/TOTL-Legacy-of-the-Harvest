/* =====================================================================
   Models — ChatGPT's GLB units plus procedural 3D for everything else.
   ---------------------------------------------------------------------
   • GLBs are loaded ONCE, then cloned. Clones share geometry + materials
     (cheap); each clone only owns its own position/rotation.
   • Procedural bases: a 3D plinth with the approved top-down base sprite
     on its roof, so top view looks like the artwork and the tactical
     view gets real height.
   • Every unit gets a soft blob shadow and a team ring instead of real
     shadow casting (real shadows are expensive on phones).

   Models are Y-up with +Z forward. Our "up the field" is -Z, so a facing
   of 0 means rotation.y = PI.
   ===================================================================== */
import * as THREE from 'three';
import { ZF } from './construct';
import { buildTower, isTowerShared } from './towerModel';
import { own, ownAllBut } from './release';
import { TOWER_LOCAL } from '../sim/tower';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CONFIG, TEAM, type TeamId } from '../sim/config';

/**
 * v0.3.44 base canopy: the floor's height (characters step up onto it) and the roof's underside.
 * v0.3.46: floor and roof thicknesses swapped — a thin 5-unit floor and a thick 14-unit roof;
 * the canopy's top stays at 105 as before.
 */
export const BASE_FLOOR_H = 5;
export const BASE_ROOF_T = 14;
export const BASE_ROOF_Y = 105 - BASE_ROOF_T;   // 91: floor + John (~67) + headroom

export type UnitKind = 'commander' | 'infantry' | 'buzz-saw';
const TEAM_NAME: Record<number, string> = { [TEAM.ORANGE]: 'orange', [TEAM.LETTUCE]: 'lettuce' };

/** On-screen size of each model in world units (1 tile = 14). Undecided values. */
const MODEL_SIZE: Record<UnitKind, { height?: number; width?: number }> = {
  commander: { height: 62 },  // ~4.4 tiles tall
  infantry: { height: 48 },
  'buzz-saw': { width: 44 }
};

export const TEAM_COLORS: Record<number, { main: number; glow: number }> = {
  [TEAM.ORANGE]: { main: 0xff9d2b, glow: 0xffb94a },
  [TEAM.LETTUCE]: { main: 0x8ce548, glow: 0x9ae955 }
};

export class ModelLibrary {
  private sources = new Map<string, THREE.Object3D>();
  private textures = new Map<string, THREE.Texture>();
  private shared = {
    shadowGeo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    shadowMat: null as THREE.MeshBasicMaterial | null,
    ringGeo: new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2),
    ringMats: new Map<number, THREE.MeshBasicMaterial>()
  };
  ready = false;
  failed: string[] = [];

  /** Load all GLBs and sprite textures. Missing files fall back to simple shapes. */
  async load(baseUrl: string, onProgress?: (done: number, total: number) => void): Promise<void> {
    const loader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();
    const jobs: Promise<void>[] = [];
    let done = 0;
    const kinds: UnitKind[] = ['commander', 'infantry', 'buzz-saw'];
    const total = kinds.length * 2 + 2;
    const tick = () => onProgress?.(++done, total);

    for (const team of [TEAM.ORANGE, TEAM.LETTUCE]) {
      for (const kind of kinds) {
        const key = `${TEAM_NAME[team]}-${kind}`;
        jobs.push(loader.loadAsync(`${baseUrl}assets/models/${key}.glb`)
          .then(gltf => { this.sources.set(key, this.normalize(gltf.scene, kind)); })
          .catch(() => { this.failed.push(key); })
          .finally(tick));
      }
      const tkey = `${TEAM_NAME[team]}-base`;
      jobs.push(texLoader.loadAsync(`${baseUrl}assets/sprites/${TEAM_NAME[team]}/base.webp`)
        .then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; this.textures.set(tkey, t); })
        .catch(() => { this.failed.push(tkey); })
        .finally(tick));
    }
    await Promise.all(jobs);
    this.ready = true;
  }

  /** Scale a loaded model to its game size and sit it on the ground. */
  private normalize(root: THREE.Object3D, kind: UnitKind): THREE.Object3D {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const want = MODEL_SIZE[kind];
    const s = want.height ? want.height / size.y : want.width! / Math.max(size.x, size.z);
    root.scale.setScalar(s);
    root.position.y = -box.min.y * s;
    root.traverse(o => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'emissiveIntensity' in m && m.emissive && m.emissive.getHex() !== 0) m.emissiveIntensity = Math.max(1, m.emissiveIntensity);
    });
    const wrap = new THREE.Group();
    wrap.add(root);
    return wrap;
  }

  private shadowMat(): THREE.MeshBasicMaterial {
    if (!this.shared.shadowMat) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d')!;
      const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      this.shared.shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    }
    return this.shared.shadowMat;
  }

  private ringMat(team: TeamId): THREE.MeshBasicMaterial {
    let m = this.shared.ringMats.get(team);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team].glow, transparent: true, opacity: 0.9, depthWrite: false });
      this.shared.ringMats.set(team, m);
    }
    return m;
  }

  /** A unit: model (or fallback) + blob shadow + optional team ring. */
  createUnit(kind: UnitKind, team: TeamId, opts: { ring?: boolean } = {}): THREE.Group {
    const g = new THREE.Group();
    g.name = `${TEAM_NAME[team]}-${kind}`;
    const radius = kind === 'buzz-saw' ? 24 : kind === 'commander' ? 22 : 17;

    const shadow = new THREE.Mesh(this.shared.shadowGeo, this.shadowMat());
    shadow.scale.set(radius * 2.4, 1, radius * 2.4);
    shadow.position.y = 1;
    shadow.renderOrder = 1;
    g.add(shadow);

    if (opts.ring) {
      const ring = new THREE.Mesh(this.shared.ringGeo, this.ringMat(team));
      ring.scale.setScalar(radius * 1.15);
      ring.position.y = 1.5;
      ring.renderOrder = 2;
      g.add(ring);
    }

    const src = this.sources.get(`${TEAM_NAME[team]}-${kind}`);
    const body = src ? src.clone(true) : this.fallback(kind, team);
    body.name = 'body';
    g.add(body);
    g.userData = { kind, radius, phase: Math.random() * 6.28 };
    return g;
  }

  /** Simple stand-in if a GLB failed to load (keeps the game playable). */
  private fallback(kind: UnitKind, team: TeamId): THREE.Object3D {
    const mat = new THREE.MeshStandardMaterial({ color: TEAM_COLORS[team].main, roughness: 0.5 });
    if (kind === 'buzz-saw') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 10, 16), mat);
      m.position.y = 6;
      return own(m, m.geometry, mat);
    }
    const h = MODEL_SIZE[kind].height!;
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(h * 0.22, h * 0.5, 4, 10), mat);
    m.position.y = h / 2;
    return own(m, m.geometry, mat);   // (v0.3.104 let go with its match)
  }

  /** Procedural 6 x 6 base: plinth + approved base art on top + corner pylons. */
  /**
   * v0.3.44: the base is a CANOPY — the raised floor and corner pillars as
   * before, the pillars now reach up to a roof (BASE_ROOF_Y) high enough for
   * a character standing on the floor (BASE_FLOOR_H) to walk underneath.
   * The roof carries the team badge on top (seen from above) and is named
   * 'roof' so the battlefield can fade it when your character is under it.
   */
  createBase(team: TeamId, w: number, h: number, merge = true): THREE.Group {
    const g = new THREE.Group();
    g.name = `${TEAM_NAME[team]}-base`;
    const sx = w * CONFIG.grid.tile, sz = h * CONFIG.grid.tile, height = BASE_FLOOR_H;

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(sx, height, sz),
      new THREE.MeshStandardMaterial({ color: 0x24384a, roughness: 0.55, metalness: 0.45 })
    );
    plinth.position.y = height / 2;
    g.add(plinth);

    const tex = this.textures.get(`${TEAM_NAME[team]}-base`);
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(sx * 1.02, sz * 1.02).rotateX(-Math.PI / 2),
      tex ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08 })
          : new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team].main })
    );
    top.position.y = height + 0.3;
    g.add(top);

    // Corner pylons with glowing caps (one geometry + one material each, reused)
    // v0.3.44: they now reach the roof (was 22 tall); the glow cap sits where it was, a second at the top
    // (v0.3.91 construct.ts: each pylon stops inside its top cap, and the cap a few mm under the roof: no two faces in
    //  the plane under the roof, seen when the roof fades over your character)
    const pylonH = BASE_ROOF_Y - height - 2;
    const pylonGeo = new THREE.BoxGeometry(11, pylonH, 11);
    const capGeo = new THREE.BoxGeometry(12, 4, 12);
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.5, metalness: 0.5 });
    const capMat = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team].glow });
    // (v0.3.92: the rear corner's pylon gives way to the tower's elevator shaft)
    const mir = team === TEAM.ORANGE ? 1 : -1;
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (cx === -mir && cz === mir) continue;
      const px = cx * (sx / 2 - 7), pz = cz * (sz / 2 - 7);
      const pylon = new THREE.Mesh(pylonGeo, pylonMat);
      pylon.position.set(px, height + pylonH / 2, pz);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(px, height + 24, pz);
      const capTop = new THREE.Mesh(capGeo, capMat);
      capTop.position.set(px, BASE_ROOF_Y - 2 - ZF.gap(ZF.PANEL), pz);
      g.add(pylon, cap, capTop);
    }

    // the roof: a dark slab with a glowing team-colour rim and the badge on top
    const roof = new THREE.Group();
    roof.name = 'roof';
    const slabMat = new THREE.MeshStandardMaterial({ color: 0x24384a, roughness: 0.55, metalness: 0.45, transparent: true });
    // (v0.3.92: the slab is built round the elevator shaft's hole, in the tower's frame: turned round for Lettuce)
    const slab = new THREE.Group(); slab.rotation.y = mir > 0 ? 0 : Math.PI;
    const S = TOWER_LOCAL.shaft, hx = (sx + 6) / 2, hz = (sz + 6) / 2;
    for (const [x0, x1, z0, z1] of [[-hx, hx, -hz, S.z0], [S.x1, hx, S.z0, hz], [-hx, S.x0, S.z0, hz], [S.x0, S.x1, S.z1, hz]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, BASE_ROOF_T, z1 - z0), slabMat);
      b.position.set((x0 + x1) / 2, BASE_ROOF_Y + BASE_ROOF_T / 2, (z0 + z1) / 2);
      slab.add(b);
    }
    const rimMat = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team].glow, transparent: true });
    const rimGeoX = new THREE.BoxGeometry(sx + 8, 3, 2), rimGeoZ = new THREE.BoxGeometry(2, 3, sz + 6);   // (v0.3.91: the side rims end where the end rims begin: no overlapping corners)
    for (const s of [-1, 1]) {
      const a = new THREE.Mesh(rimGeoX, rimMat); a.position.set(0, BASE_ROOF_Y + BASE_ROOF_T / 2, s * (sz / 2 + 4));
      const b = new THREE.Mesh(rimGeoZ, rimMat); b.position.set(s * (sx / 2 + 4), BASE_ROOF_Y + BASE_ROOF_T / 2, 0);
      roof.add(a, b);
    }
    // (v0.3.92: the team badge now tops the command tower, the HQ's highest roof)
    const badgeMat = tex ? new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08 })
      : new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team].main, transparent: true });
    roof.add(slab);
    roof.userData.mats = [slabMat, rimMat];
    g.add(roof);
    // v0.3.92 THE COMMAND TOWER above it (render/towerModel.ts), in its own frame (turned round for Lettuce)
    const tower = buildTower({ team, roofTop: BASE_ROOF_Y + BASE_ROOF_T, badge: badgeMat, merge });
    tower.rotation.y = mir > 0 ? 0 : Math.PI;
    g.add(tower);
    // v0.3.104 everything this HQ made for itself is its own, let go with it (render/release.ts): its canopy's and
    //   tower's geometries and materials; the tower's shared parts and the base art's texture are kept
    ownAllBut(g, isTowerShared);
    return g;
  }
}

/** Simple procedural motion until the models get skeletal animation. */
export function animateUnit(u: THREE.Object3D, t: number): void {
  const body = u.getObjectByName('body');
  if (!body) return;
  const ph = u.userData.phase || 0;
  if (u.userData.kind === 'buzz-saw') body.rotation.y = t * 6 + ph;
  else if (u.userData.walk) body.position.y = Math.abs(Math.sin(t * 9 + ph)) * 3.2; // walking stride
  else body.position.y = Math.abs(Math.sin(t * 2.2 + ph)) * 1.4; // gentle idle bob
}
