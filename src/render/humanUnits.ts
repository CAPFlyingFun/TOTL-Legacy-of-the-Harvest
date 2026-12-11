/* =====================================================================
   HumanUnits — the commanders drawn as Mary and John (EXPERIMENTAL).
   ---------------------------------------------------------------------
   The connection between the match and the human characters. Reads the
   match every frame and never changes it: where each commander is
   (`drawPos`), its aim (`facing`), its weapon (id, shots, reload). The
   characters' look comes from the dev setting (humanSettings.ts); the
   palette from the TEAM; the weapon from the LOADOUT.

   While the setting is off, or the files are still loading, or they
   failed, nothing is drawn here and the robot commanders show as before
   (`active` says which). The robot models and their renderer are kept.
   ===================================================================== */
import * as THREE from 'three';
import type { Match } from '../sim/match';
import type { Commander } from '../sim/commander';
import type { HumanLibrary } from '../characters/library';
import type { HumanCharacter } from '../characters/humanCharacter';
import { teamPalette, UNITS_PER_METRE } from '../characters/humanMath';
import { clampBelly, loadHumanSettings, saveHumanSettings, type CompetitorLook, type HumanSettings } from '../characters/humanSettings';

/** v0.3.33: a change to the setting — each competitor's look is its own. */
export interface HumanSettingsPatch { on?: boolean; player?: Partial<CompetitorLook>; opponent?: Partial<CompetitorLook> }

/**
 * The human characters' code (their loader, skeleton copies, poses) is fetched only when the setting is first turned
 * on: with it off (the default) the game's own code is what it was.
 */
type HumanCode = { HumanLibrary: typeof import('../characters/library').HumanLibrary; HumanCharacter: typeof import('../characters/humanCharacter').HumanCharacter };
let humanCode: Promise<HumanCode> | null = null;
function loadHumanCode(): Promise<HumanCode> {
  return (humanCode ??= Promise.all([import('../characters/library'), import('../characters/humanCharacter')])
    .then(([a, b]) => ({ HumanLibrary: a.HumanLibrary, HumanCharacter: b.HumanCharacter })));
}

interface Entry { cm: Commander; ch: HumanCharacter; cooldown: number; ammo: number }

export class HumanUnits {
  /** the characters' files, loaded once (made when the setting is first turned on) */
  library: HumanLibrary | null = null;
  settings: HumanSettings = loadHumanSettings();
  private entries: Entry[] = [];
  /** v0.3.48 body contact for every character (Developer menu) */
  bodyContact = true;
  setBodyContact(on: boolean): void { this.bodyContact = on; for (const e of this.entries) e.ch.bodyContact = on; }
  private match: Match | null = null;
  /**
   * v0.3.56 (Phase 5) THE LIVE BODY: a pregnant woman's hidden Character Builder body, ONE at a time (liveSession.ts):
   * the competitor it is on, and the renderer it compiles with (set by the battlefield).
   */
  live: import('../characters/live/liveSession').LiveSession | null = null;
  renderer: THREE.WebGLRenderer | null = null;
  /** The competitor who gets the live body: you, when you play a pregnant woman; otherwise the other, if she is one. */
  liveFor(m: Match): Commander | null { return liveCompetitor(m, (cm) => this.lookOf(cm)); }
  private layer: THREE.Object3D | null = null;
  private building = 0;
  private readonly shadow: { geometry: THREE.BufferGeometry; material: THREE.Material };
  /** true while the humans are drawn (the robots then hide) */
  active = false;

  constructor(private readonly baseUrl: string) {
    this.shadow = { geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material: blobMaterial() };
  }

  /** MB of character files downloaded, and why loading failed (for the dev menu) */
  get loadedMb(): number { return (this.library?.loadedBytes ?? 0) / 1048576; }
  get failed(): readonly string[] { return this.library?.failed ?? []; }

  /** Change the setting (saved); the characters are made again for the match in play. */
  setSettings(s: HumanSettingsPatch): void {
    const was = this.settings;
    const fix = (l: CompetitorLook): CompetitorLook => ({ ...l, belly: clampBelly(l.belly) });
    this.settings = {
      on: s.on ?? was.on,
      player: fix({ ...was.player, ...s.player }),
      opponent: fix({ ...was.opponent, ...s.opponent })
    };
    saveHumanSettings(this.settings);
    // (v0.3.56: who gets the live body changed: built again, the live version for her and the light one for the rest)
    const liveWas = this.match && was.on ? this.liveKey(was) : '', liveNow = this.match ? this.liveKey(this.settings) : '';
    const rebuild = this.settings.on !== was.on || this.settings.player.character !== was.player.character || this.settings.opponent.character !== was.opponent.character || liveWas !== liveNow;
    if (rebuild) this.build();
    else if (this.live && this.match) { const cm = this.liveFor(this.match); if (cm) { const l = this.lookOf(cm); this.live.setLook(l.belly, l.pregnant); } }
    else for (const e of this.entries) { const l = this.lookOf(e.cm); e.ch.setLook({ pregnant: l.pregnant, belly: l.belly }); }
  }

  /** v0.3.33: a commander's weapon muzzle in the world (room units), or null while robots are drawn. */
  muzzleOf(cm: Commander, out: THREE.Vector3): THREE.Vector3 | null {
    if (!this.active) return null;
    const e = this.entries.find(x => x.cm === cm);
    return e ? e.ch.muzzleWorld(out) : null;
  }

