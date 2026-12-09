/* =====================================================================
   Viewport — keeps --app-h equal to the REAL screen height.
   ---------------------------------------------------------------------
   iOS bug: in an installed PWA with a see-through status bar, CSS
   heights like 100vh/100dvh can come up short by about the status-bar
   height, leaving a black strip at the bottom (v0.3.2 screenshot).
   In that mode the app actually owns the whole physical screen, so we
   use the screen size instead when it is a little taller than what the
   browser reports. Everywhere else innerHeight is already correct.

   Also lets the dev menu simulate phone safe areas (notch + home bar)
   on any screen, by overriding the --sat/--sar/--sab/--sal variables.
   ===================================================================== */

const root = document.documentElement;

/** Height the app should fill, in CSS pixels. */
export function measureAppHeight(): number {
  let h = window.innerHeight;
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true ||
    matchMedia('(display-mode: standalone)').matches;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS reports "Mac"
  if (standalone && ios) {
    // screen.width/height don't rotate on iOS: pick the side that matches the orientation
    const portrait = window.innerHeight >= window.innerWidth;
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    // Only trust it when it's slightly taller (status-bar sized gap), never a big jump
    if (full > h && full - h <= 120) h = full;
  }
  return Math.round(h);
}

function apply(): void {
  root.style.setProperty('--app-h', measureAppHeight() + 'px');
}

export function setupViewport(): void {
  apply();
  addEventListener('resize', apply);
  addEventListener('orientationchange', () => setTimeout(apply, 250)); // iOS settles late
  window.visualViewport?.addEventListener('resize', apply);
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
