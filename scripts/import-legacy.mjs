#!/usr/bin/env node
/**
 * Imports legacy-users.json (from gas/legacy/ExportLegacyPlayers.gs → exportLegacyUsers) into Firestore
 * `legacyUsers/{googleSub}`. A player's balance and items are applied once, when they create
 * their profile in the new slid with the same Google account (see src/lib/server/account.ts).
 *
 *   node scripts/import-legacy.mjs legacy-users.json [--dry-run]
 *
 * Uses the same server credentials as scripts/set-admin.mjs. Re-running is safe: entries that
 * were already claimed are never overwritten.
 */
import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const [file, flag] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node scripts/import-legacy.mjs <legacy-users.json> [--dry-run]');
  process.exit(1);
}
const dry = flag === '--dry-run';
const LEGACY_ITEMS = new Set(['lego', 'ride', 'rev8', 'urus', 'hur', 'rev']);
const MAX_COINS = 10_000_000;

const rows = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(rows)) throw new Error('Expected a JSON array.');
const clean = [];
for (const r of rows) {
  if (!r || typeof r.sub !== 'string' || !/^\d{5,30}$/.test(r.sub)) continue;
  const coins = Math.min(MAX_COINS, Math.max(0, Math.floor(Number(r.coins) || 0)));
  const inventory = (Array.isArray(r.inventory) ? r.inventory : []).filter((i) => LEGACY_ITEMS.has(String(i?.itemId))).slice(0, 5000).map((i) => ({ itemId: String(i.itemId), at: String(i.at ?? '') }));
  clean.push({ sub: r.sub, coins, inventory });
}
console.log(`${clean.length} valid players (${rows.length - clean.length} skipped).`);
if (dry) process.exit(0);

function app() {
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId: projectId || 'demo-slid' });
  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const sa = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8'));
    return initializeApp({ credential: cert(sa), projectId: sa.project_id });
  }
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) throw new Error('Missing Firebase Admin credentials.');
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
}
const db = getFirestore(app());
let written = 0;
let skipped = 0;
for (const r of clean) {
  const ref = db.collection('legacyUsers').doc(r.sub);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists && s.data().claimedBy) {
      skipped++;
      return;
    }
    tx.set(ref, { coins: r.coins, inventory: r.inventory, importedAt: Timestamp.now(), claimedBy: null });
    written++;
  });
}
console.log(`Imported ${written}; ${skipped} already claimed and left unchanged.`);
process.exit(0);
