/* =====================================================================
   v0.3.89 Profile → MY CHARACTERS (Joshua 2026-12-12; Trello 03.01/03.03).
   Nathan and Aurora Sterling, the player's two: rename them and change
   their look (Aurora: pregnancy and belly). The saved look is the one
   they have everywhere (pre-battle, competitions, later the Homestead).
   "Restore default appearance" puts the look back only: the identity,
   name and (later) skills and progression stay.
   Hair, eyes, brows, skin, height and build come from the GDM agent's
   Character Builder work (Trello 02.01) into `appearance.extra`; none of
   that is duplicated here. Opened from the profile badge (top left).
   ===================================================================== */
import { PROFILE_DEFAULTS, STERLINGS, renameCharacter, restoreAppearance, setAppearance, type CharacterId } from '../characters/profiles';
import type { HumanUnits } from '../render/humanUnits';

const esc = (t: string) => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function bindMyCharacters(humans: HumanUnits, changed: () => void, root: ParentNode = document): void {
  const panel = root.querySelector<HTMLElement>('#my-characters');
  if (!panel) return;
  const list = panel.querySelector<HTMLElement>('.mc-list')!;

  const card = (id: CharacterId): string => {
    const p = humans.profiles[id], fem = p.base === 'female';
    return `<div class="mc-card" data-id="${id}">
      <div class="mc-head"><span class="mc-badge ${fem ? 'f' : 'm'}">${fem ? '♀' : '♂'}</span><b class="mc-full"></b><small class="muted">${fem ? 'Female' : 'Male'} · ID ${id}</small></div>
      <label class="setting-row"><span>Name</span><input class="mc-name" type="text" maxlength="32" autocomplete="off" spellcheck="false" value="${esc(p.name)}" aria-label="Name"></label>
      ${fem ? `<label class="setting-row"><span>Pregnancy</span><input class="switch mc-preg" type="checkbox"></label>
      <div class="setting-row belly-row"><span>Belly</span><div class="belly-ctl"><button type="button" class="mc-minus" aria-label="Belly minus 1 percent">−1</button><input type="range" min="0" max="200" step="1" class="mc-belly" aria-label="Belly percent"><button type="button" class="mc-plus" aria-label="Belly plus 1 percent">+1</button><output>0%</output></div></div>` : ''}
      <p class="muted small mc-gdm">Hair, eyes, brows, skin tone, height and build: coming from the Character Builder (default hair medium-to-dark brown).</p>
      <button type="button" class="mc-restore full">Restore default appearance</button>
    </div>`;
  };
  list.innerHTML = STERLINGS.map(card).join('');

  const show = () => {
    for (const el of Array.from(list.querySelectorAll<HTMLElement>('.mc-card'))) {
      const p = humans.profiles[el.dataset.id as CharacterId];
      el.querySelector('.mc-full')!.textContent = p.name;
      const name = el.querySelector<HTMLInputElement>('.mc-name')!;
      if (document.activeElement !== name) name.value = p.name;
      const preg = el.querySelector<HTMLInputElement>('.mc-preg'), belly = el.querySelector<HTMLInputElement>('.mc-belly');
      if (preg) preg.checked = p.appearance.pregnant;
      if (belly && document.activeElement !== belly) belly.value = String(p.appearance.belly);
      const out = el.querySelector('output'); if (out) out.textContent = `${p.appearance.belly}%`;
      const d = PROFILE_DEFAULTS[p.id].appearance;
      el.querySelector<HTMLButtonElement>('.mc-restore')!.disabled = p.appearance.pregnant === d.pregnant && p.appearance.belly === d.belly && !p.appearance.extra;
    }
  };
  const apply = () => { humans.setProfiles({ ...humans.profiles }); changed(); show(); };

  for (const el of Array.from(list.querySelectorAll<HTMLElement>('.mc-card'))) {
    const id = el.dataset.id as CharacterId, p = () => humans.profiles;
    const name = el.querySelector<HTMLInputElement>('.mc-name')!;
    const commit = () => { renameCharacter(p(), id, name.value); apply(); };
    name.addEventListener('change', commit);
    name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });
    el.querySelector('.mc-preg')?.addEventListener('change', e => { setAppearance(p(), id, { pregnant: (e.target as HTMLInputElement).checked }); apply(); });
    el.querySelector('.mc-belly')?.addEventListener('input', e => { setAppearance(p(), id, { belly: Number((e.target as HTMLInputElement).value) }); apply(); });
    el.querySelector('.mc-minus')?.addEventListener('click', () => { setAppearance(p(), id, { belly: p()[id].appearance.belly - 1 }); apply(); });
    el.querySelector('.mc-plus')?.addEventListener('click', () => { setAppearance(p(), id, { belly: p()[id].appearance.belly + 1 }); apply(); });
    el.querySelector('.mc-restore')!.addEventListener('click', () => { restoreAppearance(p(), id); apply(); });
  }
  show();
}

/** The profile badge (top left) opens Settings → Profile at My Characters. */
export function bindProfileButton(): void {
  const badge = document.querySelector<HTMLElement>('#top .profile');
  if (!badge) return;
  badge.setAttribute('role', 'button'); badge.tabIndex = 0; badge.style.cursor = 'pointer';
  badge.setAttribute('aria-label', 'My Characters');
  const open = () => {
    document.querySelector<HTMLElement>('[data-go="settings"], [data-nav="settings"]')?.click();
    document.querySelector<HTMLElement>('[data-setting-tab="account"]')?.click();
    requestAnimationFrame(() => document.getElementById('my-characters')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  badge.addEventListener('click', open);
  badge.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
}
