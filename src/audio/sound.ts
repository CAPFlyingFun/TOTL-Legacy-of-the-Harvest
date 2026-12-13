/* =====================================================================
   TOTL sound (v0.3.72) — the ElevenLabs sound effects (public/audio/sfx,
   made by the "Generate TOTL sounds" Action from sounds/sfx-list.json).
   ---------------------------------------------------------------------
   iPhone:
     • a page may only make sound after a tap: everything starts on the
       first tap / key anywhere (`unlock`), and the sounds load then
     • THE SILENT SWITCH (Joshua's way, from Anthill Airways core/audio.ts):
       the game tells iOS it is MEDIA PLAYBACK (navigator.audioSession,
       iOS 17+; older: a looping silent <audio>), so only the volume buttons
       change it, like a video: sound plays with the phone on silent
   Volumes: Settings ♬ Audio — "Sound effects" for every effect, "Music"
   for the arena's crowd (the background), 0-100 %.
   Each sound has its own spacing and a most-at-once, so a busy fight is
   never a wall of noise. Paused while the app is in the background.
   ===================================================================== */

export type SoundId =
  | 'rapid-gun-shot' | 'rapid-gun-empty' | 'rapid-gun-reload' | 'table-drain' | 'table-fill'
  | 'paint-splat' | 'tile-capture' | 'tile-steal'
  | 'turret-shot' | 'turret-deploy' | 'cannon-shot' | 'cannon-impact'
  | 'shield-wall-up' | 'shield-hit' | 'scout-move' | 'unit-destroyed'
  | 'countdown-beep' | 'go-horn' | 'match-win' | 'match-lose'
  | 'arena-crowd' | 'ui-tap' | 'ui-confirm' | 'coins';

/**
 * Each sound's level (0-1, before the Settings slider), the least time between two plays (s), and how many may
 * sound at once. `music`: on the Music slider instead of Sound effects.
 * off: made and kept, not loaded or played yet — rapid-gun-reload (Joshua is reworking the reload animation first),
 * scout-move (scouts can't be placed yet).
 */
export const SOUNDS: Record<SoundId, { vol: number; gap: number; most: number; music?: boolean; off?: boolean }> = {
  'rapid-gun-shot': { vol: 0.55, gap: 0.05, most: 4 },
  'rapid-gun-empty': { vol: 0.6, gap: 0.3, most: 1 },
  'rapid-gun-reload': { vol: 0.6, gap: 1, most: 1, off: true },
  'table-drain': { vol: 0.7, gap: 0.3, most: 2 },   // v0.3.75 the reload table: the gun seated on the drain holder
  'table-fill': { vol: 0.7, gap: 0.3, most: 2 },    // …and on the fill holder
  'paint-splat': { vol: 0.3, gap: 0.07, most: 4 },
  'tile-capture': { vol: 0.32, gap: 0.14, most: 2 },
  'tile-steal': { vol: 0.4, gap: 0.22, most: 2 },
  'turret-shot': { vol: 0.35, gap: 0.06, most: 4 },
  'turret-deploy': { vol: 0.7, gap: 0.2, most: 2 },
  'cannon-shot': { vol: 0.75, gap: 0.15, most: 2 },
  'cannon-impact': { vol: 0.75, gap: 0.15, most: 2 },
  'shield-wall-up': { vol: 0.65, gap: 0.2, most: 2 },
  'shield-hit': { vol: 0.4, gap: 0.08, most: 3 },
  'scout-move': { vol: 0.35, gap: 0, most: 1, off: true },   // (made and waiting: scouts can't be placed yet)
  'unit-destroyed': { vol: 0.8, gap: 0.15, most: 3 },
  'countdown-beep': { vol: 0.7, gap: 0.3, most: 1 },
  'go-horn': { vol: 0.8, gap: 1, most: 1 },
  'match-win': { vol: 0.8, gap: 2, most: 1 },
  'match-lose': { vol: 0.8, gap: 2, most: 1 },
  'arena-crowd': { vol: 0.45, gap: 0, most: 1, music: true },
  'ui-tap': { vol: 0.45, gap: 0.04, most: 2 },
  'ui-confirm': { vol: 0.55, gap: 0.08, most: 1 },
  coins: { vol: 0.6, gap: 0.5, most: 1 },
};

