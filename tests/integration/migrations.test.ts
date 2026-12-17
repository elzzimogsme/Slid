import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, freshToken, player } from './helpers';
import { adminAuth, adminDb } from '@/lib/server/admin';
import { invalidateCatalog } from '@/lib/server/catalog';
import { syncCatalogPacks } from '@/lib/server/migrations';
import * as sync from '@/app/api/admin/catalog-sync/route';
import * as packs from '@/app/api/packs/route';
import { DEFAULT_PACKS } from '@/lib/catalog';

const ID = 'nintendo-switch-2';
const ref = () => adminDb().collection('packs').doc(ID);
const code = DEFAULT_PACKS.find((p) => p.id === ID)!;
let original: FirebaseFirestore.DocumentData;

const byId = (r: Awaited<ReturnType<typeof syncCatalogPacks>>, id = ID) => r.changes.find((c) => c.packId === id)!;

describe('catalog sync migration (adds packs created after launch)', () => {
  beforeAll(async () => {
    invalidateCatalog();
    await call(packs.GET); // make sure the project is seeded
    original = (await ref().get()).data()!;
  });
  afterAll(async () => {
    await ref().set(original);
    invalidateCatalog();
  });

  it('preview reports a missing pack and writes nothing', async () => {
    await ref().delete();
    const r = await syncCatalogPacks({ apply: false });
    expect(r.applied).toBe(false);
    expect(byId(r).action).toBe('create');
    expect(r.summary).toContain('Preview only');
    expect((await ref().get()).exists).toBe(false);
  });

  it('apply creates the missing pack as version 1, published, odds totalling 100%', async () => {
    const r = await syncCatalogPacks({ apply: true });
    expect(byId(r).action).toBe('create');
    const doc = (await ref().get()).data()!;
    expect(doc.version).toBe(1);
    expect(doc.published).toBe(true);
    expect(doc.items).toHaveLength(code.items.length);
    expect(doc.items.reduce((a: number, i: { units: number }) => a + i.units, 0)).toBe(1_000_000);
    const listed = await call(packs.GET);
    expect(listed.data.packs.map((p: { id: string }) => p.id)).toContain(ID);
    const log = await adminDb().collection('adminAuditLogs').where('action', '==', 'catalog.sync').get();
    expect(log.size).toBeGreaterThan(0);
  });

  it('running it again changes nothing', async () => {
    const r = await syncCatalogPacks({ apply: false });
    expect(r.changes.every((c) => c.action === 'unchanged')).toBe(true);
    expect(r.summary).toContain('Nothing to do');
  });

  it('fixes stale display fields (e.g. old pack art) without a new odds version', async () => {
    await ref().update({ art: '/packs/old.svg' });
    const r = await syncCatalogPacks({ apply: true });
    expect(byId(r)).toMatchObject({ action: 'update', fields: ['art'], newVersion: false, version: 1 });
    const doc = (await ref().get()).data()!;
    expect(doc.art).toBe(code.art);
    expect(doc.version).toBe(1);
  });

  it('an odds difference is applied as a new, recorded pack version', async () => {
    const items = [...original.items];
    // Move 100 units between two items: total stays 100%, but the odds differ from the code.
    items[0] = { ...items[0], units: items[0].units + 100 };
    items[1] = { ...items[1], units: items[1].units - 100 };
    await ref().update({ items });
    const preview = await syncCatalogPacks({ apply: false });
    expect(byId(preview)).toMatchObject({ action: 'update', newVersion: true, version: 2 });
    await syncCatalogPacks({ apply: true });
    const doc = (await ref().get()).data()!;
    expect(doc.version).toBe(2);
    expect(doc.items.map((i: { units: number }) => i.units)).toEqual(code.items.map((i) => i.units));
    expect((await adminDb().collection('packVersions').doc(`${ID}_2`).get()).exists).toBe(true);
    await adminDb().collection('packVersions').doc(`${ID}_2`).delete();
  });

  it('never drops collectibles the live pack has but the code does not', async () => {
    const extra = { ...original.items[0], id: 'nsw-retired-test', name: 'Retired test item' };
    const items = [...original.items.slice(1), { ...original.items[0], units: original.items[0].units - 1 }, { ...extra, units: 1 }];
    await ref().update({ items, art: '/packs/old.svg' });
    const r = await syncCatalogPacks({ apply: true });
    expect(byId(r).action).toBe('review');
    expect(byId(r).note).toContain('nsw-retired-test');
    const doc = (await ref().get()).data()!;
    expect(doc.items.map((i: { id: string }) => i.id)).toContain('nsw-retired-test'); // items untouched
    expect(doc.art).toBe(code.art); // display fields still updated
  });

  it('the admin endpoint is admin-only', async () => {
    const a = await player('syncer');
    expect((await call(sync.POST, { token: a.idToken, body: { apply: false } })).status).toBe(403);
    await adminAuth().setCustomUserClaims(a.uid, { admin: true });
    const r = await call(sync.POST, { token: await freshToken(a.sub), body: { apply: false } });
    expect(r.ok).toBe(true);
    expect(Array.isArray(r.data.changes)).toBe(true);
  });
});
