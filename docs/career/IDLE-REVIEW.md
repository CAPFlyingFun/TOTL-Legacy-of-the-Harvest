# Idle & offline: what Anthill Airways does, what TOTL takes (v0.3.119, Trello C1.1)

A read-only review of Joshua's Anthill Airways (CAPFlyingFun/Anthill-Airways-Dino) before building TOTL's career
economy UI. Joshua's offline rules for TOTL are fixed (Trello 00.04: 100% of the simulated net, a 12 h cap, no minimum
time away, only the last active career earns) — only presentation and helper ideas are borrowed, never those rules.

## What each Anthill Airways part does

| Part | What it does |
|---|---|
| `src/core/income.ts` — the automated-income meter | Anything that earns *without the player* (Banker ants, assistants) calls `autoCash(n)`. Cash picked up by hand never counts. The main loop drains `income.auto` each frame. |
| `homeMain.ts` / `tycoonMain.ts` `trackIncome` — the +$/min rate | Every 10 s, the drained automated cash ÷ time is blended into `save.rate` (85% old, 15% new: a smoothed rate), shown on the HUD as `+$12/min`. Below $0.02/s it reads 0 (hidden). |
| `data/config.ts` `OFFLINE` + `bonusRunMult` | Offline pays **50%** of that measured rate × time away, capped at **4 h** (upgradable to 100% / 8 h), only after **60 s** away. The classic game offers a "bonus run" mini-game that multiplies the payout ×0.75…×2 (`bonusRunMult`, shared by the card and the payment so they agree). |
| `core/save.ts` slots + `lastSeen` | Each slot has its own save; `lastSeen` is stamped on every save. Switching slots sets the old slot's `lastSeen = 0`: **paused**, so slots never stack offline income. |
| The offline flow + its card (`hud.showWelcome`) | On start (and on coming back to a hidden tab) `offerOffline(secs)` computes the payout, shows a "Welcome back" card — *"You were away 9h 12m · 4h counted at 50%"*, the amount, who worked ("Your ants kept working:") — and pays **only when Collect is tapped**. A second absence while the card is up is queued, offered after. |
| `tycoon/staff.ts`, `tycoon/upgrades.ts` — worker upgrades | Bought levels per job (up to Lv 10, each ×1.7 dearer): faster walking/working, more carried. One menu row per job: icon + name + price, "Lv 2/8" + what a level does; green-edged when affordable, dim red when not. |
| `actors/worker.ts` `CREW_LEVEL` — helper XP | Each item a helper delivers is 1 XP; levels at `20 × lv^1.6`, each +4% speed, max Lv 20. The level shows over its head ("WORKER · Lv 3") with a little "LEVEL UP". Saved per world in `save.crewXp`. |
| `world/stations.ts` — production stations | Piles regrow raw items → processors turn them into goods → counters sell them → cash piles on a pad. Helpers carry between them; only the helpers' cash feeds the idle meter. |

## What TOTL reuses or adapts — and why

- **Automated money only** (income.ts' idea): TOTL's `advance()` simulates only the bots; hand-farmed beds never earn
  offline. Already in the contract (`career/economy.ts`), so the UI only *reports* it.
- **The +$/h readout** (trackIncome): adapted. Anthill *measures* a smoothed rate because its helpers walk physically;
  TOTL's production is deterministic, so the Farm Office **computes** the steady rate from each tended bed's cycle
  (`(yield × price − seeds) ÷ ((grow + turnaround) ÷ efficiency)`), which is right from the first second, and shows the
  **last hour's** actual bot net from the ledger beside it. Per hour, not per minute: TOTL's crops take 10–60 min.
- **The welcome-back card** (showWelcome): its look and wording are reused — time counted, "capped" when it hit the
  cap, who worked, the amount, one Collect button. **Changed:** TOTL's money is already in the ledger when the card
  shows (the catch-up is one deterministic simulation with one-time ledger lines), so Collect only confirms; it never
  pays. No bonus run (`bonusRunMult` is not used): Joshua's rule is a flat 100% of net. The card also itemises
  harvests by crop and the seeds the bots paid, since TOTL pays net of supplies.
- **Slot pausing** (lastSeen = 0): already the contract's `ACTIVE_CAREER_KEY` + `pauseFor` — same idea, nothing to add.
- **Helper XP** (CREW_LEVEL): the idea is kept — bots learn from each harvest (`economyConfig.ts` `xp`) — and its
  presentation is borrowed for the Bot Dock: "Lv 2", an XP bar to the next level, the efficiency it brings, MAX at the
  top. TOTL's numbers stay in `ECONOMY.bots.xp`.
- **Upgrade rows** (staff.ts / upgrades.ts): the row style is reused for "Buy next bot" — price on the button, dimmed
  with the price still shown when it can't be afforded. Manual bot hardware upgrades are *not now* (Joshua, 00.04).
- **Stations**: not reused in this card — TOTL's beds are the stations, built by the Farm agent.
