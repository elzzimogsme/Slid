import { route } from '@/lib/server/http';
import { economy } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async () => economy());
