/**
 * The only place the backend touches its host. Two implementations exist:
 *  - gas-platform.ts   (Google Apps Script: UrlFetchApp, Utilities, CacheService – all synchronous)
 *  - node-platform.ts  (Node, used by the integration tests against the Firebase emulators)
 * Everything else is written in plain async terms and works on either one.
 */
export interface HttpRequest {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
}
export interface HttpResponse {
  status: number;
  text: string;
}
export interface Platform {
  fetch(req: HttpRequest): Promise<HttpResponse>;
  sha256(data: string | Uint8Array): Uint8Array;
  /** Cryptographically secure random bytes. */
  randomBytes(n: number): Uint8Array;
  /** RSASSA-PKCS1-v1_5 / SHA-256 signature with a PEM private key (service-account JWTs). */
  signRs256(data: string, pem: string): Uint8Array;
  /** Blocks (Apps Script) or waits (Node) – used for transaction retry back-off. */
  sleep(ms: number): Promise<void>;
  cacheGet(key: string): string | null;
  cacheSet(key: string, value: string, seconds: number): void;
  /** Non-personal operational reporting (Google Sheets). Optional. */
  report?(rows: { type: string; payload: Record<string, unknown>; at: string }[]): void;
}

let current: Platform | null = null;
export function setPlatform(p: Platform) {
  current = p;
}
export function platform(): Platform {
  if (!current) throw new Error('Platform not initialised');
  return current;
}
