import { NextRequest } from './shims/next-server';
import { ROUTES } from './routes.gen';

export interface RpcRequest {
  /** e.g. "/api/packs/lambo/open?x=1" */
  path: string;
  method?: string;
  body?: unknown;
  /** Firebase ID token. Sent in the body: Apps Script web apps receive no request headers. */
  token?: string;
  /** User-Agent of the browser (Apps Script cannot see it). */
  ua?: string;
  /** Random per-browser id, used only to rate-limit signed-out demo rolls. */
  client?: string;
}
export interface RpcResponse {
  status: number;
  success: boolean;
  [k: string]: unknown;
}

function match(segs: string[]) {
  let best: { mod: Record<string, unknown>; params: Record<string, string>; score: number } | null = null;
  for (const r of ROUTES) {
    if (r.segs.length !== segs.length) continue;
    const params: Record<string, string> = {};
    let score = 0;
    let ok = true;
    for (let i = 0; i < segs.length && ok; i++) {
      const pat = r.segs[i];
      if (pat.startsWith('[') && pat.endsWith(']')) params[pat.slice(1, -1)] = decodeURIComponent(segs[i]);
      else if (pat === segs[i]) score++;
      else ok = false;
    }
    if (ok && (!best || score > best.score)) best = { mod: r.mod, params, score };
  }
  return best;
}

const notFound = (msg: string): RpcResponse => ({ status: 404, success: false, error: 'not_found', message: msg });

export async function dispatch(rpc: RpcRequest): Promise<RpcResponse> {
  if (!rpc || typeof rpc.path !== 'string' || !rpc.path.startsWith('/api/')) return notFound('Unknown endpoint.');
  const [pathname] = rpc.path.split('?');
  const segs = pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
  const m = match(segs);
  const method = (rpc.method ?? (rpc.body !== undefined ? 'POST' : 'GET')).toUpperCase();
  const handler = m?.mod[method] as ((req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<{ status: number; json(): Promise<unknown> }>) | undefined;
  if (!m || typeof handler !== 'function') return notFound('Unknown endpoint.');
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (typeof rpc.token === 'string' && rpc.token) headers.authorization = `Bearer ${rpc.token}`;
  if (typeof rpc.ua === 'string') headers['user-agent'] = rpc.ua.slice(0, 300);
  if (typeof rpc.client === 'string') headers['x-slid-client'] = rpc.client.slice(0, 64);
  const req = new NextRequest(`https://slid.invalid${rpc.path}`, {
    method,
    headers,
    body: rpc.body !== undefined ? JSON.stringify(rpc.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(m.params) });
  const json = (await res.json()) as Record<string, unknown>;
  return { ...json, status: res.status } as RpcResponse;
}
