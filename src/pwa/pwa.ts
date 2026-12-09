/* =====================================================================
   PWA — offline play, update checks and "new version ready" prompt.
   • A service worker caches the whole game, so it runs with no signal.
   • When the app comes back to the foreground (and every 30 minutes),
     it checks version.json on the network. If a newer build is on
     GitHub Pages, the new files download in the background and we ask
     before switching, so a match is never interrupted.
   • Asks the browser to keep saved progress (localStorage) persistent.
   Nothing here runs in `npm run dev`.
   ===================================================================== */
import { registerSW } from 'virtual:pwa-register';
import { VERSION } from '../sim/config';
import { shell } from '../shell/shellApi';

export function setupPwa(): void {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;

  navigator.storage?.persist?.().catch(() => {});

  let registration: ServiceWorkerRegistration | undefined;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      latestVersion().then(v => {
        shell().modal('Update ready',
          `Version ${v ? 'v' + v : 'new'} is downloaded (you have v${VERSION}). Update now? Your progress is kept.`,
          [['Update now', () => { updateSW(true); }, true], ['Later', () => {}]]);
      });
    },
    onOfflineReady() { shell().toast('Ready to play offline ✓'); },
    onRegisteredSW(_url, reg) { registration = reg; }
  });

  const check = async () => {
    const v = await latestVersion();
    if (v && v !== VERSION) registration?.update();
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(check, 30 * 60 * 1000);
}

/** Version of the newest build on the server (null when offline). */
async function latestVersion(): Promise<string | null> {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    return r.ok ? (await r.json()).version : null;
  } catch { return null; }
}
