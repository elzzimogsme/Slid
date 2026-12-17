import { z } from 'zod';
import { route, rateLimit } from '@/lib/server/http';
import { createProfile, recordSignIn, requestMeta, updateProfile } from '@/lib/server/account';

export const POST = route(
  { allowNoProfile: true, body: z.object({ username: z.string(), avatar: z.string().optional(), smsConsent: z.boolean(), termsAccepted: z.boolean() }) },
  async ({ ctx, body, req }) => {
    await rateLimit(`create-profile:${ctx!.uid}`, 10, 3600);
    const created = await createProfile(ctx!.token, body);
    const { ua, ip } = requestMeta(req);
    await recordSignIn(ctx!.uid, ua, ip).catch(() => {});
    return created;
  },
);

export const PATCH = route({ body: z.record(z.string(), z.unknown()) }, async ({ ctx, body }) => {
  await rateLimit(`profile:${ctx!.uid}`, 30, 600);
  return updateProfile(ctx!.uid, body);
});
