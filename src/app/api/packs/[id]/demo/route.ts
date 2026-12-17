import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { demoRoll } from '@/lib/server/packs';

export const POST = route({ auth: 'none', body: z.object({ qty: z.number().int() }) }, async ({ req, params, body }) => {
  // Apps Script cannot see IPs, so the client sends a random per-browser id; x-forwarded-for is used where a host provides it.
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-slid-client') || 'unknown';
  await rateLimit(`demo:${ip}`, 30, 60);
  return demoRoll(params.id, body.qty);
});
