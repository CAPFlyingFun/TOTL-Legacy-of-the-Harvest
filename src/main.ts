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

const game = new Game();
const dev = new DevMenu(game);
game.setDevOpener(() => dev.open());
game.loadAssets();
setupPwa();

// Handy in the browser console while testing: TOVL.game.match.grid.counts
(window as unknown as { TOVL: unknown }).TOVL = { game, dev };
