// The older sim tests fire in any direction at once; v0.3.53's "gun turns before it fires" rule is tested on its own
// (gunTurn.test.ts switches it back on).
import { AIM_BEFORE_FIRE } from '../src/sim/commander';
AIM_BEFORE_FIRE.on = false;
// v0.3.81: the older sim tests move Auto freely; Auto's car steering is tested on its own (drive.test.ts switches it on).
import { DRIVE } from '../src/sim/commander';
DRIVE.on = false;
// v0.3.132 THE OLDER ENGINE TESTS were written with the Rapid Gun as a 1-ATK, 100-round, 0.25 s, 20-tile test gun, the
// routine's own 3.5 s at a table and Auto looking 20 tiles out: they test the engine's rules with it, so they keep it.
// The five markers' own stats (config.ts WEAPON_DEFAULTS) and the v0.3.132 rules are tested on their own
// (markers132.test.ts switches these back to the game's).
import { WEAPONS } from '../src/sim/config';
import { MARKER_RELOAD } from '../src/sim/reloadTables';
import { AI_REACH } from '../src/sim/ai';
export const LEGACY_RAPID = { atk: 1, magazine: 100, fireInterval: 0.25, fireIntervalAtBase: 0.25, range: 20 } as const;
Object.assign(WEAPONS.rapidGun, LEGACY_RAPID);
MARKER_RELOAD.on = false;
AI_REACH.markerRange = false;
