import { route } from '@/lib/server/http';
import { auditLog } from '@/lib/server/adminService';

export const GET = route({ auth: 'admin' }, async () => ({ entries: await auditLog() }));
