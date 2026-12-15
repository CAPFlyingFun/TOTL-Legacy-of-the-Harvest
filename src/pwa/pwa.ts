/* =====================================================================
   PWA — offline play, update checks and "new version ready" prompt.
   • A service worker caches the whole game, so it runs with no signal.
   • Automatic checks: when the app opens, when it comes back to the
     screen, and every 30 minutes while open. Each check reads the tiny
     version.json on GitHub Pages; if it's newer, the new files download
     in the background and we ASK before switching (never mid-match).
   • Manual check: Settings → Profile → App updates → Check for updates.
   • Asks the browser to keep saved progress (localStorage) persistent.
   • v0.3.37: on a fresh launch the splash (splash.ts) checks first; an
     update found then installs behind it with no prompt and no flash.
     Found later → we ask, as before. Update now / Settings → the 3 s
     "Updating…" screen, then the new version.
   • v0.3.121 the startup loading sequence (boot.ts) asks `bootCheck` first
     (at most 5 s) and `finalCheck` last, while the checker keeps working
     in the background; an update in during it installs at black and the
     new version loads again from the start. INSTALL_KEY stops a loop: a
     version that didn't take after one reload isn't installed again
     automatically this session (the usual prompt offers it).
   Nothing here runs in `npm run dev`.
   ===================================================================== */
import { registerSW } from 'virtual:pwa-register';
import { VERSION } from '../sim/config';
import { shell } from '../shell/shellApi';
import { startSplash, splashCanUpdate, splashInstall, showUpdating, updateWaiting, whenSplashDone } from './splash';

let registration: ServiceWorkerRegistration | undefined;
let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let updateReady = false;   // new version downloaded, waiting for "Update now"
let manualCheck = false;   // Settings → Check for updates asked: install as soon as it's in

/** Show the Update now / Later dialog. */
function promptUpdate(): void {
  latestVersion().then(v => {
    shell().modal('Update ready',
      `Version ${v ? 'v' + v : 'new'} is downloaded (you have v${VERSION}). Update now? Your progress is kept.`,
      [['Update now', () => installNow(), true], ['Later', () => setStatus('Update downloaded. Tap Check for updates to install it.')]]);
  });
}

/** v0.3.121 sessionStorage: the version a startup install went to (a reload that didn't bring it in isn't repeated) */
const INSTALL_KEY = 'totl-boot-install';
/** v0.3.121 this session already tried to install at startup and it didn't take: no more automatic installs */
let noAutoInstall = false;
/** v0.3.121 what the server said it has (null: not known yet, or offline) */
let serverVersion: string | null = null;
/** v0.3.121 a download of a newer version was asked for (registration.update) */
let downloading = false;
const readyWaiters = new Set<() => void>();

/** v0.3.121 at startup: install the downloaded version behind the loading screen, once (no loops) */
function bootInstall(): void {
  if (noAutoInstall) { promptLater(); return; }
  splashInstall(() => {
    try { sessionStorage.setItem(INSTALL_KEY, serverVersion ?? 'new'); } catch { /* (no storage: no guard) */ }
    updateSW?.(true);
  });
}
/** (an update that couldn't install at startup: offered by the usual prompt once the menu is up) */
function promptLater(): void { setStatus('Update downloaded and ready.'); whenSplashDone(() => promptUpdate()); }

/** The 3 s "Updating…" screen, then switch to the new version (the page reloads). */
function installNow(): void { showUpdating(() => { updateSW?.(true); }); }

export function setupPwa(): void {
  setupPanel();
  // v0.3.121 came back from a startup install: did it take? (if not, don't try again this session)
  try {
    const want = sessionStorage.getItem(INSTALL_KEY);
    sessionStorage.removeItem(INSTALL_KEY);
    if (want !== null && want !== VERSION && want !== 'new') noAutoInstall = true;
  } catch { /* no storage */ }
  startSplash();
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;

  navigator.storage?.persist?.().catch(() => {});

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateReady = true;
      setStatus('Update downloaded and ready.');
      for (const w of [...readyWaiters]) w();
      if (splashCanUpdate()) bootInstall();   // launch: no prompt, no flash
      else if (manualCheck) installNow();
      else promptUpdate();
    },
    onOfflineReady() { shell().toast('Ready to play offline ✓'); },
    onRegisteredSW(_url, reg) { registration = reg; registered?.(); }
  });

  const autoCheck = async () => {
    const v = await latestVersion();
    if (v && v !== VERSION) registration?.update();
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoCheck(); });
  setInterval(autoCheck, 30 * 60 * 1000);
}

