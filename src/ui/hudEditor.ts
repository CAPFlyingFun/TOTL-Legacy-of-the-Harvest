/* =====================================================================
   HudEditor — "Edit HUD" (v0.3.14). Opens over a paused battlefield:
     • drag any control to move it (stays inside the safe arena box)
     • tap a control to select it, then set Size (60–150%; the vitals
       card and OPEN SUPPLIES 25–150%) and Opacity (20–100%)
     • v0.3.100 the VITALS CARD selected: its style (List / Gauges),
       Basics / All (presets: they show every stat again), Units, and a
       show / hide toggle for each stat it draws
     • v0.3.100 EXPORT (both orientations as one JSON: copy or download)
       and IMPORT (paste one: checked, then applied and saved)
     • v0.3.101 EVERY battle HUD element is a control (score bar, timer,
       pills, pause, CAM, dev, ammo, Tower, energy bar, cards, buttons…);
       a picker selects any of them by name, and small ones get a handle
       at least 44 px across
     • Save / Cancel / Reset
     • v0.3.103 TWO SCENES: opened from the arena (as before) it edits the
       arena's layout; opened from the Homestead (its Settings → Edit HUD)
       the Homestead's. Each keeps its own; Export / Import carries both.
   Edits the layout for the CURRENT orientation (portrait or landscape);
   the other orientation keeps its own saved layout.
   While editing, every customizable control is shown (even ones the
   current control mode hides), and the real controls don't react.
   ===================================================================== */
import {
  HUD_LIMITS, ORIENTATIONS, VITALS_STAT_KEYS, anchorFrac, applySet, boxOf, buildShare, commitDrafts, controlsOf, defOf, defaultSet, effectivePair,
  effectiveSet, elementOf, isNatural, limitsOf, orientation, pairOf, parseShare, readCurrentLayout, sanitize, saveShare, shareText,
  type HudControlDef, type HudOrientation, type HudScene, type HudSet, type HudVitalsOptions, type VitalsStatKey
} from './hudLayout';
import { VITALS_STAT_INFO } from './vitalsHide';

export interface HudEditorHost {
  /** v0.3.103 which scene's HUD it edits (default the arena) */
  scene?: HudScene;
  /** Make sure every customizable control exists in the page (e.g. ammo counter). */
  ensureControls(): void;
  /** Called when the editor closes. */
  onClose(saved: boolean): void;
}

/** The stats BASICS never shows (vitalsPanel.ts: the list's heart, breathing and speed rows; the gauges' left numbers). */
const ALL_ONLY: readonly VitalsStatKey[] = ['heart', 'breaths', 'speed'];
/** v0.3.101 the smallest a handle gets (px): small controls (pause, CAM, dev) stay easy to grab */
const MIN_HANDLE = 44;

export class HudEditor {
  open = false;
  private drafts: Partial<Record<HudOrientation, HudSet>> = {};
  private orient: HudOrientation = 'portrait';
  /** Per orientation: 'edited' = save the draft, 'reset' = go back to defaults. */
  private changed: Partial<Record<HudOrientation, 'edited' | 'reset'>> = {};
  /** v0.3.103 the scene it edits, and its controls */
  readonly scene: HudScene;
  private readonly defs: HudControlDef[];
  private selected: string;
  private root: HTMLDivElement | null = null;
  private handles = new Map<string, HTMLDivElement>();
  private drag: { id: string; pointer: number; dx: number; dy: number } | null = null;
  private onResize = () => this.relayout();
  /** the handles follow their controls (the vitals card changes size as it is redrawn) */
  private follow = 0;

  constructor(private host: HudEditorHost) {
    this.scene = host.scene ?? 'arena';
    this.defs = controlsOf(this.scene);
    this.selected = this.defs[0].id;
  }

  /** Apply the saved layout (of a scene, default the arena) for the current orientation (call on start + rotate). */
  static applySaved(scene: HudScene = 'arena'): void {
    applySet(effectiveSet(orientation(), scene), scene);
  }
  private def(id: string): HudControlDef { return defOf(id, this.scene)!; }
  private apply(set: HudSet): void { applySet(set, this.scene); }

