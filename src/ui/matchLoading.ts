/* =====================================================================
   v0.3.58 THE START OF EVERY MATCH (Joshua: "a generic preloading game
   screen … that takes as long as it takes to load everything with a minimum
   also of 4s … fade to black and out into the game with maybe a 5s countdown
   and then the match starts").

   1. PREPARING THE MATCH: the splash's art (Joshua's own pictures can take its
      place: #match-load .sp-art), for every new or resumed match, at least
      4 s. In order: the files not on the device yet (v0.3.57, with the MB:
      pwa/deviceFiles.ts), the match and its characters, then a pregnant
      Mary's live body LAST (it opens behind this screen and the countdown).
      No signal for a file not kept yet: Try again, or Play anyway (what isn't
      on the device is left out: the robots, or the light body).
   2. FADE to black, and out of it into the arena.
   3. 5 · 4 · 3 · 2 · 1 · GO! with the match clock held (game.ts): nothing
      moves until GO. A live body still opening carries on meanwhile (so it
      gets the 4 s and the 5 more).
   v0.3.59 THE PRE-BATTLE SCREEN (Joshua's three designs, ChatGPT's write-up):
   the art is one of three designs (Settings: random each competition, or one),
   its portrait or landscape picture by the screen (the design kept through any
   rotation), the competitors standing on it in 3D once they're drawn
   (render/preBattle.ts: the match's own characters, not copies), the match
   info at the top, the team plates under them, and the stages on the bar:
   Preparing competition… / Loading arena… / Preparing competitors… / Loading
   equipment… / Initializing competition systems… / Ready!
   No 3D (setting off, robots, or it fails): the picture and the bar alone.
   ===================================================================== */
import { visual } from './visualSettings';
import { sound } from '../audio/sound';
import { PRE_DESIGNS, PreBattleStage, orientOf, type PreDesign } from '../render/preBattle';
import { keepFiles, missingOf, type FileGroup } from '../pwa/deviceFiles';

const mb = (b: number): string => (b / 1048576).toFixed(1);
/** GAME TUNING (seconds): the least the screen shows, the fade each way, the countdown's numbers, GO!'s stay. */
export const START = { least: 4, fade: 0.45, count: 5, go: 0.7, charactersMost: 25 } as const;

function screen(): HTMLElement {
  let el = document.getElementById('match-load');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'match-load';
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<div class="ml-info"><span class="ml-brand">A.R.C.H. · HARVEST LEAGUE</span><span class="ml-type"></span></div>'
    + '<div class="ml-teams"><span class="ml-plate o">Team Orange<small class="ml-names"></small></span><span class="ml-vs">VS</span><span class="ml-plate l">Team Lettuce<small class="ml-names"></small></span></div>'
    + '<div class="sp-load"><div class="sp-bar"><i></i></div><b class="sp-t1"></b><span class="sp-t2"></span></div>'
    + '<div class="ml-ask" hidden><button type="button" data-a="again" class="primary">Try again</button><button type="button" data-a="anyway">Play anyway</button></div>';
  document.body.appendChild(el);
  return el;
}
function artEl(): HTMLElement {
  let el = document.getElementById('match-art');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'match-art';
  document.body.appendChild(el);
  return el;
}
/** v0.3.59 the design for a new competition (kept through rotation; random each time unless one is chosen) */
export function pickDesign(): PreDesign {
  return visual.preBg === 'random' ? PRE_DESIGNS[Math.floor(Math.random() * PRE_DESIGNS.length)] : visual.preBg;
}
/** v0.3.59 the team plates under each side's competitors, for this design at this screen size */
function placePlates(el: HTMLElement, design: PreDesign): void {
  const w = window.innerWidth, h = window.innerHeight, st = PreBattleStage.stand(design, w, h);
  el.style.setProperty('--plates', `${((st.feet + (orientOf(w, h) === 'portrait' ? 0.012 : 0.02)) * 100).toFixed(1)}%`);
  el.style.setProperty('--left', `${((0.5 - st.apart / 2) * 100).toFixed(1)}%`);
  el.style.setProperty('--right', `${((0.5 + st.apart / 2) * 100).toFixed(1)}%`);
}
function black(): HTMLElement {
  let el = document.getElementById('match-black');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'match-black';
  document.body.appendChild(el);
  return el;
}
function countEl(): HTMLElement {
  let el = document.getElementById('match-count');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'match-count';
  el.setAttribute('aria-live', 'assertive');
  (document.getElementById('arena-wrap') ?? document.body).appendChild(el);
  return el;
}
const wait = (s: number) => new Promise<void>((ok) => setTimeout(ok, s * 1000));
const frame = () => new Promise<void>((ok) => requestAnimationFrame(() => ok()));

