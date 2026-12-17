/** Apps Script has no URL / URLSearchParams. Just enough of both for the route handlers. */
export class URLSearchParamsLite {
  private pairs: [string, string][] = [];
  constructor(q = '') {
    for (const part of q.replace(/^\?/, '').split('&')) {
      if (!part) continue;
      const i = part.indexOf('=');
      const dec = (s: string) => decodeURIComponent(s.replace(/\+/g, ' '));
      this.pairs.push([dec(i < 0 ? part : part.slice(0, i)), i < 0 ? '' : dec(part.slice(i + 1))]);
    }
  }
  get(k: string) {
    return this.pairs.find((p) => p[0] === k)?.[1] ?? null;
  }
  getAll(k: string) {
    return this.pairs.filter((p) => p[0] === k).map((p) => p[1]);
  }
  has(k: string) {
    return this.pairs.some((p) => p[0] === k);
  }
  entries() {
    return this.pairs[Symbol.iterator]();
  }
  [Symbol.iterator]() {
    return this.entries();
  }
}
export class URLLite {
  readonly pathname: string;
  readonly search: string;
  readonly searchParams: URLSearchParamsLite;
  constructor(readonly href: string) {
    const m = /^(?:[a-z]+:\/\/[^/?#]*)?([^?#]*)(\?[^#]*)?/i.exec(href)!;
    this.pathname = m[1] || '/';
    this.search = m[2] ?? '';
    this.searchParams = new URLSearchParamsLite(this.search);
  }
}