let registered: (() => void) | null = null;
/** The service worker registered (null: not in this build, or not yet after `ms`). */
function whenRegistered(ms: number): Promise<boolean> {
  if (registration) return Promise.resolve(true);
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return Promise.resolve(false);
  return new Promise((ok) => {
    const t = setTimeout(() => { registered = null; ok(!!registration); }, ms);
    registered = () => { clearTimeout(t); registered = null; ok(true); };
  });
}

/** Ask the server for the newest version and, if it's newer, start downloading it (the checker works on in the background). */
async function lookAndFetch(ms: number): Promise<'latest' | 'newer' | 'offline'> {
  const v = await latestVersion(ms);
  if (v) serverVersion = v;
  if (!v) return 'offline';
  if (v === VERSION) return 'latest';
  if (!downloading && registration) {
    downloading = true;
    registration.update().catch(() => { downloading = false; });   // (the files arrive in the background: onNeedRefresh)
  }
  return 'newer';
}

/**
 * v0.3.121 STARTUP STEP 1 (Joshua: "Wait a maximum of 5 seconds for the initial check before continuing"): what the
 * server has, the download of a newer one started (and left running while the game loads). 'ready' when it is in.
 */
export async function bootCheck(ms = 5000): Promise<'latest' | 'newer' | 'offline' | 'ready' | 'off'> {
  const t0 = performance.now();
  if (!(await whenRegistered(ms))) return import.meta.env.DEV || !('serviceWorker' in navigator) ? 'off' : 'offline';
  if (updateWaiting()) return 'ready';
  if (noAutoInstall) return 'latest';
  const r = await lookAndFetch(Math.max(500, ms - (performance.now() - t0)));
  return updateWaiting() ? 'ready' : r;
}

/**
 * v0.3.121 STARTUP STEP 4 (Joshua: "Check once more before entering the main menu"): asked again; a newer version that is
 * downloading is waited for (at most `ms`) so it installs before the menu instead of being found just after it.
 * `onWait(seconds)` while it waits.
 */
export async function finalCheck(ms = 12000, onWait?: (s: number) => void): Promise<'latest' | 'offline' | 'ready' | 'timeout' | 'off'> {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return 'off';
  if (!registration && !(await whenRegistered(2000))) return 'offline';
  if (updateWaiting()) return 'ready';
  if (noAutoInstall) return 'latest';
  const r = await lookAndFetch(4000);
  if (updateWaiting()) return 'ready';
  if (r !== 'newer') return r;
  // (downloading: wait for it to be in, a while at most -- then on to the menu; the prompt offers it when it lands)
  const t0 = performance.now();
  return new Promise((ok) => {
    const tick = setInterval(() => onWait?.((performance.now() - t0) / 1000), 250);
    const done = (v: 'ready' | 'timeout') => { clearInterval(tick); clearTimeout(t); readyWaiters.delete(w); ok(v); };
    const w = () => done('ready');
    const t = setTimeout(() => done(updateWaiting() ? 'ready' : 'timeout'), ms);
    readyWaiters.add(w);
  });
}

/** Manual "Check for updates": reports what happened in the panel. */
export async function checkForUpdates(): Promise<void> {
  if (updateReady) { installNow(); return; }
  if (import.meta.env.DEV || !('serviceWorker' in navigator) || !registration) {
    setStatus('Updates work in the installed app (or the GitHub Pages site).');
    return;
  }
  setStatus('Checking…');
  const v = await latestVersion();
  if (!v) { setStatus('Offline: can\'t check right now. You can keep playing.'); return; }
  if (v === VERSION) { setStatus(`You're up to date (v${VERSION}).`); return; }
  setStatus(`Downloading v${v}…`);
  manualCheck = true;   // install straight away (Updating… screen) once it's in
  try { await registration.update(); } catch { setStatus('Download failed. Try again in a moment.'); return; }
  // If the new files arrive, onNeedRefresh shows the dialog. Give a hint if it takes a while.
  setTimeout(() => { if (!updateReady) setStatus(`v${v} is still downloading… it will install when ready.`); }, 8000);
}

/** Version of the newest build on the server (null when offline, or no answer within `ms` -- v0.3.121). */
async function latestVersion(ms = 8000): Promise<string | null> {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store', signal: stop.signal });
    return r.ok ? (await r.json()).version : null;
  } catch { return null; } finally { clearTimeout(t); }
}

/* ---------- Settings → Profile → App updates panel ---------- */
function setStatus(text: string): void {
  const el = document.getElementById('update-status');
  if (el) el.textContent = text;
}

function setupPanel(): void {
  const v = document.getElementById('app-version');
  if (v) v.textContent = 'v' + VERSION;
  const btn = document.getElementById('check-updates');
  if (btn) btn.onclick = () => { checkForUpdates(); };
}
