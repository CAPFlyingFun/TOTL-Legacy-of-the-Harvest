/* =====================================================================
   PerfMonitor — mobile performance readout for testing.
   Tracks FPS, worst frame of the last second, render time, draw calls
   and triangles. The dev menu can pin a small overlay on the arena.
   ===================================================================== */
export interface FrameStats { drawCalls: number; triangles: number; frameMs: number }

export class PerfMonitor {
  fps = 0;
  worstMs = 0;
  renderMs = 0;
  drawCalls = 0;
  triangles = 0;
  private frames = 0;
  private t0 = 0;
  private prev = 0;
  private worst = 0;
  private el: HTMLDivElement | null = null;

  frame(now: number, s: FrameStats): void {
    if (this.prev) this.worst = Math.max(this.worst, now - this.prev);
    this.prev = now;
    this.frames++;
    this.renderMs = s.frameMs;
    this.drawCalls = s.drawCalls;
    this.triangles = s.triangles;
    if (now - this.t0 >= 1000) {
      this.fps = Math.round(this.frames * 1000 / (now - this.t0));
      this.worstMs = this.worst;
      this.frames = 0; this.worst = 0; this.t0 = now;
      this.paint();
    }
  }

  /** Optional on-arena overlay (dev menu → Info → Performance overlay). */
  setOverlay(on: boolean): void {
    if (on && !this.el) {
      this.el = document.createElement('div');
      this.el.className = 'perf-hud';
      document.getElementById('arena-wrap')?.appendChild(this.el);
      this.paint();
    } else if (!on && this.el) {
      this.el.remove();
      this.el = null;
    }
  }
  get overlayOn(): boolean { return !!this.el; }

  memoryMb(): number | null {
    const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    return m ? Math.round(m.usedJSHeapSize / 1048576) : null;
  }

  private paint(): void {
    if (!this.el) return;
    this.el.textContent = `${this.fps} fps · worst ${this.worstMs.toFixed(0)} ms\n` +
      `draw ${this.renderMs.toFixed(1)} ms · ${this.drawCalls} calls · ${(this.triangles / 1000).toFixed(1)}k tris`;
  }
}
