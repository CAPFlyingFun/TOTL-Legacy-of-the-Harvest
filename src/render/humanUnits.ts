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
import { bodyShapeFor } from '../sim/bodies';
import { herWeek } from '@ccbs/sarahlab/baby';
import { readPregnancy } from '@ccbs/sarahlab/pregnancy';
import { decal as zDecal } from './construct';
import { loadProfiles, modelOf, firstName, onProfilesSaved, type CharacterId, type CharacterProfile } from '../characters/profiles';
import { appearanceOfProfile } from '../characters/appearance/appearance';
import { FpsGuard } from '../characters/live/fpsGuard';
import { DetailDirector } from '../characters/detail/detailDirector';

/** v0.3.123 GDM main.ts LIVE_NEAR: a live body not yours is awake within this many metres of the one you control */
const LIVE_NEAR = 12;
import { clampBelly, loadHumanSettings, saveHumanSettings, LOOK_SLOT, LOOK_SLOTS, type CompetitorLook, type HumanSettings } from '../characters/humanSettings';

/** v0.3.33: a change to the setting — each competitor's look is its own. */
export interface HumanSettingsPatch { on?: boolean; player?: Partial<CompetitorLook>; opponent?: Partial<CompetitorLook>; mate?: Partial<CompetitorLook>; opponentMate?: Partial<CompetitorLook> }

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
  /** v0.3.89 the permanent characters (characters/profiles.ts): who plays, their names and their own looks */
  profiles: Record<CharacterId, CharacterProfile> = loadProfiles();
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
  /** v0.3.123 the live body awake (near the one you control) or asleep (GDM LIVE_NEAR) */
  liveAwake = true;
  /** v0.3.123 who is drawn at which detail */
  readonly detail = new DetailDirector();
  renderer: THREE.WebGLRenderer | null = null;
  /** The competitor who gets the live body: v0.3.103 the player family's woman (Aurora), whoever you control. */
  liveFor(m: Match): Commander | null { return LIVE_IN_MATCHES ? liveCompetitor(m, (cm) => this.lookOf(cm)) : null; }
  /** v0.3.58: is this competitor a pregnant Mary (a live body's shape: live for you, frozen for the others)? */
  private shaped(cm: Commander): boolean { const l = this.lookOf(cm); return l.character === 'mary' && l.pregnant; }
  /** v0.3.58: what the start screen still waits for from the live body ('' = nothing) */
  liveWaiting(): string { return this.shaping ? 'Shaping the characters…' : this.live?.waiting ?? ''; }
  private shaping = false;
  private layer: THREE.Object3D | null = null;
  private building = 0;
  private readonly shadow: { geometry: THREE.BufferGeometry; material: THREE.Material };
  /** true while the humans are drawn (the robots then hide) */
  active = false;

  constructor(private readonly baseUrl: string) {
    this.shadow = { geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material: blobMaterial() };
    // v0.3.103 a look changed anywhere (My Characters, the Homestead's 🎨): the arena's characters follow it
    onProfilesSaved((p) => { if (p !== this.profiles) this.setProfiles(loadProfiles()); });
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
      opponent: fix({ ...was.opponent, ...s.opponent }),
      mate: fix({ ...was.mate, ...s.mate }),
      opponentMate: fix({ ...was.opponentMate, ...s.opponentMate })
    };
    saveHumanSettings(this.settings);
    // (v0.3.56: who gets the live body changed: built again, the live version for her and the light one for the rest)
    const liveWas = this.match && was.on ? this.liveKey(was) : '', liveNow = this.match ? this.liveKey(this.settings) : '';
    const rebuild = this.settings.on !== was.on || LOOK_SLOTS.some(k => this.settings[k].character !== was[k].character) || liveWas !== liveNow;
    if (rebuild) { this.build(); return; }
    this.applyLooks();
  }

  /** v0.3.89 the characters' profiles changed (Profile → My Characters): names now, looks on everyone they play */
  setProfiles(p: Record<CharacterId, CharacterProfile>): void {
    const was = this.entries.map(e => this.lookOf(e.cm).character);
    this.profiles = p;
    if (this.entries.some((e, k) => this.lookOf(e.cm).character !== was[k])) { this.build(); return; }
    this.applyLooks();
  }

  /** each character's pregnancy and belly brought to its look now (live one followed, frozen ones laid again) */
  private applyLooks(): void {
    // v0.3.103 a new height, width or shape makes the characters again (GDM: "as an outfit change does"); colours and
    //   hair are laid on live
    if (this.entries.some(e => !e.ch.fitsBuild(this.lookOf(e.cm).appearance))) { this.build(); return; }
    for (const e of this.entries) {
      const a = this.lookOf(e.cm).appearance ?? null;
      if (JSON.stringify(a) !== JSON.stringify(e.ch.currentLook.appearance ?? null)) e.ch.setLook({ appearance: a });
    }
    for (const e of this.entries) {
      const l = this.lookOf(e.cm), was = e.ch.currentLook;
      if (l.pregnant === was.pregnant && l.belly === was.belly) continue;
      if (this.live && e.ch === this.live.ch) { this.live.setLook(l.belly, l.pregnant); continue; }
      // v0.3.58: a frozen one: her kept shape at the new belly, else her belly keys until the live body shapes her
      e.ch.setLook({ pregnant: l.pregnant, belly: l.belly });
      if (!e.ch.liveSkin) continue;
      e.ch.unfreezeLive();
      void import('../characters/live/shapeCache').then(async ({ keptShape }) => {
        const k = await keptShape(l.belly, l.pregnant, e.ch.buildKey);
        if (k) e.ch.setLiveShape(k.points, k.normals);
        else if (this.live) this.live.shapeAlso({ ch: e.ch, belly: l.belly, pregnant: l.pregnant, frozen: true });
      });
    }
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
  /**
   * v0.3.100 how far the camera is from each one drawn, metres (an overhead camera's: the distance that would draw her this
   * size), as of the last frame; 0 her own first person (GDM `playBreaths`: "her own camera in first person: no distance
   * at all"). Her breathing's loudness goes by it. Undefined: not drawn.
   */
  readonly cameraM = new Map<Commander, number>();

  /** v0.3.33: the look for a commander. v0.3.88: by its roster id (orange-1 yours, lettuce-1 the opponent's, orange-2 /
   *  lettuce-2 their teammates), so switching who you control never swaps anyone's look */
  lookOf(cm: Commander, m: Match | null = this.match): CompetitorLook {
    // v0.3.89 a competition: the character playing this place, in their own saved look (Profile → My Characters)
    const p = cm.characterId && !m?.testLooks ? this.profiles[cm.characterId as CharacterId] : undefined;
    if (p) return { character: modelOf(p.base), pregnant: p.appearance.pregnant, belly: p.appearance.belly, appearance: appearanceOfProfile(p) };
    // (Advanced Quick Battle, or a match saved before the profiles: the four test looks, Settings → Characters)
    const slot = LOOK_SLOT[cm.id] ?? (cm === m?.player ? 'player' : 'opponent');
    return this.settings[slot];
  }
  /** v0.3.89 every competitor's look in a match not on screen yet (its files, made ready) */
  looksOf(m: Match): CompetitorLook[] { return m.commanders.map(c => this.lookOf(c, m)); }
  /** v0.3.89 a competitor's shown name, from its character's profile (first name only with `short`) */
  nameOf(cm: Commander, short = false): string {
    const p = cm.characterId ? this.profiles[cm.characterId as CharacterId] : undefined;
    if (p) return short ? firstName(p) : p.name;
    return cm === this.match?.player ? 'You' : cm.team === this.match?.player.team ? 'Teammate' : 'Opponent';
  }
  /** v0.3.89 the look a character will have (for files and making them ready before a match) */
  lookOfCharacter(id: CharacterId): CompetitorLook {
    const p = this.profiles[id];
    return { character: modelOf(p.base), pregnant: p.appearance.pregnant, belly: p.appearance.belly, appearance: appearanceOfProfile(p) };
  }

  /** A new match (or none): the old characters go, the new ones are made (once their files are in). */
  setMatch(match: Match | null, layer: THREE.Object3D): void {
    this.match = match;
    this.layer = layer;
    this.build();
  }

  /** which competitor would get the live body under these settings (for telling whether it moved) */
  private liveKey(s: HumanSettings): string {
    // (v0.3.58: who is drawn with a live body's shape: you live, the others frozen; changing who is rebuilds)
    const ok = (l: CompetitorLook) => l.character === 'mary' && l.pregnant;
    return LOOK_SLOTS.map(k => ok(s[k]) ? k[0] + k.length : '').join('');
  }

  private clear(): void {
    this.live?.close(); this.live = null;   // v0.3.56: let go completely (nothing kept)
    this.liveCm = undefined;
    for (const e of this.entries) e.ch.dispose();
    this.entries = [];
    this.active = false;
  }

  /**
   * v0.3.60 MADE READY BEFORE THE MATCH (Joshua: "as soon as you press the battle button, it goes ahead and loads it in
   * the background … if you go back to the main menu, will clear it"): both competitors made (you Team Orange, the other
   * Team Lettuce) with their kept shapes (the frozen look), held off the field until the match takes them.
   */
  private prepared: { key: string; player: HumanCharacter; opponent: HumanCharacter; targets: import('../characters/live/liveSession').LiveTarget[] } | null = null;
  private preparing = 0;
  /** a match being played (a finished one, on the results screen, doesn't count) */
  private inPlay(): boolean { return !!this.match && this.match.phase !== 'ended'; }
  private prepLooks: { player: CompetitorLook; opponent: CompetitorLook } | null = null;
  private lookKey(): string { const s = { ...this.settings, ...(this.prepLooks ?? {}) }; return JSON.stringify([s.on, s.player, s.opponent]); }   // (the 1v1 pair made ready; a 2v2 match makes its four when it starts)
  /** Make both competitors ready in the background (nothing happens if they already are, or the setting is off). The
   *  live body is opened later, when the match takes them (v0.3.62). */
  async prepare(looks?: { player: CompetitorLook; opponent: CompetitorLook }): Promise<void> {
    // (v0.3.89: the looks of who will play: the characters' own, or the test looks; the setting's pair if none given)
    const s = { ...this.settings, ...(looks ?? {}) };
    this.prepLooks = looks ?? null;
    const key = this.lookKey();
    if (!s.on || this.prepared?.key === key || this.inPlay()) return;
    this.release();
    // (a finished match's live body let go first: never two of the builder's bodies open at once)
    if (this.match && this.live) { this.live.close(); this.live = null; }
    const job = ++this.preparing;
    try {
      const code = await loadHumanCode();
      const lib = (this.library ??= new code.HumanLibrary(this.baseUrl));
      const want = (l: CompetitorLook) => ({ id: l.character, live: l.character === 'mary' && l.pregnant });
      const P = want(s.player), O = want(s.opponent);
      await Promise.all([lib.load(P.id, P.live), lib.load(O.id, O.live)]);
      if (job !== this.preparing || this.inPlay()) return;
      const { HUMAN_WEAPON_IDS } = await import('../characters/weapons');
      const make = (l: CompetitorLook, team: number, live: boolean) => new code.HumanCharacter(lib.get(l.character, live)!, { palette: teamPalette(team as 1 | 2), pregnant: l.pregnant, belly: l.belly, weapon: HUMAN_WEAPON_IDS[0], appearance: l.appearance ?? null }, this.shadow);
      const player = make(s.player, 1, P.live), opponent = make(s.opponent, 2, O.live);
      const targets: import('../characters/live/liveSession').LiveTarget[] = [];
      for (const [ch, l, mine] of [[player, s.player, true], [opponent, s.opponent, false]] as const) {
        if (!ch.liveSkin) continue;
        const { keptShape } = await import('../characters/live/shapeCache');
        const k = await keptShape(l.belly, l.pregnant, ch.buildKey);
        if (k) ch.setLiveShape(k.points, k.normals);
        const live = mine && LIVE_IN_MATCHES;
        if (live || !k) targets.push({ ch, belly: l.belly, pregnant: l.pregnant, frozen: !live, kept: !!k });
      }
      if (job !== this.preparing || this.inPlay()) { player.dispose(); opponent.dispose(); return; }
      // (v0.3.62, Joshua: the live body is NOT opened here: opening it stops the page for a few seconds and the menu
      //  must stay usable; it opens when the match takes them, behind the loading screen. Meanwhile they wear their kept
      //  shapes: the frozen look)
      if (job !== this.preparing || this.inPlay()) { player.dispose(); opponent.dispose(); return; }
      this.prepared = { key, player, opponent, targets };
    } catch { /* made when the match starts instead */ }
  }
  /** Let go of what was made ready (back to the main menu). */
  release(): void {
    this.preparing++;
    const p = this.prepared; this.prepared = null;
    if (!p) return;
    p.player.dispose(); p.opponent.dispose();
  }
  /** v0.3.60: the match takes what was made ready, if it is for these looks (a 1v1: you and the other side) */
  private adopt(m: Match): boolean {
    const p = this.prepared;
    if (!p || p.key !== this.lookKey() || m.commanders.length !== 2 || !this.layer) return false;
    // (v0.3.89: made for these very looks: the match's own two)
    const same = (a: CompetitorLook, b: CompetitorLook) => a.character === b.character && a.pregnant === b.pregnant && a.belly === b.belly && JSON.stringify(a.appearance ?? null) === JSON.stringify(b.appearance ?? null);
    const opp = m.commanders.find(c => c !== m.player)!;
    const want = { player: this.lookOf(m.player), opponent: this.lookOf(opp) };
    const made = { ...this.settings, ...(this.prepLooks ?? {}) };
    if (!same(want.player, made.player) || !same(want.opponent, made.opponent)) return false;
    this.prepared = null;
    for (const cm of m.commanders) {
      const ch = cm === m.player ? p.player : p.opponent;
      this.layer.add(ch.root);
      ch.bodyContact = this.bodyContact;
      this.entries.push({ cm, ch, cooldown: cm.weapon.cooldown, ammo: cm.weapon.ammo });
    }
    this.active = true;
    // v0.3.103 made ready with the player's place live: the live one is the player family's woman (`liveFor`), so a
    //   player who is not her is frozen (and needs no shaping if a shape is kept for her)
    const liveCm = this.liveFor(m);
    const targets = p.targets.filter(t => {
      const mine = t.ch === p.player;
      if (mine && liveCm !== m.player) { t.frozen = true; return !t.kept; }
      return true;
    });
    // v0.3.62: the live body opened now (the match is starting: behind the loading screen)
    if (targets.length && this.renderer) {
      const r = this.renderer, m0 = m;
      void import('../characters/live/liveSession').then(({ LiveSession }) => { if (this.match === m0 && !this.live) this.live = new LiveSession(r, targets); });
    }
    return true;
  }

  private build(): void {
    this.clear();
    const m = this.match, s = this.settings;
    if (!m || !s.on || !this.layer) return;
    if (this.adopt(m)) return;   // v0.3.60: already made (Battle pressed)
    this.release();   // (made for other looks: let go)
    const liveCm = this.liveFor(m);
    // v0.3.58: every pregnant Mary is drawn as the live version (live for you, frozen for the others)
    const want = new Set(m.commanders.map((cm) => `${this.lookOf(cm).character}${this.shaped(cm) ? '-live' : ''}`));
    const job = ++this.building;
    loadHumanCode().then(async (code) => {
      const lib = (this.library ??= new code.HumanLibrary(this.baseUrl));
      await Promise.all([...want].map((k) => lib.load(k.replace('-live', '') as 'mary' | 'john', k.endsWith('-live'))));
      if (job !== this.building || this.match !== m || !this.layer) return;   // (the match or the setting changed meanwhile)
      const targets: import('../characters/live/liveSession').LiveTarget[] = [];
      this.shaping = m.commanders.some(cm => this.shaped(cm));
      for (const cm of m.commanders) {
        const l = this.lookOf(cm), asset = lib.get(l.character, this.shaped(cm))!;
        const ch = new code.HumanCharacter(asset, { palette: teamPalette(cm.team), pregnant: l.pregnant, belly: l.belly, weapon: cm.weapon.id, appearance: l.appearance ?? null }, this.shadow);
        this.layer.add(ch.root);
        ch.bodyContact = this.bodyContact;
        this.entries.push({ cm, ch, cooldown: cm.weapon.cooldown, ammo: cm.weapon.ammo });
        // v0.3.58: her shape kept on the device, laid on at once; who still needs the live body (yours always: it runs)
        if (ch.liveSkin) {
          const { keptShape } = await import('../characters/live/shapeCache');
          const k = await keptShape(l.belly, l.pregnant, ch.buildKey);
          if (job !== this.building) return;
          if (k) ch.setLiveShape(k.points, k.normals);
          if (cm === liveCm || !k) targets.push({ ch, belly: l.belly, pregnant: l.pregnant, frozen: cm !== liveCm, kept: !!k });
        }
      }
      this.active = this.entries.length > 0;
      // v0.3.58: ONE hidden live body shapes them in turn (the frozen ones first), opened last of all
      // (v0.3.103 review: an ended match never takes the live body -- it may be the Homestead's now)
      if (targets.length && this.renderer && m.phase !== 'ended') {
        const { LiveSession } = await import('../characters/live/liveSession');
        if (job !== this.building) return;
        this.live = new LiveSession(this.renderer, targets);
      }
      this.shaping = false;
    }).catch(() => { this.shaping = false; /* the robots stay: library.failed says why */ });
  }

  /**
   * v0.3.58 FPS SAFETY NET (Joshua): your live body is switched off quietly when the frames drop below 25 a second for
   * more than 3 s, and back on once they're above 30 for more than 5 s. (Only while the match is played; the frames
   * are measured eased, so one slow frame doesn't count.)
   */
  //  (v0.3.103: the rule itself is shared with the Homestead: characters/live/fpsGuard.ts)
  readonly guard = new FpsGuard();
  get liveOff(): boolean { return this.guard.off; }
  private fpsGuard(dt: number, playing: boolean): void { this.guard.step(dt, playing); }

  /**
   * v0.3.88 2v2 SWITCHING: the live body goes with the pregnant woman you control. You switch to another: the one you
   * leave keeps the shape she has (frozen), and the live body follows the one you take (if she is a pregnant Mary;
   * nobody's live otherwise). Only once the first live body of the match has finished shaping everyone.
   * v0.3.103 (Joshua: "only one live female model, the male can keep the frozen body"): the live one is the player
   * family's woman whoever you control, so switching no longer moves it (`liveFor` stays hers); kept for a match whose
   * cast has no characters (an old save: yours, as before).
   */
  private liveCm: Commander | null | undefined = undefined;
  private followSwitch(m: Match): void {
    const want = this.liveFor(m);
    if (this.liveCm === undefined) { this.liveCm = want; return; }   // (the match's first frame: build() opened it for her)
    if (want === this.liveCm) return;
    if (this.live && this.live.waiting && this.live.state !== 'failed') return;   // (still shaping the others: in a moment)
    this.liveCm = want;
    this.live?.close(); this.live = null;
    const e = want ? this.entries.find(x => x.cm === want) : null;
    if (!e || !e.ch.liveSkin || !this.renderer) return;
    const l = this.lookOf(want!), r = this.renderer, m0 = m;
    void import('../characters/live/liveSession').then(({ LiveSession }) => {
      if (this.match !== m0 || this.live || this.liveCm !== want) return;
      this.live = new LiveSession(r, [{ ch: e.ch, belly: l.belly, pregnant: l.pregnant, frozen: false, kept: true }]);
    });
  }

  /** v0.3.62 the match is held (the loading screen and the countdown): your live body doesn't run yet (the frozen look
   *  stays on until GO; the others are still shaped behind it) */
  held = false;
  /** v0.3.59 the pre-battle screen shows them close up: the near models, guns carried low (preBattle.ts) */
  presenting = false;
  /** v0.3.59: every competitor's root and team, for the pre-battle screen (lent, never copied) */
  presentList(): { root: THREE.Object3D; team: number }[] { return this.active ? this.entries.map(e => ({ root: e.ch.root, team: e.cm.team })) : []; }
  /** v0.3.58: every human's root (drawn in the characters' pass: battlefield.ts draw) */
  roots(): THREE.Object3D[] { return this.active ? this.entries.map(e => e.ch.root) : []; }

  /** Each frame: every human to where its commander is drawn, aiming where it aims. */
  sync(dt: number, camera: THREE.Camera, viewW: number, viewH: number, liftOf?: (cm: Commander) => number, running = true,
       seatOf?: (cm: Commander) => { w: number; top: number; stick: THREE.Vector3; console: THREE.Vector3; back: number; facing: number } | null): void {
    const m = this.match;
    if (!this.active || !m) return;
    // v0.3.56: the live body runs only while the match is played (frozen otherwise: no work a frame);
    // v0.3.60 (Joshua): yours the WHOLE time, standing or moving; only the FPS safety net turns it off and back on
    //   (v0.3.58 ran it only while she stood still: switching it on and off made her frames uneven)
    const playing = running && m.phase === 'running' && !m.paused;
    this.fpsGuard(dt, playing);
    this.followSwitch(m);
    if (this.live) {
      // v0.3.123 AWAKE OR ASLEEP (Task 02.05-B, GDM main.ts LIVE_NEAR): always awake for the one you control; anyone
      //  else's live body awake within LIVE_NEAR metres of the one you control, asleep past LIVE_NEAR + 0.5 -- not
      //  stepped at all, her shape and kicks held as they were
      const her = this.entries.find((e) => e.ch === this.live!.ch), you = m.player;
      if (her && you && her.cm !== you) {
        const metres = Math.hypot(her.cm.entity.x - you.entity.x, her.cm.entity.y - you.entity.y) / UNITS_PER_METRE;
        this.liveAwake = this.liveAwake ? metres <= LIVE_NEAR + 0.5 : metres <= LIVE_NEAR;
      } else this.liveAwake = true;
      // v0.3.78 (Joshua): yours runs through the loading screen and countdown too, so she is live by GO
      this.live.step(dt, (playing || this.held) && this.liveAwake, !this.liveOff);
      if (this.live.state === 'closed' && !this.live.ch) this.live = null;   // (only frozen ones: shaped, let go)
    }
    // (whose kicks come from the live body this frame: yours while it runs; everyone else has the game's own; asleep, hers
    //  stay as they were)
    if (this.liveAwake) for (const e of this.entries) e.ch.kicksFromLive = !!this.live && this.live.ch === e.ch && this.live.kicksLive;
    // v0.3.123 each one's detail (GDM's rules: detail/detailDirector.ts): the one you control by Smart FPS, everyone else
    //  by how far from them (the pre-battle screen: full detail, as before)
    const youLevel = this.detail.frame(dt * 1000);
    for (const e of this.entries) {
      const you = m.player;
      e.ch.detailWant = this.presenting ? 100 : !you || e.cm === you ? youLevel
        : this.detail.other(e.cm, dt, Math.hypot(e.cm.entity.x - you.entity.x, e.cm.entity.y - you.entity.y) / UNITS_PER_METRE);
    }
    for (const e of this.entries) {
      const cm = e.cm, w = cm.weapon, p0 = m.drawPos(cm.entity);
      // v0.3.92 in the tower's seat (or sitting down): where she sits is slid back with the seat, for her belly
      const seat = seatOf ? seatOf(cm) : null;
      const p = seat ? { x: p0.x - Math.sin(seat.facing) * seat.back * seat.w, y: p0.y + Math.cos(seat.facing) * seat.back * seat.w } : p0;
      // a shot since last frame: the magazine went down, or the fire interval started again
      const shot = w.ammo < e.ammo || w.cooldown > e.cooldown + 1e-6;
      e.ammo = w.ammo; e.cooldown = w.cooldown;
      if (e.ch.currentLook.weapon !== w.id) e.ch.setLook({ weapon: w.id });
      const first = cm === this.firstPerson;
      e.ch.view = first ? 'first' : 'third'; e.ch.hideHead = first;
      e.ch.relaxed = this.presenting;
      if (this.presenting) e.ch.faceAll(cm.entity.facing || 0);   // v0.3.63: no twist on the pre-battle screen
      e.ch.update({
        dt, x: p.x, y: p.y, aim: cm.entity.facing || 0, shot,
        reload: w.reloading ? w.reloadProgress : null,
        // v0.3.75 at a reload table
        table: cm.table.phase === 'using' && cm.table.at ? { x: cm.table.at.x, y: cm.table.at.y, facing: cm.table.at.facing, t: cm.table.t } : null,
        pixelsPerMetre: this.presenting ? null : pixelsPerMetre(p.x, p.y, camera, viewW, viewH),
        cameraMetres: (() => { const cmM = this.presenting ? null : cameraMetres(p.x, p.y, camera, viewW, viewH); this.cameraM.set(cm, first ? 0 : cmM ?? 3); return cmM; })(),
        seat,
        ground: liftOf ? liftOf(cm) : 0,
        // (v0.3.99 SEMI-AUTO, GDM's aimed gate -- the sim's, its BodyTurn's `aimed`: not aimed, her arms down; WINDED, any
        //  mode, her arms down (GDM main.ts `stanceNoAim` / `noAim`); not at a reload table or in the tower)
        aimed: this.presenting || cm.table.phase === 'using' || cm.tw.at !== 'ground' ? undefined
          : cm.pace.holdLeft > 0 || cm.bathroomLeft > 0 ? false : cm.control === 'semi' ? cm.frontAimed : undefined,   // (v0.3.100: squatting, no aim)
        // (v0.3.100 GDM `heroine.setWinded(windedWeight)`: bent over, hands toward her knees; `squatFor`: the bathroom)
        winded: cm.windedWeight,
        squat: cm.bathroomLeft > 0,
        // (v0.3.99 GDM `heroine.setVitals(reading)`: her breathing from her vitals)
        vitals: cm.vitals.reading,
      });
      if (liftOf) e.ch.root.position.y = liftOf(cm);   // v0.3.44: standing on a base floor
      // v0.3.85 her drawn barrel told to the game (Auto fires once a ray down it hits its target)
      if (!this.presenting && cm.table.phase !== 'using' && (e.ch.root.updateMatrixWorld(true), e.ch.barrelIn(_muzzle, _barrel))) {
        const l = Math.hypot(_barrel.x, _barrel.z);
        cm.barrel = l > 1e-6 ? { x: _muzzle.x, y: _muzzle.z, dx: _barrel.x / l, dy: _barrel.z / l, at: m.elapsed } : null;
      } else cm.barrel = null;
      // v0.3.91 her body's shape (torso, belly) told to the game: walls, pillars, people and shots meet it
      const lk = this.lookOf(cm), b = cm.body, want = bodyShapeFor(lk.character === 'john', lk.pregnant, lk.belly, e.ch.size);
      if (b.r !== want.r || b.bellyR !== want.bellyR || b.bellyFwd !== want.bellyFwd) cm.body = want;
      // v0.3.98 HOW FAR ALONG SHE IS, for GDM's pace (main.ts PREGNANCY_ARC): 0 at her first visible belly (10 %), 1 at full
      //   term (150 %); not pregnant, her belly does not slow her
      cm.pace.carrying = lk.pregnant ? Math.max(0, Math.min(1, (lk.belly - PREGNANCY_ARC.firstBump) / (PREGNANCY_ARC.fullTermBump - PREGNANCY_ARC.firstBump))) : 0;
      // v0.3.99 HER VITALS' PREGNANCY (GDM main.ts: `vitals.setWeeks(herPregnant() ? plan.weekFor(belly) : 0)`): the week her
      //   belly stands for, off the builder's chart (GDM's PregnancyPlan.weekFor; TOTL keeps no numbers of her own: the
      //   builder's defaults)
      cm.vitals.setWeeks(lk.pregnant ? weekOfBelly(lk.belly) : 0);
    }
  }
}

