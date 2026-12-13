// ============================================================================
// homestead/world/collision.ts -- THE ONE SHAPE THE HOME CODE SHARES WITH GALAXY DEFENDERS' TOWN WALLS.
//
// (TOTL Homestead, 2026-12-13.) Galaxy Defenders' `world/collision.ts` is the domed town's walls (its buildings and the
// dome's glass); the home code it was written beside only borrows one type from it: a place on the ground, metres.
// So only that type is brought over here, under the same name and path, so the home files read as they do in GDM.
// ============================================================================

/** A place on the ground (metres: x east, z south, as the home layout is drawn). */
export interface GroundPoint {
  x: number;
  z: number;
}
