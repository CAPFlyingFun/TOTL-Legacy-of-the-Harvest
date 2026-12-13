# The Homestead — handoff to the TOTL agent

Merged into `main` as **v0.3.102** (2026-12-13), from the GDM agent's branch `claude/homestead` (based on v0.3.101,
8fb1883). Joshua approved it; from here the TOTL agent owns it. Trello: 02.04 (handoff), 02.01 (appearance), 02.02 (farm).

## What it is

Career → New Game / Continue opens the Sterlings' **Homestead**: GDM's furnished futuristic farmhouse (Revision B) in the
middle of the 1 km² **Farm Layout A**, lived in by TOTL's own **Nathan and Aurora** (their profiles, models, HD sets and
palettes), driven by GDM's household **minds**. It replaces the v0.3.101 placeholder (kept as the fallback if the
Homestead fails to open).

- **The farm**: orange orchards or lettuce fields (Team Lettuce is the same farm turned half round), greenhouses,
  workshop, tractor garage, silos, solar, reservoir, roads and paths, fence and gates, hills beyond. The gate's sign is
  the career's farm name. Orchards drawn in rings round the camera (full / simple / plain / painted on the ground).
- **The house**: rooms, sliding doors, the curved shower door, furniture with collisions, chairs that pull out, the
  see-through camera (what stands between the camera and them drawn faint, the roof faded inside), z-fighting
  safeguards.
- **Cameras**: first person (at the eyes), third person (drag, pinch, wheel), the 🗺️ strategy view (pan, zoom 30-900 m,
  tilt, section names A1-J10 and a 100 m grid).
- **The two of them**: 🔄 / Q swaps; the one not played lives on its mind (eats, drinks, toilet, showers, exercises,
  reads, watches TV, naps, sleeps, talks to the other). Thought bubbles over the one not played; tap them (T on a
  computer) to show or hide, T elsewhere for everyone.
- **Interactions** (the prompt, E / Enter, ⇄ for more): sit (every seat), sleep (back or either side, turning over in
  the night, under GDM's duvet), the fridge and pantry panel (TOTL's FoodPanel), eat and drink with props brought to the
  lips (a full meal at the table with a plate and fork), the toilet and 🚽 (must-go included), wash up, shower (water),
  exercise (six routines), look outside, talk.
- **Appearance**: Homestead Settings → 🎨 Appearance (see below).
- **Saved** per career slot: `totl-homestead-<slot>` (team, clock, where they are, their minds, the larder, the view).
  Vitals carry through `ui/vitalsCarry.ts` (by first name), training through `game.vitalsHud.training`.

## TOTL systems it reuses (not copies)

MOVE stick and pace (`ui/moveStick.ts`, `input/pace.ts`), vitals (`vitals/heroineVitals.ts`) and the vitals card
(`vitals/vitalsPanel.ts`, with the HUD's style choices), `ui/vitalsCarry.ts`, training, food (`vitals/food/*`: items,
panel, mind bridge), the game clock (`sim/gameClock.ts`), profiles (`characters/profiles.ts`), the character library and
`HumanCharacter` (HD near set, mid, far, palettes, belly and pregnancy targets, bodyTurn, steady head, feet), the arena's
renderer and canvas (borrowed as the pre-battle screen does), the shell (`shell().navigate`).

## TOTL files changed (everything else is under `src/homestead/**`, `public/homestead/**`, `public/assets/characters/appearance/**`)

