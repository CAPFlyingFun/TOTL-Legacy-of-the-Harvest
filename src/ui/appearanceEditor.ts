/* =====================================================================
   v0.3.103 THE ONE APPEARANCE EDITOR (Joshua, 2026-12-13: "ONE appearance system and ONE editor").
   ---------------------------------------------------------------------
   Settings → My Characters shows it for Nathan and Aurora; the Homestead's 🎨 Appearance opens the very same editor
   (`openAppearanceEditor`, over the Homestead). Every choice is GDM v0.2.205's (characters/appearance/appearance.ts):
   hair style and colour, eyes, brows (as made, following the hair, or their own), skin, height, width and body shape,
   ⭐ the Sterlings' default, 🎲 random, ↺ as made. Kept in the character's profile (`appearance.extra`, GDM's form) the
   moment it is chosen; everyone drawing them hears it (profiles.ts `onProfilesSaved`): the arena, pre-battle, results
   and the Homestead show the same look. Colours and hair change live; a height, width or shape makes the character
   again (GDM: "as an outfit change does").

   v0.3.127 OUTFIT (Trello 02.05-C): every outfit of GDM's clothing library for the character's body, each with its
   preview, name and size. Only the previews ship: ⬇ downloads an outfit and keeps it on the device (it then plays
   offline), 🗑 lets it go again. Tapping a downloaded outfit (or "Own suit") wears it, live, like the hair; tapping one
   not downloaded shows it larger, front and back, with ⬇ Download & wear. v0.3.128: every download is worn as soon as
   it is in (⬇ too), and "Own suit" shows the body's own suit. v0.3.129 (Joshua): a HOME outfit (the casuals, no belt
   or holsters) and a COMBAT outfit (the A.R.C.H. suits, in the team's colour), each picked or Random (from the
   downloaded ones, each day or each visit), with ⬇ Download all; the library's other outfits are hidden (outfitRoles.ts).
   ===================================================================== */
import { loadProfiles, setAppearance, STERLINGS, type CharacterId } from '../characters/profiles';
import {
  CLOTHING_DIR, downloadOutfit, mainPreview, outfitStates, outfitsFor, previewUrl, removeOutfit, sizeText, type OutfitEntry, type OutfitState,
} from '../characters/outfits/outfitCatalog';
import {
  BODY_SHAPES, BROW_COLOURS, BROWS_FROM_HAIR, EYE_COLOURS, HAIR_COLOUR_CHOICES, HEIGHT_RANGE, OWN, SKIN_TONES, WIDTH_RANGE,
  RANDOM_OUTFIT, appearanceOfProfile, hairStylesOf, randomAppearance, starLook, toExtra, type Appearance, type OutfitPlace,
} from '../characters/appearance/appearance';

