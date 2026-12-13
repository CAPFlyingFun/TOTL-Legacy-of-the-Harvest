/* v0.3.101 THE CAREER SCREEN (main menu → Career): three save slots.
   Empty slot: New Game (the farm's name typed right in the slot, no browser dialogs) → the save is made → startCareer.
   Used slot: Continue → startCareer; a small Delete, confirmed in the slot itself.
   startCareer(slot) is THE ONE HOOK into the career: Phase 2 (the farm and the house, from the GDM agent) replaces its
   placeholder screen with the Homestead. */
import { shell } from '../shell/shellApi';
import {
  CAREER_SLOTS, CAREER_NAME_MAX, cleanFarmName, createCareer, deleteCareer, formatCalendar, formatPlayTime,
  readCareer, touchCareer, type CareerSlot, type CareerSave
} from './saves';

/** What each slot card is showing right now (only one slot is ever in a form at a time). */
type SlotMode = 'view' | 'new' | 'delete';
let modes: Record<CareerSlot, SlotMode> = { 1: 'view', 2: 'view', 3: 'view' };

/** The career being played (its play time counts while its screen is open). */
let active: { slot: CareerSlot; since: number } | null = null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

/* ------------------------------------------------------------------ the hook */

/**
 * THE CAREER HOOK. Continue and New Game both land here with the slot to play.
 * Phase 1: lastPlayed updated, then the "coming soon: the Homestead" placeholder for that slot.
 * Phase 2 (GDM agent): open the farm / house for `slot` here instead of the placeholder.
 */
export function startCareer(slot: CareerSlot): void {
  flushPlayTime();
  const save = touchCareer(slot);
  if (!save) { shell().toast('That career save could not be opened'); renderSlots(); return; }
  active = { slot, since: Date.now() };
  fillPlaceholder(save);
  shell().navigate('career-home');
  // (GDM agent, 2026-12-13: the Homestead opens over this screen for the slot -- src/homestead/homestead.ts; the
  //  placeholder stays under it, and is what shows if the Homestead cannot open)
  dispatchEvent(new CustomEvent('tovl:homestead', { detail: { slot, save } }));
}

/** Play time so far added to the active career (leaving its screen, hiding the app, every 30 s). */
function flushPlayTime(): void {
  if (!active) return;
  const now = Date.now(), secs = (now - active.since) / 1000;
  if (secs >= 1) { touchCareer(active.slot, new Date(now), secs); active.since = now; }
}

function fillPlaceholder(s: CareerSave): void {
  const box = document.getElementById('career-home-body');
  if (!box) return;
  const title = el('h2', '', s.name);
  title.style.marginTop = '7px';
  box.replaceChildren(
    el('div', 'eyebrow', `Career · Slot ${s.slot}`),
    title,
    el('div', 'muted', `${formatCalendar(s)} · Play time ${formatPlayTime(s.playSeconds)}`),
    el('div', 'notice', 'Coming soon: the Homestead. Your farm, house and family arrive in the next phase; Harvest League competitions (2v2, five minutes) will be entered from here when an event is on.')
  );
}

/* ------------------------------------------------------------------ the slot list */

export function renderSlots(): void {
  const list = document.getElementById('career-slots');
  if (!list) return;
  list.replaceChildren(...CAREER_SLOTS.map(slot => slotCard(slot, readCareer(slot))));
  const input = list.querySelector<HTMLInputElement>('.career-name input');
  if (input) { input.focus(); input.select(); }
}

function setMode(slot: CareerSlot, mode: SlotMode): void {
  modes = { 1: 'view', 2: 'view', 3: 'view' };
  modes[slot] = mode;
  renderSlots();
}

