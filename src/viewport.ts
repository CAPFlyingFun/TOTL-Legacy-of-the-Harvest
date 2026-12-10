/* =====================================================================
   Viewport — keeps --app-h equal to the REAL screen height.
   ---------------------------------------------------------------------
   iOS bug (WebKit 301994): an installed Home Screen app with a see-through
   status bar can lay its page out a status bar SHORT of the screen — seen
   873 of 932 on Joshua's iPhone 15 Plus held upright — on opening, after a
   reload (the v0.3.37 auto-update reloads behind the splash) and after a
   turn. Then 100vh / 100dvh and every `position: fixed; inset: 0` layer
   stop 59 px early and a dark strip shows at the bottom.

   v0.3.42 — the same fix as PocketForge (src/autoHide.ts there):
     • the screen's own height is used for an installed app whenever the
       page is laid out only a status bar or so short of it; it also
       allows for Safari's page zoom (aA − / +), which an installed app
       takes from the website
     • --app-h is set on <html>; html, body and every full-screen layer
       (splash, menu art, the background pattern, dialog backdrop) use it
       instead of inset: 0 (see index.html)
     • measured again on open, resize, turn, coming back to the app, the
       visible area changing — and again 0.1, 0.25, 0.6, 1.2 s later,
       because an iPhone tells the new size a little late
     • "heal": while the window is still short, the page is taken away
       and put back in one go, which makes WebKit lay it out afresh
       (nothing is drawn between, so nothing flickers; at most every 3 s,
       never while typing). Not yet confirmed on an iPhone — the dev
       Performance panel's Screen line says "healed ×n".

   Also lets the dev menu simulate phone safe areas (notch + home bar)
   on any screen, by overriding the --sat/--sar/--sab/--sal variables.
   ===================================================================== */

const root = document.documentElement;

/** The most an iPhone's report is believed to fall short by (a status bar and a little): more is something else. */
const SHORT_MOST = 120;

/** Opened from the Home Screen (iOS's own flag, or the display mode the browser reports). */
function homeScreenApp(): boolean {
  if ((navigator as unknown as { standalone?: boolean }).standalone === true) return true;
  try {
    return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
  } catch { return false; }
}

/** Safari's page-zoom steps (aA › − / +): an installed app takes its website's zoom. */
const ZOOMS = [0.5, 0.75, 0.85, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3];

/**
 * The page's zoom and the screen's size across and down as held, in the
 * screen's points — or null when the window isn't the whole screen's width
 * at one of Safari's zoom steps (an iPad split view, a desktop window…).
 */
function zoomedScreen(): { zoom: number; across: number; down: number } | null {
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
  const w = window.innerWidth, h = window.innerHeight;
  if (!(w > 0 && h > 0 && long > 0)) return null;
  const upright = h >= w;                       // screen.width/height don't turn on iOS: the window's shape says which way
  const across = upright ? short : long, down = upright ? long : short;
  const raw = across / w;
  const zoom = ZOOMS.find(z => Math.abs(raw - z) <= z * 0.015);
  if (zoom === undefined) return null;
  if (h * zoom > down + 2) return null;          // taller than the screen at that zoom: not the whole screen zoomed
  return { zoom, across, down };
}

/** The screen's full height in CSS px for an installed app laid out a little short, otherwise null. */
function fullScreenHeight(): number | null {
  if (!homeScreenApp()) return null;
  const z = zoomedScreen();
  if (!z) return null;
  const doc = root.clientHeight || 0;
  const laid = doc > 0 ? Math.min(window.innerHeight, doc) : window.innerHeight;
  const short = z.down - laid * z.zoom;          // how far short of the screen, in the screen's points
  return short >= -2 && short <= SHORT_MOST ? Math.ceil(z.down / z.zoom) : null;
}

/** Height the app should fill, in CSS pixels. */
export function measureAppHeight(): number {
  return Math.round(fullScreenHeight() ?? window.innerHeight);
}

