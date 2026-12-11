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
   ===================================================================== */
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
  el.innerHTML = '<div class="sp-art"></div>'
    + '<div class="sp-load"><div class="sp-bar"><i></i></div><b class="sp-t1"></b><span class="sp-t2"></span></div>'
    + '<div class="ml-ask" hidden><button type="button" data-a="again" class="primary">Try again</button><button type="button" data-a="anyway">Play anyway</button></div>';
  document.body.appendChild(el);
  return el;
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
}

let busy = false;
export const starting = (): boolean => busy;

/**
 * The whole start: `go` puts the match on screen (its clock held by `hold(true)`), `state` says how far it is;
 * resolves at GO! (the clock let go: `hold(false)`).
 */
export async function startMatch(groups: readonly FileGroup[], go: () => boolean, state: () => StartState, hold: (on: boolean) => void): Promise<void> {
  if (busy) return;
  busy = true;
  const el = screen(), t1 = el.querySelector<HTMLElement>('.sp-t1')!, t2 = el.querySelector<HTMLElement>('.sp-t2')!;
  const fill = el.querySelector<HTMLElement>('.sp-bar i')!, ask = el.querySelector<HTMLElement>('.ml-ask')!;
  const bar = (p: number) => { fill.style.width = `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`; };
  const began = performance.now(), since = () => (performance.now() - began) / 1000;
  el.classList.remove('gone'); el.style.display = ''; ask.hidden = true;
  t1.textContent = 'Preparing the match'; t2.textContent = 'Getting ready…'; bar(0.03);
  try {
    // 1a. the files not on the device yet (0-55 % of the bar)
    let missing = await missingOf(groups);
    while (missing.length) {
      ask.hidden = true;
      const r = await keepFiles(missing, (done, total) => {
        bar(0.05 + 0.5 * (total ? done / total : 1));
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
    for (;;) {
      await frame();
      const s = state(), t = since();
      if (!s.characters) { t2.textContent = 'Drawing the characters…'; bar(0.55 + 0.25 * Math.min(1, t / 6)); }
      else if (s.live) { t2.textContent = s.live; bar(0.8 + 0.2 * (1 - Math.exp(-t / 6))); }
      else { t2.textContent = 'Ready'; bar(Math.max(0.8, Math.min(1, t / START.least))); }
      if (t >= START.least && (s.characters || t >= START.charactersMost)) break;
    }
    bar(1);
    // 2. fade to black, and out of it into the arena
    const b = black();
    b.classList.add('on');
    await wait(START.fade);
    el.classList.add('gone'); el.style.display = 'none';
    // 3. the countdown, the clock held
    const c = countEl();
    c.classList.add('on');
    b.classList.remove('on');
    for (let n = START.count; n >= 1; n--) {
      c.textContent = String(n); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
      await wait(1);
    }
    c.textContent = 'GO!'; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop', 'go');
    hold(false);
    await wait(START.go);
    c.classList.remove('on', 'pop', 'go'); c.textContent = '';
  } finally {
    busy = false;
    hold(false);
    if (!el.classList.contains('gone')) { el.classList.add('gone'); el.style.display = 'none'; }
    black().classList.remove('on');
  }
}
