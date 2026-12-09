# Human characters (Mary and John) — integration guide

v0.3.30, **experimental and off by default**. Made from Galaxy Defenders: Motherlands' TOTL export
(GDM `exports/totl-legacy/`, GDM v0.2.193). This guide is for whoever works on TOTL next.

## What it is

The commanders can be drawn as two human characters instead of the robot commanders:

- **Mary** (female, her M1 A.R.C.H. Research suit) and **John** (male, his black J1 suit).
- The **A.R.C.H.** emblem on the chest: *Agricultural Research and Competitive Harvesting*.
- **Nine shared palettes**; the **team** chooses one: Team Orange = Bright Orange, Team Lettuce = Neon Green.
  Never the character, outfit, weapon or belly.
- Skeletons with every finger bone; idle, walk, jog, run and sprint clips.
- Mary's **belly 0-200 %** and, as its **own setting**, **pregnancy on/off** (see below). Her clips were taken at
  bellies 0, 100 and 200 % (a big belly walks with a shorter stride); the set nearest her belly plays.
- A **weapon grip system** for all five handhelds: Rapid Gun, Rifle, Scatter Gun, Mini Gun, Paint Launcher.

The robot GLB models and their renderer are untouched. They show whenever the humans are off, still loading, or failed
to load.

## Turning it on

Dev menu → **View** → *Human characters (experimental)*:

| Setting | |
|---|---|
| Commanders as Mary & John | on / off (saved on the device as `tovl-humans`) |
| Your character / Opponent | Mary or John |
| Pregnancy (Mary) | on / off |
| Belly (Mary) | 0-200 % |

The full preview is **`characters.html`** (also linked there): 1-10 characters running round, aiming, firing and
reloading with the real weapon timers, every weapon, pregnancy and belly, top / tactical / close views, near / far
model, and a readout (draw calls, triangles, update and render time, graphics memory estimate).

## Files

| Path | What |
|---|---|
| `public/assets/characters/` | `mary.glb` 1.91 MB, `mary-far.glb` 0.20 MB, `john.glb` 1.05 MB, `john-far.glb` 0.09 MB, `mary-palette-mask.png` / `john-palette-mask.png` 0.11 MB each. **Not** stored for offline play while experimental (`vite.config.ts` `globIgnores`): only a device that turns them on downloads them. |
| `src/characters/humanMath.ts` | Pure numbers (Vitest): clip for a speed, legs/twist for an aim, near/far chooser, team palette, belly blend, reload stages. |
| `src/characters/weapons.ts` | The five weapon models (built in code) and how each is held. |
| `src/characters/library.ts` | Loads each character once; shared geometry, pictures, palette materials, boots; the hands' measured rest facts. |
| `src/characters/humanCharacter.ts` | One character on the field: its pose each frame (clips, twist, weapon, arm IK, hands, fingers, reload, recoil, LOD). |
| `src/characters/humanSettings.ts` | The dev setting. |
| `src/render/humanUnits.ts` | The only connection to the match: reads it, never changes it. |
| `src/characterPreview.ts`, `characters.html` | The isolated preview. |
| `tests/characters.test.ts` | 20 tests of the pure rules. |

The human code itself is loaded only when the setting is first turned on (`humanUnits.ts` `loadHumanCode`): with it off
the game runs its own code, as before.

## Architecture: a view, never the rules

`HumanCharacter` draws; the game decides. Each frame `HumanUnits.sync` gives every character:

```ts
ch.update({
  dt,                       // seconds
  x, y,                     // where its commander is drawn (match.drawPos), room units
  aim,                      // the commander's facing (where its shots go)
  shot,                     // a shot was fired since last frame (magazine went down / interval restarted)
  reload,                   // weapon.reloadProgress while reloading, else null
  pixelsPerMetre,           // how big it is on screen (near or far model)
});
```

Its speed and direction come from where it was last frame, so **movement speed, collision radius and weapon stats are
never read or changed** by the characters. The look is set apart: `ch.setLook({ palette, pregnant, belly, weapon })`.

### Many on the field (up to 5v5)

Shared by every copy: geometry, morph targets, pictures, palette masks, one material set **per palette**, the boots
geometry per palette, the weapon models per palette. Each copy owns: its skeleton (one per model, shared by its
meshes), clip player, belly/pregnancy weights, weapon, pose. Make one with
`new HumanCharacter(library.get('mary'), look, shadow)` and add `ch.root` to the scene; `ch.dispose()` lets go of what is
its own.

**For the 2v2 roster** (two human competitors + two robot companions a team, ten equipment slots): make a
`HumanCharacter` for each HUMAN competitor in `HumanUnits.build` (today it makes one per `match.commanders` entry);
companions keep `ModelLibrary.createUnit`. Nothing here counts slots.

## Pregnancy, separate from the belly

As in the Character Builder and GDM, a belly can be round without a baby. `pregnant` and `belly` are separate
properties; the GLB has `belly_25 … belly_200` targets and, apart, `pregnant_25 … pregnant_200` (each the difference
pregnancy makes at that belly), laid with the same weights. Measured on Mary (her live body in GDM, settled), the most
any point moves with pregnancy on: 0 mm at 0 %, 0.9 at 25, 6.3 at 50, 11.6 at 75, 15.0 at 100, 16.1 from 125 % — her
navel pushed out by her womb. Nothing else of her shape or her clips changes with it. At 0 % the two are the same on
Mary; the setting is kept apart all the same.

