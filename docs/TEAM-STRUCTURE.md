# Team structure plan — 1v1 and 2v2 with robot companions

Status: **plan only** (v0.3.31). Nothing here is built yet. To be scheduled after the human characters have been tested.

## The decided structure

| Per team | 1v1 | 2v2 |
|---|---|---|
| Playable human competitors | 1 | 2 |
| Personal AI robot companions | 1 | 2 (one per human) |
| Deployable equipment capacity | 10 weighted slots | 10 weighted slots |
| Headquarters | 1 | 1 |

Humans and companions **never** use equipment slots.

Each human has its own:
- appearance, gender, outfit and pregnancy configuration;
- weapon, ammunition and reload state;
- movement, aim and AI behaviour.

A team shares:
- territory;
- battle energy;
- the 10 equipment slots;
- permanent upgrades;
- the score.

The player controls one human and can switch to the other; the AI drives the one not being controlled.

## What the code already has (v0.3.31)

| Need | Today | Gap |
|---|---|---|
| Several characters | `Match.commanders: Commander[]` (one per team); each `Commander` owns its `Weapon` (magazine, reload), `Mover`, `AIBrain` (+ coach), facing and `targetMode` | Built from the fixed `player` + `bot` fields; `m.commander` / `m.player` / `m.bot` are used in about 15 places |
| Shared team state | `points[team]`, `stats[team]` (Paint ATK / Tile HP), `loadouts[team]`, `EquipmentSystem.slotsUsed(team)`, territory counts | Loadout holds ONE handheld per team; it should be one per human |
| Slots never counted for people | `EquipmentSystem` counts only deployed equipment | Already right |
| Who fired / earned | Projectiles carry `by` (commander index) and `src` (equipment uid) since v0.3.31 | Use `by` for per-human stats |
| Drawing humans | `HumanUnits.build` makes one `HumanCharacter` per commander, looks from one global setting (player / opponent, pregnant, belly) | The look should come from each human's own roster entry |
| Robot models | `ModelLibrary.createUnit` (kept for companions) | The robot commanders become the companions' bodies |
| Input / camera / HUD | Joystick, FIRE, camera follow, ammo bar and reload ring all read `m.player` / `m.commander` | They should read "the controlled human" |

## Proposed design

### 1. A roster, decided before the match (`MatchOptions.roster`)

```ts
interface HumanSlot {
  id: string;                      // 'o1', 'o2', 'l1', 'l2'
  team: TeamId;
  look: { character: 'mary' | 'john'; outfit: string; pregnant: boolean; belly: number };
  handheld: string;                // weapon id (locked at the start, like today's loadout)
  controller: 'player' | 'ai';     // who drives it at the start
  companion: CompanionSlot;
}
interface CompanionSlot { id: string; model: string; role: 'paint' | 'defend' | 'supply' | 'repair' }
```

- 1v1 = one `HumanSlot` per team; 2v2 = two.
- The team's `Loadout` keeps the shared parts (Paint ATK level, Tile HP level, income). The weapon moves into each `HumanSlot`.
- A match with no roster builds today's 1v1 exactly. All existing tests keep working unchanged.

### 2. Match keeps a list, not singletons

- `commanders` becomes the roster's humans, and each `Commander` gets `slot: HumanSlot`.
- `controlled[team]` is the index of the human the player is driving. Today's fields stay as getters for the controlled human, so old code keeps working until it's moved over:
  - `m.player`
  - `m.commander`
- `switchControl(team, index)`:
  - the human the player was driving goes to `control = 'auto'`;
  - the new one takes the player's control mode;
  - the AI brain is reset so it doesn't carry on the old plan.
- The coach coordinates a team's humans so they don't paint the same patch: it gives each a lane (left / right, or front / back). This uses the existing play caller.

### 3. Companions (a new `Companion` actor, no slots)

- Not `Equipment`, so `slotsUsed` never sees them.
- Move like characters (same collision, same `pushOut` around equipment) and follow their human at a distance.
- Roles plug in later, one at a time:

| Role | What it does |
|---|---|
| Paint | Its own small paint gun |
| Defend | Stands between its human and enemy turrets |
| Supply | Refills its human's magazine (the reload-at-base idea) |
| Repair | Restores friendly equipment HP. Shown as the reserved **green** floating number |

- Whether companions can be damaged is a separate decision (humans can't be).

### 4. Rendering

- `HumanUnits` makes one character per `HumanSlot` with that slot's own look, replacing the global player/opponent setting.
- Companions use the robot GLBs and `animateUnit`, which are already kept for this.
- Cost check, measured in the character preview:
  - 2v2 = 4 humans, about 30 draw calls near or 22 far;
  - 4 robot companions add about 11 draw calls each.
  - That's fine on a phone at the far model (fit zoom).

### 5. Input, camera and HUD

- Joystick, FIRE, aim, the ammo bar and the reload ring follow the controlled human.
- A **Switch** button (and a key) swaps humans; the camera eases to the new one.
- A small roster strip shows both humans' ammo and reload, plus each companion's state.

## Suggested build order (each step its own version, tested on the phone)

1. Roster data + `controlled` index; 1v1 unchanged. Only plumbing.
2. Per-human looks in `HumanUnits`, still 1v1.
3. 2v2 humans: two per team, AI drives both, then switching control, then the coach giving each human a lane.
4. Companions that only follow (robot models), no slots.
5. Companion roles, one at a time: paint → supply → repair → defend.
6. Balance pass: 2v2 paints about twice as fast, but energy and slots are shared. Check energy income, match length and the 51 % rule.

## Questions to decide before building

1. In 2v2, should the team's passive energy stay at 1/s, or grow with the team size?
2. Are companions immune like humans, or can they be damaged and knocked out for a while?
3. Should switching humans have a cooldown?
4. Can the player give a companion orders, or is it AI-only?
5. In 2v2 against the computer, is the opponent team two AIs with their own coach (same rules as you)?
