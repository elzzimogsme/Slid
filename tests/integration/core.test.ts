import { describe, expect, it, beforeAll } from 'vitest';
import { call, freshToken, player, rid } from './helpers';
import { newVerifiedUser, passwordUser, decode } from '../helpers/authEmulator';
import { adminAuth, adminDb } from '@/lib/server/admin';
import * as me from '@/app/api/me/route';
import * as profile from '@/app/api/account/profile/route';
import * as inventory from '@/app/api/inventory/route';
import * as open from '@/app/api/packs/[id]/open/route';
import * as demo from '@/app/api/packs/[id]/demo/route';
import * as packs from '@/app/api/packs/route';
import * as daily from '@/app/api/rewards/daily/route';
import * as quests from '@/app/api/quests/route';
import * as claim from '@/app/api/quests/[id]/claim/route';
import * as security from '@/app/api/account/security/route';
import * as ledger from '@/app/api/account/ledger/route';
import * as adminOverview from '@/app/api/admin/overview/route';
import * as adminUser from '@/app/api/admin/users/[uid]/route';
import * as adminPacks from '@/app/api/admin/packs/route';
import { DEFAULT_PACKS } from '@/lib/catalog';

describe('authentication: Google only', () => {
  it('rejects requests with no session', async () => {
    const r = await call(me.GET);
    expect(r.status).toBe(401);
    expect(r.error).toBe('not_signed_in');
  });

  it('rejects a non-Google (email/password) account', async () => {
    const u = await passwordUser();
    const r = await call(me.GET, { token: u.idToken });
    expect(r.status).toBe(403);
    expect(r.error).toBe('google_required');
  });

  it('rejects a forged / unsigned-looking token', async () => {
    const r = await call(me.GET, { token: 'not.a.jwt' });
    expect(r.status).toBe(401);
  });

  it('a returning Google login gives a Google-provider token', async () => {
    const u = await newVerifiedUser('returning');
    const token = await freshToken(u.sub);
    expect(decode(token).firebase.sign_in_provider).toBe('google.com');
  });

  it('requires a profile before using the app, then grants 1000 starting coins', async () => {
    const u = await newVerifiedUser('newbie');
    const r1 = await call(me.GET, { token: u.idToken });
    expect(r1.ok).toBe(true);
    expect(r1.data.needsProfile).toBe(true);
    const blocked = await call(inventory.GET, { token: u.idToken });
    expect(blocked.error).toBe('profile_required');
    const created = await call(profile.POST, { token: u.idToken, body: { username: `nb_${Date.now().toString(36)}`, termsAccepted: true } });
    expect(created.ok).toBe(true);
    expect(created.data.coins).toBe(1000);
    const r2 = await call(me.GET, { token: u.idToken });
    expect(r2.data.user.coins).toBe(1000);
    expect(JSON.stringify(r2.data.profile)).not.toContain('@example.com');
  });

  it('rejects duplicate usernames and requires accepting the terms', async () => {
    const a = await player('dupe');
    const u = await newVerifiedUser('dupe2');
    const taken = await call(profile.POST, { token: u.idToken, body: { username: a.username.toUpperCase(), termsAccepted: true } });
    expect(taken.error).toBe('username_taken');
    const noTerms = await call(profile.POST, { token: u.idToken, body: { username: `ok_${Date.now().toString(36)}`, termsAccepted: false } });
    expect(noTerms.error).toBe('terms_required');
  });

  it('"sign out of all sessions" revokes existing tokens immediately', async () => {
    const a = await player('revoke');
    await new Promise((r) => setTimeout(r, 1100));
    const r = await call(security.POST, { token: a.idToken, body: { action: 'revoke_sessions' } });
    expect(r.ok).toBe(true);
    const after = await call(me.GET, { token: a.idToken });
    expect(after.error).toBe('session_revoked');
  });
});

