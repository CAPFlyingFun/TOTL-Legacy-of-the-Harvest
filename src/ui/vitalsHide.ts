/* =====================================================================
   v0.3.100 THE VITALS CARD'S PER-STAT SHOW / HIDE, from the outside.

   GDM's panel (src/vitals/vitalsPanel.ts, copied unchanged and never
   edited here) draws its rows by PLACE, not by stat: an urgent stat
   swaps into the big four, so a row's stat can change from one moment
   to the next. So each row, gauge and number line is told apart by the
   emoji the panel wrote in it, and the ones of a hidden stat get the
   class `vh-off` (index.html: display none). ui/vitalsHud.ts runs this
   whenever the panel writes (a MutationObserver) or the options change.

   What the panel draws, and how each is found:
     LIST     .gd-vitals-row        its first span's emoji
     GAUGES   .gd-vitals-left > div its text's first emoji (❤️ 🫁 🏃‍♀️)
              .gd-vitals-mid  (i)   its first span's emoji; with it the
                                    gauge's back and ring, the SVG's
                                    children 2i and 2i+1
     CHIPS    .gd-vitals-chips      the whole row of chips
   ===================================================================== */
import type { VitalsStatKey } from './hudLayout';

export const HIDE_CLASS = 'vh-off';

/** Each toggle's emoji and name, as the editor shows them. */
export const VITALS_STAT_INFO: Record<VitalsStatKey, { emoji: string; label: string }> = {
  heart: { emoji: '❤️', label: 'Heart' },
  breaths: { emoji: '🫁', label: 'Breaths' },
  speed: { emoji: '🏃‍♀️', label: 'mph' },
  health: { emoji: '⛑️', label: 'Health' },
  water: { emoji: '💧', label: 'Water' },
  food: { emoji: '🍽️', label: 'Food' },
  stamina: { emoji: '⚡️', label: 'Stamina' },
  energy: { emoji: '🔋', label: 'Energy' },
  bathroom: { emoji: '🚽', label: 'Bathroom' },
  fear: { emoji: '👻', label: 'Fear' },
  adrenaline: { emoji: '🔥', label: 'Adrenaline' },
  mood: { emoji: '🙂', label: 'Mood' },
  temperature: { emoji: '🌡️', label: '°F' },
  effort: { emoji: '💪', label: 'Effort' },
  chips: { emoji: '🏷️', label: 'Chips' }
};

/** The emoji vitalsPanel.ts writes for each stat (its `viewOf`; mood has four faces), without variation selectors. */
const BY_EMOJI: [string, VitalsStatKey][] = [
  ['❤', 'heart'], ['🫁', 'breaths'], ['🏃', 'speed'], ['⛑', 'health'], ['💧', 'water'], ['🍽', 'food'], ['⚡', 'stamina'],
  ['🔋', 'energy'], ['🚽', 'bathroom'], ['👻', 'fear'], ['🔥', 'adrenaline'], ['😄', 'mood'], ['🙂', 'mood'], ['😟', 'mood'],
  ['😫', 'mood'], ['🌡', 'temperature'], ['💪', 'effort']
];

/** Which stat a row's text starts with (null: none known, e.g. still empty). */
export function statOfText(text: string | null | undefined): VitalsStatKey | null {
  const t = (text ?? '').replace(/️/g, '').trimStart();
  for (const [e, k] of BY_EMOJI) if (t.startsWith(e)) return k;
  return null;
}

/** The parts of the DOM this needs (so a test can hand it a small stand-in). */
interface El {
  readonly children: ArrayLike<El> | HTMLCollection;
  readonly textContent: string | null;
  readonly classList: { contains(c: string): boolean; toggle(c: string, on?: boolean): boolean };
}

function eachWithClass(root: El, cls: string, out: El[] = []): El[] {
  for (const c of Array.from(root.children as ArrayLike<El>)) {
    if (c.classList.contains(cls)) out.push(c);
    eachWithClass(c, cls, out);
  }
  return out;
}

function mark(el: El | undefined, off: boolean): void {
  if (el && el.classList.contains(HIDE_CLASS) !== off) el.classList.toggle(HIDE_CLASS, off);
}

/**
 * Mark the panel's rows, gauges and number lines of the `hidden` stats with HIDE_CLASS (and unmark the rest).
 * Only touches a class when it changes, so it is cheap to run whenever the panel writes.
 */
export function tagHidden(root: El, hidden: ReadonlySet<VitalsStatKey>): void {
  const off = (text: string | null) => { const k = statOfText(text); return k !== null && hidden.has(k); };
  // the list's rows: emoji, number, name
  for (const row of eachWithClass(root, 'gd-vitals-row')) mark(row, off(Array.from(row.children as ArrayLike<El>)[0]?.textContent ?? ''));
  // the gauges' plain numbers on the left: heart, breaths, speed
  for (const left of eachWithClass(root, 'gd-vitals-left')) for (const line of Array.from(left.children as ArrayLike<El>)) mark(line, off(line.textContent));
  // the gauges: each middle, with its back and ring in the SVG (drawn in the same order)
  for (const box of eachWithClass(root, 'gd-vitals-gauges')) {
    const kids = Array.from(box.children as ArrayLike<El>);
    const svg = kids[0], shapes = svg ? Array.from(svg.children as ArrayLike<El>) : [];
    eachWithClass(box, 'gd-vitals-mid').forEach((mid, i) => {
      const o = off(Array.from(mid.children as ArrayLike<El>)[0]?.textContent ?? '');
      mark(mid, o); mark(shapes[2 * i], o); mark(shapes[2 * i + 1], o);
    });
  }
  // the chips under the card
  for (const chips of eachWithClass(root, 'gd-vitals-chips')) mark(chips, hidden.has('chips'));
}