function slotCard(slot: CareerSlot, save: CareerSave | null): HTMLElement {
  const card = el('div', 'panel career-slot' + (save ? ' used' : ' empty'));
  card.dataset.slot = String(slot);
  const mode = modes[slot];
  const head = el('div', 'row between');
  head.append(el('span', 'eyebrow', `Slot ${slot}`), el('span', 'pill', save ? formatCalendar(save) : 'Empty'));
  card.append(head);

  if (!save) {
    if (mode === 'new') { card.append(newGameForm(slot)); return card; }
    card.append(el('h2', 'career-title muted', 'Empty slot'), el('p', 'career-meta', 'Start a new farm, family and Harvest League career.'));
    const b = el('button', 'primary green full', '🌱 New Game');
    b.onclick = () => setMode(slot, 'new');
    card.append(b);
    return card;
  }

  card.append(el('h2', 'career-title', save.name));
  card.append(el('p', 'career-meta', `Created ${fmtDate(save.created)} · Last played ${fmtDate(save.lastPlayed)} · Play time ${formatPlayTime(save.playSeconds)}`));
  if (mode === 'delete') {
    const box = el('div', 'career-confirm');
    box.append(el('p', '', `Delete “${save.name}”? This career is removed for good. Your upgrades, settings and characters are not affected.`));
    const row = el('div', 'row');
    const yes = el('button', 'danger grow', 'Delete career');
    yes.onclick = () => { if (active?.slot === slot) active = null; deleteCareer(slot); modes[slot] = 'view'; renderSlots(); shell().toast(`Slot ${slot} cleared`); };
    const no = el('button', 'grow', 'Keep');
    no.onclick = () => setMode(slot, 'view');
    row.append(yes, no);
    box.append(row);
    card.append(box);
    return card;
  }
  const row = el('div', 'row');
  const go = el('button', 'primary green grow', '▶ Continue');
  go.onclick = () => startCareer(slot);
  const del = el('button', 'career-del', 'Delete');
  del.setAttribute('aria-label', `Delete the career in slot ${slot}`);
  del.onclick = () => setMode(slot, 'delete');
  row.append(go, del);
  card.append(row);
  return card;
}

function newGameForm(slot: CareerSlot): HTMLElement {
  const form = el('form', 'career-name');
  const id = `career-name-${slot}`;
  const label = el('label', '', 'Name your farm');
  label.htmlFor = id;
  const input = el('input');
  input.id = id; input.type = 'text'; input.maxLength = CAREER_NAME_MAX; input.autocomplete = 'off';
  input.placeholder = 'e.g. Sunny Acres';
  input.setAttribute('enterkeyhint', 'done');
  const hint = el('small', 'muted', `Up to ${CAREER_NAME_MAX} characters.`);
  const row = el('div', 'row');
  const ok = el('button', 'primary green grow', 'Start career');
  ok.type = 'submit';
  const cancel = el('button', 'grow', 'Cancel');
  cancel.type = 'button';
  cancel.onclick = () => setMode(slot, 'view');
  const sync = () => { ok.disabled = !cleanFarmName(input.value); };
  input.addEventListener('input', sync);
  sync();
  form.onsubmit = e => {
    e.preventDefault();
    const save = createCareer(slot, input.value);
    if (!save) { shell().toast(cleanFarmName(input.value) ? 'Could not save on this device' : 'Type a name for your farm'); return; }
    modes[slot] = 'view';
    renderSlots();
    startCareer(slot);
  };
  row.append(ok, cancel);
  form.append(label, input, hint, row);
  return form;
}

/* ------------------------------------------------------------------ wiring */

export function bindCareerScreen(): void {
  addEventListener('tovl:action', e => {
    const d = (e as CustomEvent).detail;
    if (d?.type !== 'navigate') return;
    const page = d.payload?.page;
    if (page === 'career') { flushPlayTime(); active = null; modes = { 1: 'view', 2: 'view', 3: 'view' }; renderSlots(); }
    else if (page !== 'career-home') { flushPlayTime(); active = null; }
  });
  // play time kept when the app is hidden or closed mid-career, and every 30 s while it is open
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) flushPlayTime(); else active.since = Date.now();
  });
  addEventListener('pagehide', flushPlayTime);
  setInterval(() => { if (active && !document.hidden) flushPlayTime(); }, 30000);
  renderSlots();
}
