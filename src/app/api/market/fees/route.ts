import { route } from '@/lib/server/http';
import { getFeeConfig } from '@/lib/server/fees';

/** Live marketplace fees (public, so every page can show exact amounts before anyone confirms). */
export const GET = route({ auth: 'none' }, async () => getFeeConfig());