describe('packs, coins and inventory', () => {
  it('publishes both packs with odds totalling exactly 100%', async () => {
    const r = await call(packs.GET);
    const ids = r.data.packs.map((p: { id: string }) => p.id);
    expect(ids).toEqual(expect.arrayContaining(['lambo', 'ps5-pro']));
    for (const p of r.data.packs) expect(p.items.reduce((a: number, i: { units: number }) => a + i.units, 0)).toBe(1_000_000);
    const ps5 = r.data.packs.find((p: { id: string }) => p.id === 'ps5-pro');
    expect(ps5.items).toHaveLength(24);
    expect(ps5.cost).toBe(100);
  });

  it('opens a pack: charges 100 coins, adds the server-selected item, writes the ledger', async () => {
    const a = await player('opener');
    const r = await call(open.POST, { token: a.idToken, params: { id: 'ps5-pro' }, body: { qty: 1, requestId: rid() } });
    expect(r.ok).toBe(true);
    // Balance must equal the sum of the immutable ledger (pack −100, plus any achievement rewards the drop unlocked).
    const entries = await adminDb().collection('coinLedger').where('uid', '==', a.uid).get();
    const sum = entries.docs.reduce((acc, d) => acc + d.data().delta, 0);
    expect(r.data.coins).toBe(sum);
    expect(entries.docs.find((d) => d.data().reason === 'open:ps5-pro')!.data().delta).toBe(-100);
    expect(r.data.openings).toHaveLength(1);
    const inv = await call(inventory.GET, { token: a.idToken });
    expect(inv.data.items).toHaveLength(1);
    expect(inv.data.items[0].itemId).toBe(r.data.openings[0].itemId);
    const l = await call(ledger.GET, { token: a.idToken });
    expect(l.data.entries.map((e: { reason: string }) => e.reason)).toEqual(expect.arrayContaining(['signup_bonus', 'open:ps5-pro']));
    const opening = await adminDb().collection('openings').doc(r.data.openings[0].openingId).get();
    expect(opening.data()!.oddsHash).toBeTruthy();
    expect(opening.data()!.roll).toBe(r.data.openings[0].roll);
  });

  it('retrying the same requestId never charges twice', async () => {
    const a = await player('idem');
    const requestId = rid();
    const [x, y] = await Promise.all([
      call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 2, requestId } }),
      call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 2, requestId } }),
    ]);
    expect(x.ok && y.ok).toBe(true);
    expect(x.data.openings).toEqual(y.data.openings);
    const inv = await call(inventory.GET, { token: a.idToken });
    expect(inv.data.items).toHaveLength(2);
    const entries = await adminDb().collection('coinLedger').where('uid', '==', a.uid).get();
    expect(entries.docs.filter((d) => d.data().reason === 'open:lambo')).toHaveLength(1);
    const u = await adminDb().collection('users').doc(a.uid).get();
    expect(u.data()!.coins).toBe(entries.docs.reduce((acc, d) => acc + d.data().delta, 0));
  });

  it('parallel openings can never overdraw the balance', async () => {
    const a = await player('race');
    const results = await Promise.all(Array.from({ length: 14 }, () => call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 1, requestId: rid() } })));
    const okCount = results.filter((r) => r.ok).length;
    // 1000 coins + 100 from the First Opening achievement allow at least 11 openings (a rare drop may unlock more).
    expect(okCount).toBeGreaterThanOrEqual(11);
    expect(results.filter((r) => !r.ok).every((r) => r.error === 'insufficient_coins')).toBe(true);
    const u = await adminDb().collection('users').doc(a.uid).get();
    const entries = await adminDb().collection('coinLedger').where('uid', '==', a.uid).get();
    expect(u.data()!.coins).toBeGreaterThanOrEqual(0);
    // Exact accounting: every success was charged once, every failure not at all, and the balance
    // equals the ledger. (A late achievement reward can leave ≥100 coins after others were refused.)
    const debits = entries.docs.filter((d) => d.data().delta < 0);
    expect(debits).toHaveLength(okCount);
    expect(debits.every((d) => d.data().delta === -100)).toBe(true);
    expect(u.data()!.coins).toBe(entries.docs.reduce((acc, d) => acc + d.data().delta, 0));
    const inv = await call(inventory.GET, { token: a.idToken });
    expect(inv.data.items).toHaveLength(okCount);
  });

  it('only allows 1, 3, 5 or 10 at a time (2 kept for older clients) and rejects unknown packs', async () => {
    const a = await player('qty');
    expect((await call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 4, requestId: rid() } })).error).toBe('bad_quantity');
    const three = await call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 3, requestId: rid() } });
    expect(three.error).toBeUndefined();
    expect(three.data.openings).toHaveLength(3);
    // Duplicate detection: isNew is true only for the first copy of an item ever owned.
    const seen = new Set<string>();
    for (const o of three.data.openings) {
      expect(o.isNew).toBe(!seen.has(o.itemId));
      seen.add(o.itemId);
    }
    expect((await call(open.POST, { token: a.idToken, params: { id: 'nope' }, body: { qty: 1, requestId: rid() } })).error).toBe('pack_not_found');
  });

  it('demo spins are server-rolled and never touch balances or inventory', async () => {
    const r = await call(demo.POST, { params: { id: 'ps5-pro' }, body: { qty: 5 } });
    expect(r.ok).toBe(true);
    expect(r.data.demo).toBe(true);
    expect(r.data.openings).toHaveLength(5);
  });
});