/* ---------- heal: ask WebKit to lay the page out again ---------- */
let heals = 0;
let healedAt = -Infinity;
function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  if (a.isContentEditable || a.tagName === 'TEXTAREA') return true;
  return a.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color|file)$/i.test((a as HTMLInputElement).type);
}
function heal(): void {
  if (!document.body || !homeScreenApp() || typing()) return;
  const z = zoomedScreen();
  if (!z) return;
  const gap = z.down - window.innerHeight * z.zoom;   // how far short the window is, in screen points
  if (gap < 20 || gap > SHORT_MOST) return;
  const now = performance.now();
  if (now - healedAt < 3000) return;
  healedAt = now;
  heals++;
  // what was scrolled is put back after (a box taken off the page forgets its scroll)
  const scrolled: [Element, number, number][] = [];
  for (const el of document.body.querySelectorAll('*')) if (el.scrollTop || el.scrollLeft) scrolled.push([el, el.scrollTop, el.scrollLeft]);
  const body = document.body, was = body.style.display;
  body.style.display = 'none';
  void body.offsetHeight;
  body.style.display = was;
  void body.offsetHeight;
  for (const [el, t, l] of scrolled) { el.scrollTop = t; el.scrollLeft = l; }
}

/** The page is never scrolled itself: an iPhone can leave it shifted up after a turn or coming back. */
function unshift(): void {
  if (typing()) return;
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
}

function apply(): void {
  heal();
  unshift();
  root.style.setProperty('--app-h', measureAppHeight() + 'px');
}

let later: number[] = [];
function applySoon(): void {
  apply();
  for (const t of later) clearTimeout(t);
  later = [100, 250, 600, 1200].map(ms => window.setTimeout(apply, ms));   // iOS reports the new size late
}

export function setupViewport(): void {
  applySoon();
  addEventListener('resize', applySoon);
  addEventListener('orientationchange', applySoon);
  addEventListener('pageshow', applySoon);
  addEventListener('focus', applySoon);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applySoon(); });
  window.visualViewport?.addEventListener('resize', applySoon);
  addEventListener('scroll', () => { if (window.scrollX || window.scrollY) requestAnimationFrame(unshift); }, { passive: true });
  // the first measure can come before the page is fully laid out
  addEventListener('load', applySoon);
}

/** What the phone says about its screen, in one line (dev Performance panel — screenshot it if a strip shows). */
export function screenLine(): string {
  const vv = window.visualViewport, z = zoomedScreen();
  return `window ${innerWidth}×${innerHeight} · page ${root.clientHeight} · screen ${screen.width}×${screen.height}` +
    (vv ? ` · seen ${Math.round(vv.height)}` : '') +
    (z ? (z.zoom !== 1 ? ` · zoom ${Math.round(z.zoom * 100)}%` : '') : ' · zoom ?') +
    ` · ${homeScreenApp() ? 'app' : 'browser'} · app-h ${measureAppHeight()}` + (heals ? ` · healed ×${heals}` : '');
}

/** Dev tool: pretend this screen has a notch/home bar (null = use the real device). */
export function simulateSafeAreas(insets: { top: number; right: number; bottom: number; left: number } | null): void {
  for (const [k, v] of [['--sat', insets?.top], ['--sar', insets?.right], ['--sab', insets?.bottom], ['--sal', insets?.left]] as const) {
    if (v === undefined) root.style.removeProperty(k);
    else root.style.setProperty(k, v + 'px');
  }
}

/** Real safe-area sizes in px, for the dev readout. */
export function readSafeAreas(): string {
  const px = (name: string) => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;height:var(${name})`;
    document.body.appendChild(probe);
    const v = Math.round(probe.getBoundingClientRect().height);
    probe.remove();
    return v;
  };
  return `top ${px('--sat')} · right ${px('--sar')} · bottom ${px('--sab')} · left ${px('--sal')}`;
}
