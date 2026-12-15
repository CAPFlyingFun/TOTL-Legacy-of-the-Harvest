/* =====================================================================
   Launch splash + "Updating…" screen (v0.3.37 · v0.3.44 fade · v0.3.121 loading sequence)

   The splash is plain HTML at the top of index.html, so it covers the
   screen from the very first paint (art: public/assets/splash/, set in
   index.html's CSS — portrait / landscape scene + the loading panel).
   This file drives its loading bar, the two lines of text and the fades.

   v0.3.121 THE STARTUP LOADING SEQUENCE (Joshua, 2026-12-15, after
   PocketForge's loading screens: "waits until its live model is fully
   ready"): the splash stays up while real work is done, in steps
   (pwa/boot.ts runs them), and its bar shows how far they actually are:

     1 Checking for updates      (at most 5 s for the first answer)
     2 Loading character models  (the files on the device, then the shared
                                  live body until it is READY, not just in)
     3 Loading game assets       (arena models, sounds, menu art)
     4 Final update check        (an update still downloading is waited for)
     5 Fade to black → the main menu

   The update checker keeps working in the background all along. An update
   found at any point stops the sequence after the step it is in: at black
   it is installed, the page reloads, and the NEW version runs the whole
   sequence again (fading in from black). pwa.ts keeps that from looping.

   Pressing Update in the prompt or in Settings shows the 3 s "Updating…"
   screen, then the same fade to black → install → the new version.

   Returning to the app from the background doesn't reload the page, so it
   doesn't show the splash again — only a fresh launch does.
   ===================================================================== */
import { VERSION } from '../sim/config';

const FADE_MS = 500;         // fade to black, and fade in again (v0.3.65: 0.5 s, was 1 s)
const UPDATING_MS = 3000;    // the "Updating…" screen
const STATE_KEY = 'tovl-splash';   // sessionStorage: "start black" across the update reload

type Phase = 'loading' | 'updating' | 'fading' | 'done';

let phase: Phase = 'done';
let p = 0;                   // bar shown, 0..100
let target = 0;              // bar the work has reached, 0..100 (the shown one glides to it)
let title = 'Loading…';
let detail = '';
let startedAt = 0;
let last = 0;
/** What to do at black: install the new version (set when one is ready). */
let install: (() => void) | null = null;

const $ = (id: string) => document.getElementById(id);

/** Is the launch splash still up and able to take an update without asking? */
export function splashCanUpdate(): boolean { return phase === 'loading'; }
export function splashShowing(): boolean { return phase !== 'done'; }
/** v0.3.121 an update is in and waiting for black (the loading sequence stops after its step) */
export function updateWaiting(): boolean { return install !== null; }

/** v0.3.45: run once the launch splash has faded away (right away if it already has). */
const whenDone: (() => void)[] = [];
export function whenSplashDone(fn: () => void): void { if (phase === 'done') fn(); else whenDone.push(fn); }
function splashDone(): void { for (const fn of whenDone.splice(0)) fn(); }

/** Start the launch splash (called once, as early as possible): it shows until `finishSplash`. */
export function startSplash(): void {
  const v = $('sp-ver'); if (v) v.textContent = 'v' + VERSION;
  let fromUpdate = false;
  try { fromUpdate = sessionStorage.getItem(STATE_KEY) !== null; sessionStorage.removeItem(STATE_KEY); } catch { /* no storage */ }
  phase = 'loading';
  startedAt = last = performance.now();
  setStatus('Checking for updates…', '');
  if (fromUpdate || document.documentElement.classList.contains('sp-from-update')) {
    // v0.3.121 just installed an update: we're black already -- the new version's loading screen fades in from black
    document.documentElement.classList.remove('sp-from-update');
    black(1);
    animate(1, 0, () => { /* (the sequence is already running underneath) */ });
  }
  requestAnimationFrame(frame);
}

/** v0.3.121 the sequence's place: the step's words, its detail line and how far it all is (0..1). */
export function splashStatus(stepTitle: string, stepDetail: string, progress: number): void {
  if (phase !== 'loading') return;
  setStatus(stepTitle, stepDetail);
  target = Math.max(target, Math.min(100, progress * 100));
}

/** v0.3.121 the sequence is done (or stopped for an update): fill the bar, fade to black, then the menu or the update. */
export function finishSplash(): void {
  if (phase !== 'loading') return;
  target = 100;
  if (install) setStatus('Installing update…', 'Restarting with the new version');
  else setStatus('Ready', '');
}

/**
 * The new version's files are in while the splash is up: don't switch now — remember it and switch at black
 * (v0.3.121: the loading sequence stops after the step it is in).
 */
export function splashInstall(apply: () => void): void {
  install = apply;
  if (phase === 'loading') setStatus('Update downloaded', 'Restarting with the new version…');
}

/** The 3 s "Updating…" screen, then fade to black and switch to the new version (Update now / Settings). */
export function showUpdating(apply: () => void): void {
  const el = $('splash');
  if (!el) { apply(); return; }
  el.style.display = '';
  el.classList.remove('gone');
  black(0);
  install = apply;
  p = 0; target = 0; startedAt = last = performance.now();
  const wasDone = phase === 'done';
  phase = 'updating';
  setStatus('Updating…', '');
  if (wasDone) requestAnimationFrame(frame);
}

function frame(now: number): void {
  if (phase === 'done' || phase === 'fading') return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (phase === 'updating') p = Math.min(100, (now - startedAt) / UPDATING_MS * 100);
  else {
    // (glides toward the work done, quickly, never backwards; 100 only once the sequence says it's finished)
    const fast = target >= 100 ? 3 : 1;   // (the work all done: the bar fills in a moment)
    p = Math.min(target, p + Math.max(8 * fast * dt, (target - p) * Math.min(1, dt * 6 * fast)));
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

function setStatus(t1: string, t2: string): void {
  title = t1; detail = t2;
  const t = $('sp-text'); if (t) t.textContent = title;
  draw();
}

function draw(): void {
  const f = $('sp-fill'); if (f) f.style.width = p.toFixed(1) + '%';
  const n = $('sp-sub');
  if (n) n.textContent = phase === 'updating' ? `Installing new version… ${Math.floor(p)}%` : `${detail ? detail + ' · ' : ''}${Math.floor(p)}%`;
}
