// ============================================================================
// farmBot.ts -- THE FIRST FARMING BOT, DESIGNED (v0.3.119, TOTL card C1.4 "Environment & Art", PREVIEW).
//
// Joshua's brief: "the first multipurpose bot (about 0.9-1.2 m tall, friendly, wheeled or hovering, a tool arm and a
// harvest bin, cream/graphite body with team-colour neon trim parameter 'orange' | 'lettuce'), low-poly, shared
// materials, named child parts for simple animation (body, head/sensor, arm, bin, wheels)."
//
// THE LOOK (the Rev B farmhouse's language, solarpunk): a rounded cream body on a graphite four-wheeled chassis, a
// champagne neck carrying a round sensor head with a dark visor and a cyan "face" band (two eye dots: friendly), a little
// solar leaf on its head, a two-jointed champagne tool arm on its right shoulder ending in a soft gripper, and a graphite
// harvest bin with cream slats hung on its back. The team's neon (orange or lettuce green) runs round its waist, its
// wheel hubs and its bin's rim. About 1.05 m tall.
//
// FOR ANIMATION, its named parts (each a Group whose origin is its pivot):
//   body      everything above the wheels (bob it while it drives)
//   head      the sensor head, pivoting on its neck (turn it to look; tilt it)
//   arm       the shoulder (swing it up and down); inside it `forearm` (the elbow) and `tool` (the gripper's wrist)
//   bin       the harvest bin on its back (tip it back to empty it: its pivot is its lower front edge, rotation.x < 0)
//   wheels    a group of the four wheels, each named wheel_fl / wheel_fr / wheel_rl / wheel_rr (spin them about x)
// COST: about 4,000 triangles; some 50 small meshes (to be merged per part, by material, when bots go into the game);
// 8 materials SHARED by every bot of a team (made once: `farmBotMaterials`); no textures;
// no lights (the neon is emissive); no shadows cast unless the caller asks.
// ============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** A bot's team: its neon trim. */
export type BotTeam = 'orange' | 'lettuce';

/** THE TEAMS' NEON (as farmScene.ts TEAM_ACCENT: the concept art's orange and the lettuce green). */
const TEAM_NEON: Readonly<Record<BotTeam, number>> = { orange: 0xff841d, lettuce: 0x5cff4a };

/** The bot's materials, one set per team, shared by every bot of that team. */
export interface FarmBotMaterials {
  readonly cream: THREE.MeshStandardMaterial;
  readonly graphite: THREE.MeshStandardMaterial;
  readonly champagne: THREE.MeshStandardMaterial;
  readonly rubber: THREE.MeshStandardMaterial;
  readonly visor: THREE.MeshStandardMaterial;
  readonly cyan: THREE.MeshStandardMaterial;
  readonly team: THREE.MeshStandardMaterial;
  /** the harvest in its bin: oranges (Team Orange) or lettuce (Team Lettuce) */
  readonly harvest: THREE.MeshStandardMaterial;
}
const made = new Map<BotTeam, FarmBotMaterials>();

/** The shared materials of a team's bots (made the first time). */
export function farmBotMaterials(team: BotTeam): FarmBotMaterials {
  const had = made.get(team);
  if (had) return had;
  const glow = (c: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.15), emissive: c, emissiveIntensity: 1, roughness: 0.4 });
  const m: FarmBotMaterials = {
    cream: new THREE.MeshStandardMaterial({ name: 'bot cream', color: 0xf3ecdd, roughness: 0.42, metalness: 0.05 }),
    graphite: new THREE.MeshStandardMaterial({ name: 'bot graphite', color: 0x2c3038, roughness: 0.45, metalness: 0.55 }),
    champagne: new THREE.MeshStandardMaterial({ name: 'bot champagne', color: 0xcdb88f, roughness: 0.35, metalness: 0.7 }),
    rubber: new THREE.MeshStandardMaterial({ name: 'bot rubber', color: 0x1d2227, roughness: 0.9 }),
    visor: new THREE.MeshStandardMaterial({ name: 'bot visor', color: 0x0d1f2c, roughness: 0.15, metalness: 0.3 }),
    cyan: glow(0x16c9ef),
    team: glow(TEAM_NEON[team]),
    harvest: team === 'orange' ? new THREE.MeshStandardMaterial({ name: 'bot oranges', color: 0xf28a1c, roughness: 0.6 }) : new THREE.MeshStandardMaterial({ name: 'bot lettuce', color: 0x6fbf3a, roughness: 0.8, flatShading: true }),
  };
  m.cyan.name = 'bot cyan'; m.team.name = `bot ${team}`;
  made.set(team, m);
  return m;
}
/** Let go of every bot material made (when no bot is left in any scene). */
export function disposeFarmBotMaterials(): void {
  for (const m of made.values()) for (const x of Object.values(m)) (x as THREE.Material).dispose();
  made.clear();
}

