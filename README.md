# Team Orange vs Team Lettuce: Legacy of the Harvest

A mobile territory battle game: Team Orange 🍊 vs Team Lettuce 🥬 paint a split arena. Built with TypeScript, Vite and Three.js inside ChatGPT's approved HD Retro Tactical UI. Installs as an offline PWA.

**Version:** v0.3.29 (Phase 4B: drag-from-card deploy, equipment damage and HP, collision, targeting modes, equipment panel, Capture Energy, Cannon, AI equipment strategy v2)

## Branches

| Branch | Purpose |
| --- | --- |
| `main` | Approved, playable version. GitHub Actions deploys it to GitHub Pages. |
| `claude/typescript` | Claude's TypeScript work branch, tested and reviewed before merging to `main` |
| `claude/html-2d-prototype` | The original 2D HTML prototype, kept as a backup |

## Commands

```
npm install      # once
npm run dev      # local dev server
npm test         # simulation tests
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build (with offline support)
```

## Controls (v0.3.7)

| | Phone / tablet | PC |
| --- | --- | --- |
| Walk | Left half of the arena (floating or fixed stick) | WASD or arrow keys |
| Aim | Right half: one finger orbits the 3D camera (aim = where it looks) / points in 2D | Move the mouse; Q / E turn the 3D camera |
| Fire | Tap FIRE (aiming is separate) | Left click or Space |
| Reload early (Manual) | Tap your commander | R or click your commander |
| Dash (Strict + Dash mode) | Double-tap the left half | Shift |
| Zoom / pan | Pinch with two fingers | Wheel; right or middle drag |

Split screen (v0.3.16, Manual / Semi-Auto): left half of the arena = movement stick (Floating or Fixed, Settings → Controls); right half one finger = orbit the 3D camera (all modes; in Auto anywhere — Manual aims where it looks) or aim at your finger in 2D (Manual); two fingers = pan + zoom; FIRE only fires (aiming stays separate). PC: mouse aims, Q / E turn the 3D camera. 2D keeps the fixed camera.

AI painting patterns (v0.3.21, `src/sim/patterns.ts`, from Mow & Grow's mowing styles): loose (random front tile), runs (along the front), stripes (sweep rows, alternate diagonal), rings (circle outward). Each AI side switches at random every 45–75 s; lock one in 🛠 → Battle → Lettuce bot. v0.3.22: the AI stands still while reloading, holds a movement choice for at least 2 s, rarely roams, gives up goals it can't reach after 3 s, and favors the nearest third of the front line. v0.3.23: a fifth pattern, drift (Perlin noise hot spots that slowly move, `src/sim/noise.ts`), plus Perlin walking sway and aim wobble; commanders ease up to speed and to a stop, and are drawn blended between sim steps (all adjustable in 🛠 → Battle → Tuning). v0.3.24 (`src/sim/plays.ts`): a brain from Galaxy Defenders' mind — every movement option and every PLAY scores itself and the current one is held to unless clearly beaten — plus a coach that calls plays like football / basketball: standard, fast break (enemy reloading), flank (enemy commander close), man-to-man (they're taking our tiles), zone defense (near our base), press (behind late), prevent defense (ahead late), cut-through (Strict, fight out of reach). Lock a play in 🛠 → Battle → Lettuce bot. v0.3.25: the starting weapon is the handheld Rapid Gun (the Rapid Gun card is the separate deployable Rapid Gun Turret; Rifle is a future, not-built entry in the weapon database). It paints ONE tile per hit by ATK vs tile HP (splash 0; leftover power carries into the next enemy tile; partial damage stays), fires every 0.25 s everywhere with no jitter, 60-ball magazine, 5 s reload, effective range 20 tiles (experiment, adjustable in 🛠); saved dev weapon edits made against an old default are dropped automatically. AI tactical avoidance, airplane style (a soft nudge away from 30 tiles that grows as an enemy unit closes in, a full avoid move inside 20; strength, per-unit settings or ignore; AI movement only) slides along the front toward paintable enemy ground and may reposition while reloading; in Strict, Auto paints a 3-tile-wide lane before walking on. Compare: `TOURNAMENT=1 npx vitest run tools/avoidance-compare.test.ts` (options: `LEGACY=1`, `CLOSE=1`, `AVOID_START=25 AVOID_UNTIL=35`). Play tournament: `TOURNAMENT=1 npx vitest run tools/play-tournament.test.ts`. Pattern tournament: `TOURNAMENT=1 npx vitest run tools/pattern-tournament.test.ts`.

