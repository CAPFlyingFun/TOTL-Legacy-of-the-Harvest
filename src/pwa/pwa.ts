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
   Nothing here runs in `npm run dev`.
   ===================================================================== */
import { registerSW } from 'virtual:pwa-register';
import { VERSION } from '../sim/config';
import { shell } from '../shell/shellApi';
import { startSplash, splashResult, splashCanUpdate, splashInstall, showUpdating } from './splash';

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

/** The 3 s "Updating…" screen, then switch to the new version (the page reloads). */
function installNow(): void { showUpdating(() => { updateSW?.(true); }); }

export function setupPwa(): void {
  setupPanel();
  startSplash();
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) { splashResult('latest'); return; }

  navigator.storage?.persist?.().catch(() => {});

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateReady = true;
      setStatus('Update downloaded and ready.');
      if (splashCanUpdate()) splashInstall(() => { updateSW?.(true); });   // launch: no prompt, no flash
      else if (manualCheck) installNow();
      else promptUpdate();
    },
    onOfflineReady() { shell().toast('Ready to play offline ✓'); },
    onRegisteredSW(_url, reg) { registration = reg; launchCheck(); }
  });

  const autoCheck = async () => {
    const v = await latestVersion();
    if (v && v !== VERSION) registration?.update();
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoCheck(); });
  setInterval(autoCheck, 30 * 60 * 1000);
}

/** v0.3.37: the launch splash's check — newer on the server? download it behind the splash. */
async function launchCheck(): Promise<void> {
  if (!splashCanUpdate()) return;
  const v = await latestVersion();
  if (!v || v === VERSION) { splashResult('latest'); return; }   // up to date, or offline
  splashResult('downloading');
  try { await registration?.update(); } catch { /* the splash times out; the prompt comes later */ }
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

/** Version of the newest build on the server (null when offline). */
async function latestVersion(): Promise<string | null> {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    return r.ok ? (await r.json()).version : null;
  } catch { return null; }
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
