/* =====================================================================
   v0.3.121 THE STARTUP LOADING SEQUENCE (Joshua, 2026-12-15: "reference how PocketForge implemented its loading
   screen and waits until its live model is fully ready... a similar startup loading sequence whenever the game is
   launched or refreshed").

   PocketForge (src/loadingScreen.ts, runtime.ts `modelsProgress`): the screen stays until every live model says
   READY -- its Character Builder room has the body and outfit in and the cloth settled (ccbsRoom.ts) -- with a most
   it may wait, real progress and a fade. TOTL's live body opens through the same room code, so it waits the same way.

   The steps, on the HD Retro Sci-Fi splash (splash.ts draws them):
     1 Checking for updates     the first thing; at most CHECK_MS for an answer (offline: on at once)
     2 Loading character models the characters' files kept on the device (downloaded if missing), then the shared
                                live body opened and waited for until it is ready (when one is wanted)
     3 Loading game assets      the arena's models, the sounds' files, the menu's art (the rest stays on demand)
     4 Final update check       asked again; a newer version still downloading is waited for (FINAL_MS at most)
     5 Fade to black → the main menu, or → the update installed and the new version loading from step 1
   The update checker works on in the background through every step (pwa.ts); an update that is in stops the
   sequence after the step it is in. Offline: every step goes on with what is on the device.
   The live body keeps running between matches afterwards, as before (liveSession.ts runBetweenMatches).
   ===================================================================== */
import type { Game } from '../game';
import { bootCheck, finalCheck } from './pwa';
import { finishSplash, splashStatus, updateWaiting } from './splash';
import { groupsFor, keepFiles, missingOf } from './deviceFiles';
import { SOUNDS } from '../audio/sound';

/** GAME TUNING: the most each wait may take (seconds) before going on (it carries on in the background). */
export const BOOT = Object.freeze({
  checkS: 5,          // step 1: the first update check
  filesS: 120,        // step 2: downloading the characters' files (first launch online)
  liveS: 45,          // step 2: the live body getting ready
  liveTypicalS: 8,    // (the bar's guess at how long the live body takes, until it says it's ready)
  finalS: 12,         // step 4: an update still downloading
});

/** Each step's share of the bar. */
const SHARE = { check: 0.06, files: 0.27, live: 0.32, assets: 0.27, final: 0.08 } as const;

const mb = (b: number) => (b / 1048576).toFixed(1);
const wait = (s: number) => new Promise<'late'>((ok) => setTimeout(() => ok('late'), s * 1000));

/** The menu's own art (decoded now, so the menu opens drawn). Everything else loads when it's first needed. */
const MENU_ART = ['assets/ui/hero.webp', 'assets/ui/crest.webp', 'assets/ui/menu-portrait.webp', 'assets/ui/menu-landscape.webp'];

