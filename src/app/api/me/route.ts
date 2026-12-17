import { route } from '@/lib/server/http';
import { getMe } from '@/lib/server/account';

export const GET = route({ allowNoProfile: true }, async ({ ctx }) => getMe(ctx!.token));
