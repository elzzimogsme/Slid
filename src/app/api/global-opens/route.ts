import { route } from '@/lib/server/http';
import { adminDb } from '@/lib/server/admin';

export const GET = route({ auth: 'none' }, async () => {
  const s = await adminDb().collection('globalOpens').orderBy('at', 'desc').limit(30).get();
  return { opens: s.docs.map((d) => ({ id: d.id, ...d.data(), at: d.data().at.toMillis() })) };
});
