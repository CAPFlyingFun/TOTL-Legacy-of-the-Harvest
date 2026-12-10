/* =====================================================================
   Equipment automation (v0.3.31, Phase 4B.4) — two helper switches for
   YOUR team in Manual and Semi-Auto, both OFF by default:
     • you drive, the AI handles equipment       (Manual + both on)
     • you do everything                          (both off)
   v0.3.36: Auto is full bot vs bot — your AI always deploys and retires
   there, whatever these say (game.applyAutomation).
   deploy  the AI buys and places equipment for you (same rules, costs,
           slots and placement checks as you; never spends the energy or
           slots of a piece you are planning)
   retire  the AI retires your equipment that has done nothing for a while
   Your own deploying and retiring keep working with either switch on.
   Saved on this device ('tovl-automation').
   ===================================================================== */
export interface AutomationSettings { deploy: boolean; retire: boolean }

const KEY = 'tovl-automation';
export const automation: AutomationSettings = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<AutomationSettings>;
    return { deploy: s.deploy === true, retire: s.retire === true };
  } catch { return { deploy: false, retire: false }; }
})();

export function saveAutomation(): void { try { localStorage.setItem(KEY, JSON.stringify(automation)); } catch { /* no storage */ } }

/** Wire the Settings → Controls switches; `apply` pushes the change into a running match. */
export function bindAutomationPanel(apply: () => void, root: ParentNode = document): void {
  for (const el of Array.from(root.querySelectorAll<HTMLInputElement>('[data-automation]'))) {
    const k = el.dataset.automation as keyof AutomationSettings;
    el.checked = automation[k];
    el.addEventListener('change', () => { automation[k] = el.checked; saveAutomation(); apply(); });
  }
}
