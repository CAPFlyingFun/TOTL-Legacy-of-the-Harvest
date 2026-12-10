// The older sim tests fire in any direction at once; v0.3.53's "gun turns before it fires" rule is tested on its own
// (gunTurn.test.ts switches it back on).
import { AIM_BEFORE_FIRE } from '../src/sim/commander';
AIM_BEFORE_FIRE.on = false;
