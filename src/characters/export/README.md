# Mary and John for TOTL: Legacy

Light glTF characters made from Galaxy Defenders: Motherlands (GDM) v0.2.192 (Mary again with v0.2.201: her live version; and v0.2.203: the live version's point numbers made exact and her navel kept whole), for **Team Orange vs Team Lettuce:
Legacy of the Harvest**. Plain GLB files and one small TypeScript file for three.js: nothing from GDM or the Character
Builder (CCBS) is needed to use them.

Both wear the **A.R.C.H.** emblem on their chest: in TOTL, *Agricultural Research and Competitive Harvesting*, the
organization behind the Harvest League. Both teams wear the same badge, each in its team's colour.

## What is here

| File | Size | What |
|---|---|---|
| `mary.glb` | 1.94 MB | Mary in her M1 A.R.C.H. Research suit: body, hair, boots, emblem, skeleton, belly 0-200 %, pregnancy on/off, 15 clips |
| `mary-live.glb` | 3.15 MB | Mary for a game that runs the Character Builder's LIVE body beside her: `mary.glb` with all 40 of her body shapes and each point's number in the builder's body file (see "The live version") |
| `mary-far.glb` | 0.20 MB | Mary far off (the tactical camera zoomed out): 10,544 triangles, her belly, the idle and walk clips; wears `mary.glb`'s materials |
| `mary-palette-mask.png` | 0.10 MB | where her suit's accent is (for the palette swap) |
| `john.glb` | 1.05 MB | John in his black J1 suit: body, boots, emblem, skeleton, 5 clips |
| `john-far.glb` | 0.09 MB | John far off: 5,226 triangles |
| `john-palette-mask.png` | 0.11 MB | where his suit's accent is |
| `palettes.json` | 1 KB | the nine shared palettes (the same as GDM's) and each suit's own accent |
| `totlCharacters.ts` | 13 KB | load, copy, dress in a palette, set Mary's belly and pregnancy, play clips (three.js only) |
| `mary.json`, `john.json` | 10 KB | what the export measured: bones, clips, sizes, belly keys |

The GLBs are packed with **meshopt** (gltfpack 1.3: positions, normals and keys quantized, then compressed). three.js reads
them with its own `MeshoptDecoder` (set up in `totlCharacters.ts`). The plain, unpacked GLBs three.js wrote are 10.9 MB
and 3.6 MB; `Game/scripts/export_totl.py` leaves them in `unpacked/` (git-ignored) for a tool that cannot read meshopt.

## Quick start

```ts
import { loadTotlCharacter } from './totlCharacters';

const mary = await loadTotlCharacter('characters/mary.glb', 'characters/mary-palette-mask.png');
const john = await loadTotlCharacter('characters/john.glb', 'characters/john-palette-mask.png');

const orange = mary.instance('brightOrange');   // Team Orange
const lettuce = john.instance('neonGreen');     // Team Lettuce
scene.add(orange.root, lettuce.root);

orange.setBelly(60);        // 0-200 % (Mary only)
orange.setPregnant(true);   // pregnancy on or off: its own setting (Mary only)
orange.play('jog');         // idle, walk, jog, run, sprint (faded over 0.25 s)
// each frame:
orange.update(dt); lettuce.update(dt);
// move each along the ground at the clip's speed: mary.speeds.jog = 2.64 m/s
```

`instance()` can be called as often as there are characters on the field: each has its own skeleton copy, materials
(its own palette) and clip player; the geometry and pictures are shared. Units are metres, Y up, facing +Z.

## The two characters

| | Mary | John |
|---|---|---|
| Height | 1.70 m | 1.76 m |
| Triangles | 64,742 (body 47,552, hair 10,184, boots 6,496, emblem 510) | 47,980 (body 41,042, boots 6,780, emblem 158) |
| Draw calls | 12 | 13 |
| Bones | 68 | 69 (his spine has one more) |
| Pictures in the GLB | colour 1024 (JPEG), normal 1024 (JPEG), roughness/metal 1024 (PNG), hair 512 (PNG), emblem 2 x 256 (PNG) | the same, no hair |
| Graphics memory (about) | 41 MB (pictures 24.5, her 16 belly and pregnancy shapes 16) | 25 MB |
| Belly | 9 keys, 0-200 % | none |
| Pregnancy | on / off, 8 targets | none |
| Clips | 5 paces x 3 bellies | 5 paces |

Her body is GDM's own, lightened (12 % of its triangles, her bust and belly 35 %, head 40 %, hands 30 %, her navel and a
ring round it kept whole: about 630 points, so pregnancy's outie keeps its shape); her hair is
GDM's light hair (the one GDM draws far off), each card drawn from both sides as GDM lights it. Both were made for
TOTL's top-down and angled views, several on screen at once.

## Skeleton

Every bone of GDM's skeleton, named by what it is (`mary.json` / `john.json` list each with its parent):

```
root  hips  (hips2: John)  spine  spine2  chest  neck  neck2  head
shoulder_L  upperArm_L  lowerArm_L  hand_L  palm_L
  thumb1_L thumb2_L thumb3_L thumbTip_L     index1_L index2_L index3_L indexTip_L
  middle1_L middle2_L middle3_L middleTip_L ring1_L ring2_L ring3_L ringTip_L
  little1_L little2_L little3_L littleTip_L
upperLeg_L  lowerLeg_L  foot_L  toes_L  toesEnd_L
(and the same with _R)
```

`hand_L` is the wrist; `palm_L` is the hand itself, which every finger hangs from (hang a held thing from it).
`instance.bone('palm_R')` finds one. The finger bones are all there and posed as GDM poses them (a loose hand in the
clips); the reusable weapon grip comes next.

## Clips

In place (where she goes is TOTL's), looping, 30 keys a second, one whole stride each:

| Clip | Ground speed | Mary stride (0 %) | Loop |
|---|---|---|---|
| `idle` | 0 | - | 4.0 s |
| `walk` | 1.10 m/s | 1.17 m | 1.07 s |
| `jog` | 2.64 m/s | 1.94 m | 0.73 s |
| `run` | 4.18 m/s | 2.58 m | 0.62 s |
| `sprint` | 6.05 m/s | 3.03 m | 0.50 s |

Move a character at the clip's speed and her feet keep their place on the ground. Mary's clips were taken at bellies 0,
100 and 200 % as well (`walk@100`, `walk@200`...): GDM walks a big belly with a shorter stride (0.97 m at 100 %, 0.77 m
at 200 %), her knees round it. `play('walk')` plays the set nearest her belly and fades to another when `setBelly`
moves her nearer it.

## Mary's belly, 0-200 %

Her base shape is her 0 %; the GLB has 8 morph targets, `belly_25` ... `belly_200`, each her whole change at that key.
Between two keys the shape is a blend of those two (`setBelly` sets them):

```
belly b between keys lo and hi:  t = (b - lo) / (hi - lo);  belly_lo = 1 - t;  belly_hi = t;  every other = 0
```

The shapes are the Character Builder's own, read off GDM's hidden LIVE BODY (the builder's room, as the game runs her
with Live body on) once it has settled, her emblem riding them. Read twice, her base shape is the same to 0.45 mm.

## Pregnancy, on or off

As in the Character Builder and GDM, PREGNANCY is its own setting beside the belly: a belly can be round without a baby.
`setPregnant(true)` lays 8 more targets, `pregnant_25` ... `pregnant_200`, with the same weights as the belly's (each is
the difference pregnancy makes at that belly). What it changes, MEASURED on Mary (the most any point moves, always at her
navel: her womb presses it out, the builder's navel pressure):

| Belly | 0 % | 25 % | 50 % | 75 % | 100 % | 125 % | 150 % | 175 % | 200 % |
|---|---|---|---|---|---|---|---|---|---|
| Pregnancy on against off | 0 mm | 0.9 | 6.3 | 11.6 | 15.1 | 16.2 | 16.2 | 16.2 | 16.2 |

At 0 % the two are the same on Mary (her navel is pressed only as the weeks go on); the setting is kept apart all the same,
for a character whose chart differs. Nothing else of her shape changes with it: her clips and belly are the same either
way. (The far versions keep the belly but not pregnancy's few millimetres.)

## The live version

Joshua, 2026-12-10: a woman with pregnancy ON runs "the real live model" (the Character Builder's live body: her womb,
baby, kicks, organs, breathing), one with it OFF `mary.glb`; "add all the points". GDM and PocketForge already run the live
body: the builder's own Character Room, run out of sight (it is not drawn), with a light body drawn in its place that
TAKES ITS SHAPE. `mary-live.glb` is that light body for TOTL.

**What is in it.** Everything `mary.glb` has, and:
- every one of her body file's **body shapes** (40 of its 43; `breast0`, `navelIn` and `navelOut` move none of her kept
  points), as targets named `body:<name>`, all at 0, linked to nothing;
- each point's **number in the builder's body file** (`sarah-v2-body-slim.glb`, as the live body numbers its points), as
  TEXCOORD_1, **split in two**: `number = x + 1024 y` (`mary.json` -> `live.sourceSplit`; see "Following the live body:
  by number");
- its points in metres (not quantized), so the live body's own point moves add to them as they are.

**How she follows the live body** (GDM's own rule, `shapedBody.ts` `setBuilderWeights`):

    position = base  +  sum of  shape x (its weight now - its weight at her base)  +  toExport x (live point now - live point at her base)

The live body gives a weight for each body shape (its belly and breast curves, her navel, her bump) and moves some points
itself (her hips round a big belly, her navel pushed out, a kick's bump). Her **base** is her shape at 0 %, pregnancy off.
`mary.json` -> `live` has what this needs: `baseWeights` (each shape's weight at her base), `toExport` (the live body's
space into this file's, a 3 x 3), `motion` (the four shapes GDM moves with her own motion and so leaves out), and
`keyWeights`, each belly key's weights pregnancy off and on (`pregnant_N`), for laying a key without the live body.

**Checked** (`checkMm`, measured as she was exported): each belly key made again from the body shapes and its weights
ALONE is 27-37 mm off her shape as read (the points the live body moves itself: her hips and thighs round her belly), and
**0 mm** off with the live body's point moves added. So both parts are needed, and together they are exact.

**Following the live body: by number, never by place** (v0.2.203, after TOTL v0.3.78's flat navel). Each of her points
follows ITS OWN builder point, the one its number names: `livePointNow[number] - livePointAtBase[number]`. Not the nearest
live point or triangle: the live body's `position` attribute is the builder's PREGNANT sculpt (its belly stands about 15 cm
in front of hers; her flat base comes from the builder's own GPU and CPU shapes laid on it), so nothing near a point there
is the same skin, and a follow by place, smoothed, flattens the navel. The numbers hold in every builder copy that ships
the same body file: `sarah-v2-body-slim.glb` is byte for byte the same in GDM's builder v0.9.79 and TOTL's v0.9.93
(115,710 points), and so are its light skin and data files. After moving her points, work her normals out again (GDM:
`shapedBody.ts` `renormal`; `apply` gives them from the shapes, and the live body's own moves are what it cannot).

v0.2.201's file had each number as ONE float in TEXCOORD_1.x, and gltfpack, even with `-vtf`, keeps a texture layout's
floats to about 12 bits: every number over 4096 came back rounded to a step (up to 115,712), and **86 % of her points
followed the wrong builder point**. Its check had run before the packing. Both halves of the split are small whole
numbers, which it keeps exactly; `export_totl.py` now reads the PACKED file as a game does
(`Game/scripts/check_totl_live.mjs`) and stops if any point is not where the plain file has its builder point (packing
moves them 0.063 mm at most).

**Checked against the builder and GDM** (a TOTL test page running TOTL's own builder copy, v0.9.93; how far the navel stands
out of the skin about 2 and 3 cm round it, mm, at 100 / 200 %): the builder's own live skin 10.2 / 12.2 and 11.2 / 14.0; this
file followed by number **the same, to 0.1 mm**; TOTL v0.3.78 (v0.2.201's file, followed by place) 8.4 / 10.3 and
10.2 / 12.7, and faceted. Her belly as a whole stands about 5 mm in front of the v0.9.93 builder's at the navel: she was
baked on builder v0.9.79, whose base belly is that much rounder there; the change from her base is the builder's exactly.

**Memory.** On the graphics chip her 40 shapes would be about 30 MB more for one character. So `takeBodyShapes` takes
every target OFF her body before she is first drawn, keeps each shape in the page with only the points it moves
(**7.8 MB**), and mixes them on the processor only when the live body's shape changes (**1.6 ms** on the test machine).
Her body gets its own copy of its points; other copies of the character are not touched.

```ts
import { loadTotlCharacter, takeBodyShapes } from './totlCharacters';
const mary = await loadTotlCharacter('characters/mary-live.glb', 'characters/mary-palette-mask.png');
const meta = await (await fetch('characters/mary.json')).json();
const her = mary.instance('brightOrange');
const shapes = takeBodyShapes(her, meta.live);   // before she is first drawn
scene.add(her.root);
her.setBelly(120);                               // still picks her clips (and moves the emblem)
// the live body opened at her base (0 %, pregnancy off): keep its points as `pointsAtBase`; then whenever it changes:
shapes.apply(liveWeightsNow, livePointsNow, pointsAtBase);
// without a live body, a belly key from the export:  shapes.apply(meta.live.keyWeights['100'])
```

**What TOTL needs beside it** (as PocketForge has it): a copy of the builder's code (`ccbs/`, read through an alias) and
its model files, the live body opened out of sight with no clothes, hair or fabrics, its weights and points read after
each change (GDM: `Game/src/heroine/fast/liveBody.ts` `takeShape`, 0.2 s after it settles), and only ONE awake at a time:
a live body is about 200 MB of memory while it runs. Asleep (frozen) it costs nothing a frame; GDM wakes it only for the
character played or one within 12 m.

## Palettes

Each suit was baked once in its own accent colour (Mary teal `#18c6c8`, John neon `#39ff14`). Its **palette mask** says,
texel by texel, how much of the colour picture is that accent (0-1, soft edges too). In linear light a texel is
`mask x accent + (1 - mask) x what is next to it`, so adding `mask x (new - accent)` gives exactly
`mask x new + (1 - mask) x what is next to it`. One texture read and one line of shader, the same as GDM's.

`totlCharacters.ts` does all of it (`withPaletteSwap`). For another engine, the materials are found by name:

| Material | Wears a palette by |
|---|---|
| `body` | the mask: `colour.rgb = max(colour.rgb + mask * (new - own), 0)` in linear light, after the colour picture is read (its own accent is in the material's extras: `accent`) |
| `accent` | its colour set to the palette's (the boots' bands) |
| `accent-sole` | its colour set to a dark shade of the palette's: each sRGB channel x 0.3 (John's soles) |
| `emblem-mark` | its colour set to the palette's (the A.R.C.H. mark) |
| `emblem-letters`, `gear`, `hair` | never change |

```glsl
// after three.js's <map_fragment> (diffuseColor is linear):
diffuseColor.rgb = max(diffuseColor.rgb + texture2D(paletteMask, vMapUv).r * paletteShift, vec3(0.0));
// paletteShift = linear(new) - linear(own); the mask is read as plain numbers (no sRGB), laid on as the colour picture (flipY false)
```

The mask was measured on the colour picture **as stored** (its JPEG), not on the render: a JPEG keeps colour at half
the size, and a mask from the render left a thin red line along every stripe in Bright Orange (the shift took the green
and blue out of texels the JPEG had already darkened). Re-encode the colour picture and the mask must be made again.

## Tested

In a plain three.js page with `totlCharacters.ts` alone (`Game/totl-test.html`, the dev server only):

- both load, packed, in 0.2-0.3 s; no errors;
- every palette on both, and each suit's own colours: clean to the stripes' edges;
- Mary at bellies 0, 30, 60, 100, 150 and 200 % from her side and three-quarter, the emblem on her;
- pregnancy off and on at bellies 0, 30, 60, 100, 150 and 200 %: from 60 % her navel stands out with it on, the same
  without it, nothing else changed;
- the far versions on their own and swapped with the full ones (the same materials, palette and bones);
- every clip over its loop, from her side; walk and sprint at 200 %;
- TOTL's views (straight down, angled, close) on a phone's upright screen, one in Bright Orange and one in Neon Green.
- `mary-live.glb` (2026-12-10): loaded packed, its 40 body shapes taken off (no targets left on her body), laid from
  `keyWeights` at 150 and 200 %: her belly where `mary.glb`'s is, the rest of the difference the live body's own point
  moves (see "The live version"). (Its points' numbers read "whole, up to 115,712": the packing had rounded them, which
  was the bug v0.2.203 fixed. See "Following the live body: by number".)
- `mary-live.glb` (2026-12-11, v0.2.203): every packed point's number names the builder point the plain file has there
  (`check_totl_live.mjs`); followed by number in a TOTL test page beside TOTL's own builder copy, her navel stands out
  of her belly as the builder's does at 100 and 200 %, pregnancy on, front and side (pictured side by side for Joshua: the builder, GDM, this file, TOTL v0.3.78).

## Not done yet

- **Weapon grip and arm positioning**: the next step. Until then the hands are loose, as GDM's are walking.
- Her hair is GDM's far hair: seen close, its cards show.
- No face animation (blinks, mouth), no aiming, crouching or sitting clips.
- The boots' bands are cut along their triangles where GDM blends them across one (a straight edge through each).

## Making them again

```
cd Game && npm run dev                      # one terminal
python3 scripts/export_totl.py              # another: both (or: mary / john; --quick for a fast try; --near: no far versions)
# (it checks mary-live.glb after packing: scripts/check_totl_live.mjs, and stops if any point lost its builder number)
```

`Game/src/export/totlExport.ts` does the work in GDM's heroine lab (`heroineLab.ts` `exportTotl`), on the fast heroine
made in a far-off key colour: her body lightened, her shape read at each belly, GDM's own material drawn into her
texture layout (plain and in the key, the mask from where they differ), her clips sampled, the boots split by their
accent, the GLB written and packed. Re-run it after a new CCBS copy or a re-bake of M1 or John's J1.
