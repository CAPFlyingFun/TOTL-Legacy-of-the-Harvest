import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Match } from '../src/sim/match';
import { CONFIG, TEAM } from '../src/sim/config';
import { cellCenter } from '../src/sim/combat';
import { headParts, segmentHitsHead, pushOutOfHead, reach, baseHalf, segmentHitsBase, segmentHitsShape } from '../src/sim/hitShapes';
import { build } from '../src/render/equipmentView';

/** v0.3.43: shots and bodies follow the unit's real shape (the turning head / barrel stick out past its tiles). */
const T = CONFIG.grid.tile;

describe('hit shapes match the 3D models (v0.3.43)', () => {
  for (const [kind, w, h] of [['rapidGunTurret', 2, 2], ['cannon', 3, 3]] as const) {
    it(`${kind}: the outline reaches as far forward and as wide as the model's head`, () => {
      const g = build(kind, w, h, TEAM.ORANGE);
      const head = g.getObjectByName('head')!;
      head.rotation.y = 0; g.updateMatrixWorld(true);
      // the head's meshes, measured from the unit's centre seen from above
      const box = new THREE.Box3();
      head.traverse(o => { if ((o as THREE.Mesh).isMesh) box.expandByObject(o); });
      const parts = headParts(kind, w, h);
      const zMin = Math.min(...parts.map(p => p.z0)), xMax = Math.max(...parts.map(p => p.x1));
      expect(Math.abs(zMin - box.min.z)).toBeLessThan(1.5);         // how far the barrel reaches
      expect(Math.abs(xMax - box.max.x)).toBeLessThan(1.5);         // how wide the head is
      // and it really sticks out past the floor tiles (that's why this exists)
      expect(-zMin).toBeGreaterThan(w * T / 2 + 5);
    });
  }

  it('the outline turns with the aim', () => {
    const e = { kind: 'rapidGunTurret', x: 0, y: 0, w: 2, h: 2, facing: 0 };   // barrel up the field (−y)
    expect(segmentHitsHead(e, -5, -18, 5, -18)).not.toBeNull();     // across the barrel tip
    expect(segmentHitsHead(e, 13, -5, 23, -5)).toBeNull();          // nothing out to the right
    e.facing = Math.PI / 2;                                         // now aiming right (+x)
    expect(segmentHitsHead(e, 18, -5, 18, 5)).not.toBeNull();
    expect(segmentHitsHead(e, -5, -18, 5, -18)).toBeNull();
    expect(reach(e)).toBeGreaterThan(20);
  });
});

