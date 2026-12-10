/* =====================================================================
   Ammo / reload rings on the arena floor (v0.3.46, Option D).

   One ring per shooting thing (characters, turrets, cannons; never
   shield walls), drawn in REAL 3D world space just above the floor:
     - it follows the ground's perspective and the camera tilt,
     - it is depth-tested, so a model standing in front hides the part
       of the ring behind it (no drawing over everything),
     - it sits on the raised headquarters floor when a character is inside,
     - polygon offset + a small lift keep it from flickering against the floor.

   Arc rule (12 o'clock = up the field, "clockwise" seen from above):
     full magazine  = whole circle
     shooting       = the arc shrinks back counterclockwise
     reloading      = empty, then amber fills clockwise until full
   Colours: cyan normal · yellow ≤ 33 % · red ≤ 16 % · amber reloading,
   over a dark translucent track with a thin dark outline.
   The selected thing also gets a dashed white ring (only that one).

   Everything is ONE InstancedMesh (one draw call) with per-ring
   attributes; the stroke width is given in screen pixels and turned into
   world units each frame, so rings stay crisp and never get fat at
   maximum zoom while keeping their real size around the unit.
   Visual only: reads the simulation, never changes it.
   ===================================================================== */
import * as THREE from 'three';

const MAX = 160;

const VERT = /* glsl */`
  attribute float aProg; attribute vec3 aColor; attribute float aInner; attribute float aEdge; attribute float aDash;
  varying vec2 vUv; varying float vProg; varying vec3 vColor; varying float vInner; varying float vEdge; varying float vDash;
  void main() {
    vUv = uv; vProg = aProg; vColor = aColor; vInner = aInner; vEdge = aEdge; vDash = aDash;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;

const FRAG = /* glsl */`
  varying vec2 vUv; varying float vProg; varying vec3 vColor; varying float vInner; varying float vEdge; varying float vDash;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float aa = max(fwidth(r), 1e-4);
    // inside the band [inner, 1]
    float band = smoothstep(vInner - aa, vInner, r) * (1.0 - smoothstep(1.0 - aa, 1.0, r));
    if (band <= 0.001) discard;
    // angle from 12 o'clock (+v = up the field), growing clockwise seen from above
    float a = fract(atan(p.x, p.y) / 6.28318530718 + 1.0);
    // thin dark outline on both edges
    float edge = max(1.0 - smoothstep(vInner + vEdge - aa, vInner + vEdge, r), smoothstep(1.0 - vEdge, 1.0 - vEdge + aa, r));
    vec3 col; float alpha;
    if (vDash > 0.5) {
      float d = fract(a * 28.0);
      if (d > 0.55) discard;
      col = mix(vec3(1.0), vec3(0.0), edge); alpha = 0.95;
    } else {
      float aaA = fwidth(a) * 1.5;
      float on = vProg >= 0.999 ? 1.0 : (1.0 - smoothstep(vProg - aaA, vProg, a)) * step(0.0005, vProg);
      col = mix(vec3(0.04, 0.09, 0.13), vColor, on);
      alpha = mix(0.5, 1.0, on);
      col = mix(col, vec3(0.0), edge * 0.85);
      alpha = max(alpha, edge * 0.8);
    }
    gl_FragColor = vec4(col, alpha * band);
  }`;

export interface RingSpec {
  x: number; y: number; h: number;
  /** World radius of the outer edge. */
  r: number;
  /** 0..1 arc from 12 o'clock clockwise. */
  progress: number;
  color: number;
  /** Screen width of the band (px) and how many world units one px is here. */
  strokePx: number; pxPerUnit: number;
  dashed?: boolean;
}

export class IndicatorRings {
  readonly mesh: THREE.InstancedMesh;
  private prog = new Float32Array(MAX);
  private color = new Float32Array(MAX * 3);
  private inner = new Float32Array(MAX);
  private edge = new Float32Array(MAX);
  private dash = new Float32Array(MAX);
  private n = 0;
  private m4 = new THREE.Matrix4();
  private c = new THREE.Color();

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);   // +v (uv.y) points up the field (-z)
    const att = (a: Float32Array, size: number) => new THREE.InstancedBufferAttribute(a, size).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aProg', att(this.prog, 1));
    geo.setAttribute('aColor', att(this.color, 3));
    geo.setAttribute('aInner', att(this.inner, 1));
    geo.setAttribute('aEdge', att(this.edge, 1));
    geo.setAttribute('aDash', att(this.dash, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;   // after the opaque models, so they hide what's behind them
  }

  begin(): void { this.n = 0; }

  add(s: RingSpec): void {
    if (this.n >= MAX || s.r <= 0) return;
    const i = this.n++;
    // stroke given in screen px → a fraction of the radius here
    const strokeW = Math.min(s.r * 0.45, s.strokePx / Math.max(1e-4, s.pxPerUnit));
    const edgeW = Math.min(strokeW * 0.3, 0.9 / Math.max(1e-4, s.pxPerUnit));
    this.inner[i] = 1 - strokeW / s.r;
    this.edge[i] = edgeW / s.r;
    this.prog[i] = Math.max(0, Math.min(1, s.progress));
    this.c.setHex(s.color);
    this.color[i * 3] = this.c.r; this.color[i * 3 + 1] = this.c.g; this.color[i * 3 + 2] = this.c.b;
    this.dash[i] = s.dashed ? 1 : 0;
    this.m4.makeScale(s.r, 1, s.r).setPosition(s.x, s.h + 1.5, s.y);
    this.mesh.setMatrixAt(i, this.m4);
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    const g = this.mesh.geometry;
    for (const k of ['aProg', 'aColor', 'aInner', 'aEdge', 'aDash']) (g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Read back (tests): how many rings were drawn this frame. */
  get count(): number { return this.n; }
  /** Read back (tests): one ring's arc. */
  progressOf(i: number): number { return this.prog[i]; }
}

/** Ring colour for an ammo fraction (or amber while reloading). */
export function ammoRingColor(frac: number, reloading: boolean): number {
  if (reloading) return 0xffb94a;
  if (frac <= 1 / 6) return 0xff4436;
  if (frac <= 1 / 3) return 0xffe14a;
  return 0x5fe8ff;
}

/** Ring arc for a weapon: ammo left, or reload progress while reloading. */
export function ammoRingProgress(w: { unlimited: boolean; reloading: boolean; reloadProgress: number; ammo: number; magazine: number }): { progress: number; reloading: boolean } {
  if (w.reloading) return { progress: w.reloadProgress, reloading: true };
  if (w.unlimited) return { progress: 1, reloading: false };
  return { progress: w.magazine > 0 ? w.ammo / w.magazine : 1, reloading: false };
}
