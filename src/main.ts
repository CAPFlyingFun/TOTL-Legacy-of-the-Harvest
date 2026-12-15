/* =====================================================================
   Entry point. Order matters:
   1. ChatGPT's UI shell (creates window.TeamOrangeShell)
   2. The engine registers itself into the shell's engine slot
   3. Developer menu, models (background) and PWA
   ===================================================================== */
import './shell/shell.js';
import { watchScreen } from './ui/screenSize';
import { Game } from './game';
import { DevMenu } from './dev/devMenu';
import { auditCoplanar } from './render/construct';
import { setupPwa } from './pwa/pwa';
import { runBoot } from './pwa/boot';
import { sound, setupSound } from './audio/sound';
import { shell } from './shell/shellApi';
import { whenSplashDone } from './pwa/splash';
import { askBeforeClear, setAskBeforeClear } from './progression/savedMatch';
import { setupViewport } from './viewport';
import { UpgradesPanel } from './ui/upgradesPanel';
import { bindVisualPanel } from './ui/visualSettings';
import { bindAutomationPanel } from './ui/automationSettings';
import { bindCharacterPanel } from './ui/characterPanel';
import { bindMyCharacters, bindProfileButton } from './ui/myCharacters';
import { bindDevicePanel, startKeeping } from './ui/devicePanel';
import { bindCareerScreen } from './career/careerScreen';
import { bindHomestead } from './homestead/homestead';
import { bindLeague } from './career/league/leagueMatch';

setupViewport(); // real screen height + safe areas, before anything is laid out

// No page zoom anywhere: block Safari's pinch gesture on the page itself.
// (Pinch zoom inside the arena is handled by the engine, so it still works.)
for (const ev of ['gesturestart', 'gesturechange', 'gestureend'])
  document.addEventListener(ev, e => e.preventDefault(), { passive: false });

const game = new Game();
bindVisualPanel();   // v0.3.31: Settings → General → Combat feedback
bindAutomationPanel(() => game.applyAutomation());
bindCharacterPanel(game.field.humans);   // v0.3.33: Settings → General → Characters (v0.3.89: the Advanced test looks)
bindMyCharacters(game.field.humans, () => game.refreshQuickCharacters());   // v0.3.89 Settings → Profile → My Characters
bindProfileButton();   // v0.3.89 the profile badge opens My Characters
document.getElementById('format2v2')?.addEventListener('change', () => game.refreshQuickCharacters());
document.getElementById('qb-character')?.addEventListener('change', () => game.refreshQuickCharacters());   // (v0.3.93: the tower choices name them)
bindDevicePanel();   // v0.3.57: Settings → Profile → On this device
bindCareerScreen();   // v0.3.101: main menu → Career (three save slots; startCareer() is the hook for the Homestead)
bindLeague(game);   // v0.3.119 the Harvest League's matches from the farm, and each career's own saves (src/career/league/)
bindHomestead(game);   // (GDM agent, 2026-12-13: New Game / Continue open the Homestead over the career screen: src/homestead/)

/* v0.3.33 iOS: belt and braces for the CSS — on the battle screen a long
   press never starts a text selection, a callout menu or an image drag
   (real text fields are left alone). */
{
  const battle = document.getElementById('battle');
  const editable = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable="true"]');
  const inBattle = (t: EventTarget | null) => !!battle && t instanceof Node && battle.contains(t);
  document.addEventListener('selectstart', e => { if (inBattle(e.target) && !editable(e.target)) e.preventDefault(); });
  document.addEventListener('contextmenu', e => { if (inBattle(e.target) && !editable(e.target)) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (e.target instanceof HTMLImageElement) e.preventDefault(); });
  // if iOS still made a selection (e.g. a two-finger gesture that started on the HUD), drop it
  document.addEventListener('selectionchange', () => {
    const sel = document.getSelection();
    if (sel && !sel.isCollapsed && inBattle(sel.anchorNode) && !editable(sel.anchorNode?.parentElement ?? null)) sel.removeAllRanges();
  });
}   // v0.3.31: Settings → Controls → equipment automation
const dev = new DevMenu(game);
game.setDevOpener(() => dev.open());
new UpgradesPanel(game.progress);   // v0.3.26: real permanent upgrades on the Upgrades screen
watchScreen();   // v0.3.65: the device's screen size, kept up to date for every full-screen layer
setupPwa();
void runBoot(game);   // v0.3.121 the startup loading sequence: updates, characters (the live body until ready), assets, a final check (pwa/boot.ts)
setupSound(() => shell().getSettings() as { sfx?: unknown; music?: unknown });   // v0.3.72 the ElevenLabs sounds (audio/sound.ts)
// v0.3.45: a competition you left mid-match? Ask once the splash has faded into the menu.
whenSplashDone(() => { if (shell().currentScreen() === 'home') game.offerResume(); });
// v0.3.57: the big files kept on the device: old copies let go of, the missing ones downloaded ahead (once the game is up)
whenSplashDone(() => startKeeping());
{
  const ask = document.getElementById('ask-clear') as HTMLInputElement | null;
  if (ask) { ask.checked = askBeforeClear(); ask.onchange = () => setAskBeforeClear(ask.checked); }
  // (ticking "Don't ask me again" in the popup changes it: show the current setting each time Settings opens)
  addEventListener('tovl:action', e => { const d = (e as CustomEvent).detail; if (ask && d?.type === 'navigate' && d.payload?.page === 'settings') ask.checked = askBeforeClear(); });
}

// v0.3.60 (Joshua): Quick Battle opened: the competitors made ready in the background (their files already on the
// device), so the match starts with them there; back to the main menu lets them go
addEventListener('tovl:action', e => {
  const d = (e as CustomEvent).detail;
  if (d?.type !== 'navigate') return;
  if (d.payload?.page === 'quick') game.prepareCompetitors();
  else if (d.payload?.page === 'home') game.field.humans.release();
});

// Handy in the browser console while testing: TOVL.game.match.grid.counts
(window as unknown as { TOVL: unknown }).TOVL = { game, dev, sound, auditCoplanar: () => auditCoplanar(game.field.scene) };   // (v0.3.91: what would z-fight)
