/* Google Apps Script implementation of Platform. Only referenced from gas-entry.ts. */
import type { HttpRequest, HttpResponse, Platform } from './platform';

declare const UrlFetchApp: any;
declare const Utilities: any;
declare const CacheService: any;
declare const SpreadsheetApp: any;
declare const process: { env: Record<string, string | undefined> };

const u8 = (a: number[]) => Uint8Array.from(a, (x) => x & 255);
const signed = (b: Uint8Array) => Array.from(b, (x) => (x << 24) >> 24);

export const gasPlatform: Platform = {
  fetch(req: HttpRequest): Promise<HttpResponse> {
    const headers = { ...(req.headers ?? {}) };
    const ctKey = Object.keys(headers).find((k) => k.toLowerCase() === 'content-type');
    const contentType = ctKey ? headers[ctKey] : undefined;
    if (ctKey) delete headers[ctKey];
    const opts: Record<string, unknown> = { method: req.method.toLowerCase(), headers, muteHttpExceptions: true, followRedirects: true };
    if (req.body !== undefined) {
      opts.payload = req.body;
      if (contentType) opts.contentType = contentType;
    }
    const r = UrlFetchApp.fetch(req.url, opts);
    return Promise.resolve({ status: r.getResponseCode(), text: r.getContentText() });
  },
  sha256(data) {
    const d = typeof data === 'string' ? Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data, Utilities.Charset.UTF_8) : Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signed(data));
    return u8(d);
  },
  /**
   * Apps Script documents no CSPRNG. Utilities.getUuid() returns a version-4 UUID, which Google's runtime builds
   * from java.util.UUID.randomUUID() (SecureRandom) – 122 random bits each. We use only those bits (the version
   * and variant nibbles are dropped). Treat this as "good" rather than "documented"; see gas/README.md.
   */
  randomBytes(n) {
    const out = new Uint8Array(n);
    let o = 0;
    while (o < n) {
      const hex = Utilities.getUuid().replace(/-/g, '');
      const nibbles = hex.slice(0, 12) + hex.slice(13, 16) + hex.slice(17); // 30 nibbles = 15 bytes
      for (let i = 0; i + 1 < nibbles.length && o < n; i += 2) out[o++] = parseInt(nibbles.slice(i, i + 2), 16);
    }
    return out;
  },
  signRs256(data, pem) {
    return u8(Utilities.computeRsaSha256Signature(data, pem));
  },
  sleep(ms) {
    Utilities.sleep(ms);
    return Promise.resolve();
  },
  cacheGet(k) {
    return CacheService.getScriptCache().get(k);
  },
  cacheSet(k, v, s) {
    CacheService.getScriptCache().put(k, v, Math.min(s, 21600));
  },
  report(rows) {
    const id = process.env.REPORT_SHEET_ID;
    if (!id) return;
    const sheet = SpreadsheetApp.openById(id).getSheetByName('events');
    if (!sheet) return;
    const data = rows.map((r) => [r.at, r.type, JSON.stringify(r.payload)]);
    sheet.getRange(sheet.getLastRow() + 1, 1, data.length, 3).setValues(data);
  },
};
