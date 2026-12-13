/* =====================================================================
   Match snapshot (v0.3.45) — freeze a whole match and bring it back.

   Leaving the app mid-match saves EVERYTHING (tiles, units, shots in the
   air, both characters with their movement, weapon and AI, energy, the
   timer, the bot's plans and the random generator) so it carries on
   exactly where it froze.

   How: one general walk over the match's objects. Each object is written
   once with an id; every other place that points at it writes {$r: id}, so
   shared and circular links (the equipment system knows its match, the
   spatial hash is keyed by entities…) come back as the SAME object.
   Class instances record their class name and are rebuilt with that
   class's prototype (no constructor runs). Typed arrays, Maps and Sets are
   kept. Functions can't be saved: a class with an afterRestore() method
   rebuilds them (Match: the random generator, end listeners).

   Every class that can be inside a match must be in CLASSES — saving one
   that isn't throws, so a new class can't be silently lost (tested).
   ===================================================================== */
import { Match } from './match';
import { AIController } from './ai';
import { Commander } from './commander';
import { Pace } from '../input/pace';
import { HeroineVitals } from '../vitals/heroineVitals';
import { SimBodyTurn } from './simBodyTurn';
import { EquipmentAI } from './equipAI';
import { EquipmentSystem } from './equipment';
import { TileGrid } from './grid';
import { Perlin } from './noise';
import { PatternState } from './patterns';
import { Coach } from './plays';
import { ShotShare } from './shotShare';
import { SpatialHash } from './spatial';
import { Weapon } from './weapon';
import { Tower } from './tower';
import { TurnSmoother } from '../characters/turnSmoother';
import { GameClock } from './gameClock';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctor = { prototype: any; name: string };
const CLASSES: Record<string, Ctor> = {
  Match, AIController, Commander, EquipmentAI, EquipmentSystem, TileGrid, Perlin,
  PatternState, Coach, ShotShare, SpatialHash, Weapon, TurnSmoother, Tower, Pace, HeroineVitals, SimBodyTurn, GameClock
};
const NAME_OF = new Map<object, string>(Object.entries(CLASSES).map(([n, c]) => [c.prototype, n]));

/** Fields not worth saving: rebuilt empty on load. */
const TRANSIENT: Record<string, Record<string, () => unknown>> = {
  EquipmentSystem: { trapCache: () => new Map() },
  Match: { endListeners: () => [] },
  // v0.3.99 her training is the device's (vitals/trainingKeeper.ts), not the match's: attached again by the game on load
  HeroineVitals: { trainedBy: () => null }
};

const TYPED: Record<string, { new (b: ArrayBuffer): ArrayBufferView }> = {
  Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, Uint8ClampedArray
};

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Freeze an object graph (normally a Match) into a JSON string. */
export function snapshot(root: object): string {
  const ids = new Map<object, number>();
  let next = 1;
  const enc = (v: unknown): unknown => {
    if (v === undefined) return { $u: 1 };
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
    if (typeof v === 'function') return { $f: 1 };
    if (typeof v !== 'object') throw new Error(`snapshot: can't save a ${typeof v}`);
    const seen = ids.get(v);
    if (seen) return { $r: seen };
    const id = next++;
    ids.set(v, id);
    if (Array.isArray(v)) return { $i: id, $a: v.map(enc) };
    if (ArrayBuffer.isView(v)) {
      const name = v.constructor.name;
      if (!TYPED[name]) throw new Error(`snapshot: unknown typed array ${name}`);
      return { $i: id, $t: name, d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    }
    if (v instanceof Map) return { $i: id, $m: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    if (v instanceof Set) return { $i: id, $s: [...v].map(enc) };
    const proto = Object.getPrototypeOf(v);
    const cls = proto === Object.prototype || proto === null ? null : NAME_OF.get(proto);
    if (proto !== Object.prototype && proto !== null && !cls) throw new Error(`snapshot: class ${proto?.constructor?.name} isn't registered in src/sim/snapshot.ts`);
    const skip = cls ? TRANSIENT[cls] : undefined;
    const f: Record<string, unknown> = {};
    for (const k of Object.keys(v)) if (!skip || !(k in skip)) f[k] = enc((v as Record<string, unknown>)[k]);
    return cls ? { $i: id, $c: cls, f } : { $i: id, $o: f };
  };
  return JSON.stringify({ v: 1, root: enc(root) });
}

/** Bring a frozen graph back. Every rebuilt object with afterRestore() has it called (deepest first). */
export function restore<T>(json: string): T {
  const data = JSON.parse(json);
  if (data?.v !== 1) throw new Error('snapshot: unknown save format');
  const byId = new Map<number, unknown>();
  const after: { afterRestore(): void }[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dec = (x: any): unknown => {
    if (x === null || typeof x !== 'object') return x;
    if ('$u' in x) return undefined;
    if ('$n' in x) return Number(x.$n);
    if ('$f' in x) return undefined;
    if ('$r' in x) {
      if (!byId.has(x.$r)) throw new Error('snapshot: broken link');
      return byId.get(x.$r);
    }
    const id = x.$i as number;
    if ('$a' in x) { const a: unknown[] = []; byId.set(id, a); for (const e of x.$a) a.push(dec(e)); return a; }
    if ('$t' in x) {
      const bytes = unb64(x.d), T = TYPED[x.$t];
      const t = new T(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      byId.set(id, t); return t;
    }
    if ('$m' in x) { const m = new Map(); byId.set(id, m); for (const [k, v] of x.$m) m.set(dec(k), dec(v)); return m; }
    if ('$s' in x) { const s = new Set(); byId.set(id, s); for (const e of x.$s) s.add(dec(e)); return s; }
    if ('$c' in x) {
      const C = CLASSES[x.$c];
      if (!C) throw new Error(`snapshot: unknown class ${x.$c}`);
      const o = Object.create(C.prototype);
      byId.set(id, o);
      for (const k of Object.keys(x.f)) o[k] = dec(x.f[k]);
      for (const [k, make] of Object.entries(TRANSIENT[x.$c] ?? {})) o[k] = make();
      if (typeof o.afterRestore === 'function') after.push(o);
      return o;
    }
    const o: Record<string, unknown> = {};
    byId.set(id, o);
    for (const k of Object.keys(x.$o)) o[k] = dec(x.$o[k]);
    return o;
  };
  const root = dec(data.root) as T;
  for (const o of after.reverse()) o.afterRestore();
  return root;
}
