// The farm workshop's interior (Layout B+, Trello 03.12): its places, its colliders, and its furnishing API.
import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { WORKSHOP } from '../src/homestead/world/farm/farmLayout';
import { Batch } from '../src/homestead/world/farm/farmBatch';
import {
  WORKSHOP_SPOTS, WORKSHOP_LOCAL, WORKSHOP_EMPTY, WS, BERTHS, createWorkshop, setWorkshopFurnishing, getWorkshopFurnishing,
  workshopBlocks, insideWorkshop, worldToWorkshop, type WorkshopFurnishing,
} from '../src/homestead/world/farm/workshopInterior';
import type { HomesteadMaterials } from '../src/homestead/world/homestead/homesteadMaterials';

const ALL: WorkshopFurnishing = {
  open: true, terminal: true, berths: 10,
  racked: [{ berth: 0, type: 'rifle', cleaning: true }, { berth: 9, type: 'miniGun', cleaning: false }],
  stations: { precision: true, coverage: true, timedRun: true }, course: true,
};
/** Is a walker (radius 0.3) standing at a world point inside any collider? */
const blocked = (x: number, z: number, r = 0.3): boolean => workshopBlocks().some((b) => Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r);
/** A fake set of Homestead materials (no pictures: the test runs without a page). */
const fakeMaterials = (): HomesteadMaterials => {
  const made = new Map<string, THREE.Material>();
  return { get: (n: string) => made.get(n) ?? made.set(n, new THREE.MeshStandardMaterial()).get(n)!, all: [] } as unknown as HomesteadMaterials;
};

afterEach(() => setWorkshopFurnishing(WORKSHOP_EMPTY));