const _muzzle = new THREE.Vector3(), _barrel = new THREE.Vector3();

/**
 * v0.3.63 (Joshua): NO LIVE BODY IN MATCHES OR LOADING SCREENS. A match has plenty going on; every pregnant Mary is
 * drawn frozen, breathing (like Anthill Airways), in her shape kept on the device. The live body opens only to read a
 * shape not kept yet (the first time a belly size is used: behind the loading screen, then closed), never to follow
 * her. The live body itself and its code stay, for the farm/house room to come. true = yours live again in matches.
 * v0.3.78 (Joshua: "turn live on at the beginning of the match and by the time the 5s are up, it will be good to go"): on.
 */
export const LIVE_IN_MATCHES = true;

/**
 * WHO GETS THE LIVE BODY. v0.3.58: you, when you play a pregnant woman. v0.3.103 (Joshua: "It's both of them and it will
 * always be a 2v2 match so they will always be together but only one live female model, the male can keep the frozen
 * body and still have breathing"): the PLAYER FAMILY'S WOMAN, Aurora (sterling-aurora), whether you control her or
 * Nathan, when she is drawn as a pregnant woman; every other woman (Sue Gray) frozen. A match with no cast (an old
 * save, tests): yours, as before.
 */
export const LIVE_CHARACTER = 'sterling-aurora';
export function liveCompetitor(m: Pick<Match, 'commanders' | 'player'>, lookOf: (cm: Commander) => CompetitorLook): Commander | null {
  const ok = (cm: Commander) => { const l = lookOf(cm); return l.character === 'mary' && l.pregnant; };
  if (m.commanders.some(cm => cm.characterId)) return m.commanders.find(cm => cm.characterId === LIVE_CHARACTER && ok(cm)) ?? null;
  return m.commanders.find(cm => cm === m.player && ok(cm)) ?? null;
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

/**
 * v0.3.96 How far the camera is from a character's chest, metres (its high-detail model within 10 m). An overhead
 * (orthographic) camera has no distance: the distance a 50-degree lens would be at to draw her this size.
 */
const HD_REFERENCE_FOV = 50;
export function cameraMetres(x: number, y: number, camera: THREE.Camera, viewW: number, viewH: number): number {
  if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
    _a.set(x, 1.2 * UNITS_PER_METRE, y);
    _r.setFromMatrixPosition(camera.matrixWorld);
    return _a.distanceTo(_r) / UNITS_PER_METRE;
  }
  const ppm = pixelsPerMetre(x, y, camera, viewW, viewH);
  return ppm > 0 ? viewH / (2 * Math.tan((HD_REFERENCE_FOV * Math.PI) / 360) * ppm) : Infinity;
}

/** v0.3.99 the week a belly % stands for (GDM heroine/pregnancyPlan.ts `weekFor`: the builder's `herWeek`, one baby), kept per belly */
const WEEKS = new Map<number, number>();
function weekOfBelly(belly: number): number {
  let w = WEEKS.get(belly);
  if (w === undefined) { w = herWeek(belly, 1, readPregnancy(undefined)); WEEKS.set(belly, w); }
  return w;
}

/** v0.3.98 GDM main.ts PREGNANCY_ARC: her first visible belly and full term, belly % */
const PREGNANCY_ARC = { firstBump: 10, fullTermBump: 150 } as const;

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
  return zDecal(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), 1);   // (v0.3.91: two shadows overlapping never flicker)
}