Shot timing: each wait between shots is random (fireJitter 0.5 → 0.25, 0.30 … 0.75 s, averaging 0.5 s; near base 0.15–0.45 s), for both teams.

Ammo shows as a ring around the commander (cyan → yellow → red, amber while reloading).

Customize Controls: Settings → Controls → 🎮 Customize Controls, or Pause → Edit HUD. Drag the joystick and FIRE; size 60–150%, opacity 20–100%; portrait and landscape saved separately (proportional positions, `src/ui/hudLayout.ts`).

Control modes (switch with the 🤖 button, all free while testing):
- **Manual**: you move, aim and fire. Joystick + FIRE.
- **Semi-Auto**: you move; the commander picks targets, aims and fires. Joystick only.
- **Auto**: the commander moves, aims, fires and retreats. No joystick or FIRE.
Cards and upgrades stay yours in every mode. AI logic: `src/sim/ai.ts` (reusable for the bot and mobile units); tuning in 🛠 → Battle → Tuning.

Color Collision (experiment): 🛠 Dev menu → Battle → Movement switches Off / Soft 40% / Strict (default) / Strict + Dash.

## Code layout

| Path | What it holds |
| --- | --- |
| `index.html` | ChatGPT's UI shell markup and CSS |
| `src/shell/shell.js` | ChatGPT's UI behaviour (menus, HUD, settings, research), kept as plain JavaScript |
| `src/sim/` | Game rules and data. No page or Three.js code, so tests run them directly. `combat.ts` = shots painting tiles (ATK vs tile HP, splash); `movement.ts` = walking + Color Collision; `weapon.ts` = magazines, fire interval, reload (any weapon) |
| `src/render/` | Three.js battlefield: territory (one shader plane), room, models, camera rig, combat effects |
| `src/characters/` | v0.3.30 human characters (Mary and John, experimental, off by default): see `docs/CHARACTERS.md` |
| `src/input/` | Aiming, pinch zoom, panning, mouse wheel, keys |
| `src/dev/` | Developer menu |
| `src/pwa/` | Offline cache, version checks, update prompt |
| `src/game.ts` | Connects shell, simulation, renderer and input |
| `public/assets/` | UI images, base sprites and ChatGPT's GLB models |
| `tests/` | Vitest simulation tests |
| `art/` | Full-size source art (not shipped), e.g. the 1254 px app icon |

## Performance notes

- The 7,680 territory tiles are one mesh drawing from a 60 × 128 data texture (1 draw call).
- Models are loaded once and cloned, so all copies share geometry and materials.
- No shadow maps: units use soft blob shadows.
- Pixel ratio follows Settings → Graphics → Quality (Low 1×, Medium 1.5×, High 2×, Ultra up to 3×).

## Progression and economy (v0.3.26)

- **Equipment database** (`src/sim/config.ts`): three categories — handheld (Rapid Gun, Rifle, Scatter Gun, Mini Gun, Paint Launcher), movable (Scout, Buzz Saw, Minion Squad, Potato Tank, Supply Drone, Repair Robot) and fixed (Rapid Turret, Cannon, Shield Wall, Paint Reversal Shield, Supply Station). Status live / card / future; support gear never attacks; equipment damage and HP are separate stats for later. Characters are separate from their equipped handheld weapon; everyone starts with the Rapid Gun. Dev menu → Weapons edits one item at a time by category.
- **Permanent upgrades** (`src/progression/progression.ts`, Upgrades screen): Global Paint ATK and Global Tile HP, levels 1–10, bought with ⬢ coins BETWEEN competitions (locked during one). Effective paint ATK = weapon base ATK + level − 1; all friendly tiles start with, and captured tiles get, the Tile HP level. Saved in this browser. Costs in `CONFIG.upgrades`.
- **Locked loadouts:** a match copies and freezes both sides' levels and equipped weapon when it starts. The AI opponent uses the same rules; its starting levels are set in 🛠 → Battle → Starting stats.
- **Battle points:** start 5, cap 20, 1/s plus 0.1/s per full 10 points of territory above 50%, reset every match (spent on deploys in Phase 4).
- **Rewards:** winner 100% of the prize (⬢ 1,000), the other side 10% + 10% of its final territory (a draw pays both that); paid once per completed competition, none for an early end. In `CONFIG.rewards`.

## Human characters — experimental (v0.3.30)

Dev menu → View → *Human characters (experimental)* draws the commanders as Mary and John (made from Galaxy
Defenders: Motherlands): team palettes (Team Orange = Bright Orange, Team Lettuce = Neon Green), the A.R.C.H. emblem
(*Agricultural Research and Competitive Harvesting*), Mary's belly 0-200 % and pregnancy on/off as separate settings,
movement clips that follow the commander, and a weapon grip system for all five handheld weapons. Off by default: the
robot commanders stay until approved. The isolated preview is `characters.html`. Everything is in
[`docs/CHARACTERS.md`](docs/CHARACTERS.md).

