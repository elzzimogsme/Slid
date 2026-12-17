import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PACKS, ODDS_TOTAL, formatOdds, pickByRoll, scoreForUnits, validatePackOdds } from '@/lib/catalog';
import { isRarity } from '@/lib/rarity';

const pack = (id: string) => DEFAULT_PACKS.find((p) => p.id === id)!;
const units = (packId: string, itemId: string) => pack(packId).items.find((i) => i.id === itemId)!.units;

describe('pack odds', () => {
  it.each(DEFAULT_PACKS.map((p) => [p.id, p] as const))('%s totals exactly 100%%', (_, p) => {
    expect(p.items.reduce((a, i) => a + i.units, 0)).toBe(ODDS_TOTAL);
    expect(validatePackOdds(p.items)).toEqual({ ok: true, total: ODDS_TOTAL });
  });

  it('every item has a positive integer weight, valid rarity and unique id', () => {
    const ids = new Set<string>();
    for (const p of DEFAULT_PACKS)
      for (const i of p.items) {
        expect(Number.isInteger(i.units) && i.units > 0).toBe(true);
        expect(isRarity(i.rarity)).toBe(true);
        expect(ids.has(i.id)).toBe(false);
        ids.add(i.id);
      }
  });

  it('every item image exists in /public', () => {
    // Unpublished packs are not shown yet, so their pictures are checked when they are published.
    for (const p of DEFAULT_PACKS.filter((x) => x.published)) {
      expect(existsSync(path.join(process.cwd(), 'public', p.art)), p.art).toBe(true);
      for (const i of p.items) expect(existsSync(path.join(process.cwd(), 'public', i.image)), i.image).toBe(true);
    }
  });

  it('keeps the original Apps Script Lambo odds exactly', () => {
    expect(formatOdds(units('lambo', 'lego'))).toBe('96.5000%');
    expect(formatOdds(units('lambo', 'ride'))).toBe('2.8000%');
    expect(formatOdds(units('lambo', 'rev8'))).toBe('0.6000%');
    expect(formatOdds(units('lambo', 'urus'))).toBe('0.0900%');
    expect(formatOdds(units('lambo', 'hur'))).toBe('0.0090%');
    expect(formatOdds(units('lambo', 'rev'))).toBe('0.0010%');
  });

  it('PS5 Pro pack: 100 coins, 24 items, exact drop table', () => {
    const p = pack('ps5-pro');
    expect(p.cost).toBe(100);
    expect(p.items).toHaveLength(24);
    expect(formatOdds(units('ps5-pro', 'ps5p-voucher'))).toBe('89.0000%');
    expect(formatOdds(units('ps5-pro', 'ps5p-psn-gift-e'))).toBe('5.0000%');
    expect(formatOdds(units('ps5-pro', 'ps5p-frontiers'))).toBe('1.2805%');
    expect(formatOdds(units('ps5-pro', 'ps5p-ps5pro'))).toBe('1.0000%');
    expect(formatOdds(units('ps5-pro', 'ps5p-ps5pro-30th'))).toBe('0.0100%');
    expect(formatOdds(units('ps5-pro', 'ps5p-lg77-8k'))).toBe('0.0020%');
  });
});

describe('pickByRoll', () => {
  const items = [
    { id: 'a', units: 965_000 },
    { id: 'b', units: 28_000 },
    { id: 'c', units: 7_000 },
  ];
  it('maps roll ranges cumulatively in catalog order', () => {
    expect(pickByRoll(items, 0).id).toBe('a');
    expect(pickByRoll(items, 964_999).id).toBe('a');
    expect(pickByRoll(items, 965_000).id).toBe('b');
    expect(pickByRoll(items, 992_999).id).toBe('b');
    expect(pickByRoll(items, 993_000).id).toBe('c');
    expect(pickByRoll(items, ODDS_TOTAL - 1).id).toBe('c');
  });
  it('each item wins exactly `units` rolls (exhaustive over a scaled table)', () => {
    const small = [
      { id: 'x', units: 7 },
      { id: 'y', units: 2 },
      { id: 'z', units: 1 },
    ];
    const counts: Record<string, number> = {};
    for (let r = 0; r < 10; r++) counts[pickByRoll(small, r).id] = (counts[pickByRoll(small, r).id] ?? 0) + 1;
    expect(counts).toEqual({ x: 7, y: 2, z: 1 });
  });
});

describe('formatting and scores', () => {
  it('formats odds without rounding away precision', () => {
    expect(formatOdds(1)).toBe('0.0001%');
    expect(formatOdds(ODDS_TOTAL)).toBe('100.0000%');
  });
  it('rarer items score higher', () => {
    expect(scoreForUnits(10)).toBeGreaterThan(scoreForUnits(1000));
    expect(scoreForUnits(ODDS_TOTAL)).toBeGreaterThanOrEqual(1);
  });
  it('rejects odds that do not total 100%', () => {
    expect(validatePackOdds([{ units: 999_999 }]).ok).toBe(false);
  });
});
