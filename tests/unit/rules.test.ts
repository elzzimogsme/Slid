import { describe, expect, it } from 'vitest';
import { cleanUsername, moderateText } from '@/lib/moderation';
import { levelForXp, levelProgress, xpForLevel } from '@/lib/levels';
import { addDays, dayKey, msUntilReset, weekKey } from '@/lib/time';
import { reputationBadge, reputationPoints } from '@/lib/progression';

describe('moderation', () => {
  it.each([
    'selling for $20 on paypal',
    'send btc to my wallet address',
    'add me on discord.gg/abc',
    'text me 555-123-4567',
    'visit freecoins.xyz',
    'real money trades only',
  ])('blocks %j', (t) => expect(moderateText(t, { max: 500 }).ok).toBe(false));

  it('allows normal game talk and normalises whitespace', () => {
    expect(moderateText('  gg, nice   Revuelto pull!  ', { max: 100 })).toEqual({ ok: true, text: 'gg, nice Revuelto pull!' });
  });
  it('enforces length', () => {
    expect(moderateText('x'.repeat(11), { max: 10 }).ok).toBe(false);
    expect(moderateText('hi', { max: 10, min: 3 }).ok).toBe(false);
  });
  it('validates usernames and reserves staff-like names', () => {
    expect(cleanUsername('Collector_01')).toBe('Collector_01');
    expect(cleanUsername('ab')).toBeNull();
    expect(cleanUsername('has space')).toBeNull();
    expect(cleanUsername('slid_support')).toBeNull();
    expect(cleanUsername('AdminBob')).toBeNull();
  });
});

describe('levels', () => {
  it('level n needs 100·n² XP', () => {
    expect(levelForXp(0)).toBe(0);
    expect(levelForXp(99)).toBe(0);
    expect(levelForXp(100)).toBe(1);
    expect(levelForXp(10_000)).toBe(10);
    expect(xpForLevel(5)).toBe(2500);
    expect(levelProgress(150)).toMatchObject({ level: 1, current: 50, needed: 300 });
  });
});

describe('UTC periods', () => {
  it('day and week keys', () => {
    expect(dayKey(new Date('2026-12-16T23:59:59Z'))).toBe('2026-12-16');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekKey(new Date('2026-12-16T12:00:00Z'))).toBe('2026-W51');
    expect(weekKey(new Date('2027-01-01T00:00:00Z'))).toBe('2026-W53');
  });
  it('time until reset', () => {
    expect(msUntilReset('daily', new Date('2026-12-16T23:00:00Z'))).toBe(3_600_000);
    // Wednesday 00:00 → next Monday 00:00 is 5 days
    expect(msUntilReset('weekly', new Date('2026-12-16T00:00:00Z'))).toBe(5 * 86_400_000);
  });
});

describe('reputation', () => {
  it('is never negative and increases with activity', () => {
    const base = { tradesCompleted: 0, marketSales: 0, marketPurchases: 0 };
    expect(reputationPoints(base)).toBeGreaterThanOrEqual(0);
    expect(reputationPoints({ ...base, tradesCompleted: 10 })).toBeGreaterThan(reputationPoints(base));
    expect(reputationBadge(reputationPoints(base))).toBeTruthy();
  });
});
