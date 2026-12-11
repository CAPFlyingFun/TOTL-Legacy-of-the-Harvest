/* =====================================================================
   v0.3.58 THE BARS AND NUMBERS INSIDE THE 3D PICTURE
   (Joshua: "Always place the characters in front of any UI Texts/Bars").

   The equipment HP bars, their %, and the floating numbers (combatOverlay.ts)
   were page elements laid over the arena's canvas, so they covered the
   characters. Now combatOverlay.ts still works out where each one goes (its
   layout, tiers and staggering are unchanged) but its page elements stay
   hidden, and each one is drawn here instead: a small picture of it (made
   again only when it changes: a new value, a new size) on a flat square in
   screen pixels. The battlefield draws, in order:
     1. the world (everything but the characters)
     2. these bars and numbers, over the world (as before: through walls too)
     3. the characters, tested against the world's depth: a wall in front of
        her still hides her, and she covers any bar or number behind her,
        pixel by pixel (a bar half behind her leg shows only its other half).
   ===================================================================== */
import * as THREE from 'three';

/** One bar or number this frame (CSS pixels, the arena's top-left at 0,0). */
export interface OverlaySprite {
  /** stays the same while the thing it shows lives */
  id: string;
  /** changes whenever its picture must be made again */
  look: string;
  /** its box: left, top, width, height (CSS px) */
  x: number; y: number; w: number; h: number;
  opacity: number;
  /** nearer bars over farther ones */
  z: number;
  /** extra scale about its bottom middle (a number's pulse) */
  pop: number;
  /** draw it into a canvas of w × h CSS px (already scaled by the pixel ratio) */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number): void;
}

interface Item { mesh: THREE.Mesh; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; look: string; cw: number; ch: number; seen: boolean }

export class OverlaySprites {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(0, 1, 0, 1, -100, 100);
  private items = new Map<string, Item>();
  private pool: Item[] = [];
  private readonly geometry = new THREE.PlaneGeometry(1, 1);
  private dpr = 1;

  /** The arena's size in CSS px and the pixel ratio its pictures are made at. */
  setSize(w: number, h: number, dpr: number): void {
    // (y down, as the page's: the top-left is 0,0)
    this.camera.left = 0; this.camera.right = w; this.camera.top = 0; this.camera.bottom = h;
    this.camera.updateProjectionMatrix();
    this.dpr = Math.min(3, Math.max(1, dpr));
  }

  /** This frame's bars and numbers (anything not given is hidden and kept for reuse). */
  sync(list: Iterable<OverlaySprite>): void {
    for (const it of this.items.values()) it.seen = false;
    for (const s of list) {
      if (s.opacity <= 0.01 || s.w <= 0 || s.h <= 0) continue;
      let it = this.items.get(s.id);
      if (!it) { it = this.take(); this.items.set(s.id, it); it.look = ''; }
      it.seen = true;
      const cw = Math.ceil(s.w * this.dpr), ch = Math.ceil(s.h * this.dpr);
      if (it.look !== s.look || it.cw !== cw || it.ch !== ch) {
        it.look = s.look;
        if (it.canvas.width !== cw || it.canvas.height !== ch) {
          it.canvas.width = cw; it.canvas.height = ch;
          // (a canvas of a new size needs a new picture on the chip)
          it.tex.dispose();
          it.tex = new THREE.CanvasTexture(it.canvas);
          it.tex.colorSpace = THREE.SRGBColorSpace;
          it.tex.minFilter = THREE.LinearFilter; it.tex.generateMipmaps = false;
          (it.mesh.material as THREE.MeshBasicMaterial).map = it.tex;
        }
        it.cw = cw; it.ch = ch;
        const ctx = it.canvas.getContext('2d')!;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cw, ch);
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        s.draw(ctx, s.w, s.h);
        it.tex.needsUpdate = true;
      }
      const m = it.mesh, mat = m.material as THREE.MeshBasicMaterial;
      // (its pop is about its bottom middle, as the page's transform-origin was)
      const w = s.w * s.pop, h = s.h * s.pop;
      m.scale.set(w, h, 1);
      m.position.set(s.x + s.w / 2, s.y + s.h - h / 2, 0);
      m.renderOrder = s.z;
      mat.opacity = Math.min(1, s.opacity);
      m.visible = true;
    }
    for (const [id, it] of this.items) if (!it.seen) { it.mesh.visible = false; this.items.delete(id); this.pool.push(it); }
  }

  /** How many are drawn now (tests, the dev readout). */
  get shown(): number { return this.items.size; }

  private take(): Item {
    const old = this.pool.pop();
    if (old) return old;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.geometry, mat);
    // (the square's picture is the right way up with y down: flip it)
    mesh.rotation.x = Math.PI;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return { mesh, canvas, tex, look: '', cw: 1, ch: 1, seen: false };
  }
}
