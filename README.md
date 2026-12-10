# Team Orange vs Team Lettuce: Legacy of the Harvest

A mobile territory battle game: Team Orange 🍊 vs Team Lettuce 🥬 paint a split arena. Built with TypeScript, Vite and Three.js inside ChatGPT's approved HD Retro Tactical UI. Installs as an offline PWA.

**Version:** v0.3.55 (planted feet from GDM: standing, feet stay put and she steps round a foot at a time when turning, squares up when still; v0.3.50: smooth turning: slow-fast-slow, a full 360° in 3 s (Developer menu), smaller turns in proportion, new directions bend the turn under way; v0.3.49: head-led turning from GDM: head first, then shoulders, torso and feet, each a moment behind; standing, all of her catches up within 1.3 s; v0.3.48: body contact: arms keep 2 cm off her own body — breasts, belly, legs and the other arm — the elbow swings round with the hand still on the gun, or the gun is held a little further out; v0.3.47: headquarters roofs go see-through when they hide a competitor from the camera — Settings → General → See-through roofs; v0.3.46: headquarters: thin floor, thick roof; Option D indicators: one ammo / reload ring on the floor under every shooter — real 3D, hidden behind models, raised in headquarters; one compact HP bar per piece above its whole model, same size per zoom tier, staggered when crowded, never under the toolbar; tap a competitor (Semi / Auto) for its info, no HP; panel: Paint ATK vs Unit damage, "Disabled", team accent; v0.3.45: leaving mid-match saves it — "Resume your competition?" when you come back; new popup and notification style; v0.3.44: bases are canopies your own team walks under — you start in the middle; launch fades to black at 4 s and installs updates unseen; v0.3.43: unit roles: shooters spend about 70% of shots painting, 30% on enemy units — Painter / Hybrid / Hunter per unit type, Paint / Hunt / Auto buttons; unit slots start at 2 (3rd ⬢1,200, 4th ⬢2,000, 5th ⬢5,000) with a Loadout on the Upgrades screen, bot gets as many; hits and walking follow the turret / cannon heads and barrels; zoom doubled again; v0.3.42: no more strip at the bottom on iPhone — every full-screen layer uses the real screen height, PocketForge fix; v0.3.41: menu footer text easier to read; v0.3.40: HD main menu backgrounds; v0.3.39: splash shows at least 4 s; v0.3.38: new splash art and loading panel; v0.3.37: launch splash: updates install behind it with no prompt or flash; 3 s Updating… screen; v0.3.36: Auto is full bot vs bot — your AI also places and retires your units, you can still drag cards in; v0.3.35: camera follows your character until you slide it, drag a unit or tap Fit — then a Follow button brings it back; v0.3.34: camera can no longer freeze after pinches — ghost fingers forgotten, pan / zoom work near the horizon; human characters by default with per-competitor looks and 1 % belly steps, no iOS text selection, small muzzle-launched paintballs, 2x zoom and free 3D turn / tilt; camera follow On / Auto / Off — Auto pauses while you handle equipment and resumes 3 s after your last press; plus v0.3.31 Phase 4B.4: SLOTS HUD + energy/slot card costs, cumulative floating combat numbers, readable equipment HP bars, combat feedback settings, optional equipment automation, energy balance dev settings, detailed Battle Report; v0.3.30 human characters kept, experimental)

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

## v0.3.33 — characters by default, camera freedom, paintballs

- **Human characters are the default** (the robot GLBs and renderer stay, for the future AI robot companions, and still draw while the humans load or if they fail). **Settings → General → Characters**: on/off, and for You and the Opponent separately Mary or John, Pregnancy on/off and Belly 0–200 % in 1 % steps (slider + −1 / +1). `src/characters/humanSettings.ts` (older saved settings carry over). Looks only — no gameplay number changes. Character files are kept for offline play after first use (runtime cache `tovl-characters`).
- **iOS:** no text selection, Copy / Look Up menu, image drag or long-press callout anywhere in the game (CSS + `selectstart` / `contextmenu` guards on the battle screen); real text fields still selectable.
- **Paintballs** (`src/render/effects.ts`, visual only): small round balls that leave the actual muzzle (human weapon, turret barrel, cannon barrel — `ShotLook` from `battlefield.shotLook`), ease onto the simulated line and come down where the shot stops; cannon shells are bigger dark spheres that arc to their landing point; subtle paint splats on impact.
- **Camera** (`src/render/cameraRig.ts`): max zoom doubled (`CONFIG.camera.zoomBoost`); 3D turn all the way round and tilt from 14° (close third-person) to 89° (overhead) with one finger (sideways = turn, up/down = tilt); never closer than `minCameraDistance`; close up it looks at chest height. Turn, tilt and 3D zoom are remembered (`tovl-cam3d`) and Semi-Auto / Auto never change them; Fit restores the full-arena view. Pinch: Follow On zooms toward your character, otherwise toward your fingers. `ViewMode` is where a future first-person mode would plug in (not built).

## Phase 4B.4 — feedback, slots and automation (v0.3.31)

- **Slots:** the HUD shows `MAX 20 ▦ SLOTS 8/10 ⚙ 5` (capacity used vs pieces deployed). Every card shows its energy cost (ϟ, cyan) and slot cost (▦, violet); a card you can't use says why (*Need energy* / *Need slots*) and the short badge turns red. Slot costs come from the equipment table (🛠 Weapons → Fixed → slots).
- **Cumulative floating numbers** (`src/render/combatOverlay.ts`, HTML over the canvas, pooled): red equipment damage per damaged piece (all attackers, actual HP lost), yellow Capture Energy per character / piece (credited only), white tile damage per 4 x 4 patch (off by default), orange DISABLED. Each event updates the same number and restarts a 1 s timer; then it fades in 0.3 s. Visual only.
- **Equipment HP bars** moved to the overlay: outlined, never smaller than 34 px on screen, green / yellow ≤ 50 % / red ≤ 25 %, amber reload bar, "HP n/max" when selected or just hit; stronger white hit flash; orange shutdown burst. Characters keep their ammo bar and reload ring (no health bar).
- **Settings → General → Combat feedback** (`src/ui/visualSettings.ts`): damage / energy / tile / opponent numbers, hit flashes, text size, linger and fade time, HP bars always · damaged or selected · selected only · off.
- **Settings → Controls → equipment automation** (`src/ui/automationSettings.ts`): *AI deploys my equipment* and *AI retires my idle equipment*, both off by default, independent of Manual / Semi-Auto / Auto; a piece you are planning keeps its energy and slots (`match.reserved`).
- **🛠 Battle → Energy balance:** starting energy, maximum energy, passive per second, territory bonus, Capture Energy per tile, capacity (defaults unchanged).
- **Battle Report → Detailed statistics** (`src/ui/battleReport.ts`): tiles, territory, passive / Capture Energy credited, energy generated and lost to the cap, equipment deployed / disabled / retired, damage dealt, average and peak slots.
- **Next:** the 1v1 / 2v2 team structure plan is in `docs/TEAM-STRUCTURE.md` (not built yet).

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

