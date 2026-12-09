/* =====================================================================
   Room — the metal arena around the grid (placeholder 3D, low cost).
   Floor + 4 walls + repeated side pillars. Pillars and light strips use
   InstancedMesh, so 14 pillars cost 1 draw call. Few shared materials.
   ===================================================================== */
import * as THREE from 'three';
import { CONFIG } from '../sim/config';

export function buildRoom(): THREE.Group {
  const { room, grid: g } = CONFIG;
  const gw = g.cols * g.tile, gh = g.rows * g.tile;
  const group = new THREE.Group();
  group.name = 'room';

  const metal = new THREE.MeshStandardMaterial({ color: 0x1f3a52, roughness: 0.62, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b1724, roughness: 0.9, metalness: 0.1 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x456985, roughness: 0.4, metalness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x38d9fa });

  // Floor under everything
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.height).rotateX(-Math.PI / 2), metal);
  floor.position.set(room.width / 2, -1, room.height / 2);
  group.add(floor);

  // Recessed dark well the grid sits in
  const well = new THREE.Mesh(new THREE.PlaneGeometry(gw + 16, gh + 16).rotateX(-Math.PI / 2), dark);
  well.position.set(g.originX + gw / 2, 0, g.originY + gh / 2);
  group.add(well);

  // Low walls around the grid (top, bottom, left, right)
  const wallH = 16, wallT = 8;
  const walls: [number, number, number, number][] = [
    [g.originX + gw / 2, g.originY - wallT / 2 - 8, gw + 32, wallT],
    [g.originX + gw / 2, g.originY + gh + wallT / 2 + 8, gw + 32, wallT],
    [g.originX - wallT / 2 - 8, g.originY + gh / 2, wallT, gh + 16],
    [g.originX + gw + wallT / 2 + 8, g.originY + gh / 2, wallT, gh + 16]
  ];
  for (const [x, z, w, d] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), trim);
    m.position.set(x, wallH / 2 - 1, z);
    group.add(m);
  }

  // Side pillars + glowing strips: instanced (1 draw call each)
  const pillarGeo = new THREE.BoxGeometry(g.originX - 40, 54, 120);
  const stripGeo = new THREE.BoxGeometry(4, 6, 84);
  const ys: number[] = [];
  for (let z = 210; z < room.height - 120; z += 260) ys.push(z);
  const pillars = new THREE.InstancedMesh(pillarGeo, metal, ys.length * 2);
  const strips = new THREE.InstancedMesh(stripGeo, glow, ys.length * 2);
  const m4 = new THREE.Matrix4();
  ys.forEach((z, i) => {
    const lx = (g.originX - 40) / 2 + 12, rx = room.width - lx;
    pillars.setMatrixAt(i * 2, m4.makeTranslation(lx, 26, z));
    pillars.setMatrixAt(i * 2 + 1, m4.makeTranslation(rx, 26, z));
    strips.setMatrixAt(i * 2, m4.makeTranslation(g.originX - 24, 30, z));
    strips.setMatrixAt(i * 2 + 1, m4.makeTranslation(room.width - g.originX + 24, 30, z));
  });
  group.add(pillars, strips);

  group.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  return group;
}