  /** v0.3.53: who the camera styles follow — this commander's character, or null while robots are drawn. */
  characterOf(cm: Commander): HumanCharacter | null {
    if (!this.active) return null;
    return this.entries.find(x => x.cm === cm)?.ch ?? null;
  }
  /** v0.3.53: first person on this commander (or nobody): her bands synced and her head hidden from her own camera. */
  firstPerson: Commander | null = null;

  /** v0.3.33: the look for a commander — yours, or the other side's. */
  lookOf(cm: Commander): CompetitorLook { return cm === this.match?.player ? this.settings.player : this.settings.opponent; }

  /** A new match (or none): the old characters go, the new ones are made (once their files are in). */
  setMatch(match: Match | null, layer: THREE.Object3D): void {
    this.match = match;
    this.layer = layer;
    this.build();
  }

  /** which competitor would get the live body under these settings (for telling whether it moved) */
  private liveKey(s: HumanSettings): string {
    const ok = (l: CompetitorLook) => l.character === 'mary' && l.pregnant;
    return ok(s.player) ? 'player' : ok(s.opponent) ? 'opponent' : '';
  }

  private clear(): void {
    this.live?.close(); this.live = null;   // v0.3.56: let go completely (nothing kept)
    for (const e of this.entries) e.ch.dispose();
    this.entries = [];
    this.active = false;
  }

  private build(): void {
    this.clear();
    const m = this.match, s = this.settings;
    if (!m || !s.on || !this.layer) return;
    const liveCm = this.liveFor(m);
    const want = new Set(m.commanders.map((cm) => `${this.lookOf(cm).character}${cm === liveCm ? '-live' : ''}`));
    const job = ++this.building;
    loadHumanCode().then(async (code) => {
      const lib = (this.library ??= new code.HumanLibrary(this.baseUrl));
      await Promise.all([...want].map((k) => lib.load(k.replace('-live', '') as 'mary' | 'john', k.endsWith('-live'))));
      if (job !== this.building || this.match !== m || !this.layer) return;   // (the match or the setting changed meanwhile)
      for (const cm of m.commanders) {
        const l = this.lookOf(cm), asset = lib.get(l.character, cm === liveCm)!;
        const ch = new code.HumanCharacter(asset, { palette: teamPalette(cm.team), pregnant: l.pregnant, belly: l.belly, weapon: cm.weapon.id }, this.shadow);
        this.layer.add(ch.root);
        ch.bodyContact = this.bodyContact;
        this.entries.push({ cm, ch, cooldown: cm.weapon.cooldown, ammo: cm.weapon.ammo });
        // v0.3.56: her hidden live body, opened now that she is drawn (it downloads the builder's files the first time)
        if (cm === liveCm && ch.liveSkin && this.renderer) {
          const { LiveSession } = await import('../characters/live/liveSession');
          if (job !== this.building) { return; }
          this.live = new LiveSession(ch, this.renderer, l.belly, l.pregnant);
        }
      }
      this.active = this.entries.length > 0;
    }).catch(() => { /* the robots stay: library.failed says why */ });
  }

  /** Each frame: every human to where its commander is drawn, aiming where it aims. */
  sync(dt: number, camera: THREE.Camera, viewW: number, viewH: number, liftOf?: (cm: Commander) => number, running = true): void {
    const m = this.match;
    if (!this.active || !m) return;
    // v0.3.56: the live body runs only while the match is played (frozen otherwise: no work a frame)
    this.live?.step(dt, running && m.phase === 'running' && !m.paused);
    for (const e of this.entries) {
      const cm = e.cm, w = cm.weapon, p = m.drawPos(cm.entity);
      // a shot since last frame: the magazine went down, or the fire interval started again
      const shot = w.ammo < e.ammo || w.cooldown > e.cooldown + 1e-6;
      e.ammo = w.ammo; e.cooldown = w.cooldown;
      if (e.ch.currentLook.weapon !== w.id) e.ch.setLook({ weapon: w.id });
      const first = cm === this.firstPerson;
      e.ch.view = first ? 'first' : 'third'; e.ch.hideHead = first;
      e.ch.update({
        dt, x: p.x, y: p.y, aim: cm.entity.facing || 0, shot,
        reload: w.reloading ? w.reloadProgress : null,
        pixelsPerMetre: pixelsPerMetre(p.x, p.y, camera, viewW, viewH),
      });
      if (liftOf) e.ch.root.position.y = liftOf(cm);   // v0.3.44: standing on a base floor
    }
  }
}

/** v0.3.56: who gets the one live body: you, when you play a pregnant woman; otherwise the first other who is one. */
export function liveCompetitor(m: Pick<Match, 'commanders' | 'player'>, lookOf: (cm: Commander) => CompetitorLook): Commander | null {
  const ok = (cm: Commander) => { const l = lookOf(cm); return l.character === 'mary' && l.pregnant; };
  return m.commanders.find(cm => cm === m.player && ok(cm)) ?? m.commanders.find(ok) ?? null;
}

/** How many screen pixels one metre across is, at a character's chest (works for the top and the tactical camera). */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _r = new THREE.Vector3();
export function pixelsPerMetre(x: number, y: number, camera: THREE.Camera, viewW: number, viewH: number): number {
  _r.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _a.set(x, 1.2 * UNITS_PER_METRE, y);
  _b.copy(_a).addScaledVector(_r, UNITS_PER_METRE);
  _a.project(camera); _b.project(camera);
  return Math.hypot((_b.x - _a.x) * viewW / 2, (_b.y - _a.y) * viewH / 2);
}

/** A soft round shadow (one picture for every human). */
function blobMaterial(): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
}
