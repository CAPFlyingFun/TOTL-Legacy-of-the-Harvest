/* =====================================================================
   ArenaInput — touch, mouse and keyboard on the 3D canvas.
     Touch: 2 fingers = pinch zoom + pan together; 1 finger = reserved
            for aiming (Step 2), or the dev paint brush when it's on.
     Mouse: wheel = zoom at cursor; right/middle drag = pan.
     Keys:  + / − zoom, F or 0 = Fit, V = switch view, ` = dev menu.
   Only turns gestures into camera moves or callbacks; no game rules.
   ===================================================================== */
import { CONFIG } from '../sim/config';
import type { CameraRig } from '../render/cameraRig';

export interface InputHooks {
  isActive(): boolean;
  /** Dev brush: return true if it used the pointer. world = room coords. */
  onBrush(world: { x: number; y: number } | null, phase: 'down' | 'move' | 'up'): boolean;
  onHover(world: { x: number; y: number } | null): void;
  onCamera(): void;
  onKey(key: string): void;
}

type Pt = { x: number; y: number };

export class ArenaInput {
  private pointers = new Map<number, Pt>();
  private gesture: { dist: number; mx: number; my: number } | null = null;
  private mousePan: { id: number; x: number; y: number } | null = null;
  private brushing = false;

  constructor(private canvas: HTMLCanvasElement, private rig: CameraRig, private hooks: InputHooks) {
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(ev, e => this.up(e as PointerEvent));
    canvas.addEventListener('pointerleave', () => hooks.onHover(null));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('contextmenu', e => { if (hooks.isActive()) e.preventDefault(); });
    window.addEventListener('keydown', e => this.key(e));
    // iOS Safari's own pinch would zoom the whole page; block it while the arena is live.
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend'])
      document.addEventListener(ev, e => { if (hooks.isActive()) e.preventDefault(); }, { passive: false });
  }

  private local(e: PointerEvent | WheelEvent): Pt {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Screen point → room coords (x across, y down the room), or null off the ground. */
  private world(p: Pt): { x: number; y: number } | null {
    const g = this.rig.screenToGround(p.x, p.y);
    return g ? { x: g.x, y: g.z } : null;
  }

  private down(e: PointerEvent): void {
    if (!this.hooks.isActive()) return;
    const p = this.local(e);
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, p);
    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
      e.preventDefault();
      this.mousePan = { id: e.pointerId, x: p.x, y: p.y };
      return;
    }
    if (this.pointers.size >= 2) {
      if (this.brushing) { this.brushing = false; this.hooks.onBrush(null, 'up'); }
      this.startGesture();
      return;
    }
    if (this.hooks.onBrush(this.world(p), 'down')) this.brushing = true;
  }

  private move(e: PointerEvent): void {
    const p = this.local(e);
    if (e.pointerType === 'mouse') this.hooks.onHover(this.world(p));
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, p);
    if (this.mousePan && this.mousePan.id === e.pointerId) {
      this.rig.pan(this.mousePan.x, this.mousePan.y, p.x, p.y);
      this.mousePan.x = p.x; this.mousePan.y = p.y;
      this.hooks.onCamera();
      return;
    }
    if (this.gesture && this.pointers.size >= 2) { this.updateGesture(); return; }
    if (this.brushing) this.hooks.onBrush(this.world(p), 'move');
  }

  private up(e: PointerEvent): void {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.mousePan?.id === e.pointerId) this.mousePan = null;
    if (this.brushing && this.pointers.size === 0) { this.brushing = false; this.hooks.onBrush(null, 'up'); }
    if (this.pointers.size < 2) this.gesture = null;
    else this.startGesture();
  }

  private startGesture(): void {
    const [a, b] = [...this.pointers.values()];
    this.gesture = { dist: Math.hypot(b.x - a.x, b.y - a.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  /** Pan by how far the finger midpoint moved, zoom by how much they spread. */
  private updateGesture(): void {
    const [a, b] = [...this.pointers.values()];
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const g = this.gesture!;
    this.rig.pan(g.mx, g.my, mx, my);
    this.rig.zoomAt(dist / g.dist, mx, my);
    this.rig.following = false;
    g.dist = dist; g.mx = mx; g.my = my;
    this.hooks.onCamera();
  }

  private wheel(e: WheelEvent): void {
    if (!this.hooks.isActive()) return;
    e.preventDefault();
    const p = this.local(e), step = CONFIG.camera.wheelStep;
    const factor = e.ctrlKey ? Math.exp(-e.deltaY * 0.01) : (e.deltaY < 0 ? step : 1 / step);
    this.rig.zoomAt(factor, p.x, p.y);
    this.rig.following = false;
    this.hooks.onCamera();
  }

  private key(e: KeyboardEvent): void {
    if (!this.hooks.isActive() || (e.target as HTMLElement).matches?.('input, select, textarea')) return;
    if (['+', '=', '-', '_', 'f', 'F', '0', '`', 'v', 'V'].includes(e.key)) {
      e.preventDefault();
      this.hooks.onKey(e.key);
    }
  }
}
