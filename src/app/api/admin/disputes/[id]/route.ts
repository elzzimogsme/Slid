import { z } from 'zod';
import { route } from '@/lib/server/http';
import { resolveDispute } from '@/lib/server/adminService';

export const POST = route({ auth: 'admin', body: z.object({ note: z.string().min(3).max(500) }) }, async ({ ctx, params, body }) => resolveDispute(ctx!.uid, params.id, body.note));
