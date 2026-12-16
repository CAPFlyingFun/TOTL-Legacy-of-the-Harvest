// v0.3.127 (Trello 02.05-C) the clothing library brought in from GDM: every outfit complete in its own folder, nothing
// pointing back at GDM, its previews in place, and the pieces of outfitWear.ts that are plain numbers.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readTable } from '../src/characters/outfits/outfitWear';
import { sizeText } from '../src/characters/outfits/outfitCatalog';

const DIR = join(process.cwd(), 'public/clothing');
const catalog = JSON.parse(readFileSync(join(DIR, 'catalog.json'), 'utf8')) as { outfits: { name: string; body: string; folder: string; palette: boolean; twoTone: boolean; bytes: number; files: string[]; previews: string[] }[] };

describe('the clothing library in TOTL', () => {
  it('45 outfits: 41 hers, 4 his', () => {
    expect(catalog.outfits).toHaveLength(45);
    expect(catalog.outfits.filter((o) => o.body === 'female')).toHaveLength(41);
    expect(catalog.outfits.filter((o) => o.body === 'male')).toHaveLength(4);
  });
  it('every outfit has every file it names, in its own folder (copy_outfit.py: nothing at GDM paths)', () => {
    for (const o of catalog.outfits) {
      const info = JSON.parse(readFileSync(join(DIR, o.folder, 'outfit.json'), 'utf8'));
      for (const [name, ref] of Object.entries(info.pictures) as [string, { file?: string; gdm?: string }][]) {
        expect(ref.gdm, `${o.folder} ${name}`).toBeUndefined();
        expect(existsSync(join(DIR, o.folder, ref.file!)), `${o.folder} ${ref.file}`).toBe(true);
      }
      expect(existsSync(join(DIR, o.folder, info.appearance.skinMask))).toBe(true);
      if (info.palette) expect(existsSync(join(DIR, o.folder, info.palette.mask))).toBe(true);
      if (info.twoTone?.edges) { expect(info.twoTone.edges.gdm).toBeUndefined(); expect(existsSync(join(DIR, o.folder, info.twoTone.edges.file))).toBe(true); }
      if (info.gear) expect(existsSync(join(DIR, o.folder, info.gear.file))).toBe(true);
      expect(o.palette).toBe(!!info.palette);
      expect(o.twoTone).toBe(!!info.twoTone);
    }
  });
  it('the size shown is what downloading it costs (its own files, not its previews)', () => {
    for (const o of catalog.outfits) {
      expect(o.files.some((f) => f.startsWith('previews/'))).toBe(false);
      expect(o.bytes).toBe(o.files.reduce((n, f) => n + statSync(join(DIR, o.folder, f)).size, 0));
    }
  });
  it('every outfit has its preview from the front (shipped with the game)', () => {
    for (const o of catalog.outfits) {
      expect(o.previews).toContain('previews/worn-front.jpg');
      for (const p of o.previews) expect(existsSync(join(DIR, o.folder, p)), `${o.folder} ${p}`).toBe(true);
    }
    const shipped = catalog.outfits.reduce((n, o) => n + o.previews.reduce((m, p) => m + statSync(join(DIR, o.folder, p)).size, 0), 0);
    expect(shipped).toBeLessThan(3e6);
  });
  it('team colours: Mary M1-M3 and John\'s black suit only', () => {
    expect(catalog.outfits.filter((o) => o.palette).map((o) => o.folder).sort()).toEqual([
      'Female/ARCH-Research-Suit-M1', 'Female/Stealth-Operative-M3', 'Female/Subterranean-Explorer-M2', 'Male/Black-Suit-Any-Colour',
    ]);
  });
  it('the two tones\' line read between belly keys, held past the ends', () => {
    const t: [number, number][] = [[0, 0.16], [50, 0.16], [100, 0.18], [200, 0.18]];
    expect(readTable(t, -10)).toBe(0.16);
    expect(readTable(t, 75)).toBeCloseTo(0.17, 6);
    expect(readTable(t, 250)).toBe(0.18);
  });
  it('sizes read as a person would', () => {
    expect(sizeText(2_412_345)).toBe('2.4 MB');
    expect(sizeText(52_000)).toBe('52 KB');
  });
});

import { OUTFIT_ROLES, armedPiece, roleOf } from '../src/characters/outfits/outfitRoles';
describe('v0.3.129 which outfits TOTL offers, and where', () => {
  it('offers the six casuals at home and the three A.R.C.H. suits (his engineer suit) in combat, all in the library', async () => {
    const { existsSync } = await import('node:fs');
    const roles = Object.entries(OUTFIT_ROLES);
    expect(roles.filter(([f, r]) => f.startsWith('Female/') && r.role === 'home')).toHaveLength(6);
    expect(roles.filter(([f, r]) => f.startsWith('Female/') && r.role === 'combat')).toHaveLength(3);
    expect(roles.filter(([f, r]) => f.startsWith('Male/') && r.role === 'combat')).toHaveLength(1);
    for (const [f, r] of roles) {
      expect(existsSync(`public/clothing/${f}/outfit.json`), f).toBe(true);
      expect(r.title, f).not.toMatch(/casual m\d|gdm|\(/i);
    }
    expect(roleOf('Female/Gold-Catsuit-Low-Neck')).toBeNull();   // (hidden: kept in the repo)
  });
  it('leaves the belt, holsters and pouches at home, never the boots or sneakers', () => {
    for (const n of ['belt-and-straps', 'holster-left', 'holster-right', 'clip-pouches']) expect(armedPiece(n), n).toBe(true);
    for (const n of ['boot-foot-left', 'boot-shaft-right', 'sneakerL-plain+sneakerR-plain', 'sneakerL-pictured+sneakerR-pictured']) expect(armedPiece(n), n).toBe(false);
  });
});
