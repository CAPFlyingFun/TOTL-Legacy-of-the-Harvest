/* =====================================================================
   career/story/dialogueUi.ts — THE DIALOGUE PANEL (v0.3.119, Chapter 1 "A New Beginning"; Trello C1.3).

   A sci-fi panel in the Homestead's HUD look (dark glass, cyan neon edge, orange for the speaker's name, the character
   cards' corner brackets): the speaker's small portrait (their character card's live picture when it has one, else an
   initial badge) and name, the line TYPING ON (a tap finishes it; the next tap goes on), the choices as buttons after
   the last line, and Skip.

   MODAL WHILE OPEN: a veil over the whole HUD takes every touch (the game behind gets none) and the keys are held back
   from the game (Space / Enter go on, Escape skips). Bottom-centre and narrow in landscape, so the bottom corners'
   controls show round it; in portrait it spans the screen's width for a moment, then it is gone.

   THE TYPING MOVES IN `frame(dt)` (the career module's frame), so it pauses with the game and can be stepped in tests.
   VOICE: every line shown is passed to the voice hook (`setVoicePlayer`), with its `voice` id when it has one. Nothing
   is played yet: recordings come later.
   ===================================================================== */
import type { Dialogue, DialogueLine } from './storyTypes';
import './story.css';

/** Who a speaker is, for the panel. */
export interface SpeakerLook {
  /** the name shown ('' : none, as for the narrator) */
  name: string;
  /** the badge's letter when there is no picture */
  initial: string;
  /** their live picture (a character card's canvas), or null */
  portrait: HTMLCanvasElement | null;
  /** 'cast' (cyan ring), 'arch' (orange ring), 'narrator' (no portrait, italic words) */
  kind: 'cast' | 'arch' | 'narrator';
}

export interface DialogueUiOptions {
  speaker(id: string): SpeakerLook;
}

/** Characters typed each second. */
export const TYPE_SPEED = 48;

// ---- THE VOICE HOOK ----------------------------------------------------------------------------------------------------
/** v0.3.119 VOICE (later): called with each line as it is shown. Set a player here when recordings exist. */
export type VoicePlayer = (voiceId: string | undefined, line: DialogueLine) => void;
let voicePlayer: VoicePlayer | null = null;
export function setVoicePlayer(p: VoicePlayer | null): void { voicePlayer = p; }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
};

/** Does a canvas hold any picture yet (a card's picture is drawn a moment after the Homestead opens)? */
function drawn(c: HTMLCanvasElement): boolean {
  try {
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    if (!d) return false;
    for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) return true;
  } catch { /* (a canvas we may not read) */ }
  return false;
}

export class DialogueUi {
  private readonly veil: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  private readonly face: HTMLCanvasElement;
  private readonly faceCtx: CanvasRenderingContext2D | null;
  private readonly badge: HTMLDivElement;
  private readonly nameEl: HTMLDivElement;
  private readonly textEl: HTMLDivElement;
  private readonly more: HTMLDivElement;
  private readonly choicesEl: HTMLDivElement;
  private dialogue: Dialogue | null = null;
  private done: ((choice: number | null, skipped: boolean) => void) | null = null;
  private lineAt = 0;
  /** characters shown of the line (fractional while typing) */
  private shown = 0;
  private full = '';
  private picking = false;
  private look: SpeakerLook | null = null;
  private faceIn = 0;

  constructor(host: HTMLElement, private readonly opts: DialogueUiOptions) {
    this.veil = el('div', 'st-veil', host);
    this.veil.hidden = true;
    this.panel = el('div', 'st-dlg', this.veil);
    const who = el('div', 'st-dlg-who', this.panel);
    this.face = el('canvas', 'st-dlg-face', who);
    this.face.width = this.face.height = 112;
    this.faceCtx = this.face.getContext('2d');
    this.badge = el('div', 'st-dlg-badge', who);
    this.nameEl = el('div', 'st-dlg-name', who);
    const skip = el('button', 'st-dlg-skip', this.panel, 'Skip ⏭');
    skip.type = 'button';
    skip.setAttribute('aria-label', 'Skip this conversation');
    this.textEl = el('div', 'st-dlg-text', this.panel);
    this.textEl.setAttribute('aria-live', 'polite');
    this.more = el('div', 'st-dlg-more', this.panel, '▼');
    this.choicesEl = el('div', 'st-dlg-choices', this.panel);
    // (every touch on the veil is the dialogue's: none reaches the game behind)
    const eat = (e: Event): void => { e.stopPropagation(); e.preventDefault(); };
    this.veil.addEventListener('pointerdown', (e) => { eat(e); this.tap(); });
    for (const t of ['pointerup', 'pointermove', 'click', 'wheel', 'touchstart', 'contextmenu'] as const) this.veil.addEventListener(t, eat, { passive: false });
    skip.addEventListener('pointerdown', (e) => { eat(e); this.finish(null, true); });
  }

