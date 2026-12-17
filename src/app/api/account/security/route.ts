import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { listSecurityEvents, reportCompromise, revokeSessions } from '@/lib/server/account';

export const GET = route({}, async ({ ctx }) => ({ events: await listSecurityEvents(ctx!.uid) }));

export const POST = route(
  { body: z.object({ action: z.enum(['revoke_sessions', 'report_compromise']), details: z.string().max(1000).optional() }) },
  async ({ ctx, body }) => {
    await rateLimit(`security:${ctx!.uid}`, 5, 3600);
    if (body.action === 'revoke_sessions') await revokeSessions(ctx!.uid, 'user_request');
    else await reportCompromise(ctx!.uid, body.details ?? '');
    return { ok: true };
  },
);