/** What the game says about the match being made ready (asked every frame while the screen is up). */
export interface StartState {
  /** the characters are drawn (or won't be: robots) */
  characters: boolean;
  /** a live body is wanted and isn't ready yet: what it's doing (shown), else '' */
  live: string;
  /** v0.3.59 the human characters are drawn (they can stand on the pre-battle screen) */
  shown: boolean;
}
/** v0.3.59 what the match is (the info at the top) */
/** v0.3.89 `names`: who plays for each team, from the character profiles (shown under the team plates) */
export interface MatchInfo { type: string; names?: { orange: string[]; lettuce: string[] } }
/** v0.3.59 the 3D on the pre-battle screen (battlefield.ts) */
export interface PreStage {
  on(design: PreDesign, cinematic: boolean): void;
  off(): void;
  /** its picture is in and it has drawn */
  ready(): boolean;
  readonly canvas: HTMLCanvasElement;
}

let busy = false;
export const starting = (): boolean => busy;

/**
 * The whole start: `go` puts the match on screen (its clock held by `hold(true)`), `state` says how far it is;
 * resolves at GO! (the clock let go: `hold(false)`).
 */
export async function startMatch(groups: readonly FileGroup[], go: () => boolean, state: () => StartState, hold: (on: boolean) => void, info: MatchInfo = { type: 'Quick Battle · 1v1' }, stage: PreStage | null = null): Promise<void> {
  if (busy) return;
  busy = true;
  const design = pickDesign(), art = artEl();
  art.style.setProperty('--pre-p', `url(assets/prebattle/${design}-portrait.webp)`);
  art.style.setProperty('--pre-l', `url(assets/prebattle/${design}-landscape.webp)`);
  art.classList.remove('gone'); art.style.display = '';
  let presented = false;
  const el = screen(), t1 = el.querySelector<HTMLElement>('.sp-t1')!, t2 = el.querySelector<HTMLElement>('.sp-t2')!;
  const fill = el.querySelector<HTMLElement>('.sp-bar i')!, ask = el.querySelector<HTMLElement>('.ml-ask')!;
  const bar = (p: number) => { fill.style.width = `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`; };
  const began = performance.now(), since = () => (performance.now() - began) / 1000;
  el.classList.remove('gone'); el.style.display = ''; ask.hidden = true;
  el.querySelector<HTMLElement>('.ml-type')!.textContent = info.type.toUpperCase();
  const teams = el.querySelector<HTMLElement>('.ml-teams')!;
  // (v0.3.89 the competitors' names under their team)
  teams.querySelector<HTMLElement>('.ml-plate.o .ml-names')!.textContent = (info.names?.orange ?? []).join(' · ');
  teams.querySelector<HTMLElement>('.ml-plate.l .ml-names')!.textContent = (info.names?.lettuce ?? []).join(' · ');
  placePlates(teams, design);
  const onResize = () => placePlates(teams, design);
  window.addEventListener('resize', onResize);
  t1.textContent = 'Preparing competition…'; t2.textContent = 'Getting ready'; bar(0.03);
  try {
    // 1a. the files not on the device yet (0-55 % of the bar)
    let missing = await missingOf(groups);
    while (missing.length) {
      ask.hidden = true;
      const r = await keepFiles(missing, (done, total) => {
        bar(0.05 + 0.5 * (total ? done / total : 1));
        t1.textContent = 'Loading arena…';
        t2.textContent = `Downloading ${mb(done)} of ${mb(total)} MB · kept on this device`;
      });
      if (!r.failed) break;
      t2.textContent = r.full ? 'This device is out of room: free some space, or play without these files' : 'Couldn’t download everything. No signal? Try again, or play without these files';
      ask.hidden = false;
      const choice = await new Promise<string>((done) => {
        ask.onclick = (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.a; if (a) done(a); };
      });
      ask.hidden = true;
      if (choice === 'anyway') break;
      missing = await missingOf(groups);
    }
    // 1b. the match and its characters, then the live body last (55-100 %); at least START.least s in all
    if (!go()) return;
    hold(true);
    t1.textContent = 'Loading arena…'; t2.textContent = 'Setting up the field';
    const least = Math.max(START.least, visual.preLeast);
    for (;;) {
      await frame();
      const s = state(), t = since();
      // v0.3.59 the competitors step onto the picture as soon as they're drawn (3D on, humans, a canvas to lend)
      if (!presented && stage && visual.pre3d && s.characters && s.shown) {
        try { stage.on(design, visual.preCine); presented = true; } catch { /* the picture and the bar alone */ }
      }
      const drawn = presented && stage!.ready();
      stage?.canvas.classList.toggle('on', drawn);
      if (!s.characters) { t1.textContent = 'Preparing competitors…'; t2.textContent = 'Team Orange · Team Lettuce'; bar(0.55 + 0.2 * Math.min(1, t / 6)); }
      else if (presented && !drawn) { t1.textContent = 'Loading equipment…'; t2.textContent = 'Suits, gear and weapons'; bar(Math.max(0.75, Math.min(0.8, 0.75 + t / 100))); }
      else if (s.live) { t1.textContent = 'Initializing competition systems…'; t2.textContent = s.live; bar(0.8 + 0.2 * (1 - Math.exp(-t / 6))); }
      else { t1.textContent = 'Ready!'; t2.textContent = 'The competition is about to begin'; bar(Math.max(0.8, Math.min(1, t / least))); }
      // (never held up by the 3D: at most 3 s more for its picture)
      if ((globalThis as { __TOTL_PRE_HOLD__?: boolean }).__TOTL_PRE_HOLD__) continue;   // (testing: held on the pre-battle screen)
      if (t >= least && (s.characters || t >= START.charactersMost) && (!presented || drawn || t >= least + 3)) break;
    }
    bar(1);
    // 2. fade to black, and out of it into the arena
    const b = black();
    b.classList.add('on'); document.documentElement.classList.add('tovl-dark');   // (v0.3.65: the page behind black too)
    await wait(START.fade);
    el.classList.add('gone'); el.style.display = 'none';
    art.classList.add('gone'); art.style.display = 'none';
    if (presented) { stage!.off(); presented = false; }   // (behind the black: the canvas back in the arena)
    // 3. the countdown, the clock held
    const c = countEl();
    c.classList.add('on');
    b.classList.remove('on'); document.documentElement.classList.remove('tovl-dark');
    for (let n = START.count; n >= 1; n--) {
      c.textContent = String(n); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
      sound.play('countdown-beep');   // v0.3.72
      await wait(1);
    }
    c.textContent = 'GO!'; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop', 'go');
    sound.play('go-horn');   // v0.3.72
    hold(false);
    await wait(START.go);
    c.classList.remove('on', 'pop', 'go'); c.textContent = '';
  } finally {
    busy = false;
    window.removeEventListener('resize', onResize);
    if (presented) stage!.off();
    stage?.canvas.classList.remove('on');
    art.classList.add('gone'); art.style.display = 'none';
    hold(false);
    if (!el.classList.contains('gone')) { el.classList.add('gone'); el.style.display = 'none'; }
    black().classList.remove('on'); document.documentElement.classList.remove('tovl-dark');
  }
}
