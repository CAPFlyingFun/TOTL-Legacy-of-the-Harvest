/* =====================================================================
   Settings → General → Characters (v0.3.33).
   Human characters on/off (off = the robot commanders), and for YOU and
   the OPPONENT separately (v0.3.88: and each one's 2v2 teammate): Mary or John, and — for a female character —
   Pregnancy on/off and the belly 0–200 % in 1 % steps (slider plus −1 / +1
   buttons for precise taps). Changes show at once in a running match.
   Purely the look: no gameplay number depends on any of it.
   ===================================================================== */
import { HAS_BELLY, clampBelly, type CompetitorLook, type LookSlot } from '../characters/humanSettings';
import type { HumanUnits } from '../render/humanUnits';

export function bindCharacterPanel(humans: HumanUnits, root: ParentNode = document): void {
  const panel = root.querySelector<HTMLElement>('#char-panel');
  if (!panel) return;
  const onBox = panel.querySelector<HTMLInputElement>('[data-char="on"]')!;
  const blocks = Array.from(panel.querySelectorAll<HTMLElement>('[data-who]'));

  const show = () => {
    const s = humans.settings;
    onBox.checked = s.on;
    panel.classList.toggle('humans-off', !s.on);
    for (const b of blocks) {
      const who = b.dataset.who as LookSlot, l = s[who];
      for (const btn of Array.from(b.querySelectorAll<HTMLButtonElement>('[data-char="character"] button')))
        btn.classList.toggle('on', btn.dataset.v === l.character);
      b.classList.toggle('no-belly', !HAS_BELLY[l.character]);
      (b.querySelector('[data-char="pregnant"]') as HTMLInputElement).checked = l.pregnant;
      const range = b.querySelector<HTMLInputElement>('[data-char="belly"]')!;
      if (document.activeElement !== range) range.value = String(l.belly);
      b.querySelector('output')!.textContent = `${l.belly}%`;
    }
  };
  const set = (who: LookSlot, p: Partial<CompetitorLook>) => { humans.setSettings({ [who]: p }); show(); };

  onBox.addEventListener('change', () => { humans.setSettings({ on: onBox.checked }); show(); });
  for (const b of blocks) {
    const who = b.dataset.who as LookSlot;
    b.querySelector('[data-char="character"]')!.addEventListener('click', e => {
      const v = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.v;
      if (v === 'mary' || v === 'john') set(who, { character: v });
    });
    b.querySelector('[data-char="pregnant"]')!.addEventListener('change', e => set(who, { pregnant: (e.target as HTMLInputElement).checked }));
    b.querySelector('[data-char="belly"]')!.addEventListener('input', e => set(who, { belly: clampBelly((e.target as HTMLInputElement).value) }));
    for (const step of [-1, 1]) {
      b.querySelector(`[data-char="${step < 0 ? 'minus' : 'plus'}"]`)!.addEventListener('click', () => set(who, { belly: clampBelly(humans.settings[who].belly + step) }));
    }
  }
  show();
}