/** A half-second silent WAV, made here (no file): the older iPhones' way into media playback. */
function silentWav(): string {
  const n = 4000;   // 0.5 s at 8 kHz, 8-bit mono
  const b = new DataView(new ArrayBuffer(44 + n));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); b.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true);
  str(36, 'data'); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}

/** The spacing and most-at-once rule on its own (no audio: tested in tests/sound.test.ts). */
export class SoundGate {
  private last = new Map<SoundId, number>();
  private ends = new Map<SoundId, number[]>();
  /** May `id` start at time `now` (s) lasting `len` s? If so it is counted. */
  take(id: SoundId, now: number, len: number): boolean {
    const s = SOUNDS[id];
    if (now - (this.last.get(id) ?? -1e9) < s.gap) return false;
    const live = (this.ends.get(id) ?? []).filter(t => t > now);
    if (live.length >= s.most) { this.ends.set(id, live); return false; }
    live.push(now + len);
    this.ends.set(id, live);
    this.last.set(id, now);
    return true;
  }
}

/**
 * v0.3.100 what GDM's breathing (audio/breathSound.ts, as GDM has it) needs of the game's sound -- GDM's `Sound` class:
 * its context, the volume it plays into (TOTL: the Sound effects bus, so the Settings slider and the iPhone silent-switch
 * playback above cover it too), whether it is running, and a file decoded. All of it the one context made on the first tap.
 */
export interface BreathHost {
  readonly context: AudioContext | null;
  readonly master: GainNode | null;
  readonly running: boolean;
  loadBuffer(url: string): Promise<AudioBuffer | null>;
}

class GameSound implements BreathHost {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private buffers = new Map<SoundId, AudioBuffer>();
  private loops = new Map<SoundId, { src: AudioBufferSourceNode; gain: GainNode; level: number }>();
  private gate = new SoundGate();
  private vol = { sfx: 0.8, music: 0.6 };
  private silentEl: HTMLAudioElement | null = null;
  private throughSwitch = false;
  /** Every sound played (id, level), for tests and the console: TOVL.sound.played */
  readonly played: { id: SoundId; level: number; t: number }[] = [];
  /** Set by the game each frame: a real match on screen (sounds of the match play only then) */
  inMatch = false;