const CSS = `
.ae { display: grid; gap: 10px }
.ae-who { display: flex; gap: 6px }
.ae-who button, .ae-opts button, .ae-acts button { min-height: 34px; padding: 4px 10px; border-radius: 9px; border: 1px solid #2a4a66; background: #0f2131; color: inherit; font: inherit; font-size: 13px; cursor: pointer }
.ae-who button { flex: 1; font-weight: 700 }
.ae button.on:not(.ae-sw) { border-color: #ffb347; background: #3a2810; color: #ffd9a0 }
.ae-row { display: grid; gap: 5px }
.ae-row > span { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #8fb0c8 }
.ae-row > span b { color: #e8f2fa; text-transform: none; letter-spacing: 0; font-weight: 600; margin-left: 6px }
.ae-opts { display: flex; flex-wrap: wrap; gap: 6px }
.ae-sw { width: 34px; height: 34px; min-height: 34px; padding: 0 !important; border-radius: 50% !important; border: 2px solid #1d3448 !important }
.ae-sw.on { outline: 3px solid #ffb347; outline-offset: 1px }
.ae-sw.eye { background-image: radial-gradient(circle, #000 0 18%, var(--in) 19% 42%, var(--out) 43%) }
.ae-range { display: flex; align-items: center; gap: 8px }
.ae-range input { flex: 1; min-width: 0 }
.ae-range output { min-width: 56px; text-align: right; font-variant-numeric: tabular-nums }
.ae-acts { display: flex; gap: 6px; flex-wrap: wrap }
.ae-acts button { flex: 1 1 30% }
.ae-note { font-size: 12px; color: #8fb0c8; margin: 0 }
.ae-fits { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); grid-auto-rows: max-content; gap: 8px; max-height: 360px; overflow: auto; padding: 2px; overscroll-behavior: contain }
.ae-fit { position: relative; display: grid; grid-template-rows: auto auto; border: 1px solid #2a4a66; border-radius: 10px; background: #0f2131; overflow: hidden; cursor: pointer; text-align: left; color: inherit; font: inherit; padding: 0 }
.ae-fit.on { border-color: #ffb347; box-shadow: 0 0 0 2px #ffb347 inset }
.ae-fit img, .ae-fit .ae-own { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; background: #13283b }
.ae-fit .ae-own { display: grid; place-items: center; font-size: 30px }
.ae-fit .ae-fit-t { padding: 5px 6px 6px; font-size: 11.5px; line-height: 1.25; display: grid; gap: 2px; min-height: 44px }
.ae-fit .ae-fit-t small { color: #8fb0c8; font-size: 11px }
.ae-fit.missing img { filter: saturate(.55) brightness(.78) }
.ae-fit .ae-fit-b { position: absolute; top: 5px; right: 5px; min-width: 32px; height: 32px; border-radius: 9px; border: 1px solid #2a4a66; background: rgba(8, 20, 32, .88); color: #e8f2fa; font-size: 15px; padding: 0 6px; cursor: pointer }
.ae-fit .ae-fit-b.dl { border-color: #5fb4ff; color: #bfe2ff }
.ae-fit .ae-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: #13283b }
.ae-fit .ae-bar i { display: block; height: 100%; width: 0; background: #5fb4ff }
.ae-look { position: fixed; inset: 0; z-index: 9100; display: grid; place-items: center; background: rgba(2, 8, 14, .8); padding: max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom)) }
.ae-look .ae-look-c { width: min(620px, 100%); max-height: 100%; overflow: auto; background: #0b1826; border: 1px solid #2a4a66; border-radius: 14px; padding: 10px; display: grid; gap: 8px; color: #e8f2fa; font: 14px system-ui, sans-serif; box-sizing: border-box }
.ae-look .ae-look-p { display: grid; grid-template-columns: 1fr 1fr; gap: 6px }
.ae-look .ae-look-p img { width: 100%; border-radius: 8px; display: block; background: #13283b }
.ae-look .ae-look-b { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px }
.ae-look .ae-look-b img { width: 100%; border-radius: 6px; display: block; background: #13283b }
.ae-look .ae-look-a { display: flex; gap: 6px; flex-wrap: wrap }
.ae-look .ae-look-a button { flex: 1; min-height: 40px; border-radius: 9px; border: 1px solid #2a4a66; background: #0f2131; color: inherit; font: inherit; cursor: pointer }
.ae-modal { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; background: rgba(2, 8, 14, .62); padding: max(12px, env(safe-area-inset-top)) 16px max(12px, env(safe-area-inset-bottom)) }
.ae-modal .ae-sheet { width: min(560px, 100%); max-height: 100%; overflow: auto; background: #0b1826; border: 1px solid #2a4a66; border-radius: 14px; padding: 12px 14px 14px; color: #e8f2fa; font: 14px system-ui, sans-serif; box-sizing: border-box }
.ae-modal header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px }
.ae-modal header h3 { margin: 0; flex: 1; font-size: 17px }
.ae-modal header button { min-width: 40px; min-height: 36px; border-radius: 9px; border: 1px solid #2a4a66; background: #0f2131; color: inherit; font-size: 16px }
`;
function addStyle(): void {
  if (typeof document === 'undefined' || document.getElementById('ae-style')) return;
  const st = document.createElement('style'); st.id = 'ae-style'; st.textContent = CSS;
  document.head.appendChild(st);
}

export interface AppearanceEditor { readonly element: HTMLElement; refresh(): void; select(id: CharacterId): void }

