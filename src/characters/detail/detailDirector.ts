/* =====================================================================
   characters/detail/detailDirector.ts — WHO IS DRAWN AT WHICH DETAIL (v0.3.123, Task 02.05-B; GDM main.ts' own rules).

     • THE ONE PLAYED: GDM's default 'autoLive' (heroineSettings.ts `detail`): Smart FPS over the levels from
       AUTO_LIVE_TOP (30 %) down to 1 % (autoDetail.ts `updateSmart`): a level lighter while the frame rate is under the
       target, a level back after it has been over it a while. TOTL's target: 60 frames a second.
     • ANYONE ELSE: otherDetail.ts (GDM): on a phone the player's own level within 20 m of the one played, then down to
       1 % over the next 10 m; on a computer always the player's level.
   Her face, bust, belly, hands and arms stay at 100 % whatever the level while the camera is within 12 m (the sharp
   set: bodyDetail.ts), so the level is what the rest of her is drawn at.
   ===================================================================== */
import { AutoDetail, type TargetFps } from './autoDetail';
import { OtherDetail } from './otherDetail';
import type { Detail } from './detailLevels';

/** GDM fastHeroine.ts AUTO_LIVE_TOP: the heaviest level Auto live draws the one played at. */
export const AUTO_LIVE_TOP: Detail = 30;
/** TOTL's frame rate to hold (the iPhone 15 Plus at 60). */
export const DETAIL_TARGET_FPS: TargetFps = 60;

export class DetailDirector {
  readonly auto = new AutoDetail();
  private readonly others = new Map<unknown, { od: OtherDetail; level: number }>();
  /** the one played's level now */
  player: number = AUTO_LIVE_TOP;
  constructor() { this.auto.target = DETAIL_TARGET_FPS; }

  /** Each frame (real milliseconds since the last): the one played's level. */
  frame(frameMs: number): number {
    this.player = this.auto.updateSmart(frameMs, AUTO_LIVE_TOP);
    return this.player;
  }

  /** Someone else's level, `metres` from the one played (each by its own key). */
  other(who: unknown, dt: number, metres: number): number {
    let o = this.others.get(who);
    if (!o) { o = { od: new OtherDetail(), level: this.player }; this.others.set(who, o); }
    const next = o.od.update(dt, this.player, metres);
    if (next !== null) o.level = next;
    return o.level;
  }

  /** The one played changed: everyone's distances start again. */
  reset(): void { for (const o of this.others.values()) o.od.reset(); }
}
