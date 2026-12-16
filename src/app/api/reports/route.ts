import { z } from 'zod';
import { route } from '@/lib/server/http';
import { createReport, REPORT_REASONS, REPORT_TARGETS } from '@/lib/server/community';

export const POST = route(
  {
    body: z.object({
      targetType: z.enum(REPORT_TARGETS),
      targetId: z.string().min(1).max(64),
      reason: z.enum(REPORT_REASONS),
      details: z.string().max(1000).optional(),
      conversationId: z.string().max(140).optional(),
    }),
  },
  async ({ ctx, body }) => createReport(ctx!.uid, body),
);