describe('shots and bodies hit the real shape (v0.3.43)', () => {
  const ROW = 64;
  function setup() {
    const m = new Match({ bot: false, seed: 4 });
    m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
    for (let r = ROW - 2; r <= ROW + 3; r++) for (let c = 33; c <= 36; c++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
    m.points[TEAM.LETTUCE] = 20;
    const t = m.equipment.place(TEAM.LETTUCE, 'rapidGunTurret', 34, ROW)!;
    expect(t).toBeTruthy();
    t.weapon!.ammo = 0; t.weapon!.reloadLeft = 1e9;
    t.facing = Math.PI;                       // aiming down the field (+y): barrel sticks out below its tiles
    t.retarget = 1e9; t.hold = 1e9;           // keep it aimed there
    return { m, t };
  }

  it('a shot across the barrel, below the turret\'s tiles, now hits the turret', () => {
    const { m, t } = setup();
    const tipY = t.y + 17;                     // on the barrel, past the bottom of the 2 × 2 tiles (t.y + 14)
    expect(tipY).toBeGreaterThan(t.y + t.h * T / 2);
    const hp = t.hp;
    // (its own colour along the way, so the shot isn't used up painting before it gets there)
    const row = Math.floor((tipY - CONFIG.grid.originY) / T);
    for (let c = 20; c <= 45; c++) m.grid.setCell(c, row, TEAM.ORANGE, 1);
    m.spawnShot(TEAM.ORANGE, t.x - 60, tipY, 1, 0, m.defs.rapidGun);
    for (let i = 0; i < 30; i++) { t.facing = Math.PI; m.update(1 / 30); }   // (hold its aim: it would turn to paint)
    expect(t.hp).toBeLessThan(hp);             // stopped by the barrel and damaged it
  });

  it('a shot that misses the barrel flies on by', () => {
    const { m, t } = setup();
    const hp = t.hp;
    const row = Math.floor((t.y + 26 - CONFIG.grid.originY) / T);
    for (let c = 20; c <= 45; c++) m.grid.setCell(c, row, TEAM.ORANGE, 1);
    m.spawnShot(TEAM.ORANGE, t.x - 60, t.y + 26, 1, 0, m.defs.rapidGun);   // below the barrel tip
    for (let i = 0; i < 30; i++) { t.facing = Math.PI; m.update(1 / 30); }
    expect(t.hp).toBe(hp);
  });

  it('a character can\'t stand inside the barrel', () => {
    const { m, t } = setup();
    const c = { x: t.x + 0.5, y: t.y + 17, r: 6 };
    pushOutOfHead(t, c);
    expect(segmentHitsHead(t, c.x, c.y, c.x + 0.01, c.y)).toBeNull();      // pushed clear of it
    const body = cellCenter(34, ROW + 4); m.commander.x = m.player.mover.x = t.x + 0.5; m.commander.y = m.player.mover.y = t.y + 17;
    m.keepInArena(m.commander);
    expect(Math.hypot(m.commander.x - (t.x + 0.5), m.commander.y - (t.y + 17))).toBeGreaterThan(1);
    void body;
  });
});

describe('v0.3.72: the base is the model\'s own outline, not its floor tiles', () => {
  for (const [kind, w, h] of [['rapidGunTurret', 2, 2], ['cannon', 3, 3], ['shieldWall', 3, 1]] as const) {
    it(`${kind}: the base rectangle is the model's widest part outside its head, seen from above`, () => {
      const g = build(kind, w, h, TEAM.ORANGE);
      g.updateMatrixWorld(true);
      const head = g.getObjectByName('head');
      const box = new THREE.Box3();
      g.traverse(o => {
        if (!(o as THREE.Mesh).isMesh) return;
        let inHead = false; for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === head) inHead = true;
        if (!inHead) box.expandByObject(o);
      });
      const { hx, hz } = baseHalf(kind, w, h);
      expect(Math.abs(hx - box.max.x)).toBeLessThan(0.05);
      expect(Math.abs(hz - box.max.z)).toBeLessThan(0.05);
      expect(hx).toBeLessThan(w * T / 2);   // smaller than its tiles: the old box was too big
    });
  }

  it('a ball that just misses a Shield Wall\'s face flies past; one that just touches it stops there', () => {
    const shoot = (dy: number) => {
      const m = new Match({ bot: false, seed: 4 });
      m.autoDeploy[TEAM.ORANGE] = false; m.autoDeploy[TEAM.LETTUCE] = false;
      for (let r = 60; r <= 66; r++) for (let c = 28; c <= 40; c++) m.grid.setCell(c, r, TEAM.LETTUCE, 1);
      m.points[TEAM.LETTUCE] = 20;
      const wall = m.equipment.place(TEAM.LETTUCE, 'shieldWall', 33, 64)!;
      const { hz } = baseHalf('shieldWall', wall.w, wall.h);
      const y = wall.y + hz + 1.5 + dy;   // 1.5 = the ball's own size
      const row = Math.floor((y - CONFIG.grid.originY) / T);
      for (let c = 10; c <= 50; c++) m.grid.setCell(c, row, TEAM.ORANGE, 1);   // (nothing to paint on the way)
      const hp = wall.hp;
      m.spawnShot(TEAM.ORANGE, wall.x - 70, y, 1, 0, m.defs.rapidGun);
      for (let i = 0; i < 30; i++) m.update(1 / 30);
      return wall.hp < hp;
    };
    expect(shoot(0.3)).toBe(false);    // misses the face by 0.3 units: flies past
    expect(shoot(-0.3)).toBe(true);    // touches it: stopped and the wall takes the hit
  });

  it('a cannon shell still lands on the tiles', () => {
    const e = { kind: 'shieldWall', x: 0, y: 0, w: 3, h: 1, facing: 0 };
    expect(segmentHitsShape(e, -40, 0, 40, 0)).not.toBeNull();
    expect(segmentHitsBase(e, -40, 6.9, 40, 6.9)).toBeNull();   // past the wall's 6.72 half depth, inside its 7-unit tile
  });
});
