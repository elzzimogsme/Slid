import { packsForPage } from '@/lib/server/pages';
import { Home } from './Home';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  return <Home packs={await packsForPage()} />;
}
