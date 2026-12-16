import { z } from 'zod';
import { route } from '@/lib/server/http';
import { audit, setUserStatus, userDetail } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async ({ ctx, params }) => {
  await audit(ctx!.uid, 'user.view', params.uid);
  return userDetail(params.uid);
});
export const POST = route(
  { auth: 'admin', body: z.object({ action: z.enum(['suspend', 'reinstate', 'restrict_market', 'unrestrict_market']), reason: z.string().min(3).max(500) }) },
  async ({ ctx, params, body }) => setUserStatus(ctx!.uid, params.uid, body.action, body.reason),
);