  get isOpen(): boolean { return this.dialogue !== null; }

  /** Show a dialogue; `done` is told the choice taken (null: none or skipped) when it ends. */
  play(d: Dialogue, done: (choice: number | null, skipped: boolean) => void): void {
    if (this.dialogue) this.finish(null, true);
    this.dialogue = d;
    this.done = done;
    this.veil.hidden = false;
    addEventListener('keydown', this.onKey, true);
    this.lineAt = -1;
    this.next();
  }

  /** The typing, and the speaker's picture kept live. */
  frame(dt: number): void {
    if (!this.dialogue) return;
    if (this.shown < this.full.length) {
      this.shown = Math.min(this.full.length, this.shown + dt * TYPE_SPEED);
      this.writeText();
    }
    this.faceIn -= dt;
    if (this.faceIn <= 0) { this.faceIn = 0.5; this.drawFace(); }
  }

  /** A tap: finish the typing, or go on (not while the choices are up: a choice is picked by its button). */
  tap(): void {
    if (!this.dialogue || this.picking) return;
    if (this.shown < this.full.length) { this.shown = this.full.length; this.writeText(); return; }
    this.next();
  }

  /** Close it (the career leaving); the dialogue counts as not finished. */
  dispose(): void {
    this.hide();
    this.dialogue = null; this.done = null;
    this.veil.remove();
  }

  // ---- inside ----------------------------------------------------------------------------------------------------------

  private next(): void {
    const d = this.dialogue;
    if (!d) return;
    this.lineAt++;
    const line = d.lines[this.lineAt];
    if (!line) {
      if (d.choices?.length && !this.picking) { this.showChoices(); return; }
      this.finish(null, false);
      return;
    }
    this.look = this.opts.speaker(line.speaker);
    this.panel.dataset.kind = this.look.kind;
    this.nameEl.textContent = this.look.name;
    this.nameEl.hidden = !this.look.name;
    this.badge.textContent = this.look.initial;
    this.full = line.text;
    this.shown = 0;
    this.faceIn = 0;
    this.drawFace();
    this.writeText();
    // (the last line of a dialogue with choices: they come up as soon as it is typed)
    try { voicePlayer?.(line.voice, line); } catch (e) { console.warn('[story] voice', e); }
  }

  private writeText(): void {
    const n = Math.floor(this.shown);
    const t = this.full.slice(0, n);
    if (this.textEl.textContent !== t) this.textEl.textContent = t;
    const typed = n >= this.full.length;
    this.more.classList.toggle('is-on', typed && !this.picking);
    // (typed out on the last line of a dialogue with choices: the choices)
    const d = this.dialogue;
    if (typed && d && !this.picking && d.choices?.length && this.lineAt === d.lines.length - 1) this.showChoices();
  }

  private showChoices(): void {
    const d = this.dialogue;
    if (!d?.choices) return;
    this.picking = true;
    this.more.classList.remove('is-on');
    this.choicesEl.replaceChildren();
    d.choices.forEach((c, i) => {
      const b = el('button', 'st-dlg-choice', this.choicesEl, c.text);
      b.type = 'button';
      b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.finish(i, false); });
    });
    this.panel.classList.add('is-picking');
  }

  private drawFace(): void {
    const look = this.look, ctx = this.faceCtx;
    const pic = look?.kind === 'cast' && look.portrait && drawn(look.portrait) ? look.portrait : null;
    this.panel.classList.toggle('has-face', !!pic);
    if (!pic || !ctx) return;
    ctx.clearRect(0, 0, this.face.width, this.face.height);
    ctx.drawImage(pic, 0, 0, this.face.width, this.face.height);
  }

  private finish(choice: number | null, skipped: boolean): void {
    const done = this.done;
    this.hide();
    this.dialogue = null; this.done = null;
    done?.(choice, skipped);
  }

  private hide(): void {
    this.veil.hidden = true;
    this.picking = false;
    this.panel.classList.remove('is-picking');
    this.choicesEl.replaceChildren();
    removeEventListener('keydown', this.onKey, true);
  }

  /** The keys, while open: Space / Enter go on, Escape skips, the number keys pick a choice; no key goes down in the game (a key let go
   *  still reaches it, so nothing is left held). */
  private readonly onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation();
    if (e.repeat) { e.preventDefault(); return; }
    const d = this.dialogue;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.tap(); }
    else if (e.key === 'Escape') { e.preventDefault(); this.finish(null, true); }
    else if (this.picking && d?.choices && /^[1-9]$/.test(e.key) && d.choices[Number(e.key) - 1]) { e.preventDefault(); this.finish(Number(e.key) - 1, false); }
  };
}
