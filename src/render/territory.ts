/* =====================================================================
   TerritoryLayer — all 7,680 tiles drawn as ONE flat mesh (1 draw call).
   ---------------------------------------------------------------------
   The grid lives in a tiny 60 x 128 data texture: 1 texel per tile,
     R = owner (0 neutral, 1 orange, 2 lettuce), G = tile HP.
   A small shader looks up the texel under each pixel and colours it,
   adding per-tile shading, a soft bevel and grid lines that fade in as
   you zoom. When tiles change we just re-upload ~30 KB of texture.
   ===================================================================== */
import * as THREE from 'three';
import { CONFIG } from '../sim/config';
import type { TileGrid } from '../sim/grid';

const vert = /* glsl */`
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTiles;
uniform vec2 uGrid;          // (cols, rows)
uniform vec3 uColor[3];      // neutral, orange, lettuce
uniform float uDetail;       // 0..1: how visible bevels and grid lines are (zoom based)

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec2 tc = vec2(vUv.x * uGrid.x, (1.0 - vUv.y) * uGrid.y);   // tile coords, row 0 at the top
  ivec2 cell = ivec2(clamp(floor(tc), vec2(0.0), uGrid - 1.0));
  vec4 t = texelFetch(uTiles, cell, 0);
  int owner = int(t.r * 255.0 + 0.5);
  vec3 col = owner == 1 ? uColor[1] : owner == 2 ? uColor[2] : uColor[0];

  // Per-tile shade variation (same idea as the 2D mock)
  col *= 0.9 + 0.17 * hash(vec2(cell));

  // Soft bevel: lighter top-left edge, darker bottom-right edge
  vec2 f = fract(tc);
  float hi = (1.0 - smoothstep(0.0, 0.12, f.x)) + (1.0 - smoothstep(0.0, 0.12, f.y));
  float lo = smoothstep(0.88, 1.0, f.x) + smoothstep(0.88, 1.0, f.y);
  col *= 1.0 + uDetail * (0.10 * hi - 0.16 * lo);

  // 1-pixel anti-aliased grid lines
  vec2 w = fwidth(tc);
  vec2 d = min(f, 1.0 - f) / max(w, vec2(1e-4));
  float line = 1.0 - clamp(min(d.x, d.y), 0.0, 1.0);
  col = mix(col, vec3(0.03, 0.09, 0.14), line * 0.45 * uDetail);

  // colours are linear; convert for the screen like Three's own materials do
  outColor = linearToOutputTexel(vec4(col, 1.0));
}`;

export class TerritoryLayer {
  readonly mesh: THREE.Mesh;
  private data: Uint8Array;
  private tex: THREE.DataTexture;
  private mat: THREE.ShaderMaterial;
  private grid: TileGrid | null = null;

  constructor() {
    const g = CONFIG.grid;
    this.data = new Uint8Array(g.cols * g.rows * 4);
    this.tex = new THREE.DataTexture(this.data, g.cols, g.rows, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.NearestFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;

    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTiles: { value: this.tex },
        uGrid: { value: new THREE.Vector2(g.cols, g.rows) },
        uColor: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
        uDetail: { value: 0 }
      }
    });
    this.setColorblind(false);

    const w = g.cols * g.tile, h = g.rows * g.tile;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.rotateX(-Math.PI / 2); // lie flat; plane "up" becomes -Z (top of the room)
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(g.originX + w / 2, 0.5, g.originY + h / 2);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.updateMatrix();
  }

  setGrid(grid: TileGrid | null): void {
    this.grid = grid;
    grid?.markAllDirty();
  }

  /** Colours match the 2D mock; colourblind swaps lettuce green for blue. */
  setColorblind(on: boolean): void {
    const c = this.mat.uniforms.uColor.value as THREE.Color[];
    c[0].setHSL(208 / 360, 0.22, 0.22, THREE.SRGBColorSpace);
    c[1].setHSL(on ? 34 / 360 : 25 / 360, on ? 0.85 : 0.91, 0.5, THREE.SRGBColorSpace);
    c[2].setHSL(on ? 207 / 360 : 98 / 360, on ? 0.77 : 0.61, on ? 0.46 : 0.39, THREE.SRGBColorSpace);
  }

  /** 0..1 — tie bevel/grid-line strength to how big a tile is on screen. */
  setDetail(tileScreenPx: number): void {
    this.mat.uniforms.uDetail.value = THREE.MathUtils.clamp((tileScreenPx - 3) / 6, 0, 1);
  }

  /** Copy changed tiles into the texture. Returns true if anything changed. */
  sync(): boolean {
    const grid = this.grid;
    if (!grid) return false;
    const d = this.data;
    return grid.consumeDirty((all, list) => {
      const write = (i: number) => { d[i * 4] = grid.owner[i]; d[i * 4 + 1] = Math.min(255, Math.ceil(grid.hpC[i] / 100)); d[i * 4 + 3] = 255; };
      if (all) for (let i = 0; i < grid.size; i++) write(i);
      else for (const i of list!) write(i);
      this.tex.needsUpdate = true;
    });
  }
}
