# The Homestead Lab (TOTL farmhouse, Revision B)

Joshua and ChatGPT's futuristic farmhouse for **TOTL: Legacy of the Harvest**, built in GDM as an isolated test room
first (2026-12-09). Open it with Settings -> WORLD -> Map -> **Homestead Lab**, or `?map=homestead`. Nothing here is in
TOTL yet: it is tested and approved here first.

## Where it comes from

| What | From | In the repo |
|---|---|---|
| Geometry (authoritative) | the handoff's `03_Geometry/Homestead_RevB.json` | `data/homestead-revB.json` (as it came, never edited) |
| Materials | the material pack's `materials.json` | `data/materials-revB.json` (as it came) |
| Material pictures | the pack's 11 base colours and 9 normal maps (512 px) | `Game/public/homestead/textures/` (normals made WebP; the three identical weave normals are one file): 0.7 MB |
| Blueprints, art, notes | the handoff and the pack | `docs/reference/homestead-revB/` |

The blueprint is in metres, x east, z south, y up, its origin the house's north-west corner. The game's world is
three.js's (x east, y up, so +z is south too): the house goes in as it is, moved so its middle is the world's 0, 0
(`HOMESTEAD_ORIGIN`).

## The files

| File | What it is | Needs |
|---|---|---|
| `homesteadLayout.ts` | The house as plain data: rooms, walls, the six sliding doors, the 28 pieces of furniture as smart objects with their slots, props, the curved sectional's collision slices, the 40 x 40 m plot, the spawn, entry and return anchors | no three.js, no page: GDM's `HomeLayout` and `mind/` types only |
| `homesteadMaterials.ts` | The pack's 20 materials, one each, shared; their pictures at the World textures size | three.js; GDM's `core/textureSizes.ts` |
| `homesteadScene.ts` | The drawn house, furniture, plot, doors, sky and lights; the camera's ceilings and the roof's cutaway | three.js; GDM's home stack (below) |

## What it reuses from GDM, unchanged

- **The minds** (`src/mind/`): needs, routines, activities, the prompt's interactions (`mind/interact.ts`).
- **The home stack** (`src/world/home/`): `HomeWorld` (who holds what, the fridge and pantry), `homeBlocks.ts` (walls and
  furniture as boxes, the body's collision, `layoutBlocks`), `HomeNav` (the walk grid), `homeRoutes.ts`, `HomeChairs`
  (chairs pulled out, Mary's belly kept off the table), `HomeMindBody` (a mind's walk, sit, lie and sleep in the body),
  `homeLife.ts` (eating, drinking, the shower, the duvet, the belt at the nightstand), `homeCover.ts`.
- **The characters** (Mary and John, their brains, the swap), **first and third person**, the cameras, the sticks and
  gestures, the procedural sky and the game clock, the pop-up toilet's model (`world/toilet.ts`).

Small additions to the home stack, made for the Homestead and harmless to the Fishers' home (its 39 household checks
still pass): turned (diagonal) wall pieces; things made of several boxes (`shapes`: the sectional) and props
(`props`); two room kinds (office, utility); a body walking out of a multi-box seat is let out of it
(`homeMindBody.ts`, only for `shapes`); a bed's own duvet colour (`duvet:#rrggbb`).

Added in v0.2.195 (the polish pass after Joshua's first test), shared by both homes:

- **LOW furniture** (`FloorBox.low`, homeBlocks.ts `LOW_CLEAR`): a coffee table or a sofa's seat in front of its back
  keeps a body's middle only 0.12 m off it, not 0.3 m (its legs clear it; its body and belly may be over it). The walk
  grid walks the squares beside low furniture at four times the cost (homeNav.ts `tight`), so a way squeezes past the
  coffee table only when that is where it is going.
- **Her belly** is let in where she is (the thing she uses lets her belly in near its spot, as it lets her in), and may
  meet the chair she is taking hold of (`WalkerWalls.bellyPast`). With a big belly she had stood at the shower's door,
  and short of a dining chair's back.
- Her belly is no longer kept off the open floor's exercise spot or a window (they stop no one): with a big belly she
  exercised 1.3 m off the mat.

Furniture NUDGED from its blueprint place (homesteadLayout.ts `NUDGED`, the blueprint's own note: its footprints are
proposed, to be checked against GDM's colliders): the stools 0.22 m north, tucked under the island's overhang; the
dining table and its chairs 0.12 m south; the coffee table 0.15 m north. The house's own walls and dimensions never move.

## Taking it to TOTL (later, once approved)

TOTL would need, from here:

1. `data/homestead-revB.json`, `data/materials-revB.json` and `public/homestead/textures/` (as they are).
2. `homesteadLayout.ts` and `homesteadMaterials.ts` as they are, with `homesteadScene.ts`'s building code (the
   `Batch` merging and the geometry helpers are self-contained).
3. TOTL's own versions of what the scene leans on: the walls (`homeBlocks.ts`), the walk grid (`homeNav.ts`), the
   sliding doors' timing (in the scene), the chairs (`homeChairs.ts`), and its own minds and characters: or copy GDM's
   `src/mind/` and `src/world/home/` (pure data and three.js; no GDM engine, no character builder). The pop-up toilet's
   model can be swapped for any toilet.
4. The heights where a body meets the furniture (mattress, duvet, pillows, seats, cushions, the table and desk at
   0.76 m, the nightstand at 0.56 m, the taps and the shower head) are GDM's, measured on Mary and John: TOTL's
   characters would want theirs measured the same way.

Not part of this: the farm (designed separately as a 1,000 x 1,000 m scene), the economy, farming, the pregnancy
timeline, tournaments and weapons.

## Known limits (see the test report)

- The double bed is slept on from its east side only (the nightstand stands at the west side, by the hips, not at the
  head); John has no nightstand of his own (he keeps his belt on at night) and sleeps in the spare bed.
- All five of the sectional's seats are used (v0.2.195: its seats and the coffee table are low furniture); the way between
  them is one person wide, and nobody naps on it (GDM's nap lies along a straight sofa).
- The bar stools and the two dining chairs by the south glazing are props (a stool's 0.7 m seat needs a perching pose;
  0.67 m between that table side and the glass leaves no room to pull a chair out).
- The fridge is counter-height, as the blueprint draws it (a tall one would stand in front of window W08).
- The house is lit as the Fishers' is: its walls and roof cast no shadow (GDM's shadow follows the one played, a few
  metres round them), so sunlight reaches inside everywhere.
