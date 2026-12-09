/* =====================================================================
   Team Orange vs Team Lettuce — GAME CONFIG
   ---------------------------------------------------------------------
   Every gameplay number lives here, in one place. The design doc is the
   authority: if a number here disagrees with the doc, the doc wins.

   Nothing in this file touches the page (no DOM, no canvas), so it can
   be copied into the TypeScript / Three.js version later as-is.
   ===================================================================== */
window.TOVL = window.TOVL || {};

/* Build version. Bump the last number on every update you test. */
TOVL.VERSION = '0.2.1';

/* Team ids stored in the tile grid. 0 = nobody owns the tile. */
TOVL.TEAM = Object.freeze({ NEUTRAL: 0, ORANGE: 1, LETTUCE: 2 });

TOVL.CONFIG = {
  /* The whole room in "world pixels" (portrait). */
  room: { width: 1024, height: 1920 },

  /* The paintable grid inside the room.
     60 columns x 128 rows of 14 px tiles = 840 x 1792 px.
     originX/originY = where the grid's top-left corner sits in the room,
     leaving a 92 px border left/right and 64 px top/bottom for walls. */
  grid: { cols: 60, rows: 128, tile: 14, originX: 92, originY: 64 },

  /* Match timing. The simulation runs at a fixed 30 steps per second no
     matter how fast the phone draws frames, so results are the same on
     every device. */
  match: {
    defaultDuration: 420, // seconds (7 minutes)
    stepHz: 30,           // fixed simulation steps per second
    maxCatchUpSteps: 8    // if the phone stalls, don't run hundreds of steps at once
  },

  /* Tile HP every tile starts with (ATK/HP upgrades come in Step 3). */
  tile: { startHp: 1 },

  /* Battle points — Step 1 only DISPLAYS these. Income starts in Step 3. */
  points: { start: 5, cap: 20 },

  /* Bases sit near the bottom of each team's half.
     Positions are in TILES: col/row of the top-left corner, w x h size. */
  bases: [
    { team: 1, col: 12, row: 119, w: 6, h: 5 }, // Team Orange (left half: cols 0-29)
    { team: 2, col: 42, row: 119, w: 6, h: 5 }  // Team Lettuce (right half: cols 30-59)
  ],

  /* Where the commander stands at the start: this many rows above its base. */
  commander: { rowsAboveBase: 4, radius: 17 },

  /* Camera. zoom 1 = the whole room fits on screen ("Fit").
     maxTileScreenPx caps zoom-in so one tile is at most this many screen
     pixels wide; minMaxZoom makes sure you can always zoom at least 2.5x. */
  camera: {
    maxTileScreenPx: 18,
    minMaxZoom: 2.5,
    buttonStep: 1.5,  // + / - buttons multiply zoom by this
    wheelStep: 1.12,  // mouse wheel notch
    followSpeed: 8,   // how quickly the camera glides to the commander
    padding: 6,       // screen px of breathing room around the fitted room
    /* v0.2.1: on a portrait screen the whole room is only ~3 px per tile,
       so a match STARTS zoomed until the territory grid's width fills the
       arena box (about 6-7 px per tile), centred on your commander.
       The Fit button still shows the whole room. Set to false to always
       start at Fit. */
    startAtGridWidthInPortrait: true
  }
};

/* ---------------------------------------------------------------------
   WEAPON STATS (design doc "Auto weapons" + "Player character and sniper").
   These are UNDECIDED starting values for tuning on your iPhone.
   Weapons go live in Step 4; the developer menu can edit them already.
   --------------------------------------------------------------------- */
TOVL.WEAPON_DEFAULTS = {
  sniper:    { name: 'Sniper (player)', cost: 0, hp: 100, damage: 60, fireEvery: 2.5 },
  rapidGun:  { name: 'Rapid Gun',       cost: 3, hp: 80,  damage: 8,  fireEvery: 0.25 },
  cannon:    { name: 'Cannon',          cost: 5, hp: 150, damage: 30, fireEvery: 3 },
  buzzSaw:   { name: 'Buzz Saw',        cost: 4, hp: 60,  damage: 40, fireEvery: 0 },
  minions:   { name: 'Minion Squad',    cost: 4, hp: 30,  damage: 6,  fireEvery: 0.5 },
  shieldWall:{ name: 'Shield Wall',     cost: 3, hp: 250, damage: 0,  fireEvery: 0 }
};

/* Load any developer-menu edits on top of the defaults. */
TOVL.loadWeapons = function () {
  let overrides = {};
  try { overrides = JSON.parse(localStorage.getItem('tovl-weapon-overrides') || '{}') || {}; } catch (e) {}
  const out = {};
  for (const id in TOVL.WEAPON_DEFAULTS) out[id] = { ...TOVL.WEAPON_DEFAULTS[id], ...(overrides[id] || {}) };
  return out;
};
TOVL.WEAPONS = TOVL.loadWeapons();
