/* =====================================================================
   Launch splash + "Updating…" screen (v0.3.37 · v0.3.44 fade)

   The splash is plain HTML at the top of index.html, so it covers the
   screen from the very first paint (art: public/assets/splash/, set in
   index.html's CSS — portrait / landscape scene + the loading panel).
   This file drives its loading bar, the two lines of text and the fade.

   v0.3.44 — the SAME timeline on every launch, update or not, so an update
   can't be noticed:

     0 – 4 s   the bar fills evenly to 100 % (MIN_MS). An update found
               meanwhile downloads quietly; the bar holds at 99 % until it's
               in, or until TIMEOUT_MS (8 s) — then we go on without it and
               the normal "Update ready" prompt handles it later.
     4 – 4.5 s fade to black (FADE_MS)
     at black  an update that's ready is installed right there: the page
               reloads, and the new page starts BLACK (an inline script in
               index.html sees STATE_KEY before anything is drawn)
     5 – 6 s   fade in from black to the main menu

   Pressing Update in the prompt or in Settings shows the 3 s "Updating…"
   screen, then the same fade to black → install → fade in.

   Returning to the app from the background doesn't reload the page, so it
   doesn't show the splash again — only a fresh launch does.
   ===================================================================== */
import { VERSION } from '../sim/config';

const MIN_MS = 4000;         // the bar reaches 100 % at 4 s
const TIMEOUT_MS = 8000;     // stop waiting for an answer / a download after this long
const HOLD_AT = 99;          // the most the bar shows while still waiting
const FADE_MS = 500;         // fade to black, and fade in again (v0.3.65: 0.5 s, was 1 s)
const UPDATING_MS = 3000;    // the "Updating…" screen
const STATE_KEY = 'tovl-splash';   // sessionStorage: "start black" across the update reload

type Phase = 'checking' | 'latest' | 'downloading' | 'ready' | 'timeout' | 'updating' | 'fading' | 'done';

let phase: Phase = 'done';
let p = 0;                   // bar, 0..100
let startedAt = 0;
let last = 0;
/** What to do at black: install the new version (set when one is ready). */
let install: (() => void) | null = null;

const $ = (id: string) => document.getElementById(id);
const TEXT: Record<Phase, string> = {
  checking: 'Checking for updates…',
  latest: 'Starting…',
  downloading: 'Downloading update…',
  ready: 'Starting…',          // (an update is ready — it installs unseen at black)
  timeout: 'Starting…',
  updating: 'Updating…',
  fading: '',
  done: ''
};

/** Is the launch splash still up and able to take an update without asking? */
export function splashCanUpdate(): boolean { return phase === 'checking' || phase === 'downloading' || phase === 'latest'; }
export function splashShowing(): boolean { return phase !== 'done'; }

/** v0.3.45: run once the launch splash has faded away (right away if it already has). */
const whenDone: (() => void)[] = [];
export function whenSplashDone(fn: () => void): void { if (phase === 'done') fn(); else whenDone.push(fn); }
function splashDone(): void { for (const fn of whenDone.splice(0)) fn(); }

/** Start the launch splash (called once, as early as possible). */
export function startSplash(): void {
  const v = $('sp-ver'); if (v) v.textContent = 'v' + VERSION;
  let fromUpdate = false;
  try { fromUpdate = sessionStorage.getItem(STATE_KEY) !== null; sessionStorage.removeItem(STATE_KEY); } catch { /* no storage */ }
  if (fromUpdate || document.documentElement.classList.contains('sp-from-update')) {
    // just installed an update: we're black already — fade in to the menu
    phase = 'fading';
    fadeIn();
    return;
  }
  setPhase('checking');
  startedAt = last = performance.now();
  requestAnimationFrame(frame);
}

/** What the update check found (pwa.ts). */
export function splashResult(r: 'latest' | 'downloading'): void {
  if (r === 'latest' && phase === 'checking') setPhase('latest');
  if (r === 'downloading' && (phase === 'checking' || phase === 'latest')) setPhase('downloading');
}

/**
 * The new version's files are in while the splash is up. v0.3.44: don't
 * switch now — remember it and switch at black, after the bar is full.
 */
export function splashInstall(apply: () => void): void {
  install = apply;
  if (phase !== 'fading') setPhase('ready');
}

/** The 3 s "Updating…" screen, then fade to black and switch to the new version (Update now / Settings). */
export function showUpdating(apply: () => void): void {
  const el = $('splash');
  if (!el) { apply(); return; }
  el.style.display = '';
  el.classList.remove('gone');
  black(0);
  install = apply;
  p = 0; startedAt = last = performance.now();
  const wasDone = phase === 'done';
  setPhase('updating');
  if (wasDone) requestAnimationFrame(frame);
}

function frame(now: number): void {
  if (phase === 'done' || phase === 'fading') return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now - startedAt;
  if (phase === 'updating') p = Math.min(100, t / UPDATING_MS * 100);
  else {
    // fill evenly so it reaches 100 % at MIN_MS …
    const left = (MIN_MS - t) / 1000;
    p = Math.min(100, p + (left > dt ? (100 - p) / left : 400) * dt);
    // … but hold just short while still waiting for an answer or a download
    const waiting = phase === 'checking' || phase === 'downloading';
    if (waiting && t < TIMEOUT_MS) p = Math.min(p, HOLD_AT);
    if (waiting && t >= TIMEOUT_MS) setPhase('timeout');
  }
  draw();
  if (p >= 100) { fadeOut(); return; }
  requestAnimationFrame(frame);
}

/** 0.5 s to black; at black install the update (if one is ready) or hide the splash and fade in. */
function fadeOut(): void {
  const go = install;
  phase = 'fading';
  animate(0, 1, () => {
    if (go) {
      install = null;
      try { sessionStorage.setItem(STATE_KEY, '1'); } catch { /* no storage: the new page starts on the splash */ }
      go();
      setTimeout(() => location.reload(), 4000);   // safety net if it doesn't reload by itself
      return;
    }
    fadeIn();
  });
}

/** Black → the menu: hide the splash art, then fade the black away over 0.5 s. */
function fadeIn(): void {
  const el = $('splash');
  if (!el) { phase = 'done'; splashDone(); return; }
  el.classList.add('sp-blackout');            // art and panel hidden, only the black cover shows
  document.documentElement.classList.remove('sp-from-update');
  black(1);
  animate(1, 0, () => {
    phase = 'done';
    el.style.display = 'none';
    el.classList.remove('sp-blackout');
    splashDone();
  });
}

/** Fade the black cover from `a` to `b` over FADE_MS, then `done`. */
function animate(a: number, b: number, done: () => void): void {
  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / FADE_MS);
    black(a + (b - a) * (k * k * (3 - 2 * k)));   // smooth
    if (k < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}

function black(o: number): void {
  const b = $('sp-black'); if (b) b.style.opacity = String(o);
  document.documentElement.classList.toggle('tovl-dark', o > 0.01);   // v0.3.65: the page behind black too
}

function setPhase(ph: Phase): void {
  phase = ph;
  const t = $('sp-text'); if (t) t.textContent = TEXT[ph];
  draw();
}

function draw(): void {
  const f = $('sp-fill'); if (f) f.style.width = p.toFixed(1) + '%';
  const n = $('sp-sub'); if (n) n.textContent = `${phase === 'updating' ? 'Installing new version' : 'Loading game systems'}… ${Math.floor(p)}%`;
}
