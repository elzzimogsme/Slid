import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { demoRoll } from '@/lib/server/packs';

export const POST = route({ auth: 'none', body: z.object({ qty: z.number().int() }) }, async ({ req, params, body }) => {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  await rateLimit(`demo:${ip}`, 30, 60);
  return demoRoll(params.id, body.qty);
});
