import 'server-only';
import { createHash } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { DEFAULT_PACKS, validatePackOdds, type CatalogItem, type CatalogPack } from '@/lib/catalog';
import { DEFAULT_QUESTS, type QuestDef } from '@/lib/progression';

export interface PackDoc extends CatalogPack {
  version: number;
  oddsHash: string;
  order: number;
  opens?: number;
  /** Set once copies pulled before serial numbers existed have been numbered (see supply.ts). */
  supplyReady?: boolean;
}

export function oddsHash(items: Pick<CatalogItem, 'id' | 'units'>[]): string {
  return createHash('sha256')
    .update(items.map((i) => `${i.id}:${i.units}`).join('|'))
    .digest('hex')
    .slice(0, 16);
}

let seeded: Promise<void> | null = null;

/** Seeds packs, items and quests the first time the server talks to an empty project. */
export function ensureSeeded(): Promise<void> {
  if (!seeded) {
    seeded = (async () => {
      const db = adminDb();
      const marker = db.collection('config').doc('seed');
      // Cheap read first: on Apps Script every request starts cold, so avoid a transaction when already seeded.
      const existing = await marker.get();
      if (existing.exists && existing.data()!.packs >= 1) return;
      await db.runTransaction(async (tx) => {
        const m = await tx.get(marker);
        if (m.exists && m.data()!.packs >= 1) return;
        const now = Timestamp.now();
        DEFAULT_PACKS.forEach((p, i) => {
          if (!validatePackOdds(p.items).ok) throw new Error(`Seed pack ${p.id} odds do not total 100%`);
          const doc: PackDoc = { ...p, version: 1, oddsHash: oddsHash(p.items), order: i, supplyReady: true };
          tx.set(db.collection('packs').doc(p.id), { ...doc, createdAt: now, updatedAt: now });
          tx.set(db.collection('packVersions').doc(`${p.id}_1`), { packId: p.id, version: 1, items: p.items, cost: p.cost, oddsHash: doc.oddsHash, at: now });
          for (const it of p.items) tx.set(db.collection('items').doc(it.id), { ...it, packId: p.id, packName: p.name });
        });
        DEFAULT_QUESTS.forEach((q) => tx.set(db.collection('quests').doc(q.id), q));
        tx.set(marker, { packs: 1, quests: 1, at: now });
      });
    })().catch((e) => {
      seeded = null;
      throw e;
    });
  }
  return seeded;
}

let packCache: { at: number; packs: PackDoc[] } | null = null;
let questCache: { at: number; quests: QuestDef[] } | null = null;
const TTL = 15_000;

export function invalidateCatalog() {
  packCache = null;
  questCache = null;
}

export async function getAllPacks(): Promise<PackDoc[]> {
  if (packCache && Date.now() - packCache.at < TTL) return packCache.packs;
  await ensureSeeded();
  const snap = await adminDb().collection('packs').get();
  const packs = snap.docs.map((d) => d.data() as PackDoc).sort((a, b) => a.order - b.order);
  // Opening counts are sharded to avoid write contention; fold them in for popularity sorting.
  const stats = await adminDb().collection('packStats').get();
  const opens = new Map<string, number>();
  stats.forEach((s) => opens.set(s.data().packId, (opens.get(s.data().packId) ?? 0) + (s.data().opens ?? 0)));
  for (const p of packs) p.opens = opens.get(p.id) ?? 0;
  packCache = { at: Date.now(), packs };
  return packs;
}

export async function getPublishedPacks(): Promise<PackDoc[]> {
  return (await getAllPacks()).filter((p) => p.published);
}

export async function getPack(id: string): Promise<PackDoc | null> {
  return (await getAllPacks()).find((p) => p.id === id) ?? null;
}

export async function getItemIndex(): Promise<Map<string, CatalogItem & { packId: string; packName: string }>> {
  const packs = await getAllPacks();
  const m = new Map<string, CatalogItem & { packId: string; packName: string }>();
  for (const p of packs) for (const i of p.items) m.set(i.id, { ...i, packId: p.id, packName: p.name });
  return m;
}

export async function getActiveQuests(): Promise<QuestDef[]> {
  return (await getAllQuests()).filter((q) => q.active);
}

export async function getAllQuests(): Promise<QuestDef[]> {
  if (questCache && Date.now() - questCache.at < TTL) return questCache.quests;
  await ensureSeeded();
  const snap = await adminDb().collection('quests').get();
  const quests = snap.docs.map((d) => d.data() as QuestDef).sort((a, b) => (a.period === b.period ? a.order - b.order : a.period === 'daily' ? -1 : 1));
  questCache = { at: Date.now(), quests };
  return quests;
}

/** Public shape for the browser. Odds are public by design (published probabilities). */
export function publicPack(p: PackDoc) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    cost: p.cost,
    art: p.art,
    theme: p.theme,
    category: p.category,
    collection: p.collection,
    tags: p.tags,
    version: p.version,
    opens: p.opens ?? 0,
    published: p.published,
    items: p.items.map((i) => ({
      id: i.id, name: i.name, variant: i.variant ?? null, rarity: i.rarity, units: i.units, image: i.image, category: i.category, description: i.description, score: i.score,
      ...(i.edition ? { edition: i.edition } : {}), ...(i.maxSupply ? { maxSupply: i.maxSupply } : {}),
    })),
  };
}
export type PublicPack = ReturnType<typeof publicPack>;
