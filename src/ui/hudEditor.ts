/* =====================================================================
   HudEditor — "Edit HUD" (v0.3.14). Opens over a paused battlefield:
     • drag any control to move it (stays inside the safe arena box)
     • tap a control to select it, then set Size (60–150%) and
       Opacity (20–100%)
     • Save / Cancel / Reset defaults
   Edits the layout for the CURRENT orientation (portrait or landscape);
   the other orientation keeps its own saved layout.
   While editing, every customizable control is shown (even ones the
   current control mode hides), and the real controls don't react.
   ===================================================================== */
import {
  HUD_CONTROLS, HUD_LIMITS, applyLayout, hudBox, loadLayouts, orientation, readCurrentLayout, sanitize, saveLayouts,
  type HudLayout, type HudOrientation
} from './hudLayout';

export interface HudEditorHost {
  /** Make sure every customizable control exists in the page (e.g. ammo counter). */
  ensureControls(): void;
  /** Called when the editor closes. */
  onClose(saved: boolean): void;
}

export class HudEditor {
  open = false;
  private drafts: Partial<Record<HudOrientation, HudLayout | null>> = {};
  private orient: HudOrientation = 'portrait';
  /** Per orientation: 'edited' = save the draft, 'reset' = go back to defaults. */
  private changed: Partial<Record<HudOrientation, 'edited' | 'reset'>> = {};
  private selected = HUD_CONTROLS[0].id;
  private root: HTMLDivElement | null = null;
  private handles = new Map<string, HTMLDivElement>();
  private drag: { id: string; pointer: number; dx: number; dy: number } | null = null;
  private onResize = () => this.relayout();

  constructor(private host: HudEditorHost) {}

  /** Apply the saved layout for the current orientation (call on start + rotate). */
  static applySaved(): void {
    applyLayout(loadLayouts()[orientation()] ?? null);
  }

  start(): void {
    if (this.open) return;
    this.open = true;
    this.host.ensureControls();
    const wrap = document.getElementById('arena-wrap')!;
    wrap.classList.add('hud-editing');
    this.orient = orientation();
    const saved = loadLayouts();
    this.drafts = { portrait: saved.portrait ? structuredClone(saved.portrait) : null, landscape: saved.landscape ? structuredClone(saved.landscape) : null };
    this.changed = {};
    this.build();
    this.useOrientation();
    addEventListener('resize', this.onResize);
  }

  /** Current orientation's draft, created from where the controls sit now if needed. */
  private draft(): HudLayout {
    let d = this.drafts[this.orient];
    if (!d) {
      applyLayout(null);                 // measure the built-in defaults
      d = readCurrentLayout();
      this.drafts[this.orient] = d;
    }
    return d;
  }

  private useOrientation(): void {
    applyLayout(this.draft());
    this.render();
  }

  private relayout(): void {
    if (!this.open) return;
    const o = orientation();
    if (o !== this.orient) { this.orient = o; this.useOrientation(); return; }
    applyLayout(this.draft());
    this.render();
  }

  private build(): void {
    const wrap = document.getElementById('arena-wrap')!;
    const root = document.createElement('div');
    root.className = 'hud-editor';
    root.innerHTML = `
      <div class="hud-editor-bar" role="dialog" aria-label="Edit HUD">
        <div class="hud-editor-title"><b>Edit HUD</b> <span data-orient></span><small data-sel></small></div>
        <label class="hud-editor-row"><span>Size</span><input type="range" min="${HUD_LIMITS.scaleMin * 100}" max="${HUD_LIMITS.scaleMax * 100}" step="5" data-size><output data-size-out></output></label>
        <label class="hud-editor-row"><span>Opacity</span><input type="range" min="${HUD_LIMITS.opacityMin * 100}" max="${HUD_LIMITS.opacityMax * 100}" step="5" data-op><output data-op-out></output></label>
        <div class="hud-editor-actions"><button data-reset>Reset defaults</button><button data-cancel>Cancel</button><button class="primary cyan" data-save>Save</button></div>
        <p class="hud-editor-tip">Drag a control to move it. Tap one to select it. Saved separately for portrait and landscape.</p>
      </div>`;
    const layer = document.createElement('div');
    layer.className = 'hud-handles';
    for (const def of HUD_CONTROLS) {
      const h = document.createElement('div');
      h.className = 'hud-handle';
      h.dataset.id = def.id;
      h.setAttribute('aria-label', def.label);
      h.innerHTML = `<span>${def.label}</span>`;
      h.addEventListener('pointerdown', e => this.down(e, def.id));
      h.addEventListener('pointermove', e => this.move(e));
      h.addEventListener('pointerup', e => this.up(e));
      h.addEventListener('pointercancel', e => this.up(e));
      layer.appendChild(h);
      this.handles.set(def.id, h);
    }
    root.appendChild(layer);
    wrap.appendChild(root);
    this.root = root;

    const size = root.querySelector('[data-size]') as HTMLInputElement;
    const op = root.querySelector('[data-op]') as HTMLInputElement;
    size.oninput = () => { this.patch({ scale: Number(size.value) / 100 }); };
    op.oninput = () => { this.patch({ opacity: Number(op.value) / 100 }); };
    (root.querySelector('[data-save]') as HTMLButtonElement).onclick = () => this.finish(true);
    (root.querySelector('[data-cancel]') as HTMLButtonElement).onclick = () => this.finish(false);
    (root.querySelector('[data-reset]') as HTMLButtonElement).onclick = () => {
      this.drafts[this.orient] = null;   // back to the built-in layout for this orientation
      this.useOrientation();
      this.changed[this.orient] = 'reset';
    };
  }