/**
 * The editor, in `host`. `changed(id)` is told after each choice is kept (the caller may make a character again).
 */
export function mountAppearanceEditor(host: HTMLElement, changed: (id: CharacterId) => void = () => {}, first: CharacterId = 'sterling-aurora'): AppearanceEditor {
  addStyle();
  let who: CharacterId = first;
  const root = document.createElement('div'); root.className = 'ae';
  host.appendChild(root);

  const keep = (next: Appearance | null): void => {
    const p = loadProfiles();
    setAppearance(p, who, { extra: next ? toExtra(next) : undefined });
    changed(who);
    draw();
  };
  const now = (): { a: Appearance; male: boolean; name: string; made: boolean } => {
    const p = loadProfiles()[who];
    return { a: appearanceOfProfile(p), male: p.base === 'male', name: p.name.split(/\s+/)[0], made: !p.appearance.extra };
  };
  const with_ = (patch: Partial<Appearance>): void => keep({ ...now().a, ...patch });

  const button = (label: string, on: boolean, pick: () => void, cls = ''): HTMLButtonElement => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = cls;
    b.classList.toggle('on', on); b.addEventListener('click', pick);
    return b;
  };
  const swatch = (name: string, colour: string, on: boolean, pick: () => void, eye?: { outer: string; inner: string }): HTMLButtonElement => {
    const b = button('', on, pick, eye ? 'ae-sw eye' : 'ae-sw');
    b.title = name; b.setAttribute('aria-label', name);
    if (eye) { b.style.setProperty('--out', eye.outer); b.style.setProperty('--in', eye.inner); } else b.style.background = colour;
    return b;
  };
  const row = (title: string, value: string, ...kids: HTMLElement[]): HTMLElement => {
    const r = document.createElement('div'); r.className = 'ae-row';
    const t = document.createElement('span'); t.textContent = title;
    if (value) { const b = document.createElement('b'); b.textContent = value; t.appendChild(b); }
    const opts = document.createElement('div'); opts.className = 'ae-opts';
    opts.append(...kids); r.append(t, opts);
    return r;
  };
  const slider = (title: string, range: { min: number; max: number; step: number }, value: number, unit: string, set: (v: number) => void): HTMLElement => {
    const r = document.createElement('div'); r.className = 'ae-row';
    const t = document.createElement('span'); t.textContent = title;
    const box = document.createElement('div'); box.className = 'ae-range';
    const minus = button('−', false, () => set(Math.max(range.min, value - range.step)));
    const plus = button('+', false, () => set(Math.min(range.max, value + range.step)));
    const input = document.createElement('input'); input.type = 'range';
    input.min = String(range.min); input.max = String(range.max); input.step = String(range.step); input.value = String(value);
    input.setAttribute('aria-label', title);
    const out = document.createElement('output'); out.textContent = `${value > 0 ? '+' : ''}${value}${unit}`;
    input.addEventListener('input', () => { out.textContent = `${Number(input.value) > 0 ? '+' : ''}${input.value}${unit}`; });
    // (kept when let go: a height, width or shape makes the character again)
    input.addEventListener('change', () => set(Number(input.value)));
    box.append(minus, input, plus, out);
    r.append(t, box);
    return r;
  };
  const nameOf = (list: readonly { key: string; name: string }[], key: string, own: string): string => list.find((c) => c.key === key)?.name ?? own;

  // ---- v0.3.127 the outfits (kept between redraws: their pictures are not loaded again); v0.3.129 home and combat ----
  type Place = OutfitPlace;
  const outfitBoxes = new Map<string, { el: HTMLElement; update(): void; downloadAll(): void; count(): { all: number; missing: number; bytes: number } }>();
  const outfitNames = new Map<string, string>();
  /** the library's outfit that IS each body's own suit as exported (its picture for the "Built-in suit" card) */
  const OWN_SUIT = { female: 'Female/ARCH-Research-Suit-M1', male: 'Male/Black-Suit-Any-Colour' } as const;
  const busy = new Map<string, number>();   // (an outfit downloading: its share done)
  let lastNote = '';
  const chosen = (a: Appearance, place: Place): string => (place === 'home' ? a.home : a.combat);
  /** Wear an outfit (null: the built-in suit, RANDOM_OUTFIT: a random downloaded one) at home or in combat. */
  const wear = (place: Place, folder: string | null): void => with_(place === 'home' ? { home: folder ?? OWN } : { combat: folder ?? OWN });
  /** An outfit let go of: anyone wearing it goes back to the built-in suit. */
  const dropFromProfiles = (folder: string): void => {
    const p = loadProfiles();
    for (const id of Object.keys(p) as CharacterId[]) {
      const a = appearanceOfProfile(p[id]);
      if (a.home === folder || a.combat === folder) {
        setAppearance(p, id, { extra: toExtra({ ...a, home: a.home === folder ? OWN : a.home, combat: a.combat === folder ? OWN : a.combat }) });
        changed(id);
      }
    }
  };
  const ownCard = (body: 'female' | 'male', title: string, sub: string, pick: () => void, picture: string | null): HTMLButtonElement => {
    const own = document.createElement('button'); own.type = 'button'; own.className = 'ae-fit';
    if (picture) {
      const pic = document.createElement('img'); pic.loading = 'lazy'; pic.decoding = 'async'; pic.alt = title; pic.src = picture;
      own.appendChild(pic);
    } else { const d = document.createElement('div'); d.className = 'ae-own'; d.textContent = '🎲'; own.appendChild(d); }
    const t = document.createElement('div'); t.className = 'ae-fit-t'; t.textContent = title;
    const s2 = document.createElement('small'); s2.textContent = sub; t.appendChild(s2);
    own.appendChild(t);
    own.addEventListener('click', pick);
    void body;
    return own;
  };
  function outfitBox(body: 'female' | 'male', place: Place) {
    const key = `${body}|${place}`, have = outfitBoxes.get(key);
    if (have) return have;
    const el = document.createElement('div'); el.className = 'ae-fits';
    let list: readonly OutfitEntry[] = [], states = new Map<string, OutfitState>();
    const cards = new Map<string, { card: HTMLElement; btn: HTMLButtonElement; bar: HTMLElement }>();
    // (v0.3.128 the built-in suit pictured: the library's M1 for her, his black suit for him -- in the team's colours in play)
    const own = ownCard(body, 'Built-in suit', 'Always here · team colours', () => wear(place, null), `${CLOTHING_DIR()}${OWN_SUIT[body]}/previews/worn-front.jpg`);
    const rnd = ownCard(body, 'Random', 'From the downloaded ones', () => wear(place, RANDOM_OUTFIT), null);
    rnd.hidden = true;
    el.append(own, rnd);
    const update = (): void => {
      const worn = chosen(now().a, place);
      own.classList.toggle('on', worn === OWN);
      rnd.classList.toggle('on', worn === RANDOM_OUTFIT);
      rnd.hidden = !list.length;
      for (const o of list) {
        const c = cards.get(o.folder); if (!c) continue;
        const st = states.get(o.folder) ?? 'missing', got = busy.get(o.folder);
        c.card.classList.toggle('on', worn === o.folder);
        c.card.classList.toggle('missing', st === 'missing');
        c.btn.hidden = st === 'here';
        c.btn.className = `ae-fit-b${st === 'missing' ? ' dl' : ''}`;
        c.btn.textContent = got !== undefined ? `${Math.round(got * 100)}%` : st === 'missing' ? '⬇' : '🗑';
        c.btn.title = st === 'missing' ? `Download (${sizeText(o.bytes)})` : 'Remove from this device';
        c.btn.setAttribute('aria-label', c.btn.title);
        c.bar.hidden = got === undefined;
        (c.bar.firstChild as HTMLElement).style.width = `${Math.round((got ?? 0) * 100)}%`;
      }
    };
    const download = async (o: OutfitEntry, thenWear: boolean): Promise<boolean> => {
      if (busy.has(o.folder)) return false;
      busy.set(o.folder, 0); update();
      const r = await downloadOutfit(o, (d, t) => { busy.set(o.folder, t ? d / t : 0); update(); });
      busy.delete(o.folder);
      states = await outfitStates(list);
      lastNote = r.ok ? '' : r.full ? 'Not enough room on this device for that outfit.' : 'That outfit didn’t finish downloading (no signal?). Try again.';
      if (r.ok && thenWear) wear(place, o.folder); else draw();
      return r.ok;
    };
    /** ⬇ every outfit of this kind not on the device yet, one after another (what is worn stays as it is) */
    const downloadAll = (): void => {
      void (async () => {
        for (const o of list) if ((states.get(o.folder) ?? 'missing') === 'missing' && !(await download(o, false))) break;
      })();
    };
    const count = () => {
      const miss = list.filter((o) => (states.get(o.folder) ?? 'missing') === 'missing');
      return { all: list.length, missing: miss.length, bytes: miss.reduce((t, o) => t + o.bytes, 0) };
    };
    const remove = async (o: OutfitEntry): Promise<void> => {
      await removeOutfit(o);
      // (the same outfit's states in the other boxes)
      for (const b of outfitBoxes.values()) b.update();
      states = await outfitStates(list);
      dropFromProfiles(o.folder);
      draw();
    };
    /** The outfit larger, front and back, with what can be done with it. */
    const look = (o: OutfitEntry): void => {
      const st = states.get(o.folder) ?? 'missing';
      const box = document.createElement('div'); box.className = 'ae-look'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', o.name);
      const c = document.createElement('div'); c.className = 'ae-look-c';
      const h = document.createElement('b'); h.textContent = `${o.name} · ${sizeText(o.bytes)}${o.palette ? ' · team colours' : ''}`;
      const pics = document.createElement('div'); pics.className = 'ae-look-p';
      for (const p of o.previews.filter((x) => x.includes('worn-'))) { const i = document.createElement('img'); i.src = previewUrl(o, p); i.alt = `${o.name}, ${p.includes('back') ? 'back' : 'front'}`; pics.appendChild(i); }
      // (hers: GDM's own pictures of it at bellies 10 to 150 %)
      const bellies = o.previews.filter((x) => x.includes('belly-'));
      const strip = document.createElement('div'); strip.className = 'ae-look-b';
      for (const p of bellies) { const i = document.createElement('img'); i.src = previewUrl(o, p); i.alt = `${o.name}, belly ${p.replace(/\D/g, '')} %`; i.title = `${p.replace(/\D/g, '')} %`; strip.appendChild(i); }
      const acts = document.createElement('div'); acts.className = 'ae-look-a';
      const close = (): void => box.remove();
      const act = (label: string, run: () => void): void => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', () => { close(); run(); }); acts.appendChild(b); };
      if (st === 'missing') act(`⬇ Download & wear (${sizeText(o.bytes)})`, () => void download(o, true));
      else act('Wear', () => wear(place, o.folder));
      act('Close', () => {});
      c.append(h, pics); if (bellies.length) c.appendChild(strip); c.append(acts); box.appendChild(c);
      for (const ev of ['keydown', 'keyup', 'pointerdown', 'touchstart', 'wheel'] as const) c.addEventListener(ev, (e) => e.stopPropagation());
      box.addEventListener('click', (e) => { if (e.target === box) close(); });
      document.body.appendChild(box);
    };
    void (async () => {
      list = await outfitsFor(body, place);
      states = await outfitStates(list);
      for (const o of list) outfitNames.set(o.folder, o.name);
      for (const o of list) {
        const card = document.createElement('div'); card.className = 'ae-fit'; card.tabIndex = 0; card.setAttribute('role', 'button');
        const pic = mainPreview(o);
        if (pic) { const img = document.createElement('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = previewUrl(o, pic); img.alt = o.name; card.appendChild(img); }
        const t = document.createElement('div'); t.className = 'ae-fit-t';
        t.textContent = o.name;
        const small = document.createElement('small'); small.textContent = `${sizeText(o.bytes)}${o.palette ? ' · team colours' : ''}`;
        t.appendChild(small);
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'ae-fit-b';
        const bar = document.createElement('div'); bar.className = 'ae-bar'; bar.appendChild(document.createElement('i'));
        card.append(t, btn, bar);
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const st = states.get(o.folder);
          if (busy.has(o.folder)) return;
          // (v0.3.128 a download is worn as soon as it is in: no going back to the list to put it on)
          if (st === 'missing') void download(o, true); else if (st === 'kept') void remove(o);
        });
        // (a downloaded outfit: worn; one not downloaded yet: shown larger, front and back, to download or pass)
        card.addEventListener('click', () => { if (busy.has(o.folder)) return; if ((states.get(o.folder) ?? 'missing') === 'missing') look(o); else wear(place, o.folder); });
        card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } });
        el.appendChild(card);
        cards.set(o.folder, { card, btn, bar });
      }
      update();
      draw();   // (the outfit's own name in the row's title, ⬇ Download all)
    })();
    const box = { el, update, downloadAll, count };
    outfitBoxes.set(key, box);
    return box;
  }

  function draw(): void {
    const { a, male, made } = now();
    root.replaceChildren();
    const tabs = document.createElement('div'); tabs.className = 'ae-who';
    for (const id of STERLINGS) {
      const p = loadProfiles()[id];
      tabs.appendChild(button(`${p.base === 'female' ? '♀' : '♂'} ${p.name.split(/\s+/)[0]}`, id === who, () => { who = id; draw(); }));
    }
    root.appendChild(tabs);
    // HAIR
    const ownHair = male ? 'Bald' : 'Wavy low ponytail · as made';
    root.appendChild(row('Hair style', a.hair.style === OWN ? ownHair : nameOf(hairStylesOf(male), a.hair.style, ownHair),
      button(male ? 'Bald' : 'As made', a.hair.style === OWN, () => with_({ hair: { ...a.hair, style: OWN } })),
      ...hairStylesOf(male).map((s) => button(s.name, a.hair.style === s.key, () => with_({ hair: { ...a.hair, style: s.key } })))));
    root.appendChild(row('Hair colour', nameOf(HAIR_COLOUR_CHOICES, a.hair.colour, 'As made'),
      button('As made', a.hair.colour === OWN, () => with_({ hair: { ...a.hair, colour: OWN } })),
      ...HAIR_COLOUR_CHOICES.map((c) => swatch(c.name, c.colour, a.hair.colour === c.key, () => with_({ hair: { ...a.hair, colour: c.key } })))));
    // FACE AND SKIN
    root.appendChild(row('Eyes', nameOf(EYE_COLOURS, a.eyes, 'As made'),
      button('As made', a.eyes === OWN, () => with_({ eyes: OWN })),
      ...EYE_COLOURS.map((c) => swatch(c.name, c.outer, a.eyes === c.key, () => with_({ eyes: c.key }), c))));
    root.appendChild(row('Brows', a.brows === BROWS_FROM_HAIR ? 'Follow hair' : nameOf(BROW_COLOURS, a.brows, 'As made'),
      button('As made', a.brows === OWN, () => with_({ brows: OWN })),
      button('Follow hair', a.brows === BROWS_FROM_HAIR, () => with_({ brows: BROWS_FROM_HAIR })),
      ...BROW_COLOURS.map((c) => swatch(c.name, c.colour, a.brows === c.key, () => with_({ brows: c.key })))));
    root.appendChild(row('Skin', nameOf(SKIN_TONES, a.skin, 'As made'),
      button('As made', a.skin === OWN, () => with_({ skin: OWN })),
      ...SKIN_TONES.map((c) => swatch(c.name, c.colour, a.skin === c.key, () => with_({ skin: c.key })))));
    // v0.3.127 OUTFIT; v0.3.129 one for home (the Homestead: no belt or holsters) and one for combat (the arena)
    for (const place of ['home', 'combat'] as const) {
      const box = outfitBox(male ? 'male' : 'female', place);
      const r = document.createElement('div'); r.className = 'ae-row';
      const t = document.createElement('span'); t.textContent = place === 'home' ? 'Home outfit' : 'Combat outfit';
      const pick = chosen(a, place);
      const b = document.createElement('b');
      b.textContent = pick === OWN ? 'Built-in suit' : pick === RANDOM_OUTFIT ? 'Random' : outfitNames.get(pick) ?? pick.split('/')[1].replace(/-/g, ' ');
      t.appendChild(b);
      r.append(t, box.el);
      const n = box.count();
      if (n.missing > 1) {
        const all = button(`⬇ Download all ${place} outfits (${n.missing}, ${sizeText(n.bytes)})`, false, () => box.downloadAll());
        const w = document.createElement('div'); w.className = 'ae-opts'; w.appendChild(all); r.appendChild(w);
      }
      if (!n.all && place === 'home') {
        const p2 = document.createElement('p'); p2.className = 'ae-note';
        p2.textContent = `${now().name}’s home outfits aren’t made yet: the built-in suit for now.`;
        r.appendChild(p2);
      }
      root.appendChild(r);
      box.update();
    }
    root.appendChild(row('Random outfits', a.outfitRandom === 'day' ? 'A new pick each day' : 'A new pick each visit',
      button('Each day', a.outfitRandom === 'day', () => with_({ outfitRandom: 'day' })),
      button('Each visit', a.outfitRandom === 'visit', () => with_({ outfitRandom: 'visit' }))));
    {
      if (lastNote) { const n = document.createElement('p'); n.className = 'ae-note'; n.textContent = lastNote; root.appendChild(n); }
      const n2 = document.createElement('p'); n2.className = 'ae-note';
      n2.textContent = '⬇ downloads an outfit and keeps it on this device (it then works offline); 🗑 removes it. Only downloaded outfits are worn, and Random picks only from them. A visit is each time you go home or start a match.';
      root.appendChild(n2);
    }
    // BUILD
    root.appendChild(slider('Height', HEIGHT_RANGE, a.height, ' cm', (v) => with_({ height: v })));
    root.appendChild(slider('Width', WIDTH_RANGE, a.width, '', (v) => with_({ width: v })));
    root.appendChild(row('Body shape', nameOf(BODY_SHAPES, a.shape, 'As made'),
      button('As made', a.shape === OWN, () => with_({ shape: OWN })),
      ...BODY_SHAPES.map((s) => button(s.name, a.shape === s.key, () => with_({ shape: s.key })))));
    const acts = document.createElement('div'); acts.className = 'ae-acts';
    acts.append(
      button('⭐ Default', false, () => keep(starLook(who))),
      // (v0.3.127 random keeps the outfits: an outfit is downloaded on purpose)
      button('🎲 Random', false, () => keep({ ...randomAppearance(male), home: a.home, combat: a.combat, outfitRandom: a.outfitRandom })),
      button('↺ As made', made, () => keep(null)),
    );
    root.appendChild(acts);
    const note = document.createElement('p'); note.className = 'ae-note';
    note.textContent = 'The same look everywhere: competitions, pre-battle, results and the Homestead. Height, width and body shape make the character again.';
    root.appendChild(note);
  }
  draw();
  return { element: root, refresh: draw, select: (id) => { who = id; draw(); } };
}

/** THE SAME EDITOR over another screen (the Homestead's 🎨 Appearance): closed by ✕, Escape or a tap outside. */
export function openAppearanceEditor(changed: (id: CharacterId) => void, first: CharacterId = 'sterling-aurora', closed: () => void = () => {}): () => void {
  addStyle();
  const modal = document.createElement('div'); modal.className = 'ae-modal'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-label', 'Appearance');
  const sheet = document.createElement('div'); sheet.className = 'ae-sheet';
  const head = document.createElement('header');
  const h = document.createElement('h3'); h.textContent = '🎨 Appearance';
  const x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', 'Close');
  head.append(h, x); sheet.appendChild(head);
  modal.appendChild(sheet);
  document.body.appendChild(modal);
  mountAppearanceEditor(sheet, changed, first);
  const stop = (e: Event) => e.stopPropagation();
  for (const ev of ['keydown', 'keyup', 'pointerdown', 'touchstart', 'wheel'] as const) sheet.addEventListener(ev, stop);
  const close = (): void => { modal.remove(); removeEventListener('keydown', onKey, true); closed(); };
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  x.addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  return close;
}
