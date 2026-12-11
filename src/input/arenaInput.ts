/* =====================================================================
   ArenaInput — touch, mouse and keyboard on the 3D canvas.
     Touch (v0.3.16 split screen): left half = movement stick (floating or
            fixed); right half 1 finger = orbit the 3D camera / aim (2D);
            2 fingers = pinch zoom + pan. Dev paint brush when on.
     Mouse: move = aim, left click = fire, wheel = zoom at cursor,
            right/middle drag = pan.
     Keys:  WASD / arrows = walk, Space = fire, R = reload, Shift = dash, Q / E = turn 3D camera, + / − zoom,
            F or 0 = Fit, V = switch view, ` = dev menu.
   Only turns gestures into camera moves or callbacks; no game rules.
   ===================================================================== */
import { CONFIG } from '../sim/config';
import type { CameraRig } from '../render/cameraRig';

export interface InputHooks {
  isActive(): boolean;
  /** Dev brush: return true if it used the pointer. world = room coords. */
  onBrush(world: { x: number; y: number } | null, phase: 'down' | 'move' | 'up' | 'cancel', mouse?: boolean, screen?: { x: number; y: number }): boolean;
  onHover(world: { x: number; y: number } | null): void;
  onCamera(): void;
  onKey(key: string): void;
  /** Aim with one finger / left mouse button. world = room coords. */
  onAim(world: { x: number; y: number } | null, phase: 'down' | 'move' | 'up' | 'cancel', mouse: boolean, screen?: { x: number; y: number }): void;
  /** v0.3.16 split screen: does a finger landing here drive the movement stick? */
  stickZone(p: { x: number; y: number }): boolean;
  /** Movement stick finger (canvas pixels). */
  onStick(phase: 'down' | 'move' | 'up', p: { x: number; y: number }): void;
}

/** v0.3.35: how far (px) two fingers slide together before a pinch becomes a pan. */
const SLIDE_PX = 24;

const MOVE_KEYS: Record<string, [number, number]> = {
  w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0]
};

type Pt = { x: number; y: number };

export class ArenaInput {
  private pointers = new Map<number, Pt>();
  private gesture: { dist: number; mx: number; my: number; sx: number; sy: number; panning: boolean } | null = null;
  private mousePan: { id: number; x: number; y: number } | null = null;
  private brushing = false;
  private aiming: number | null = null;
  private held = new Set<string>();
  /** The finger currently driving the movement stick (not part of pinch / look). */
  private stickId: number | null = null;

  constructor(private canvas: HTMLCanvasElement, private rig: CameraRig, private hooks: InputHooks) {
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(ev, e => this.up(e as PointerEvent));
    canvas.addEventListener('pointerleave', () => hooks.onHover(null));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('contextmenu', e => { if (hooks.isActive()) e.preventDefault(); });
    window.addEventListener('keydown', e => this.key(e));
    window.addEventListener('keyup', e => this.held.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.held.clear(); this.forgetFingers(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.forgetFingers(); });
    // iOS Safari's own pinch would zoom the whole page; block it while the arena is live.
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend'])
      document.addEventListener(ev, e => { if (hooks.isActive()) e.preventDefault(); }, { passive: false });
  }