  private patch(p: Partial<{ scale: number; opacity: number; x: number; y: number }>): void {
    const d = this.draft(), it = d[this.selected];
    if (!it) return;
    d[this.selected] = sanitize({ ...it, ...p });
    this.changed[this.orient] = 'edited';
    applyLayout(d);
    this.render();
  }

  private down(e: PointerEvent, id: string): void {
    e.preventDefault();
    this.selected = id;
    const h = this.handles.get(id)!, r = h.getBoundingClientRect();
    h.setPointerCapture(e.pointerId);
    this.drag = { id, pointer: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
    this.render();
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    const box = hudBox();
    if (!box || !box.width) return;
    const x = (e.clientX - d.dx - box.left) / box.width, y = (e.clientY - d.dy - box.top) / box.height;
    this.patch({ x, y });
  }

  private up(e: PointerEvent): void {
    if (!this.drag || this.drag.pointer !== e.pointerId) return;
    // store the clamped position actually shown
    const cur = readCurrentLayout()[this.drag.id], d = this.draft();
    if (cur && d[this.drag.id]) d[this.drag.id] = { ...d[this.drag.id], x: cur.x, y: cur.y };
    this.drag = null;
    this.render();
  }

  /** Move handles over the controls and refresh the panel. */
  private render(): void {
    if (!this.root) return;
    const box = hudBox(), layer = this.root.querySelector('.hud-handles') as HTMLElement;
    if (!box) return;
    for (const def of HUD_CONTROLS) {
      const h = this.handles.get(def.id)!, el = document.querySelector(def.selector) as HTMLElement | null;
      if (!el) { h.hidden = true; continue; }
      const r = el.getBoundingClientRect(), lr = layer.getBoundingClientRect();
      h.hidden = false;
      h.style.left = (r.left - lr.left - 4) + 'px';
      h.style.top = (r.top - lr.top - 4) + 'px';
      h.style.width = (r.width + 8) + 'px';
      h.style.height = (r.height + 8) + 'px';
      h.classList.toggle('selected', def.id === this.selected);
    }
    // keep the panel clear of the controls: move it to the other end if one sits under it
    if (!this.drag) {
      const bar = this.root.querySelector('.hud-editor-bar') as HTMLElement;
      const hits = (top: boolean) => {
        bar.classList.toggle('at-bottom', !top);
        const b = bar.getBoundingClientRect();
        return [...this.handles.values()].some(h => {
          if (h.hidden) return false;
          const r = h.getBoundingClientRect();
          return r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom;
        });
      };
      if (hits(true) && hits(false)) hits(true);   // top busy → try bottom; both busy → stay on top
    }
    const it = this.draft()[this.selected];
    const def = HUD_CONTROLS.find(d => d.id === this.selected)!;
    const q = (s: string) => this.root!.querySelector(s) as HTMLElement;
    q('[data-orient]').textContent = this.orient === 'portrait' ? '· Portrait' : '· Landscape';
    q('[data-sel]').textContent = def.label;
    if (it) {
      (q('[data-size]') as HTMLInputElement).value = String(Math.round(it.scale * 100));
      (q('[data-op]') as HTMLInputElement).value = String(Math.round(it.opacity * 100));
      q('[data-size-out]').textContent = Math.round(it.scale * 100) + '%';
      q('[data-op-out]').textContent = Math.round(it.opacity * 100) + '%';
    }
  }

  private finish(save: boolean): void {
    if (save) {
      const saved = loadLayouts();
      const out = { ...saved };
      for (const o of ['portrait', 'landscape'] as HudOrientation[]) {
        if (this.changed[o] === 'reset') delete out[o];
        else if (this.changed[o] === 'edited' && this.drafts[o]) out[o] = this.drafts[o]!;
      }
      saveLayouts(out);
    }
    removeEventListener('resize', this.onResize);
    this.root?.remove();
    this.root = null;
    this.handles.clear();
    this.drag = null;
    this.open = false;
    document.getElementById('arena-wrap')?.classList.remove('hud-editing');
    HudEditor.applySaved();
    this.host.onClose(save);
  }
}
