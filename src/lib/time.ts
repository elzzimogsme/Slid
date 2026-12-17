/** All reward/quest periods use UTC so they are identical for every server instance. */
export function dayKey(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(key: string, n: number): string {
  const d = new Date(`${key}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return dayKey(d);
}

/** ISO-8601 week key, e.g. 2026-W51. Weeks start Monday 00:00 UTC. */
export function weekKey(d: Date = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function monthKey(d: Date = new Date()): string {
  return d.toISOString().slice(0, 7);
}

export function periodKey(period: 'daily' | 'weekly' | 'monthly', d: Date = new Date()): string {
  return period === 'daily' ? dayKey(d) : period === 'weekly' ? weekKey(d) : monthKey(d);
}

/** Milliseconds until the current period resets. */
export function msUntilReset(period: 'daily' | 'weekly', now: Date = new Date()): number {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  if (period === 'weekly') {
    const dow = now.getUTCDay() || 7; // Mon=1..Sun=7
    next.setUTCDate(next.getUTCDate() + (7 - dow));
  }
  return next.getTime() - now.getTime();
}
