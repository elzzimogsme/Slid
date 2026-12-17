/**
 * slid — Google Sheets REPORTING sink (optional).
 *
 * The game itself runs on Firebase. This script only receives anonymised, fire-and-forget
 * events (e.g. pack openings) so operators can build charts in Sheets. It is never
 * authoritative: balances, inventories, odds and sign-in live in Firestore/Firebase Auth.
 *
 * It stores NO passwords, OTP codes, ID tokens, session tokens, phone numbers, emails or keys.
 *
 * Setup
 *  1. Bind to a Google Sheet, paste this file, run setup() once.
 *  2. Project Settings → Script properties → add SLID_REPORT_SECRET = a long random string
 *     (the same value goes in the app server's APPS_SCRIPT_SECRET; never in browser code).
 *  3. Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 *     Put the /exec URL in the server's APPS_SCRIPT_URL.
 *
 * Migrating from the original Sheets backend: see exportLegacyUsers() and purgeLegacySessions()
 * below, and README → "Migrating from the Sheets backend".
 */

const REPORT_TABS = {
  Report_Openings: ['receivedAt', 'at', 'openingId', 'packId', 'packVersion', 'itemId', 'rarity'],
  Report_Events: ['receivedAt', 'at', 'type', 'payload'],
};
const MAX_EVENTS_PER_REQUEST = 500;

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(REPORT_TABS).forEach(function (name) {
    const s = ss.getSheetByName(name) || ss.insertSheet(name);
    if (s.getLastRow() === 0) s.appendRow(REPORT_TABS[name]);
    s.setFrozenRows(1);
  });
}

function doGet() {
  return json({ success: true, data: { status: 'ok' }, message: 'slid reporting sink' });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!checkSecret(body.secret)) return json({ success: false, error: 'unauthorized', message: 'Unauthorized' });
    if (body.action !== 'report' || !Array.isArray(body.events)) return json({ success: false, error: 'bad_request', message: 'Unknown action' });
    const events = body.events.slice(0, MAX_EVENTS_PER_REQUEST);
    const now = new Date();
    const openings = [];
    const other = [];
    events.forEach(function (ev) {
      const p = ev && typeof ev.payload === 'object' && ev.payload ? ev.payload : {};
      if (ev.type === 'opening') openings.push([now, str(ev.at), str(p.openingId), str(p.packId), Number(p.packVersion) || '', str(p.itemId), str(p.rarity)]);
      else other.push([now, str(ev.at), str(ev.type), JSON.stringify(p).slice(0, 2000)]);
    });
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      appendRows('Report_Openings', openings);
      appendRows('Report_Events', other);
    } finally {
      lock.releaseLock();
    }
    return json({ success: true, data: { stored: openings.length + other.length }, message: 'ok' });
  } catch (err) {
    return json({ success: false, error: 'server', message: 'Server error' });
  }
}

function checkSecret(given) {
  const expected = PropertiesService.getScriptProperties().getProperty('SLID_REPORT_SECRET');
  if (!expected || typeof given !== 'string' || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

function appendRows(name, rows) {
  if (!rows.length) return;
  const s = SpreadsheetApp.getActive().getSheetByName(name);
  s.getRange(s.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}
function str(v) {
  return v === undefined || v === null ? '' : String(v).slice(0, 200);
}
function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------------------------------------------------------
// One-time migration helpers for the ORIGINAL Sheets backend (tabs Users, Inventory, Sessions…).
// ------------------------------------------------------------------------------------------------

/**
 * Writes legacy-users.json to your Drive: one entry per original player, keyed by their Google
 * account id ("sub"), with coin balance and collectibles. Emails, usernames and avatars are NOT
 * exported. Import it with `node scripts/import-legacy.mjs legacy-users.json`. When that player
 * signs in to the new slid with the same Google account, their balance and items carry over once.
 */
function exportLegacyUsers() {
  const users = legacyRows('Users');
  const inv = legacyRows('Inventory');
  const byUser = {};
  inv.forEach(function (r) {
    (byUser[r.userId] = byUser[r.userId] || []).push({ itemId: String(r.itemId), at: r.at instanceof Date ? r.at.toISOString() : String(r.at || '') });
  });
  const out = users
    .filter(function (u) { return u.sub; })
    .map(function (u) {
      return { sub: String(u.sub), coins: Math.max(0, Math.floor(Number(u.coins) || 0)), inventory: byUser[u.userId] || [] };
    });
  const file = DriveApp.createFile('legacy-users.json', JSON.stringify(out), 'application/json');
  Logger.log('Exported ' + out.length + ' players to Drive file ' + file.getName() + ' (' + file.getId() + ')');
}

/** The original backend kept session tokens in Sheets. After migrating, clear them. */
function purgeLegacySessions() {
  const s = SpreadsheetApp.getActive().getSheetByName('Sessions');
  if (!s) return Logger.log('No Sessions tab.');
  if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, s.getLastColumn()).clearContent();
  Logger.log('Cleared legacy session tokens.');
}

function legacyRows(name) {
  const s = SpreadsheetApp.getActive().getSheetByName(name);
  if (!s) throw new Error('Missing tab ' + name);
  const v = s.getDataRange().getValues();
  const h = v.shift();
  return v.map(function (r) {
    const o = {};
    h.forEach(function (k, j) { o[k] = r[j]; });
    return o;
  });
}