| File | Change |
|---|---|
| `src/career/careerScreen.ts` | `startCareer()` dispatches `tovl:homestead` with `{ slot, save }` after navigating to career-home (3 lines) |
| `src/main.ts` | `bindHomestead(game)` (2 lines) |
| `src/characters/humanCharacter.ts` | optional HumanFrame `unarmed` (no gun, no shooter's blade) and `after(body)` (a hook after the pose, before drawing); public `bone(name)` and `handRest(side)`. Unset, the arena is unchanged |
| `package.json` | 0.3.102 |

`index.html` is not touched: the Homestead is a fixed overlay (`run/stage.ts`) while the shell stays on `career-home`
(its navigate listener stops the career's play time on any other page).

## The code

| Folder | What |
|---|---|
| `homestead.ts` | `bindHomestead`: the event, the lazy import (the Homestead is its own chunk, about 290 KB) |
| `run/homesteadRun.ts` | the visit: builds the world and the two of them, each frame, the prompt, settings, saves, leaving |
| `run/homeBody.ts` | a mind's body on TOTL's `HumanCharacter`: walking, sitting, lying, sides, hands laid on things (`layHand`), exercise poses, skin samples for the duvet |
| `run/homesteadLife.ts` | eating and drinking with props, exercise routines, the duvet, the shower's water |
| `run/homeCamera.ts`, `camera/strategyCamera.ts` | first / third person; the strategy view |
| `run/stage.ts`, `run/homestead.css` | the overlay, its buttons, input, panels |
| `run/homesteadSave.ts` | the save per career slot |
| `appearance/` | eyes, brows, skin, hair colour (GDM's TOTL kit) |
| `mind/`, `world/home/`, `world/homestead/`, `world/farm/` | GDM's minds, home stack, the house and the farm (copied from GDM v0.2.207; their own READMEs and file headers explain them) |

Two scales: the world is in metres (GDM's modules unchanged), the characters in TOTL's room units
(`UNITS_PER_METRE`); a camera copy in units draws them in the same depth (`copyUnits`). Glass, water and the faded roof
are drawn after the characters (layer 2). Test pages: `?hs_readout=1` (FPS, draws, triangles), `?hs_step=0.3` (a
slow software browser), `window.totlHomestead`.

## Tested (2026-12-13)

vitest 452 passed; `npm run build` passes. In the built and dev game at 932 x 430 and 430 x 932: both factions,
switching, every interaction above, the cameras, a 200 % belly (eating at the table, sitting, standing), portrait and
landscape, save / Continue, five trips between the menus and the Homestead (nothing left on the graphics chip after a
visit), and the Test Battle after visits. Draws / triangles: living room 101 / 457K, farm road 100 / 332K, orchard row
31 / 317K, strategy view 96 / 188K. **Not measured: the iPhone's frame rate** (target about 60).

## Known limits

- No live CCBS body in the Homestead (the GLB's belly and pregnancy targets only; no kicks or breathing there).
- The minds' personalities are GDM's Mary and John profiles (`mind/profile.ts`), renamed.
- The double bed is used from its east side only, so Nathan sleeps in the spare bed.
- v0.3.103: the Homestead's controls are in TOTL's Edit HUD (Settings → ✥ Edit HUD), with their own layout per
  orientation (`ui/hudLayout.ts` `HOMESTEAD_CONTROLS`, saved under `totl-hud-homestead`; Export / Import version 3
  carries the arena's and the Homestead's). There is no camera stick (the view turns by a drag on the picture) and no
  thoughts button (a tap on someone, T, or Settings → Thoughts). Today's portrait look with the card on All puts the 🚽
  past the right edge, under the ⚙ (kept as the default; Edit HUD can move it).
- The farm team is a Homestead setting (saved with the slot), not in `CareerSave`.
- Props are blockouts made in code (`world/home/homeProps.ts`); the wrist is not turned per prop as GDM's is.

## CHARACTER CUSTOMIZATION: what is done, what is left

**Done (Homestead only):** eyes (8), brows (as made, follow hair, 7), skin (8), hair colour (16), ⭐ Sterling,
🎲 Random, ↺ As made. Kept in the profile's `appearance.extra` in GDM's form:
`{ eyes, brows, skin, hair: { style, colour }, height, width, shape }` (keys of `appearance.json`'s lists; absent: as made).
How: `src/homestead/appearance/homeAppearance.ts` (`prepareLooks` wraps the Homestead's own per-palette materials,
`dressLook` sets them) over GDM's kit `totlAppearance.ts` and `public/assets/characters/appearance/` (face and skin masks,
`appearance.json`). The Homestead asks the library for its own palette (the team colour moved by one: `homeAccent`) so
the arena's materials are never touched.

**Left, for the TOTL agent:**

1. **The arena reading `appearance.extra`.** The same two calls on the arena's materials: wrap the palette's `body` and
   `hair` materials once (`addAppearance`, `addHairColour`), then set per character. Note that `library.ts materials()`
   shares one set per palette between every character on a body, so per-character colours need either a set per
   character (as the Homestead does with its own accent) or the colours as per-mesh uniforms. A live body's material
   (`liveSkin.ts kickMaterial`) chains the shared one's shader, so wrapping before the character is made carries over.
2. **Hair styles, and Nathan's hair.** `john.glb` has no hair (Nathan is bald); Aurora's hair is baked into `mary.glb`
   (wavy low ponytail). Each style is its own file in the builder, bound to the builder's skeleton, not TOTL's export
   skeleton. Either export each style bound to the export skeleton (GDM's exporter, below) or load the builder's files
   with TOTL's ccbs copy and rebind by bone role. Nathan's default (Trello 02.01): side part, dark brown.
3. **Height, width, body shape.** Not in the exported GLBs. TOTL's ccbs copy already has the builder's build
   (`ccbs/src/actor/bodyBuild.ts` `buildAmounts`, `ccbs/src/view/bodyBuild.ts`); GDM lays it on the shape AND the
   skeleton once as a character is made, then binds again, so feet, seats, camera height and contact all follow. Then
   check sitting, lying, walking, first-person eye height and the duvet (GDM measured all of them for v0.2.205).
4. **After any re-export of the models**, the face and skin masks must be made again (they are tied to the texture
   layout), and checked on the HD set too (`mary-hd.glb` shares `mary.glb`'s layout today).

**GDM source references** (repo `CAPFlyingFun/Galaxy-Defenders-Motherlands`, main v0.2.207; paths under `Game/`, except
`Char_B/...` and `exports/...`, which are at the repo's root):

| Control | GDM files |
|---|---|
| The choices, defaults, ⭐ Aurora / Nathan | `src/heroine/looks/appearance.ts` (`TOTL_DEFAULTS`, lists, height cm, width steps, shapes) |
| Eyes, brows, skin in play | `src/heroine/fast/faceColours.ts` (the shader); masks by `scripts/make_face_mask.py` and the bake page's `?face_mask=1` (`src/bake/bakeLook.ts` `bakeFaceMask`) |
| Hair styles and colours | `src/heroine/looks/hairChoices.ts` (`MARY_HAIR_STYLES`, `JOHN_HAIR_STYLES`, `HAIR_COLOUR_CHOICES`, `hairWorn`), `src/heroine/fast/fastHair.ts` (`loadFastHair`, `hairStyle(id, male)`); files `Char_B/public/models/hair/*.glb` and `hair/male/*.glb` (his `side-part.glb` is Nathan's default) (TOTL's ccbs copy has the same under `public/ccbs/models/hair/`) |
| Brows following the hair | the builder's `browFromHair` (`Char_B/src/sarahlab/hairColours.ts`); the kit's `hair.colours[].brows` |
| Height, width, shape | `src/heroine/fast/bodyBuild.ts` (`layBuild`: shape, skeleton, rebind), `Char_B/src/actor/bodyBuild.ts`, `Char_B/src/view/bodyBuild.ts` |
| The TOTL kit | `exports/totl-legacy/appearance/`, `exports/totl-legacy/totlAppearance.ts`, `scripts/make_totl_appearance.py` |
| Exporting the models (and any hair or build targets) | `src/export/totlExport.ts`, `scripts/export_totl.py`, `src/heroine/fast/fastHeroine.ts` `exportSource` (bone names) |
| GDM's notes | `CLAUDE.md` entries v0.2.196 (hair), v0.2.205 (appearance, builds, the TOTL kit), v0.2.192-203 (the TOTL export) |
