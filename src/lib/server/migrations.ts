import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { getAllPacks, invalidateCatalog, oddsHash, type PackDoc } from './catalog';
import { audit } from './adminService';
import { DEFAULT_PACKS, validatePackOdds, type CatalogItem, type CatalogPack } from '@/lib/catalog';

/**
 * Catalog sync: brings the live `packs` collection in line with the packs defined in code (src/lib/catalog.ts).
 *
 * The database is only seeded automatically when it is empty, so packs added or changed in code after launch
 * (e.g. the Nintendo Switch 2 pack, or new pack art) never reach an existing project on their own. This does it,
 * following the same rules as the admin pack editor:
 *  - a pack missing from the database is created as version 1;
 *  - a change to odds, rarities, the item list or the price creates a NEW pack version (with a packVersions
 *    record), so past openings keep the version and odds they were rolled with;
 *  - display-only changes (name, art, description, tags, published…) update in place;
 *  - collectibles are never removed: if the live pack has items the code no longer lists, its item list is left
 *    alone and the pack is reported for review in the admin panel.
 * Running it twice is safe: the second run finds nothing to change.
 */

const DISPLAY_FIELDS = ['name', 'description', 'art', 'theme', 'category', 'collection', 'tags', 'published'] as const;

export interface PackSyncChange {
  packId: string;
  name: string;
  action: 'create' | 'update' | 'unchanged' | 'review';
  /** Fields that differ between the live pack and the code. */
  fields: string[];
  /** Version the pack ends up on (after apply) or would end up on (preview). */
  version: number;
  newVersion: boolean;
  note?: string;
}

export interface PackSyncResult {
  applied: boolean;
  changes: PackSyncChange[];
  summary: string;
}

const itemSig = (items: CatalogItem[]) =>
  JSON.stringify(items.map((i) => [i.id, i.name, i.variant ?? null, i.rarity, i.units, i.image, i.category, i.description ?? '', i.score]));
const oddsSig = (items: CatalogItem[]) => JSON.stringify(items.map((i) => [i.id, i.rarity]));

const db = () => adminDb();

export async function syncCatalogPacks({ apply, by = 'migration:catalog-sync' }: { apply: boolean; by?: string }): Promise<PackSyncResult> {
  for (const p of DEFAULT_PACKS) {
    const v = validatePackOdds(p.items);
    if (!v.ok) throw new Error(`Pack ${p.id} odds total ${v.total} units, not 1,000,000. Nothing was changed.`);
  }
  invalidateCatalog();
  const live = await getAllPacks(); // also seeds a brand-new, empty project
  const byId = new Map(live.map((p) => [p.id, p]));
  // Item ids are global: inventory, listings and wishlists reference them, so one id may not sit in two packs.
  const owner = new Map<string, string>();
  for (const p of live) for (const i of p.items) owner.set(i.id, p.id);

  const changes: PackSyncChange[] = [];
  let nextOrder = live.reduce((m, p) => Math.max(m, p.order ?? 0), -1) + 1;

  for (const p of DEFAULT_PACKS) {
    const clash = p.items.find((i) => owner.has(i.id) && owner.get(i.id) !== p.id);
    if (clash) {
      changes.push({ packId: p.id, name: p.name, action: 'review', fields: [], version: byId.get(p.id)?.version ?? 0, newVersion: false, note: `Collectible id "${clash.id}" already belongs to the ${owner.get(clash.id)} pack. Nothing was changed for this pack.` });
      continue;
    }

    const cur = byId.get(p.id);
    if (!cur) {
      changes.push({ packId: p.id, name: p.name, action: 'create', fields: ['new pack'], version: 1, newVersion: true });
      if (apply) await createPack(p, nextOrder++);
      continue;
    }

    const fields: string[] = DISPLAY_FIELDS.filter((k) => JSON.stringify(cur[k] ?? null) !== JSON.stringify(p[k] ?? null));
    const codeIds = new Set(p.items.map((i) => i.id));
    const dropped = cur.items.map((i) => i.id).filter((id) => !codeIds.has(id));
    const itemsDiffer = itemSig(cur.items) !== itemSig(p.items);
    const costDiffers = cur.cost !== p.cost;

    if (dropped.length) {
      // Keep the live item list; still bring display fields up to date.
      changes.push({
        packId: p.id, name: p.name, action: 'review', fields, version: cur.version, newVersion: false,
        note: `The live pack has collectibles the code no longer lists (${dropped.join(', ')}). Its items and odds were left as they are; review it in Admin → Packs & odds.`,
      });
      if (apply && fields.length) await updatePack(p, { display: true, items: false });
      continue;
    }

    if (itemsDiffer) fields.push('items');
    if (costDiffers) fields.push('cost');
    if (!fields.length) {
      changes.push({ packId: p.id, name: p.name, action: 'unchanged', fields: [], version: cur.version, newVersion: false });
      continue;
    }
    // Recompute from the live items rather than trusting the stored hash.
    const versionChange = costDiffers || oddsHash(cur.items) !== oddsHash(p.items) || oddsSig(cur.items) !== oddsSig(p.items);
    const version = versionChange ? cur.version + 1 : cur.version;
    changes.push({ packId: p.id, name: p.name, action: 'update', fields, version, newVersion: versionChange });
    if (apply) await updatePack(p, { display: true, items: itemsDiffer || costDiffers });
  }

  const touched = changes.filter((c) => c.action === 'create' || c.action === 'update' || (c.action === 'review' && c.fields.length));
  if (apply) {
    invalidateCatalog();
    if (touched.length) await audit(by, 'catalog.sync', 'packs', { changes: touched.map((c) => ({ packId: c.packId, action: c.action, fields: c.fields, version: c.version, newVersion: c.newVersion })) });
  }
  return { applied: apply, changes, summary: describe(changes, apply) };
}

