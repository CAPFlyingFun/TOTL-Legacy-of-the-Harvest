/* =====================================================================
   Launch splash + "Updating…" screen (v0.3.37)

   The splash is plain HTML at the top of index.html, so it covers the
   screen from the very first paint. This file drives its loading bar:

     checking     slow, CHECK_RATE %/s, while we ask the server whether a
                  newer version exists
     latest       no update (or offline): ramps up fast and opens the menu
     downloading  an update was found: DOWNLOAD_RATE %/s, but holds at
                  HOLD_AT % until the new files are really in
     installing   new files are in: save the bar, switch to the new version
                  (the page reloads behind the splash)
     finishing    the reloaded (new) page: carries on from the saved bar,
                  ramps to 100 % and opens the menu — no flash
     timeout      no answer after TIMEOUT_MS (slow / no internet): finish and
                  let the normal "update ready" prompt handle it later

   The same screen is the 3 s "Updating…" screen when you press Update in
   the prompt or in Settings (showUpdating).

   Returning to the app from the background doesn't reload the page, so it
   doesn't show the splash again — only a fresh launch does.
   ===================================================================== */
import { VERSION } from '../sim/config';

/** Splash art. Add the files to public/assets/splash/ and set the paths here. */
const SPLASH_ART: { portrait?: string; landscape?: string } = {};

const CHECK_RATE = 8;        // %/s while checking
const DOWNLOAD_RATE = 30;    // %/s while an update downloads
const HOLD_AT = 90;          // never show more than this until the update is in
const FAST_RATE = 160;       // %/s when ramping up to 100 %
const TIMEOUT_MS = 8000;     // give up waiting for the server after this long
const UPDATING_MS = 3000;    // the "Updating…" screen
const STATE_KEY = 'tovl-splash';   // sessionStorage: survives the update reload only

type Phase = 'checking' | 'latest' | 'downloading' | 'installing' | 'finishing' | 'timeout' | 'updating' | 'done';
interface Saved { p: number; t: number }

let phase: Phase = 'done';
let p = 0;              // bar, 0..100
let base = 0;           // ms already spent before this page (carried over a reload)
let startedAt = 0;
let last = 0;
let afterUpdating: (() => void) | null = null;

const $ = (id: string) => document.getElementById(id);
const TEXT: Record<Phase, string> = {
  checking: 'Checking for updates…',
  latest: 'Starting…',
  downloading: 'Downloading update…',
  installing: 'Installing update…',
  finishing: `Updated to v${VERSION} ✓`,
  timeout: 'Starting…',
  updating: 'Updating…',
  done: ''
};

/** Is the launch splash still up and able to take an update without asking? */
export function splashCanUpdate(): boolean { return phase === 'checking' || phase === 'downloading'; }
export function splashShowing(): boolean { return phase !== 'done'; }

/** Start the launch splash (called once, as early as possible). */
export function startSplash(): void {
  const v = $('sp-ver'); if (v) v.textContent = 'v' + VERSION;
  applyArt();
  addEventListener('resize', applyArt);
  let saved: Saved | null = null;
  try { saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null'); sessionStorage.removeItem(STATE_KEY); } catch { /* no storage */ }
  if (saved) { p = Math.min(100, saved.p); base = saved.t; setPhase('finishing'); }   // just updated: carry on
  else setPhase('checking');
  startedAt = last = performance.now();
  requestAnimationFrame(frame);
}

/** What the update check found (pwa.ts). Ignored once the splash has moved on. */
export function splashResult(r: 'latest' | 'downloading'): void {
  if (r === 'latest' && phase === 'checking') setPhase('latest');
  if (r === 'downloading' && phase === 'checking') setPhase('downloading');
}

/**
 * The new version's files are in while the splash is up: save the bar and
 * switch over (the page reloads behind the splash and finishes from there).
 */
export function splashInstall(apply: () => void): void {
  setPhase('installing');
  save({ p: Math.min(p, HOLD_AT), t: elapsed() });
  apply();
  setTimeout(() => location.reload(), 4000);   // safety net if it doesn't reload by itself
}

/** The 3 s "Updating…" screen, then switch to the new version (Update now / Settings). */
export function showUpdating(apply: () => void): void {
  const el = $('splash');
  if (!el) { apply(); return; }
  el.style.display = '';
  el.classList.remove('gone');
  p = 0; base = 0; startedAt = last = performance.now();
  afterUpdating = () => {
    save({ p: 100, t: TIMEOUT_MS });   // the reloaded page just shows a full bar and opens the menu
    apply();
    setTimeout(() => location.reload(), 4000);
  };
  const wasDone = phase === 'done';
  setPhase('updating');
  if (wasDone) requestAnimationFrame(frame);
}

function frame(now: number): void {
  if (phase === 'done') return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if ((phase === 'checking' || phase === 'downloading') && elapsed() > TIMEOUT_MS) setPhase('timeout');
  switch (phase) {
    case 'checking': p = Math.min(HOLD_AT, p + CHECK_RATE * dt); break;
    case 'downloading': p = Math.min(HOLD_AT, p + DOWNLOAD_RATE * dt); break;
    case 'installing': break;                                   // holds while it switches
    case 'updating': p = Math.min(100, (now - startedAt) / UPDATING_MS * 100); break;
    default: p = Math.min(100, p + FAST_RATE * dt);             // latest · finishing · timeout
  }
  draw();
  if (p >= 100) {
    if (phase === 'updating') { const go = afterUpdating; afterUpdating = null; phase = 'installing'; go?.(); }
    else { finish(); return; }
  }
  requestAnimationFrame(frame);
}

function finish(): void {
  phase = 'done';
  const el = $('splash');
  if (!el) return;
  el.classList.add('gone');
  setTimeout(() => { if (phase === 'done') el.style.display = 'none'; }, 400);
}

function setPhase(ph: Phase): void {
  phase = ph;
  const t = $('sp-text'); if (t) t.textContent = TEXT[ph];
  draw();
}

function draw(): void {
  const f = $('sp-fill'); if (f) f.style.width = p.toFixed(1) + '%';
  const n = $('sp-pct'); if (n) n.textContent = Math.floor(p) + '%';
}

function elapsed(): number { return base + performance.now() - startedAt; }
function save(s: Saved): void { try { sessionStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch { /* no storage */ } }

/** Portrait or landscape art, whichever fits the screen (placeholder if none yet). */
function applyArt(): void {
  const el = $('splash'), art = el?.querySelector<HTMLElement>('.sp-art');
  if (!el || !art) return;
  const src = innerWidth > innerHeight ? SPLASH_ART.landscape ?? SPLASH_ART.portrait : SPLASH_ART.portrait ?? SPLASH_ART.landscape;
  el.classList.toggle('has-art', !!src);
  if (src) art.style.backgroundImage = `url("${src}")`;
}