  private local(e: PointerEvent | WheelEvent): Pt {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Screen point → room coords (x across, y down the room), or null off the ground. */
  /** Canvas-local point → ground point (room units). */
  worldAt(p: Pt): { x: number; y: number } | null { return this.world(p); }
  private world(p: Pt): { x: number; y: number } | null {
    const g = this.rig.screenToGround(p.x, p.y);
    return g ? { x: g.x, y: g.z } : null;
  }

  private down(e: PointerEvent): void {
    if (!this.hooks.isActive()) return;
    // v0.3.34: a PRIMARY touch means no other finger is on the screen. If we
    // still think one is (iOS sometimes drops a finger's "up" — e.g. when a
    // system gesture or menu steals it), forget it, or every later pinch is
    // measured against that ghost finger and the camera seems frozen.
    if (e.isPrimary && e.pointerType !== 'mouse') this.forgetFingers();
    const p = this.local(e);
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* finger already gone (iOS) — keep going */ }
    // split screen: a finger on the left half moves (it never joins a pinch)
    if (e.pointerType !== 'mouse' && this.stickId === null && this.hooks.stickZone(p)) {
      this.stickId = e.pointerId;
      this.hooks.onStick('down', p);
      return;
    }
    this.pointers.set(e.pointerId, p);
    if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
      e.preventDefault();
      this.mousePan = { id: e.pointerId, x: p.x, y: p.y };
      return;
    }
    if (this.pointers.size >= 2) {
      if (this.brushing) { this.brushing = false; this.hooks.onBrush(null, 'cancel'); }   // a 2nd finger = pinch, not a placement
      if (this.aiming !== null) { this.aiming = null; this.hooks.onAim(null, 'cancel', false); }
      this.startGesture();
      return;
    }
    if (this.hooks.onBrush(this.world(p), 'down', e.pointerType === 'mouse', p)) { this.brushing = true; return; }
    if (e.pointerType !== 'mouse' || e.button === 0) {
      this.aiming = e.pointerId;
      this.hooks.onAim(this.world(p), 'down', e.pointerType === 'mouse', p);
    }
  }

  isHeld(k: string): boolean { return this.held.has(k); }

  /** Walking direction from held keys (-1..1 each axis). */
  keyMove(): { x: number; y: number } {
    let x = 0, y = 0;
    for (const k of this.held) { const v = MOVE_KEYS[k]; if (v) { x += v[0]; y += v[1]; } }
    return { x, y };
  }

  private move(e: PointerEvent): void {
    const p = this.local(e);
    if (e.pointerId === this.stickId) { this.hooks.onStick('move', p); return; }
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
    if (this.brushing) this.hooks.onBrush(this.world(p), 'move', e.pointerType === 'mouse', p);
    else if (this.aiming === e.pointerId) this.hooks.onAim(this.world(p), 'move', e.pointerType === 'mouse', p);
  }

  private up(e: PointerEvent): void {
    if (e.pointerId === this.stickId) { this.stickId = null; this.hooks.onStick('up', this.local(e)); return; }
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.mousePan?.id === e.pointerId) this.mousePan = null;
    if (this.aiming === e.pointerId) {
      this.aiming = null;
      const lp = this.local(e);
      this.hooks.onAim(e.type === 'pointerup' ? this.world(lp) : null, e.type === 'pointerup' ? 'up' : 'cancel', e.pointerType === 'mouse', lp);
    }
    if (this.brushing && this.pointers.size === 0) { this.brushing = false; this.hooks.onBrush(null, 'up'); }
    if (this.pointers.size < 2) this.gesture = null;
    else this.startGesture();
  }

  /** v0.3.34: drop every finger we were tracking (ghosts after a lost "up"). */
  forgetFingers(): void {
    if (this.stickId !== null) { this.stickId = null; this.hooks.onStick('up', { x: 0, y: 0 }); }
    if (this.aiming !== null) { this.aiming = null; this.hooks.onAim(null, 'cancel', false); }
    if (this.brushing) { this.brushing = false; this.hooks.onBrush(null, 'cancel'); }
    this.pointers.clear();
    this.gesture = null;
    this.mousePan = null;
  }

  private startGesture(): void {
    const [a, b] = [...this.pointers.values()];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    this.gesture = { dist: Math.hypot(b.x - a.x, b.y - a.y) || 1, mx, my, sx: mx, sy: my, panning: !this.rig.following };
  }

  /** Pan by how far the finger midpoint moved, zoom by how much they spread. */
  private updateGesture(): void {
    const [a, b] = [...this.pointers.values()];
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const g = this.gesture!;
    // v0.3.35: while following, a pinch only zooms (around your character);
    // once the point between the fingers slides SLIDE_PX from where the pinch
    // began it's a pan — that disconnects the follow. Not following: pan +
    // zoom toward the fingers.
    if (!g.panning && Math.hypot(mx - g.sx, my - g.sy) > SLIDE_PX) g.panning = true;
    if (!g.panning) this.rig.zoomBy(dist / g.dist);
    else { this.rig.pan(g.mx, g.my, mx, my); this.rig.zoomAt(dist / g.dist, mx, my); }
    g.dist = dist; g.mx = mx; g.my = my;
    this.hooks.onCamera();
  }

  private wheel(e: WheelEvent): void {
    if (!this.hooks.isActive()) return;
    e.preventDefault();
    const p = this.local(e), step = CONFIG.camera.wheelStep;
    const factor = e.ctrlKey ? Math.exp(-e.deltaY * 0.01) : (e.deltaY < 0 ? step : 1 / step);
    // v0.3.35: zooming keeps the follow (around your character when following)
    if (this.rig.following) this.rig.zoomBy(factor); else this.rig.zoomAt(factor, p.x, p.y);
    this.hooks.onCamera();
  }

  private key(e: KeyboardEvent): void {
    if (!this.hooks.isActive() || (e.target as HTMLElement).matches?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (MOVE_KEYS[k] || k === 'q' || k === 'e') { e.preventDefault(); this.held.add(k); return; }
    // v0.3.58: the drone camera flies with I J K L, U / O up and down (read while held: game.ts)
    if ('ijkluo'.includes(k) && k.length === 1) { e.preventDefault(); this.held.add(k); return; }
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) this.hooks.onKey(' '); return; }
    if (e.key === 'Shift') { if (!e.repeat) this.hooks.onKey('Shift'); return; }
    if (k === 'r') { if (!e.repeat) this.hooks.onKey('r'); return; }
    if (['+', '=', '-', '_', 'f', 'F', '0', '`', 'v', 'V'].includes(e.key)) {
      e.preventDefault();
      this.hooks.onKey(e.key);
    }
  }
}
