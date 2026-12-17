import { z } from 'zod';
import { route } from '@/lib/server/http';
import { resolveReport } from '@/lib/server/adminService';

export const POST = route(
  { auth: 'admin', body: z.object({ resolution: z.enum(['actioned', 'dismissed']), note: z.string().max(500).default(''), removeContent: z.boolean().optional() }) },
  async ({ ctx, params, body }) => resolveReport(ctx!.uid, params.id, body),
);