## The weapon grip system

Each weapon (`weapons.ts`) is its own model, in its own frame (+Z barrel, +Y up, +X its left), with named points:
`grip` (trigger hand), `support` (other hand), `muzzle`, `mag` (reload stop), `anchor` (placed on the body by its
**hold**: `shoulder` = butt in the right shoulder pocket, `hip` = Mini Gun at the right hip, `overShoulder` = tube on the
right shoulder), and how each hand holds (`n` palm facing, `d` straight fingers, finger curls in degrees).

Each frame (`humanCharacter.ts`): the legs go where it moves (backpedalling or strafing when that is away from the aim),
the spine twists the rest of the way to the aim plus a 28° bladed stance (left shoulder forward: square on, Mary's
support hand was 37 cm short of a rifle's foregrip), the weapon is placed by its hold along the aim, then **two-bone IK**
bends each arm so the palm lands on its point, the wrist is turned to hold it (half the twist given to the forearm), and
the fingers are curled about axes measured from the skeleton. Recoil kicks the weapon back; sprinting with no shot for
0.8 s it is carried low; reloading, the support hand goes to the magazine, down to the belt with it, back, and home,
driven by the sim's `reloadProgress`. `ch.muzzleWorld(v)` gives the muzzle for a flash or a shot's start.

**Adding a weapon**: add an entry to `HUMAN_WEAPONS` with its id from `sim/config.ts`, a `build()` from the shape
helpers, its points and hold. Check it in `characters.html` (pick it, look from the side and from above). A weapon
with no entry is drawn as the Rapid Gun.

**Clipping, measured** (Mary, her body skinned on the CPU as drawn, every weapon, bellies 0/100/200 %, pregnant,
standing and running at the game's speed): no hand, forearm or weapon goes into her belly. The weapon's butt presses at
most 3 cm into her shoulder (0 %), under 1.1 cm from 100 % up (a big belly raises a shouldered weapon 5 cm and moves the
Mini Gun out to her side). The only other contact is the upper arm's skin folding into her chest side where the arm
joins the body when raised (3-6 cm, the skinning's own fold), the same at every belly.

## Near and far models

`pixelsPerMetre` picks the model: near from 44 px a metre up, far from 34 down (no flicker between). At TOTL's fit zoom
a character is about 29 px tall (far); zoomed in, or in the tactical view close, near. The far model wears the near
one's materials and copies its pose each frame it is shown.

## Cost (measured in `characters.html`, all moving, aiming and firing, Mary pregnant at 100 %)

| Characters | Model | Draw calls | Triangles |
|---|---|---|---|
| 2 | near / far | 17 / 13 | 112,340 / 16,192 |
| 4 | near / far | 32 / 24 | 224,582 / 32,286 |
| 6 | near / far | 47 / 35 | 336,824 / 48,380 |
| 10 | near / far | 77 / 57 | 561,308 / 80,568 |

About 7.5 draw calls a character near (body, hair, emblem ×2, boots, weapon ×2, shadow), 5.5 far. The 8 boot pieces of
each GLB are merged at load into one skinned mesh, and each weapon is one mesh with its colours on its points (from 177
draw calls for 10 to 77). Pose work: about 0.1 ms a character a frame on the build machine (a phone perhaps 3-4×).
Graphics memory for both characters, whatever the number on the field: about 25 MB of geometry (16 MB of it Mary's
belly and pregnancy targets) and about 37 MB of pictures (each character's 1024 colour, normal and roughness/metal, her
hair, the emblems; the palette masks one channel). Downloaded once: 3.5 MB.

## Tested

- Both teams and both genders, every palette; the robots shown when off, loading or failed.
- Clips follow movement (walk to sprint, backpedal, strafe), the characters face their aim, weapons follow the hands
  (each hand within 0.3 cm of its point for all five weapons, Mary and John).
- The ammo bar and the reload ring are the game's own, unchanged; the reload animation follows `reloadProgress`.
- Gameplay unchanged: the sim is not read for anything but drawing; all 165 tests pass.
- Top-down and tactical views, landscape (932 × 430) and portrait (430 × 932).
- Instances independent (palette, belly, pregnancy, weapon, pose each their own).
- Match restarts (8, the setting off and on mid-match): textures and shader programs stay level; the humans add no
  geometry per restart. (The game itself, humans off too, keeps 12 geometries more per restart: its bases and bars are
  not disposed on `setMatch`. Not touched here.)

## Not done yet

- No face animation, no crouch, hit reactions or emotes; no muzzle flash (the muzzle point is there).
- The weapons are simple shapes made in code: real models can replace `build()` keeping the same points.
- Kicks (GDM's baby kicks), hands to her belly and holding her belly while running are GDM's game behaviour, not
  exported.
- The far model's hair is the same light hair as the near one.

## Making the characters again

In GDM (`Game/`): `npm run dev`, then `python3 scripts/export_totl.py` (both, near and far) and copy
`exports/totl-legacy/*.glb` and `*-palette-mask.png` here. Re-export after a new outfit bake of M1 or J1.
