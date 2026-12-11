/* =====================================================================
   v0.3.65 THE SCREEN'S REAL SIZE (Joshua: "it should grab and use the
   reported screen size from each device… and periodically check to make
   sure nothing changes… but definitely on rotations, transitions, etc.")

   Every full-screen layer (the launch splash and its black, the match's
   loading screen, its picture, the 3D competitors, the black before the
   countdown, Cinematic full screen) is sized from --app-w / --app-h set
   here, not from the browser's `inset: 0`: on an iPhone home-screen app
   that can stop short of the very bottom (the home bar strip, ~50 px),
   showing what's under the black.

   The size: the largest the browser reports (the window, the page, the
   visual viewport); in the installed app, the whole screen the device
   reports for this orientation. Checked on resize, rotation (at once and
   again as it settles), the visual viewport changing, coming back to the
   app, the page being shown again, and once a second in case anything
   else changes. Each change: the two CSS values and a 'tovl:screen' event.
   ===================================================================== */

let w = 0, h = 0;

/** The size every full-screen layer uses (CSS pixels). */
export function appSize(): { w: number; h: number } { return { w, h }; }

function standalone(): boolean {
  try { return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true; }
  catch { return false; }
}

/** Read the size now; set the CSS values when it changed. */
export function measureScreen(): void {
  const de = document.documentElement, vv = window.visualViewport;
  let nw = Math.max(innerWidth || 0, de.clientWidth || 0, vv ? Math.round(vv.width * (vv.scale || 1)) : 0);
  let nh = Math.max(innerHeight || 0, de.clientHeight || 0, vv ? Math.round(vv.height * (vv.scale || 1)) : 0);
  if (standalone() && screen?.width && screen?.height) {
    // the installed app fills the whole screen: the device's own size for this orientation
    const portrait = nh >= nw, a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height);
    const fw = portrait ? a : b, fh = portrait ? b : a;
    if (Math.abs(fw - nw) <= 2) nh = Math.max(nh, fh);
  }
  if (!nw || !nh || (nw === w && nh === h)) return;
  w = nw; h = nh;
  de.style.setProperty('--app-w', `${w}px`);
  de.style.setProperty('--app-h', `${h}px`);
  dispatchEvent(new CustomEvent('tovl:screen', { detail: { w, h } }));
}

let started = false;
/** Start watching (once, as early as possible). */
export function watchScreen(): void {
  if (started) return;
  started = true;
  measureScreen();
  const soon = () => { measureScreen(); for (const ms of [60, 200, 500, 1000]) setTimeout(measureScreen, ms); };   // (a rotation settles over a moment)
  addEventListener('resize', measureScreen);
  addEventListener('orientationchange', soon);
  screen.orientation?.addEventListener?.('change', soon);
  window.visualViewport?.addEventListener('resize', measureScreen);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); });
  addEventListener('pageshow', soon);
  setInterval(measureScreen, 1000);
}
