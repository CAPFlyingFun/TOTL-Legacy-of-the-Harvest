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

- (v0.3.103: done) Aurora, pregnant, borrows the one live body in the Homestead (`run/homeLive.ts`, the match's FPS
  safety net with it), and everyone breathes from their own vitals (`characters/live/skinBreath.ts`).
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

**Done (v0.3.103, the whole game): ONE appearance system and ONE editor.**

- **The record**: the profile's `appearance.extra`, GDM's form `{ hair: { style, colour }, eyes, brows, skin, height,
  width, shape }` (`src/characters/appearance/appearance.ts`, GDM's `appearance.ts` + `hairChoices.ts` ported, pure).
  No record: AS MADE (`madeLook`): Aurora her baked wavy low ponytail, Nathan GDM's side part in dark brown
  (TOTL_DEFAULTS), the Grays as their GLBs. A part an old record does not name is as made. ⭐ = GDM's TOTL defaults,
  except Aurora keeps her baked style (owner: "Aurora's default is her current baked look"), in chestnut.
- **The editor**: Settings → Profile → My Characters (`src/ui/appearanceEditor.ts`): hair style, hair colour, eyes,
  brows (as made / follow hair / own), skin, height ±12 cm, width ±10, body shape (the builder's five), ⭐ 🎲 ↺. The
  Homestead's ⚙ → 🎨 Appearance opens the same editor over the Homestead. Pregnancy and belly stay in Developer → My
  Characters · dev, as before.
- **Everyone reads the same profile**: `profiles.ts onProfilesSaved` tells the arena's HumanUnits (and so pre-battle and
  results, which show the match's own characters) and the open Homestead. Colours and hair change live; a new height,
  width or shape makes the character again (arena: `HumanUnits.build`; Homestead: `HomeBody.swapCharacter`).
- **Colours** (`characterLook.ts`, GDM's kit `totlAppearance.ts`, moved here from `homestead/appearance/`): each
  character with an appearance wears ITS OWN copies of its palette's `body` and `hair` materials (`ownCopy`, the palette
  swap chained), shared by its HD, middle and far models, so the dither fade and first-person hiding copies carry them.
  The Homestead's `homeAccent` palette trick is gone.
- **Hair styles** (`characterHair.ts`, GDM `fastHair.ts`): the builder's files in `public/ccbs/models/hair/` (her six)
  and `hair/male/` (his six), copied from GDM's `Char_B/public/models/hair/` at origin/main `a123312` (16 MB; their
  device-file group is `hair`, fetched when first worn; his side part ships with John's files). Hung by BONE: the files'
  `Bone_NNN` are TOTL's role-named bones in the same order (GDM's export kept the order), paired by the skeleton's shape;
  the hair keeps its own inverse binds (GDM `hangOnBody`). Measured: Aurora as made 0.0002 mm between bones. Full file
  on the HD model, light file on mid and far. A chosen style puts away her baked hair; first person hides it with her
  head. Brows follow the hair (`browFromHair`).
- **Height, width, shape** (`characterBuild.ts`, GDM `layBuild`): laid once as the character is made, on each of its
  three models' shape AND skeleton, then bound again; the lift that keeps her soles on the floor measured on the HD model
  and used for all three. TOTL's GLB points are packed (a mesh scale of about 0.00012): every move is taken through the
  skeleton's rest frame. Measured: Mary 1.70 → 1.82 / 1.58 m, John 1.76 → 1.88 / 1.65 m, soles within 1 cm of the floor;
  a pregnant live-model Aurora at 150 % with +12 cm stands 1.82 m. Built BEFORE her live skin takes her points, so every
  live shape and belly key adds on top of her built body (GDM's order); her kept live shapes are keyed by build too
  (`live/shapeCache.ts`: the key only).
- **Collisions** (no damage hitboxes): the arena's torso circle (`sim/bodies.ts bodyShapeFor(..., ch.size)`), the
  Homestead walker's walls (`HomeWalls.radius`) and people kept apart all grow or shrink with the build's shoulders.
- **With the live body and breathing** (the look and live branches merged): each body mesh wears ONE chain of
  materials, each shader chunk once: the palette's shared `body` → the character's own copy with the kit's colours
  (`addAppearance`, wrapped once) → a breathing copy per breathing mesh (HD or live, and mid: `skinBreath.ts material`)
  → Aurora's kick copy on the live skin (`liveSkin.ts kickMaterial`) → the dither fade's or first person's copy.
  `humanCharacter.ts layBodyCopies` makes the breathing and kick copies, again on a palette change and after the kit's
  first wrap (`refreshCopies`); program keys stack (`…|totl-appearance-v1|breath|livekick3`). The kit never wraps a
  breathing or kick copy (`SHARED_OF`: the material under it). All of a character's copies are disposed with it.
  The breath width table is keyed by build too (a rebuilt tall Nathan is measured again), the live session never copies
  one build's shape onto another (`liveSession.ts next`), and a Homestead rebuild hands Aurora's live body to her new
  character (`homesteadRun.ts followLooks`: HomeLive closed and borrowed again, her kept shape the new build's).
- **Checked**: tall Nathan (+10 cm) sitting at a dining chair and lying on a bed; first-person camera exactly at his eyes
  (arena and Homestead); the same look in the arena, the Homestead and on all three models (screenshots of v0.3.103).

- **v0.3.104**: Jerry's own default hair (as made): the crew cut in black, shipped with John's files as Nathan's side part
  is. FIRST PERSON as GDM places it (fastHeroine.ts: the middle of the eyeballs, on the skull, the builder's head joint's
  parent -- TOTL's `neck2`, not `head`, which is GDM's crown), read off each body's own irises after its build
  (`humanCharacter.ts measureEyes`, the face masks' iris patches `EYE_UV`): Mary 11.7 cm under the top of her head (GDM
  11.8), John 11.1, at every height and width; v0.3.103 had it 3 cm under the crown. First person hides what the skull
  carries too. A match's own 3D (its HQs, tables' glows, bars, its characters) is let go as it ends
  (`render/release.ts`, `game.ts releaseEnded`). An HUD import keeps every layout the file does not carry.

**Left**: the braid's face-lock easing and GDM's strand shader (hairStrands.ts) are not ported (the builder's own look is
worn). After any re-export of the models, the face and skin masks must be made again (they are tied to the texture
layout), and the hair pairing re-checked (`hairShown.spreadMm` about 0 as made).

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
