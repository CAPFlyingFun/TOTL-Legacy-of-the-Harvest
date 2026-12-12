// The older sim tests fire in any direction at once; v0.3.53's "gun turns before it fires" rule is tested on its own
// (gunTurn.test.ts switches it back on).
import { AIM_BEFORE_FIRE } from '../src/sim/commander';
AIM_BEFORE_FIRE.on = false;
// v0.3.81: the older sim tests move Auto freely; Auto's car steering is tested on its own (drive.test.ts switches it on).
import { DRIVE } from '../src/sim/commander';
DRIVE.on = false;
