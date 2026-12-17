/** Minimal `next/server` replacement so the route handlers run unchanged. */
type Init = { status?: number; headers?: Record<string, string> };

class Hdrs {
  private m = new Map<string, string>();
  constructor(init?: Record<string, string>) {
    for (const [k, v] of Object.entries(init ?? {})) this.m.set(k.toLowerCase(), v);
  }
  get(k: string) {
    return this.m.get(k.toLowerCase()) ?? null;
  }
  set(k: string, v: string) {
    this.m.set(k.toLowerCase(), v);
  }
  has(k: string) {
    return this.m.has(k.toLowerCase());
  }
}

export class NextRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Hdrs;
  private bodyText: string | undefined;
  constructor(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
    this.url = url;
    this.method = (init.method ?? 'GET').toUpperCase();
    this.headers = new Hdrs(init.headers);
    this.bodyText = init.body;
  }
  async json() {
    return JSON.parse(this.bodyText ?? '');
  }
  async text() {
    return this.bodyText ?? '';
  }
}

export class NextResponse {
  readonly status: number;
  readonly headers: Hdrs;
  constructor(
    private bodyText: string,
    init: Init = {},
  ) {
    this.status = init.status ?? 200;
    this.headers = new Hdrs(init.headers);
  }
  static json(body: unknown, init: Init = {}) {
    return new NextResponse(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json', ...init.headers } });
  }
  get ok() {
    return this.status >= 200 && this.status < 300;
  }
  async json() {
    return JSON.parse(this.bodyText);
  }
  async text() {
    return this.bodyText;
  }
}

/** There is no "after the response" on Apps Script; the callback simply runs now. */
export function after(fn: () => unknown) {
  void fn();
}