/** A mesh of `g` in `material`, placed at (x, y, z), named. */
function part(g: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, name = ''): THREE.Mesh {
  const mesh = new THREE.Mesh(g, material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  return mesh;
}
const rbox = (w: number, h: number, d: number, r: number): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 1, r);

/**
 * MAKES A FARMING BOT for a team: +z its front, standing on y 0, about 1.05 m tall. Its parts are named (above) for
 * simple animation. Its geometry is its own (dispose it with the bot); its materials are the team's shared set.
 */
export function makeFarmBot(team: BotTeam = 'orange'): THREE.Group {
  const M = farmBotMaterials(team);
  const bot = new THREE.Group();
  bot.name = `farm bot ${team}`;

  // ---- THE WHEELS: four chunky rubber tyres with champagne hubs and a team-neon ring ------------------------------
  const R = 0.14, wheels = new THREE.Group();
  wheels.name = 'wheels';
  const tyre = new THREE.CylinderGeometry(R, R, 0.1, 14);
  tyre.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.075, 0.075, 0.112, 10);
  hub.rotateZ(Math.PI / 2);
  const ring = new THREE.TorusGeometry(0.1, 0.008, 3, 16);
  ring.rotateY(Math.PI / 2);
  for (const [name, x, z] of [['wheel_fl', 0.25, 0.2], ['wheel_fr', -0.25, 0.2], ['wheel_rl', 0.25, -0.2], ['wheel_rr', -0.25, -0.2]] as const) {
    const w = new THREE.Group();
    w.name = name;
    w.position.set(x, R, z);
    w.add(part(tyre, M.rubber), part(hub, M.champagne), part(ring, M.team, Math.sign(x) * 0.057, 0, 0));
    wheels.add(w);
  }
  bot.add(wheels);

  // ---- THE BODY: a graphite chassis, a rounded cream torso, the team's neon round its waist, a cyan chest light --------
  const body = new THREE.Group();
  body.name = 'body';
  body.position.y = R;
  bot.add(body);
  body.add(part(rbox(0.46, 0.12, 0.56, 0.04), M.graphite, 0, 0.06, 0, 'chassis'));
  body.add(part(rbox(0.5, 0.36, 0.46, 0.12), M.cream, 0, 0.33, 0, 'torso'));
  body.add(part(rbox(0.52, 0.025, 0.48, 0.012), M.team, 0, 0.19, 0, 'waist light'));
  body.add(part(rbox(0.44, 0.06, 0.42, 0.03), M.graphite, 0, 0.52, 0, 'shoulders'));
  // (the chest: a dark panel with a cyan status bar and three little team dots)
  body.add(part(rbox(0.26, 0.13, 0.02, 0.01), M.visor, 0, 0.35, 0.232, 'chest panel'));
  body.add(part(new THREE.BoxGeometry(0.18, 0.018, 0.01), M.cyan, 0, 0.38, 0.243));
  const dot = new THREE.SphereGeometry(0.012, 6, 4);
  for (const dx of [-0.05, 0, 0.05]) body.add(part(dot, M.team, dx, 0.33, 0.243));
  // (a bumper across its front, champagne)
  body.add(part(rbox(0.5, 0.05, 0.05, 0.02), M.champagne, 0, 0.08, 0.3, 'bumper'));

  // ---- THE HEAD: a champagne neck, a round sensor head, a dark visor with a cyan face band and two eyes, a solar leaf --
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.55, 0.02);
  body.add(head);
  head.add(part(new THREE.CylinderGeometry(0.035, 0.045, 0.12, 8), M.champagne, 0, 0.06, 0, 'neck'));
  const skull = new THREE.SphereGeometry(0.15, 16, 10);
  skull.scale(1.15, 0.85, 1);
  head.add(part(skull, M.cream, 0, 0.2, 0, 'sensor dome'));
  const visor = new THREE.SphereGeometry(0.152, 16, 4, Math.PI / 2 - Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.36, Math.PI * 0.26);
  visor.scale(1.15, 0.85, 1);
  head.add(part(visor, M.visor, 0, 0.2, 0.003, 'visor'));
  const eye = new THREE.SphereGeometry(0.022, 8, 6);
  eye.scale(1, 1.25, 0.5);
  for (const dx of [-0.055, 0.055]) head.add(part(eye, M.cyan, dx, 0.205, 0.138, 'eye'));
  const band = new THREE.TorusGeometry(0.172, 0.006, 3, 24);
  band.rotateX(Math.PI / 2);
  band.scale(1, 1, 0.88);
  head.add(part(band, M.team, 0, 0.14, 0, 'head ring'));
  // (an antenna with a solar leaf on it: the solarpunk touch)
  head.add(part(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), M.champagne, -0.07, 0.36, -0.03, 'antenna'));
  const leaf = new THREE.BoxGeometry(0.11, 0.008, 0.07);
  leaf.rotateZ(0.35);
  head.add(part(leaf, M.visor, -0.09, 0.43, -0.03, 'solar leaf'));
  head.add(part(new THREE.SphereGeometry(0.014, 6, 4), M.cyan, -0.07, 0.42, -0.03, 'antenna light'));

  // ---- THE TOOL ARM on its right shoulder: upper arm, elbow, forearm, a wrist with a soft two-finger gripper --------
  const arm = new THREE.Group();
  arm.name = 'arm';
  arm.position.set(-0.29, 0.46, 0.06);
  arm.rotation.x = -0.35;
  body.add(arm);
  arm.add(part(new THREE.SphereGeometry(0.055, 10, 6), M.graphite, 0, 0, 0, 'shoulder joint'));
  const upper = rbox(0.06, 0.07, 0.26, 0.025);
  upper.translate(0, 0, 0.13);
  arm.add(part(upper, M.champagne, 0, 0, 0, 'upper arm'));
  const forearm = new THREE.Group();
  forearm.name = 'forearm';
  forearm.position.set(0, 0, 0.26);
  forearm.rotation.x = 0.9;
  arm.add(forearm);
  forearm.add(part(new THREE.SphereGeometry(0.04, 8, 6), M.graphite, 0, 0, 0, 'elbow'));
  const lower = rbox(0.05, 0.055, 0.22, 0.02);
  lower.translate(0, 0, 0.11);
  forearm.add(part(lower, M.cream, 0, 0, 0, 'forearm shell'));
  forearm.add(part(new THREE.BoxGeometry(0.052, 0.008, 0.14), M.team, 0, 0.03, 0.11, 'forearm light'));
  const tool = new THREE.Group();
  tool.name = 'tool';
  tool.position.set(0, 0, 0.23);
  forearm.add(tool);
  tool.add(part(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 10).rotateX(Math.PI / 2), M.graphite, 0, 0, 0, 'wrist'));
  tool.add(part(new THREE.TorusGeometry(0.036, 0.006, 3, 14), M.cyan, 0, 0, 0.021, 'wrist light'));
  const finger = rbox(0.018, 0.022, 0.09, 0.008);
  finger.translate(0, 0, 0.045);
  for (const s of [-1, 1]) {
    const f = part(finger, M.champagne, s * 0.022, 0, 0.02, s < 0 ? 'finger_l' : 'finger_r');
    f.rotation.y = s * 0.18;
    tool.add(f);
  }

  // ---- THE HARVEST BIN on its back: graphite tub, cream slats, the team's neon round its rim ------------------------
  const bin = new THREE.Group();
  bin.name = 'bin';
  // (hung on its back over the chassis's tail; its pivot its lower FRONT edge, against the body: turned about x by a
  //  negative angle it tips back and empties)
  bin.position.set(0, 0.13, -0.23);
  body.add(bin);
  const W = 0.42, H = 0.24, D = 0.24;
  bin.add(part(rbox(W, 0.03, D, 0.012), M.graphite, 0, 0.015, -D / 2, 'bin floor'));
  for (const [w, d, x, z] of [[W, 0.025, 0, -0.0125], [W, 0.025, 0, -D + 0.0125], [0.025, D, -W / 2 + 0.0125, -D / 2], [0.025, D, W / 2 - 0.0125, -D / 2]] as const) {
    bin.add(part(rbox(w, H, d, 0.01), M.graphite, x, H / 2, z, 'bin wall'));
  }
  for (const y of [0.08, 0.15]) bin.add(part(new THREE.BoxGeometry(W - 0.04, 0.03, 0.006), M.cream, 0, y, -D - 0.002, 'bin slat'));
  bin.add(part(rbox(W + 0.02, 0.018, D + 0.02, 0.008), M.team, 0, H + 0.005, -D / 2, 'bin rim'));
  // (a little harvest in it: three oranges or two lettuce heads, by team)
  if (team === 'orange') {
    const fruit = new THREE.IcosahedronGeometry(0.05, 1);
    for (const [x, z] of [[-0.1, -0.08], [0.02, -0.14], [0.11, -0.09]] as const) bin.add(part(fruit, M.harvest, x, H - 0.03, z, 'harvest'));
  } else {
    const head2 = new THREE.IcosahedronGeometry(0.075, 0);
    head2.scale(1, 0.7, 1);
    for (const [x, z] of [[-0.08, -0.12], [0.08, -0.12]] as const) bin.add(part(head2, M.harvest, x, H - 0.03, z, 'harvest'));
  }

  bot.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  return bot;
}