  /** v0.3.100 (BreathHost, GDM sound.ts) the context, null until the first tap */
  get context(): AudioContext | null { return this.ctx; }
  /** v0.3.100 (BreathHost) her breathing plays into the Sound effects bus */
  get master(): GainNode | null { return this.sfxBus; }
  /** v0.3.100 (BreathHost) is sound running now (woken by a tap, not in the background) */
  get running(): boolean { return this.ctx?.state === 'running'; }
  /** v0.3.100 (BreathHost, GDM sound.ts `start`): is there sound at all yet (the first tap made it) */
  start(): boolean { return !!this.ctx; }
  /** v0.3.100 (BreathHost, GDM sound.ts `loadBuffer`): a sound file decoded, null if it could not be */
  async loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      const bytes = await response.arrayBuffer();
      return await new Promise<AudioBuffer>((ok, no) => this.ctx!.decodeAudioData(bytes, ok, no));
    } catch (error) {
      console.warn(`[sound] ${url} could not be loaded`, error);
      return null;
    }
  }

  /** Settings' sliders (0-100). */
  setVolumes(sfx: number, music: number): void {
    this.vol.sfx = Math.max(0, Math.min(1, sfx / 100));
    this.vol.music = Math.max(0, Math.min(1, music / 100));
    if (this.ctx && this.sfxBus && this.musicBus) {
      this.sfxBus.gain.setTargetAtTime(this.vol.sfx, this.ctx.currentTime, 0.03);
      this.musicBus.gain.setTargetAtTime(this.vol.music, this.ctx.currentTime, 0.03);
    }
  }

  /** The first tap / key: play through the silent switch, start the audio, load the sounds. Safe to call again
   *  (every tap calls it: it also wakes the sound if it stopped). */
  unlock(): void {
    this.playThroughSilentSwitch();
    this.rebuilds = 0;   // (a tap: the sound may be made again once more if it will not wake)
    if (this.ctx) { this.heal(); return; }
    if (!this.makeContext()) return;
    void this.loadAll();
  }

  private makeContext(): boolean {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return false;   // (no Web Audio: the game is simply quiet)
    let ctx: AudioContext;
    try { ctx = new C(); } catch { return false; }
    this.ctx = ctx;
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.vol.music; this.musicBus.connect(ctx.destination);
    // v0.3.79: if it stops by itself (earbuds unplugged or a loose plug: iOS interrupts it), it is woken again
    ctx.onstatechange = () => { if (this.ctx === ctx && ctx.state !== 'running') this.heal(); };
    void ctx.resume();
    return true;
  }

  /**
   * v0.3.79 (Joshua: earbuds with a loose plug disconnected and ALL sound stopped, even from the phone, until the game
   * was restarted): when the sound has stopped while the game is in front (iOS 'interrupted' or 'suspended' after the
   * audio route changes), it is resumed, which plays on whatever the phone now uses (its own speaker when the earbuds
   * are gone). If it won't come back within a second, a NEW audio context is made (the sounds already loaded are kept;
   * loops start again as the game asks for them), and the silent-switch playback started again.
   */
  heal(): void {
    const ctx = this.ctx;
    if (!ctx || document.hidden || this.backgrounded || ctx.state === 'running' || this.healing) return;
    this.healing = true;
    this.throughSwitch = this.throughSwitch && !!(navigator as Navigator & { audioSession?: unknown }).audioSession;
    this.playThroughSilentSwitch();
    void ctx.resume().catch(() => { /* (checked below) */ });
    setTimeout(() => {
      this.healing = false;
      if (this.ctx !== ctx || ctx.state === 'running' || document.hidden || this.backgrounded) return;
      if (this.rebuilds >= 1) return;   // (made again once already: the next tap tries again, as a phone may want a tap)
      this.rebuilds++;
      for (const l of this.loops.values()) { try { l.src.stop(); } catch { /* stopped */ } }
      this.loops.clear();
      ctx.onstatechange = null;
      void ctx.close().catch(() => { /* (gone already) */ });
      this.ctx = null;
      this.makeContext();
    }, 1000);
  }
  private healing = false;
  private rebuilds = 0;
  private backgrounded = false;

  private playThroughSilentSwitch(): void {
    if (this.throughSwitch) return;
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) {
      try { nav.audioSession.type = 'playback'; this.throughSwitch = true; } catch { /* not allowed: fine */ }
      return;
    }
    if (!this.silentEl) {
      const el = document.createElement('audio');
      el.src = silentWav(); el.loop = true;
      el.setAttribute('playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny');
      // (iOS pauses it when earbuds are unplugged: started again on the next tap or heal)
      el.addEventListener('pause', () => { if (!this.backgrounded) this.throughSwitch = false; });
      this.silentEl = el;
    }
    void this.silentEl.play().then(() => { this.throughSwitch = true; }, () => { /* before a tap: tried again on the next */ });
  }

  private async loadAll(): Promise<void> {
    const base = import.meta.env.BASE_URL + 'audio/sfx/';
    await Promise.all((Object.keys(SOUNDS) as SoundId[]).filter(id => !SOUNDS[id].off).map(async (id) => {
      try {
        const r = await fetch(base + id + '.mp3');
        if (!r.ok) return;
        const data = await r.arrayBuffer();
        const buf = await new Promise<AudioBuffer>((ok, no) => this.ctx!.decodeAudioData(data, ok, no));
        this.buffers.set(id, buf);
      } catch { /* that one sound stays quiet */ }
    }));
  }

  /** Background: everything paused (and resumed on coming back). */
  pause(on: boolean): void {
    this.backgrounded = on;
    if (!this.ctx) return;
    if (on) void this.ctx.suspend(); else { void this.ctx.resume(); setTimeout(() => this.heal(), 300); }
  }

  /** Play one sound at `level` (0-1, times its own level). Skipped when it would crowd (SOUNDS' gap / most). */
  play(id: SoundId, level = 1): void {
    const s = SOUNDS[id];
    if (s.off || level <= 0.01) return;
    const ctx = this.ctx, buf = this.buffers.get(id);
    const now = ctx ? ctx.currentTime : performance.now() / 1000;
    if (!this.gate.take(id, now, buf ? buf.duration : 0.5)) return;
    this.played.push({ id, level: Math.round(level * 100) / 100, t: Math.round(now * 100) / 100 });
    if (this.played.length > 3000) this.played.splice(0, 500);
    if (!ctx || !buf || ctx.state !== 'running') return;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = s.vol * Math.min(1, level);
    src.connect(g).connect(s.music ? this.musicBus! : this.sfxBus!);
    src.start();
  }

  /** A looping sound on or off at `level` (fades in and out). */
  loop(id: SoundId, on: boolean, level = 1): void {
    const ctx = this.ctx, s = SOUNDS[id], cur = this.loops.get(id);
    if (!ctx || !this.sfxBus || !this.musicBus) return;
    if (!on) {
      if (cur) { cur.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25); const src = cur.src; setTimeout(() => { try { src.stop(); } catch { /* stopped */ } }, 1500); this.loops.delete(id); }
      return;
    }
    const want = s.vol * Math.max(0, Math.min(1, level));
    if (cur) { if (Math.abs(cur.level - want) > 0.01) { cur.gain.gain.setTargetAtTime(want, ctx.currentTime, 0.2); cur.level = want; } return; }
    const buf = this.buffers.get(id);
    if (!buf) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(want, ctx.currentTime, 0.4);
    src.connect(g).connect(s.music ? this.musicBus : this.sfxBus);
    src.start();
    this.loops.set(id, { src, gain: g, level: want });
    this.played.push({ id, level: Math.round(level * 100) / 100, t: Math.round(ctx.currentTime * 100) / 100 });
  }
  /** is a loop sounding */
  looping(id: SoundId): boolean { return this.loops.has(id); }
}