## Phase 4B — equipment combat (v0.3.29)

- **Deploy (4B.1):** drag a card onto the battlefield (the preview floats above your finger), let go to PLAN it, drag it to adjust, then press **Deploy** in the toolbar (or tap a card, then tap the battlefield). Validity is re-checked live and again when you press Deploy. ✕ cancels and spends nothing. One ground ring per character; ammo, equipment HP and reload bars; slanted energy bar.
- **Damage (4B.2a):** equipment has HP; characters are immune and are never targets. An opposing shot that reaches equipment stops there and does its equipment damage (Rapid Gun 2, Rapid Turret 2, Cannon 30 to every enemy piece in its 3 x 3 blast, once each). Friendly gear is never hurt and lets friendly shots through. At 0 HP it shuts down (effect), is removed and frees its slots. Each piece keeps its stats (tiles, Capture Energy, damage, kills, time active). Equipment definitions are locked per match (`match.defs`; the 🛠 editor edits the running match's copy too).
- **Collision (4B.2b):** fixed equipment blocks walking (characters slide along it); Auto steers round it; placement is refused if it would trap a character (`Would trap a character`). Movable-equipment collision is data only (`CONFIG.equipment.movable`).
- **Targeting & management (4B.2c):** Paint / Equipment / Balanced (default). Tap a deployed piece for its panel (picture, HP, ammo, reload, mode, slots, tiles, energy, damage, kills, time) with mode buttons and **Retire** (asks to confirm, no refund). Enemy gear shows a read-only panel. The coach picks a mode for Auto commanders and holds it at least 10 s.
- **Capture Energy (4B.3a):** +0.1 ϟ per tile converted by any of your shots or gear, up to the cap; nothing for cracks, bases, equipment hits. Tracked apart from passive income (`match.report`). On/off and per-tile in 🛠.
- **Cannon (4B.3b):** 5 ϟ, 2 slots, 3 x 3, 150 HP; lobs a shell over the ground to its aim point every 3 s: ATK 3 on each tile of a 3 x 3 blast, 30 damage to each enemy piece in it; 6 shells, 8 s reload, range 25.
- **AI (4B.3c):** `src/sim/equipAI.ts` — retire idle gear (one per 20 s, only when the slots are wanted), counter enemy attackers with a cannon, shield gear that is under fire, turrets for coverage, cannons for ground; spends before hitting the cap. Same rules as the player.
- **Report tool:** `ENERGY=1 npx vitest run tools/energy-compare.test.ts` (AI vs AI, Capture Energy on vs off).

## Phase 4A — fixed equipment (v0.3.27)

- **Deploy:** tap the Rapid Turret or Shield Wall card, press your territory (preview + firing range, green = valid, red = invalid with the reason), drag to adjust, lift to place (mouse: click). ⟳ Rotate / R turns a Shield Wall; ✕ Cancel / Esc cancels. Battle points are taken only when placement succeeds. Must fit entirely on your own territory, inside the arena, off the bases, with no overlaps and never on top of a character (v0.3.28).
- **Rapid Turret** (3 ϟ, 80 HP, 2 x 2): automatic, paints the nearest enemy tile it can hit within 12 tiles using the shared projectile system (0.25 s, 20 rounds, 3 s reload, no splash, paint ATK 1 + Global Paint ATK; equipment damage 2 is for Phase 4B). **Shield Wall** (3 ϟ, 250 HP, 3 x 1, rotatable): opposing shots stop in front of it; friendly shots pass; never attacks. Equipment keeps working if the ground under it changes colour.
- **Capacity:** 10 slots per team (turret 1, wall 1, cannon 2 later); shown beside the points cap (▦ 2/10). Retiring frees slots (🛠 for now; destruction comes in Phase 4B).
- **Bot:** `src/sim/equipAI.ts` — every 1.5 s: a shield in front of an unshielded turret that faces enemy ground, otherwise a turret 3–8 tiles behind the front where it covers the most enemy tiles no friendly turret covers (at least 35), never overlapping. Identical rules for both teams (🛠 can switch on the same AI for your side for AI vs AI tests).
- **Win rule** (`CONFIG.rules`, 🛠): 51% at the buzzer wins; otherwise overtime, first to 51% wins; after 60 s of overtime it's a draw. Overtime off = biggest share wins.

