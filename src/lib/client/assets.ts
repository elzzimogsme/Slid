/**
 * The site is a static page that can be served from any folder (GitHub Pages project sites, a CDN path, …),
 * so image paths that start with "/" (catalog art such as /items/x.webp) are made relative to the page.
 */
const BASE: string = import.meta.env.BASE_URL || '/';
const ASSET = /^\/(items|packs|brand)\//;

/**
 * Art files that were replaced after launch. A live database seeded before the change still stores the old path
 * (packs are only seeded once), so old paths are pointed at the current file here as well as by runPackSync.
 */
const RENAMED: Record<string, string> = {
  '/packs/lambo.svg': '/packs/lambo.webp',
};

export const asset = (p: string) => {
  const q = RENAMED[p] ?? p;
  return ASSET.test(q) ? BASE + q.slice(1) : q;
};

/** Deep-maps catalog image paths in API/Firestore data. */
export function rebase<T>(v: T): T {
  if (typeof v === 'string') return asset(v) as T;
  if (Array.isArray(v)) return v.map(rebase) as T;
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = rebase(x);
    return o as T;
  }
  return v;
}
