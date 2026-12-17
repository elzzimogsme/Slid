/* Entry point of the Apps Script bundle. Exposed (via build.mjs) as global doPost / doGet / triggers. */
import { SyncPromise, unwrap } from './sync-promise';
import { URLLite } from './shims/url';

// Must run before any server module: Apps Script has no event loop, so promises must settle synchronously.
(globalThis as any).Promise = SyncPromise;
if (typeof (globalThis as any).URL === 'undefined') (globalThis as any).URL = URLLite;
(globalThis as any).process = { env: {} };

import { setPlatform } from './platform';
import { gasPlatform } from './gas-platform';
import { dispatch, type RpcRequest } from './router';
import { flushReports } from './shims/reporting';
import { expireTrades } from '@/lib/server/trades';
import { expireOffers } from '@/lib/server/offers';
import { syncCatalogPacks } from '@/lib/server/migrations';
import { installFirestoreIndexes } from './indexes';

declare const PropertiesService: any;
declare const ContentService: any;
declare const ScriptApp: any;
declare const Utilities: any;

(globalThis as any).crypto = { randomUUID: () => Utilities.getUuid() };

function boot() {
  setPlatform(gasPlatform);
  // Secrets and flags live in Script Properties only (Project Settings → Script properties).
  (globalThis as any).process.env = PropertiesService.getScriptProperties().getProperties();
}

const json = (o: unknown) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

export function doPost(e: { postData?: { contents?: string } }) {
  let out: unknown;
  try {
    boot();
    let rpc: RpcRequest;
    try {
      rpc = JSON.parse(e?.postData?.contents ?? '');
    } catch {
      return json({ status: 400, success: false, error: 'bad_json', message: 'Request body must be JSON.' });
    }
    out = unwrap(dispatch(rpc));
  } catch (err) {
    console.error('[slid] unhandled', String((err as Error)?.stack ?? err));
    out = { status: 500, success: false, error: 'server', message: 'Something went wrong on our side. Please try again.' };
  } finally {
    flushReports();
  }
  return json(out);
}

export function doGet() {
  return json({ success: true, data: { service: 'slid api', method: 'POST text/plain JSON to this URL' }, message: 'ok', status: 200 });
}

/** Time-driven trigger target (see installTriggers). Expires stale trade requests and marketplace offers. */
export function runExpireTrades() {
  boot();
  return { trades: unwrap(expireTrades()), offers: unwrap(expireOffers()) };
}

/** Run once from the Apps Script editor to create the hourly maintenance trigger (re-run after updating). */
export function installTriggers() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'runExpireTrades') ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('runExpireTrades').timeBased().everyHours(1).create();
}

/**
 * Run from the Apps Script editor (pick it in the function menu, press Run). Shows which packs in the
 * database differ from the packs in the code, without changing anything. The result is in the Execution log.
 */
export function previewPackSync() {
  boot();
  const r = unwrap(syncCatalogPacks({ apply: false }));
  console.log(r.summary);
  return r.summary;
}

/** Run from the Apps Script editor to add missing packs (e.g. Nintendo Switch 2) and apply pack updates. Safe to run again. */
export function runPackSync() {
  boot();
  const r = unwrap(syncCatalogPacks({ apply: true }));
  console.log(r.summary);
  return r.summary;
}

/**
 * Run once from the Apps Script editor (pick it in the function menu, press Run) to create the database indexes the
 * marketplace, notifications and history pages need. Safe to run again. The result is in the Execution log.
 */
export function installIndexes() {
  boot();
  const r = unwrap(installFirestoreIndexes());
  console.log(r.summary);
  return r.summary;
}
