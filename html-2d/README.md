# Team Orange vs Team Lettuce: 2D HTML prototype

The playable 2D prototype, built inside ChatGPT's approved HD Retro Tactical UI shell. Kept here as a backup and as a reference while the TypeScript version is built on `main`.

**Version:** v0.2.1 (Build Step 1: arena + UI fixes)

## Run it

Open `index.html` through any static web server (for example `python3 -m http.server`), then go to Quick Battle → Start battle.

## Folder layout

| Path | What it holds |
| --- | --- |
| `index.html` | ChatGPT's UI shell (menus, HUD, settings, research tree) plus the engine slot |
| `assets/` | Placeholder artwork cropped from the approved concept |
| `src/sim/` | Game rules and data: config, tile grid, match, spatial hash, test scenarios. No page access, so it ports to TypeScript as-is |
| `src/render/` | Canvas renderer and camera |
| `src/input/` | Pinch zoom, panning, mouse wheel and keys |
| `src/dev/` | Developer menu |
| `src/game.js` | Connects the shell, simulation, renderer and input |

## Step 1 features

- Real 60 × 128 tile ownership grid in a 1024 × 1920 portrait room
- Starting split: Orange on the left, Lettuce on the right
- Both bases
- Score bar calculated from the real grid
- Real match timer (7 minutes by default, set on the Quick Battle screen)
- Pinch zoom, two-finger pan, + / − / Fit buttons, mouse wheel and right-drag on PC
- Quick Battle starts a real match; the original mid-match mock is kept as "Demo preview"
- Developer menu (🛠): battlefield situations, paint brush, clock control, EXP grants, feature unlocks, weapon stat editor
