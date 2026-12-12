/* =====================================================================
   v0.3.89 Profile → MY CHARACTERS (Joshua 2026-12-12; Trello 03.01/03.03).
   Nathan and Aurora Sterling, the player's two. Their saved look is the
   one they have everywhere (pre-battle, competitions, later the
   Homestead). "Restore default appearance" puts the look back only: the
   identity, name and (later) skills and progression stay.
   v0.3.90 (Joshua): customization is APPEARANCE ONLY (no renaming for
   now), and pregnancy and belly are in Settings → Developer (My
   Characters · dev), not here.
   Hair, eyes, brows, skin, height and build come from the GDM agent's
   Character Builder work (Trello 02.01) into `appearance.extra`; none of
   that is duplicated here. Opened from the profile badge (top left).
   ===================================================================== */
import { PROFILE_DEFAULTS, STERLINGS, restoreAppearance, setAppearance, type CharacterId } from '../characters/profiles';
import type { HumanUnits } from '../render/humanUnits';

export function bindMyCharacters(humans: HumanUnits, changed: () => void, root: ParentNode = document): void {
  const main = root.querySelector<HTMLElement>('#my-characters .mc-list');
  const dev = root.querySelector<HTMLElement>('#dev-my-characters .mc-list');
  if (!main && !dev) return;

  // Profile → My Characters: who they are, and the way back to their default look
  if (main) main.innerHTML = STERLINGS.map((id) => {
    const fem = humans.profiles[id].base === 'female';
    return `<div class="mc-card" data-id="${id}">
      <div class="mc-head"><span class="mc-badge ${fem ? 'f' : 'm'}">${fem ? '♀' : '♂'}</span><b class="mc-full"></b><small class="muted">${fem ? 'Female' : 'Male'}</small></div>
      <p class="muted small mc-gdm">Appearance (hair, eyes, brows, skin tone, height and build) is coming from the Character Builder. Default hair: medium-to-dark brown.</p>
      <button type="button" class="mc-restore full">Restore default appearance</button>
    </div>`;
  }).join('');
  // Developer → My Characters · dev: pregnancy and belly (the female characters)
  if (dev) dev.innerHTML = STERLINGS.filter(id => humans.profiles[id].base === 'female').map(id => `<div class="mc-card" data-id="${id}">
      <div class="mc-head"><span class="mc-badge f">♀</span><b class="mc-full"></b></div>
      <label class="setting-row"><span>Pregnancy</span><input class="switch mc-preg" type="checkbox"></label>
      <div class="setting-row belly-row"><span>Belly</span><div class="belly-ctl"><button type="button" class="mc-minus" aria-label="Belly minus 1 percent">−1</button><input type="range" min="0" max="200" step="1" class="mc-belly" aria-label="Belly percent"><button type="button" class="mc-plus" aria-label="Belly plus 1 percent">+1</button><output>0%</output></div></div>
    </div>`).join('');

  const cards = () => [...(main?.querySelectorAll<HTMLElement>('.mc-card') ?? []), ...(dev?.querySelectorAll<HTMLElement>('.mc-card') ?? [])];
  const show = () => {
    for (const el of cards()) {
      const p = humans.profiles[el.dataset.id as CharacterId];
      el.querySelector('.mc-full')!.textContent = p.name;
      const preg = el.querySelector<HTMLInputElement>('.mc-preg'), belly = el.querySelector<HTMLInputElement>('.mc-belly');
      if (preg) preg.checked = p.appearance.pregnant;
      if (belly && document.activeElement !== belly) belly.value = String(p.appearance.belly);
      const out = el.querySelector('output'); if (out) out.textContent = `${p.appearance.belly}%`;
      const restore = el.querySelector<HTMLButtonElement>('.mc-restore');
      const d = PROFILE_DEFAULTS[p.id].appearance;
      if (restore) restore.disabled = p.appearance.pregnant === d.pregnant && p.appearance.belly === d.belly && !p.appearance.extra;
    }
  };
  const apply = () => { humans.setProfiles({ ...humans.profiles }); changed(); show(); };

  for (const el of cards()) {
    const id = el.dataset.id as CharacterId, p = () => humans.profiles;
    el.querySelector('.mc-preg')?.addEventListener('change', e => { setAppearance(p(), id, { pregnant: (e.target as HTMLInputElement).checked }); apply(); });
    el.querySelector('.mc-belly')?.addEventListener('input', e => { setAppearance(p(), id, { belly: Number((e.target as HTMLInputElement).value) }); apply(); });
    el.querySelector('.mc-minus')?.addEventListener('click', () => { setAppearance(p(), id, { belly: p()[id].appearance.belly - 1 }); apply(); });
    el.querySelector('.mc-plus')?.addEventListener('click', () => { setAppearance(p(), id, { belly: p()[id].appearance.belly + 1 }); apply(); });
    el.querySelector('.mc-restore')?.addEventListener('click', () => { restoreAppearance(p(), id); apply(); });
  }
  show();
}

/** The profile badge (top left) opens Settings → Profile at My Characters. */
export function bindProfileButton(): void {
  const badge = document.querySelector<HTMLElement>('#top .profile');
  if (!badge) return;
  badge.setAttribute('role', 'button'); badge.tabIndex = 0;
  badge.setAttribute('aria-label', 'My Characters');
  const open = () => {
    document.querySelector<HTMLElement>('[data-go="settings"]')?.click();
    document.querySelector<HTMLElement>('[data-setting-tab="account"]')?.click();
    requestAnimationFrame(() => document.getElementById('my-characters')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  badge.addEventListener('click', open);
  badge.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
}
