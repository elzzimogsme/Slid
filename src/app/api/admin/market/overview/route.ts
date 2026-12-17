import { route } from '@/lib/server/http';
import { marketOverview } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async () => marketOverview());