export const sound = new GameSound();

/**
 * Wire the page: the first tap / key unlocks the sound; buttons tap (primary ones confirm); the Settings sliders set
 * the volumes; the app in the background pauses it. Called once from main.ts.
 */
export function setupSound(settings: () => { sfx?: unknown; music?: unknown }): void {
  const apply = () => { const s = settings(); sound.setVolumes(Number(s.sfx ?? 80), Number(s.music ?? 60)); };
  apply();
  const first = () => sound.unlock();
  addEventListener('pointerdown', first, true);
  addEventListener('touchend', first, true);
  addEventListener('keydown', first, true);
  addEventListener('click', (e) => {
    const b = (e.target as HTMLElement | null)?.closest?.('button');
    if (!b || (b as HTMLButtonElement).disabled) return;
    sound.play(b.classList.contains('primary') ? 'ui-confirm' : 'ui-tap');
  }, true);
  addEventListener('tovl:action', (e) => {
    const d = (e as CustomEvent<{ type: string; payload?: { key?: string } }>).detail;
    if (d?.type === 'setting' && (d.payload?.key === 'sfx' || d.payload?.key === 'music')) apply();
  });
  document.addEventListener('visibilitychange', () => sound.pause(document.hidden));
  // v0.3.79: earbuds or speakers plugged in or out: the sound is checked and woken on the phone's own speaker
  try { navigator.mediaDevices?.addEventListener?.('devicechange', () => setTimeout(() => sound.heal(), 300)); } catch { /* (not offered) */ }
  setInterval(() => sound.heal(), 2000);   // (and a check every 2 s, for a route change no event tells of)
}