/** Run the sequence once (main.ts), then hand over to the fade. */
export async function runBoot(game: Game): Promise<void> {
  let at = 0;   // the bar's start for the step running (0..1)
  const say = (title: string, detail: string, within: number, share: number) => splashStatus(title, detail, at + share * Math.max(0, Math.min(1, within)));
  const next = (share: number) => { at += share; };
  const stopped = () => updateWaiting();
  try {
    // 1 ---- CHECKING FOR UPDATES
    say('Checking for updates…', 'Contacting the server', 0, SHARE.check);
    const first = await bootCheck(BOOT.checkS * 1000);
    say('Checking for updates…', first === 'newer' ? 'Update found · downloading in the background' : first === 'offline' ? 'Offline · using the saved game' : first === 'ready' ? 'Update downloaded' : 'Up to date', 1, SHARE.check);
    next(SHARE.check);
    if (stopped()) return;

    // 2 ---- LOADING CHARACTER MODELS: their files on the device, then the shared live body until it is READY
    const live = await game.field.liveWant().catch(() => null);
    const groups = groupsFor(true, [{ character: 'mary', pregnant: !!live }, { character: 'john', pregnant: false }]);
    const missing = await missingOf(groups).catch(() => []);
    if (missing.length) {
      const t0 = performance.now(), late = () => stopped() || (performance.now() - t0) / 1000 > BOOT.filesS;
      await keepFiles(missing, (done, total) => say('Loading character models…', `Downloading characters ${mb(done)} of ${mb(total)} MB`, done / Math.max(1, total), SHARE.files), late)
        .catch(() => ({ failed: missing.length, full: false }));
    }
    say('Loading character models…', 'Characters on this device', 1, SHARE.files);
    next(SHARE.files);
    if (stopped()) return;
    if (live) {
      const t0 = performance.now();
      let stage = 'Opening the live body';
      const tick = setInterval(() => {
        const s = (performance.now() - t0) / 1000;
        say('Loading character models…', `Live body: ${stage}`, Math.min(0.95, s / BOOT.liveTypicalS), SHARE.live);
      }, 200);
      const r = await Promise.race([game.field.warmLive((s) => { stage = s === 'ready' ? 'ready' : s; }), wait(BOOT.liveS)]);
      clearInterval(tick);
      say('Loading character models…', r === true ? 'Live body ready' : r === 'late' ? 'Live body still opening (continues in the background)' : 'Live body unavailable', 1, SHARE.live);
    } else say('Loading character models…', 'No live body needed', 1, SHARE.live);
    next(SHARE.live);
    if (stopped()) return;

    // 3 ---- LOADING GAME ASSETS: the arena's models, the sounds' files, the menu's art
    const jobs: { name: string; run: () => Promise<unknown> }[] = [
      { name: 'Arena models', run: () => game.loadAssets() },
      ...MENU_ART.map((u) => ({ name: 'Menu art', run: () => decodeImage(u) })),
      ...(Object.keys(SOUNDS) as (keyof typeof SOUNDS)[]).filter((id) => !SOUNDS[id].off).map((id) => ({ name: 'Sounds', run: () => fetchQuietly(`${import.meta.env.BASE_URL}audio/sfx/${id}.mp3`) })),
    ];
    let done = 0;
    say('Loading game assets…', jobs[0].name, 0, SHARE.assets);
    await Promise.all(jobs.map((j) => j.run().catch(() => { /* (that one loads when needed) */ }).finally(() => { done++; say('Loading game assets…', `${j.name} · ${done} of ${jobs.length}`, done / jobs.length, SHARE.assets); })));
    next(SHARE.assets);
    if (stopped()) return;

    // 4 ---- FINAL UPDATE CHECK (a newer version still downloading is waited for, a while)
    say('Final update check…', 'Contacting the server', 0, SHARE.final);
    const last = await finalCheck(BOOT.finalS * 1000, (s) => say('Final update check…', `Downloading update… ${Math.floor(s)} s`, Math.min(0.9, s / BOOT.finalS), SHARE.final));
    say('Final update check…', last === 'ready' ? 'Update downloaded' : last === 'offline' ? 'Offline · using the saved game' : last === 'timeout' ? 'Update still downloading · it will be offered' : 'Up to date', 1, SHARE.final);
  } catch (e) {
    console.warn('[boot]', e);   // (whatever failed, the game still opens)
  } finally {
    // 5 ---- FADE TO BLACK: the main menu, or the update installed and the new version loading again
    finishSplash();
  }
}

/** A picture fetched and decoded (so it draws at once). */
function decodeImage(url: string): Promise<void> {
  const img = new Image();
  img.src = new URL(url, document.baseURI).href;
  return img.decode().catch(() => undefined);
}

/** A file fetched once, so it is in the cache when first played (sounds are decoded after the first tap: sound.ts). */
async function fetchQuietly(url: string): Promise<void> {
  const r = await fetch(url);
  if (r.ok) await r.arrayBuffer();
}
