/* v0.3.91 the construction kit (src/render/construct.ts): no two visible surfaces in the same plane, overlapping, in
 * the HQs, the room or the reload tables (what flickers as the camera moves). Checked on the models themselves. */
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { auditCoplanar } from '../src/render/construct';
import { ModelLibrary } from '../src/render/models';
import { buildRoom } from '../src/render/room';
import { buildReloadTable } from '../src/render/reloadTableModel';
import { TEAM } from '../src/sim/config';

describe('no z-fighting in what is built', () => {
  it('the HQs (roof faded or not)', () => {
    const lib = new ModelLibrary();
    for (const team of [TEAM.ORANGE, TEAM.LETTUCE]) {
      const g = new THREE.Group(); g.add(lib.createBase(team, 6, 6, false));   // (each part its own mesh, to audit it)
      expect(auditCoplanar(g)).toEqual([]);
    }
  });
  it('the room', () => { expect(auditCoplanar(buildRoom())).toEqual([]); });
  it('a reload table (its holder glows lit, as in use)', () => {
    const t = buildReloadTable(TEAM.ORANGE, 42, 28);
    t.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m && o.name.endsWith('Glow')) m.opacity = 0.9; });
    expect(auditCoplanar(t, 0.2)).toEqual([]);
  });
});
