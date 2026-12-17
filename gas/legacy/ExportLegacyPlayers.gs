/**
 * ONE-TIME migration helpers for the ORIGINAL Sheets-based slid backend (tabs Users, Inventory, Sessions).
 * Paste this into the OLD spreadsheet's Apps Script project (NOT the new backend), run exportLegacyUsers(),
 * then purgeLegacySessions(). The new backend lives in gas/ and is built from src/lib/server.
 */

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
