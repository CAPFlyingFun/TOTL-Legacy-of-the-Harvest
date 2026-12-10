/* =====================================================================
   Saved competition (v0.3.45) — the match you left, kept until you
   resume it or clear it (it never expires).

   Saved (src/game.ts) when the app goes to the background or closes, when
   you go to the Main menu from the pause menu, and every few seconds while
   you play (iOS can close a backgrounded app without warning). Cleared when
   the match ends, when you choose to clear it, or when you start over.

   The match itself is frozen with src/sim/snapshot.ts; next to it a short
   summary for the "Resume your competition?" popup.
   ===================================================================== */
import type { Match } from '../sim/match';
import { snapshot, restore } from '../sim/snapshot';

const KEY = 'tovl-saved-match';
const ASK_KEY = 'tovl-ask-clear';

export interface SavedSummary {
  label: string;
  mode: string;
  timeLeft: number;
  orange: number;
  lettuce: number;
  savedAt: number;
  /** Story mode (Campaign, coming later): clearing it starts that game over. */
  story?: string;
}

interface Saved extends SavedSummary { v: 1; snap: string }

/** The saved competition's summary, or null if there's none (or it can't be read). */
export function savedSummary(): SavedSummary | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Saved | null;
    if (!s || s.v !== 1 || typeof s.snap !== 'string') return null;
    const { snap: _snap, v: _v, ...sum } = s;
    return sum;
  } catch { return null; }
}

/** Freeze this match (best effort: a full or blocked storage just means no save). */
export function saveMatch(m: Match, story?: string): boolean {
  try {
    const c = m.grid.counts, total = Math.max(1, c[1] + c[2]);
    const s: Saved = {
      v: 1, label: m.label, mode: m.mode, timeLeft: m.timeLeft,
      orange: c[1] / total * 100, lettuce: c[2] / total * 100, savedAt: Date.now(), story,
      snap: snapshot(m)
    };
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch { return false; }
}

/** Bring the saved match back (null if it can't be loaded — then it's cleared). */
export function loadSavedMatch(): Match | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Saved | null;
    if (!s || s.v !== 1) return null;
    return restore<Match>(s.snap);
  } catch {
    clearSavedMatch();
    return null;
  }
}

export function clearSavedMatch(): void { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

/** Ask "Clear this competition?" before clearing (on by default; "Don't ask me again" turns it off). */
export function askBeforeClear(): boolean { try { return localStorage.getItem(ASK_KEY) !== '0'; } catch { return true; } }
export function setAskBeforeClear(on: boolean): void { try { localStorage.setItem(ASK_KEY, on ? '1' : '0'); } catch { /* ignore */ } }

/** "Quick Battle · 1:02 left · 🍊 73% vs 🥬 27%" */
export function describeSaved(s: SavedSummary): string {
  const t = Math.max(0, Math.ceil(s.timeLeft)), mm = Math.floor(t / 60), ss = String(t % 60).padStart(2, '0');
  const kind = s.story ? s.story : s.label.startsWith('QUICK') ? 'Quick Battle' : s.label;
  return `${kind} · ${mm}:${ss} left · 🍊 ${s.orange.toFixed(0)}% vs 🥬 ${s.lettuce.toFixed(0)}%`;
}