describe('workshop interior: its places', () => {
  const spots = Object.entries(WORKSHOP_SPOTS).flatMap(([k, v]) => (Array.isArray(v) ? v.map((p, i) => [`${k}[${i}]`, p] as const) : [[k, v] as const]));

  it('every spot but the one outside the door is inside the walls', () => {
    for (const [name, p] of spots) {
      if (name === 'doorOutside') continue;
      expect(insideWorkshop(p.x, p.z), name).toBe(true);
    }
    const out = WORKSHOP_SPOTS.doorOutside;
    expect(out.z).toBeGreaterThan(WORKSHOP.z + WORKSHOP.d / 2);
    expect(Math.abs(out.x - WORKSHOP.x)).toBeLessThan(5);
  });

  it('world spots are the local ones moved to the workshop (its north-west corner)', () => {
    const l = worldToWorkshop(WORKSHOP_SPOTS.terminal.x, WORKSHOP_SPOTS.terminal.z);
    expect(l.x).toBeCloseTo(WORKSHOP_LOCAL.terminal.x);
    expect(l.z).toBeCloseTo(WORKSHOP_LOCAL.terminal.z);
    expect(WORKSHOP_SPOTS.rack).toHaveLength(BERTHS);
  });

  it('the walkway is clear of the machinery bay (east of x 15.3), from the door to the equipment room', () => {
    for (const k of ['walkwayStart', 'walkway', 'equipmentDoor'] as const) {
      const p = WORKSHOP_LOCAL[k];
      expect(p.x).toBeGreaterThan(WS.walk.x0 + 0.3);
      expect(p.x).toBeLessThan(WS.walk.x1 - 0.3);
    }
    expect(WS.lift.x1).toBeLessThan(WS.walk.x0);
  });

  it('open, a walker can go from outside the door up the walkway into the equipment room and through to the hall', () => {
    setWorkshopFurnishing(ALL);
    const path = [WORKSHOP_LOCAL.doorOutside, { x: 12, z: 35.95 }, { x: 16.8, z: 35.95 }, WORKSHOP_LOCAL.walkwayStart, WORKSHOP_LOCAL.walkway, WORKSHOP_LOCAL.equipmentDoor,
      { x: 16.8, z: 19.4 }, { x: 12.2, z: 19.4 }, WORKSHOP_LOCAL.hallDoor, { x: 12.2, z: 13.3 }, { x: 19.3, z: 13.0 }, WORKSHOP_LOCAL.timedRunStart];
    for (const p of path) {
      // (each step and the points between it and the next, every 0.25 m)
      expect(blocked(WORKSHOP.x - WORKSHOP.w / 2 + p.x, WORKSHOP.z - WORKSHOP.d / 2 + p.z), `${p.x}, ${p.z}`).toBe(false);
    }
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i], b = path[i + 1], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
        expect(blocked(WORKSHOP.x - WORKSHOP.w / 2 + x, WORKSHOP.z - WORKSHOP.d / 2 + z), `${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(false);
      }
    }
    // the rails keep the walkway from the machinery bay
    expect(blocked(...[WORKSHOP.x - WORKSHOP.w / 2 + WS.walk.x0, WORKSHOP.z - WORKSHOP.d / 2 + 28] as [number, number])).toBe(true);
  });

  it('shut, the whole hall stops a walker (as before)', () => {
    setWorkshopFurnishing(WORKSHOP_EMPTY);
    expect(workshopBlocks()).toHaveLength(1);
    expect(blocked(WORKSHOP_SPOTS.walkway.x, WORKSHOP_SPOTS.walkway.z)).toBe(true);
    expect(blocked(WORKSHOP_SPOTS.doorOutside.x, WORKSHOP_SPOTS.doorOutside.z)).toBe(false);
  });
});

describe('workshop interior: setWorkshopFurnishing', () => {
  it('works before the farm is built, and after, and cleans what it is given', () => {
    expect(() => setWorkshopFurnishing(ALL)).not.toThrow();
    expect(getWorkshopFurnishing().berths).toBe(10);
    const ws = createWorkshop(new Batch(), fakeMaterials());
    // (what was set before it was built is shown once it is)
    const lights = ws.group.getObjectByName('farm workshop berth lights') as THREE.InstancedMesh;
    const guns = ws.group.getObjectByName('farm workshop racked guns') as THREE.InstancedMesh;
    const glow = ws.group.getObjectByName('farm workshop cleaning glow') as THREE.InstancedMesh;
    expect(lights.count).toBe(10);
    expect(guns.count).toBe(2);
    expect(glow.count).toBe(1);
    expect(ws.group.getObjectByName('farm workshop door open')!.visible).toBe(true);
    expect(ws.group.getObjectByName('farm workshop door shut')!.visible).toBe(false);
    // (out-of-range berths are clamped, bad racks dropped)
    expect(() => setWorkshopFurnishing({ ...ALL, berths: 99, racked: [{ berth: 12, type: 'rifle', cleaning: false }, { berth: 3, type: 'scatterGun', cleaning: true }] })).not.toThrow();
    expect(getWorkshopFurnishing().berths).toBe(10);
    expect(guns.count).toBe(1);
    setWorkshopFurnishing({ ...WORKSHOP_EMPTY, berths: 3 });
    expect(lights.count).toBe(3);
    expect(ws.group.getObjectByName('farm workshop reserved 8')!.visible).toBe(true);
    expect(ws.group.getObjectByName('farm workshop terminal')!.visible).toBe(false);
    expect(ws.group.getObjectByName('farm workshop door shut')!.visible).toBe(true);
    // (the roof hidden only while the one followed is inside and the camera above the ceiling)
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(WORKSHOP.x, 30, WORKSHOP.z); cam.updateMatrixWorld();
    ws.update(cam, { x: WORKSHOP.x, z: WORKSHOP.z });
    expect(ws.roofHidden).toBe(true);
    ws.update(cam, { x: WORKSHOP.x + 40, z: WORKSHOP.z });
    expect(ws.roofHidden).toBe(false);
    cam.position.set(WORKSHOP.x, 1.6, WORKSHOP.z); cam.updateMatrixWorld();
    ws.update(cam, { x: WORKSHOP.x, z: WORKSHOP.z });
    expect(ws.roofHidden).toBe(false);
    ws.dispose();
    // (and after it is gone)
    expect(() => setWorkshopFurnishing(ALL)).not.toThrow();
  });
});