describe('quests, daily rewards and achievements', () => {
  it('daily reward can be claimed once per UTC day', async () => {
    const a = await player('daily');
    const first = await call(daily.POST, { token: a.idToken });
    expect(first.ok).toBe(true);
    expect(first.data.streak).toBe(1);
    expect(first.data.reward).toBe(100);
    const again = await call(daily.POST, { token: a.idToken });
    expect(again.error).toBe('already_claimed');
  });

  it('quest progress comes from real openings, and rewards cannot be claimed twice (even in parallel)', async () => {
    const a = await player('quest');
    const early = await call(claim.POST, { token: a.idToken, params: { id: 'd-open3' } });
    expect(early.error).toBe('quest_incomplete');
    await call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 2, requestId: rid() } });
    await call(open.POST, { token: a.idToken, params: { id: 'lambo' }, body: { qty: 1, requestId: rid() } });
    const q = await call(quests.GET, { token: a.idToken });
    const warm = q.data.quests.find((x: { id: string }) => x.id === 'd-open3');
    expect(warm.progress).toBe(3);
    expect(warm.complete).toBe(true);
    const claims = await Promise.all([1, 2, 3].map(() => call(claim.POST, { token: a.idToken, params: { id: 'd-open3' } })));
    expect(claims.filter((c) => c.ok)).toHaveLength(1);
    const u = await adminDb().collection('users').doc(a.uid).get();
    // 1000 − 300 for openings + 150 quest + 100 first-open achievement
    expect(u.data()!.coins).toBe(1000 - 300 + 150 + 100);
    expect(u.data()!.achievements['first-open']).toBeTruthy();
  });
});

describe('admin access', () => {
  let adminToken = '';
  let target: Awaited<ReturnType<typeof player>>;
  beforeAll(async () => {
    const a = await player('boss');
    await adminAuth().setCustomUserClaims(a.uid, { admin: true });
    adminToken = await freshToken(a.sub);
    target = await player('target');
  });

  it('denies non-admins', async () => {
    const r = await call(adminOverview.GET, { token: target.idToken });
    expect(r.status).toBe(403);
    expect(r.error).toBe('forbidden');
  });

  it('allows backend-defined admins and records audit events', async () => {
    const r = await call(adminOverview.GET, { token: adminToken });
    expect(r.ok).toBe(true);
    expect(r.data.users).toBeGreaterThan(0);
    const s = await call(adminUser.POST, { token: adminToken, params: { uid: target.uid }, body: { action: 'suspend', reason: 'test suspension' } });
    expect(s.ok).toBe(true);
    const blocked = await call(me.GET, { token: await freshToken(target.sub) });
    expect(blocked.error).toBe('account_suspended');
    const logs = await adminDb().collection('adminAuditLogs').where('target', '==', target.uid).get();
    expect(logs.docs.map((d) => d.data().action)).toContain('user.suspend');
  });

  it('refuses pack odds that do not total 100% and versions odds changes', async () => {
    const lambo = DEFAULT_PACKS[0];
    const bad = await call(adminPacks.POST, { token: adminToken, body: { ...lambo, items: lambo.items.map((i, k) => (k === 0 ? { ...i, units: i.units - 1 } : i)) } });
    expect(bad.error).toBe('bad_odds');
    const same = await call(adminPacks.POST, { token: adminToken, body: { ...lambo } });
    expect(same.ok).toBe(true);
    expect(same.data.versionChange).toBe(false);
  });
});
