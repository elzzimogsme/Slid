import { route } from '@/lib/server/http';
import { marketAdmin } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async () => marketAdmin());
