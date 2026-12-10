/* =====================================================================
   Entry point. Order matters:
   1. ChatGPT's UI shell (creates window.TeamOrangeShell)
   2. The engine registers itself into the shell's engine slot
   3. Developer menu, models (background) and PWA
   ===================================================================== */
import './shell/shell.js';
import { Game } from './game';
import { DevMenu } from './dev/devMenu';
import { setupPwa } from './pwa/pwa';
import { setupViewport } from './viewport';
import { UpgradesPanel } from './ui/upgradesPanel';
import { bindVisualPanel } from './ui/visualSettings';
import { bindAutomationPanel } from './ui/automationSettings';
import { bindCharacterPanel } from './ui/characterPanel';

setupViewport(); // real screen height + safe areas, before anything is laid out

// No page zoom anywhere: block Safari's pinch gesture on the page itself.
// (Pinch zoom inside the arena is handled by the engine, so it still works.)
for (const ev of ['gesturestart', 'gesturechange', 'gestureend'])
  document.addEventListener(ev, e => e.preventDefault(), { passive: false });

const game = new Game();
bindVisualPanel();   // v0.3.31: Settings → General → Combat feedback
bindAutomationPanel(() => game.applyAutomation());
bindCharacterPanel(game.field.humans);   // v0.3.33: Settings → General → Characters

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
game.loadAssets();
new UpgradesPanel(game.progress);   // v0.3.26: real permanent upgrades on the Upgrades screen
setupPwa();

// Handy in the browser console while testing: TOVL.game.match.grid.counts
(window as unknown as { TOVL: unknown }).TOVL = { game, dev };