  start(): void {
    if (this.open) return;
    this.open = true;
    this.host.ensureControls();
    if (this.scene === 'arena') document.getElementById('arena-wrap')?.classList.add('hud-editing');
    this.orient = orientation();
    this.drafts = effectivePair(this.scene);
    this.changed = {};
    this.build();
    this.useOrientation();
    addEventListener('resize', this.onResize);
    this.follow = window.setInterval(() => { if (!this.drag) this.placeHandles(); }, 200);
  }

  /** Current orientation's draft. */
  private draft(): HudSet {
    return (this.drafts[this.orient] ??= effectiveSet(this.orient, this.scene));
  }

  private useOrientation(): void {
    this.apply(this.draft());
    this.render();
  }

  private relayout(): void {
    if (!this.open) return;
    const o = orientation();
    if (o !== this.orient) { this.orient = o; this.useOrientation(); return; }
    this.apply(this.draft());
    this.render();
  }

  private build(): void {
    const root = document.createElement('div');
    root.className = 'hud-editor' + (this.scene === 'homestead' ? ' hud-editor-homestead' : '');
    const seg = (data: string, opts: [string, string][]) =>
      `<div class="seg hud-seg" ${data}>${opts.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>`;
    const stats = VITALS_STAT_KEYS.map(k =>
      `<button type="button" class="hud-stat" data-stat="${k}" aria-pressed="true"><span>${VITALS_STAT_INFO[k].emoji}</span><small>${VITALS_STAT_INFO[k].label}</small></button>`).join('');
    root.innerHTML = `
      <div class="hud-editor-bar" role="dialog" aria-label="Edit HUD">
        <div class="hud-editor-title"><b>Edit HUD</b> <span data-orient></span><small data-sel></small></div>
        <label class="hud-pick"><span>Control</span><select data-pick aria-label="Select a control">${this.defs.map(d =>
          `<option value="${d.id}">${d.label}</option>`).join('')}</select></label>
        <label class="hud-editor-row"><span>Size</span><input type="range" step="5" data-size><output data-size-out></output></label>
        <label class="hud-editor-row"><span>Opacity</span><input type="range" min="${HUD_LIMITS.opacityMin * 100}" max="${HUD_LIMITS.opacityMax * 100}" step="5" data-op><output data-op-out></output></label>
        <div class="hud-vitals-opts" data-vitals hidden>
          <div class="hud-vitals-segs">
            <div class="hud-opt"><span>Style</span>${seg('data-vstyle', [['list', 'List'], ['gauges', 'Gauges']])}</div>
            <div class="hud-opt"><span>Show</span>${seg('data-vshown', [['basics', 'Basics'], ['all', 'All']])}</div>
            <div class="hud-opt"><span>Units</span>${seg('data-vunits', [['imperial', 'Imperial'], ['metric', 'Metric'], ['both', 'Both']])}</div>
          </div>
          <div class="hud-stats" data-vstats aria-label="Stats shown">${stats}</div>
        </div>
        <div class="hud-editor-actions"><button type="button" data-reset>Reset defaults</button><button type="button" data-cancel>Cancel</button><button type="button" class="primary cyan" data-save>Save</button></div>
        <div class="hud-editor-actions two"><button type="button" data-export>⇪ Export</button><button type="button" data-import>⇩ Import</button></div>
        <p class="hud-editor-tip">Drag a control to move it. Tap one to select it. Saved separately for portrait and landscape, and for the ${this.scene === 'homestead' ? 'Homestead (the arena keeps its own)' : 'arena (the Homestead keeps its own)'}.</p>
      </div>
      <div class="hud-share" data-share hidden role="dialog" aria-modal="true" aria-label="Share HUD layout">
        <div class="hud-share-box">
          <div class="hud-share-title"><b data-share-title></b><small data-share-sub></small></div>
          <textarea data-share-text spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea>
          <p class="hud-share-msg" data-share-msg></p>
          <div class="hud-share-actions" data-share-export><button type="button" class="primary cyan" data-copy>Copy</button><button type="button" data-download>Download .json</button><button type="button" data-share-close>Close</button></div>
          <div class="hud-share-actions" data-share-import><button type="button" class="primary cyan" data-apply>Apply &amp; save</button><button type="button" data-share-close>Cancel</button></div>
        </div>
      </div>`;
    const layer = document.createElement('div');
    layer.className = 'hud-handles';
    for (const def of this.defs) {
      const h = document.createElement('div');
      h.className = 'hud-handle';
      h.dataset.id = def.id;
      h.setAttribute('aria-label', def.label);
      h.innerHTML = `<span>${def.short ?? def.label}</span>`;
      h.addEventListener('pointerdown', e => this.down(e, def.id));
      h.addEventListener('pointermove', e => this.move(e));
      h.addEventListener('pointerup', e => this.up(e));
      h.addEventListener('pointercancel', e => this.up(e));
      layer.appendChild(h);
      this.handles.set(def.id, h);
    }
    root.appendChild(layer);
    // (v0.3.101 over the whole screen, not only the arena: in portrait the bars above and below it are controls too)
    document.body.appendChild(root);
    this.root = root;

    const q = <T extends HTMLElement>(s: string) => root.querySelector(s) as T;
    const size = q<HTMLInputElement>('[data-size]');
    const op = q<HTMLInputElement>('[data-op]');
    size.oninput = () => { this.patch({ scale: Number(size.value) / 100 }); };
    const pickSel = q<HTMLSelectElement>('[data-pick]');
    pickSel.onchange = () => { this.selected = pickSel.value; this.render(); };
    op.oninput = () => { this.patch({ opacity: Number(op.value) / 100 }); };
    q<HTMLButtonElement>('[data-save]').onclick = () => this.finish(true);
    q<HTMLButtonElement>('[data-cancel]').onclick = () => this.finish(false);
    q<HTMLButtonElement>('[data-reset]').onclick = () => {
      this.drafts[this.orient] = defaultSet(this.orient, this.scene);   // back to the built-in layout (hudDefaults.json) for this orientation
      this.useOrientation();
      this.changed[this.orient] = 'reset';
    };
    // ---- the vitals card's options ----
    const pick = (sel: string, fn: (v: string) => void) => {
      q(sel).addEventListener('click', e => { const v = (e.target as HTMLElement).closest('button')?.dataset.v; if (v) fn(v); });
    };
    pick('[data-vstyle]', v => this.patchVitals({ style: v as HudVitalsOptions['style'] }));
    // (Basics / All are PRESETS: every stat shown again, the card's own Basics or All)
    pick('[data-vshown]', v => this.patchVitals({ shown: v as HudVitalsOptions['shown'], hidden: [] }));
    pick('[data-vunits]', v => this.patchVitals({ units: v as HudVitalsOptions['units'] }));
    q('[data-vstats]').addEventListener('click', e => {
      const k = (e.target as HTMLElement).closest('button')?.dataset.stat as VitalsStatKey | undefined;
      if (!k) return;
      const hidden = new Set(this.draft().vitals.hidden);
      if (hidden.has(k)) hidden.delete(k); else hidden.add(k);
      this.patchVitals({ hidden: VITALS_STAT_KEYS.filter(s => hidden.has(s)) });
    });
    // ---- Export / Import ----
    q<HTMLButtonElement>('[data-export]').onclick = () => this.showShare('export');
    q<HTMLButtonElement>('[data-import]').onclick = () => this.showShare('import');
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-share-close]')) b.onclick = () => this.closeShare();
    const ta = q<HTMLTextAreaElement>('[data-share-text]');
    // (select-all on focus, for a long-press Copy on iPhone; after the tap's own caret placement)
    const selectAll = () => { if (ta.readOnly) { ta.select(); try { ta.setSelectionRange(0, ta.value.length); } catch { /* old Safari */ } } };
    ta.addEventListener('focus', () => { selectAll(); setTimeout(selectAll, 0); });
    q<HTMLButtonElement>('[data-copy]').onclick = () => this.copyShare();
    q<HTMLButtonElement>('[data-download]').onclick = () => this.downloadShare();
    q<HTMLButtonElement>('[data-apply]').onclick = () => this.importShare();
  }

  private patch(p: Partial<{ scale: number; opacity: number; x: number; y: number }>): void {
    const d = this.draft().controls;
    let it = d[this.selected];
    if (!it) return;
    // (v0.3.101 a control the page lays out, still at its natural spot: start from exactly where it is on this screen)
    if (isNatural(this.orient, this.selected, it, this.scene)) { const cur = readCurrentLayout(this.scene)[this.selected]; if (cur) it = { ...it, x: cur.x, y: cur.y }; }
    d[this.selected] = sanitize({ ...it, ...p }, this.selected, this.scene);
    this.changed[this.orient] = 'edited';
    this.apply(this.draft());
    this.render();
  }

  private patchVitals(p: Partial<HudVitalsOptions>): void {
    const set = this.draft();
    set.vitals = { ...set.vitals, ...p };
    this.changed[this.orient] = 'edited';
    this.apply(set);
    this.render();
  }

  /** where the pointer is from the control's anchor (its centre, or its top-left corner) */
  private anchorOf(id: string, el: HTMLElement): { x: number; y: number } {
    const r = el.getBoundingClientRect(), { ax, ay } = anchorFrac(this.def(id));
    return { x: r.left + ax * r.width, y: r.top + ay * r.height };
  }

  private down(e: PointerEvent, id: string): void {
    e.preventDefault();
    this.selected = id;
    const def = this.def(id);
    const el = elementOf(def);
    const h = this.handles.get(id)!;
    h.setPointerCapture(e.pointerId);
    const a = el ? this.anchorOf(id, el) : { x: e.clientX, y: e.clientY };
    this.drag = { id, pointer: e.pointerId, dx: e.clientX - a.x, dy: e.clientY - a.y };
    this.render();
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    const box = boxOf(this.def(d.id));
    if (!box || !box.width) return;
    const x = (e.clientX - d.dx - box.left) / box.width, y = (e.clientY - d.dy - box.top) / box.height;
    this.patch({ x, y });
  }

  private up(e: PointerEvent): void {
    if (!this.drag || this.drag.pointer !== e.pointerId) return;
    // store the clamped position actually shown
    const cur = readCurrentLayout(this.scene)[this.drag.id], d = this.draft().controls;
    if (cur && d[this.drag.id]) d[this.drag.id] = { ...d[this.drag.id], x: cur.x, y: cur.y };
    this.drag = null;
    this.render();
  }

  /** Move the handles over their controls. */
  private placeHandles(): void {
    if (!this.root) return;
    const layer = this.root.querySelector('.hud-handles') as HTMLElement, lr = layer.getBoundingClientRect();
    for (const def of this.defs) {
      const h = this.handles.get(def.id)!, el = elementOf(def);
      const r = el?.getBoundingClientRect();
      if (!el || !r || !r.width) { h.hidden = true; continue; }
      h.hidden = false;
      // (at least MIN_HANDLE across, centred on the control)
      const w = Math.max(r.width + 8, MIN_HANDLE), ht = Math.max(r.height + 8, MIN_HANDLE);
      h.style.left = (r.left + r.width / 2 - w / 2 - lr.left) + 'px';
      h.style.top = (r.top + r.height / 2 - ht / 2 - lr.top) + 'px';
      h.style.width = w + 'px';
      h.style.height = ht + 'px';
      h.classList.toggle('small', r.width < 60);
      h.classList.toggle('selected', def.id === this.selected);
      // (the selected one on top, so it can always be grabbed where handles overlap)
      h.style.zIndex = def.id === this.selected ? '2' : '';
    }
  }

  /** Move handles over the controls and refresh the panel. */
  private render(): void {
    if (!this.root) return;
    const def = this.def(this.selected);
    if (!boxOf(def)) return;
    const q = (s: string) => this.root!.querySelector(s) as HTMLElement;
    const set = this.draft(), it = set.controls[this.selected];
    // v0.3.101 the picker: the selected control, and which ones aren't on screen right now
    const pick = q('[data-pick]') as HTMLSelectElement;
    for (const opt of Array.from(pick.options)) {
      const d = this.def(opt.value), el = elementOf(d), shown = !!el && el.getBoundingClientRect().width > 0;
      opt.textContent = d.label + (shown ? '' : ' (not on screen now)');
    }
    pick.value = this.selected;
    // the vitals card's options, while it is selected
    const vit = q('[data-vitals]');
    vit.hidden = this.selected !== 'vitals';
    q('.hud-editor-bar').classList.toggle('with-vitals', !vit.hidden);
    if (!vit.hidden) {
      const v = set.vitals;
      const on = (sel: string, val: string) => { for (const b of q(sel).querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === val); };
      on('[data-vstyle]', v.style); on('[data-vshown]', v.shown); on('[data-vunits]', v.units);
      for (const b of q('[data-vstats]').querySelectorAll<HTMLButtonElement>('button')) {
        const k = b.dataset.stat as VitalsStatKey, shown = !v.hidden.includes(k);
        b.setAttribute('aria-pressed', String(shown));
        b.classList.toggle('on', shown);
        // (Basics never shows these three: dimmed, still toggled for All)
        b.classList.toggle('dim', v.shown === 'basics' && ALL_ONLY.includes(k));
      }
    }
    q('[data-orient]').textContent = (this.scene === 'homestead' ? '· Homestead ' : '') + (this.orient === 'portrait' ? '· Portrait' : '· Landscape');
    q('[data-sel]').textContent = def.label;
    const size = q('[data-size]') as HTMLInputElement, lim = limitsOf(def.id, this.scene);
    size.min = String(Math.round(lim.scaleMin * 100)); size.max = String(Math.round(lim.scaleMax * 100));
    if (it) {
      size.value = String(Math.round(it.scale * 100));
      (q('[data-op]') as HTMLInputElement).value = String(Math.round(it.opacity * 100));
      q('[data-size-out]').textContent = Math.round(it.scale * 100) + '%';
      q('[data-op-out]').textContent = Math.round(it.opacity * 100) + '%';
    }
    this.placeHandles();
    // keep the panel clear of the controls: at the top, the bottom or (v0.3.100) the middle of the arena, wherever it
    // covers the fewest (never the selected one, if it can help it)
    if (!this.drag) {
      const bar = this.root.querySelector('.hud-editor-bar') as HTMLElement;
      const at = (where: 'top' | 'bottom' | 'middle') => {
        bar.classList.toggle('at-bottom', where === 'bottom');
        bar.classList.toggle('at-middle', where === 'middle');
      };
      const cost = (where: 'top' | 'bottom' | 'middle') => {
        at(where);
        const b = bar.getBoundingClientRect();
        // (how much of a control it covers, 0..1: the selected one counts 100 times as much as the others)
        const cover = (x: HTMLElement) => {
          const r = x.getBoundingClientRect();
          const w = Math.min(r.right, b.right) - Math.max(r.left, b.left), h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
          return w > 0 && h > 0 && r.width && r.height ? (w * h) / (r.width * r.height) : 0;
        };
        let c = 0;
        for (const [id, h] of this.handles) if (!h.hidden) c += cover(h) * (id === this.selected ? 100 : 1);
        return c;
      };
      let best: 'top' | 'bottom' | 'middle' = 'top', bestCost = cost('top');
      for (const w of ['bottom', 'middle'] as const) { if (bestCost === 0) break; const c = cost(w); if (c < bestCost) { best = w; bestCost = c; } }
      at(best);
    }
  }

  /* ---------------- v0.3.100 Export / Import ---------------- */

  /** Every layout as it is now: this scene's in the editor (drafts, saved or default), the other scene's as saved. */
  private currentShare() {
    const mine = {} as Record<HudOrientation, HudSet>;
    for (const o of ORIENTATIONS) mine[o] = this.drafts[o] ?? effectiveSet(o, this.scene);
    const arena = this.scene === 'arena' ? mine : effectivePair('arena');
    const home = this.scene === 'homestead' ? mine : effectivePair('homestead');
    return buildShare(arena, __APP_VERSION__, home);
  }

  private showShare(mode: 'export' | 'import'): void {
    const q = (s: string) => this.root!.querySelector(s) as HTMLElement;
    const box = q('[data-share]'), ta = q('[data-share-text]') as HTMLTextAreaElement;
    box.hidden = false;
    q('[data-share-export]').hidden = mode !== 'export';
    q('[data-share-import]').hidden = mode !== 'import';
    q('[data-share-msg]').textContent = '';
    q('[data-share-msg]').className = 'hud-share-msg';
    if (mode === 'export') {
      q('[data-share-title]').textContent = 'Export HUD layout';
      q('[data-share-sub]').textContent = 'The arena and the Homestead, portrait and landscape: every control, its size and opacity, and the vitals card.';
      ta.readOnly = true;
      ta.value = shareText(this.currentShare());
    } else {
      q('[data-share-title]').textContent = 'Import HUD layout';
      q('[data-share-sub]').textContent = 'Paste an exported layout. It replaces the arena\'s and the Homestead\'s, both orientations, and is saved (an older one without the Homestead: the Homestead goes back to its defaults).';
      ta.readOnly = false;
      ta.value = '';
      ta.placeholder = '{ "format": "totl-hud", … }';
      ta.focus();
    }
  }

  private closeShare(): void {
    const box = this.root?.querySelector('[data-share]') as HTMLElement | null;
    if (box) box.hidden = true;
  }

  private shareMsg(text: string, kind: 'ok' | 'error' | '' = ''): void {
    const m = this.root?.querySelector('[data-share-msg]') as HTMLElement | null;
    if (!m) return;
    m.textContent = text;
    m.className = 'hud-share-msg' + (kind ? ' ' + kind : '');
  }

  private async copyShare(): Promise<void> {
    const ta = this.root?.querySelector('[data-share-text]') as HTMLTextAreaElement | null;
    if (!ta) return;
    try {
      await navigator.clipboard.writeText(ta.value);
      this.shareMsg('Copied. Paste it in a message or a note.', 'ok');
    } catch {
      // (no clipboard access, e.g. not https: select the text so it can be copied by hand)
      ta.focus(); ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch { /* old Safari */ }
      let done = false;
      try { done = document.execCommand('copy'); } catch { /* not supported */ }
      this.shareMsg(done ? 'Copied.' : 'The text is selected: tap it and choose Copy.', done ? 'ok' : '');
    }
  }

  private downloadShare(): void {
    const ta = this.root?.querySelector('[data-share-text]') as HTMLTextAreaElement | null;
    if (!ta) return;
    try {
      const url = URL.createObjectURL(new Blob([ta.value], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = `totl-hud-layout-v${__APP_VERSION__}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      this.shareMsg('Downloaded (iPhone: in Files → Downloads).', 'ok');
    } catch { this.shareMsg('Could not download here: use Copy instead.', 'error'); }
  }

  private importShare(): void {
    const ta = this.root?.querySelector('[data-share-text]') as HTMLTextAreaElement | null;
    if (!ta) return;
    const r = parseShare(ta.value.trim());
    if (!r.ok) { this.shareMsg(r.error, 'error'); return; }
    saveShare(r.share, r.included);
    // (v0.3.104 what the file did not have is kept as saved; this scene's draft of an orientation the file left out stays)
    const pair = pairOf(r.share, this.scene);
    for (const o of r.included[this.scene]) { this.drafts[o] = pair[o]; delete this.changed[o]; }
    this.useOrientation();
    const said = (scene: 'arena' | 'homestead', name: string) => r.included[scene].length ? `${name} (${r.included[scene].join(' and ')})` : '';
    const parts = [said('arena', 'the arena'), said('homestead', 'the Homestead')].filter(Boolean);
    this.shareMsg(`Imported and saved: ${parts.join(', ')}. Everything else kept as it was.`, 'ok');
    setTimeout(() => this.closeShare(), 900);
  }

  private finish(save: boolean): void {
    // (v0.3.103 saved to the scene it was opened in; the other scene untouched)
    if (save) commitDrafts(this.scene, this.drafts, this.changed);
    removeEventListener('resize', this.onResize);
    clearInterval(this.follow);
    this.root?.remove();
    this.root = null;
    this.handles.clear();
    this.drag = null;
    this.open = false;
    if (this.scene === 'arena') document.getElementById('arena-wrap')?.classList.remove('hud-editing');
    HudEditor.applySaved(this.scene);
    this.host.onClose(save);
  }
}