async function createPack(p: CatalogPack, order: number) {
  const ref = db().collection('packs').doc(p.id);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists) return; // created by someone else in the meantime
    const now = Timestamp.now();
    const doc: PackDoc = { ...p, version: 1, oddsHash: oddsHash(p.items), order, supplyReady: true };
    tx.set(ref, { ...doc, createdAt: now, updatedAt: now });
    tx.set(db().collection('packVersions').doc(`${p.id}_1`), { packId: p.id, version: 1, items: p.items, cost: p.cost, oddsHash: doc.oddsHash, at: now, by: 'migration:catalog-sync' });
    for (const it of p.items) tx.set(db().collection('items').doc(it.id), { ...it, packId: p.id, packName: p.name }, { merge: true });
  });
}

async function updatePack(p: CatalogPack, what: { display: boolean; items: boolean }) {
  const ref = db().collection('packs').doc(p.id);
  await db().runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return;
    const cur = s.data() as PackDoc;
    const now = Timestamp.now();
    const patch: Record<string, unknown> = { updatedAt: now };
    if (what.display) for (const k of DISPLAY_FIELDS) patch[k] = p[k];
    if (what.items) {
      const hash = oddsHash(p.items);
      const versionChange = cur.cost !== p.cost || oddsHash(cur.items) !== hash || oddsSig(cur.items) !== oddsSig(p.items);
      const version = versionChange ? cur.version + 1 : cur.version;
      Object.assign(patch, { items: p.items, cost: p.cost, oddsHash: hash, version });
      if (versionChange) tx.set(db().collection('packVersions').doc(`${p.id}_${version}`), { packId: p.id, version, items: p.items, cost: p.cost, oddsHash: hash, at: now, by: 'migration:catalog-sync' });
    }
    tx.set(ref, patch, { merge: true });
    const name = (patch.name as string) ?? cur.name;
    for (const it of p.items) tx.set(db().collection('items').doc(it.id), { ...it, packId: p.id, packName: name }, { merge: true });
  });
}

function describe(changes: PackSyncChange[], applied: boolean): string {
  const lines = changes.map((c) => {
    if (c.action === 'unchanged') return `✓ ${c.name}: already up to date (v${c.version})`;
    if (c.action === 'create') return `${applied ? '+ Added' : '+ Will add'} ${c.name} (v1)`;
    if (c.action === 'review') return `! ${c.name}: ${c.note}${c.fields.length ? ` ${applied ? 'Updated' : 'Will update'}: ${c.fields.join(', ')}.` : ''}`;
    return `${applied ? '~ Updated' : '~ Will update'} ${c.name}: ${c.fields.join(', ')}${c.newVersion ? ` → odds version v${c.version}` : ''}`;
  });
  const pending = changes.some((c) => c.action === 'create' || c.action === 'update' || (c.action === 'review' && c.fields.length));
  if (!applied) lines.push(pending ? 'Preview only: nothing was written. Run runPackSync to apply.' : 'Nothing to do.');
  return lines.join('\n');
}
