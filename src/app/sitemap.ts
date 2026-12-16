import type { MetadataRoute } from 'next';
import { LEGAL } from '@/content/legal';
import { packsForPage } from '@/lib/server/pages';

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const packs = await packsForPage().catch(() => []);
  const now = new Date();
  const page = (path: string, priority: number, changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'] = 'weekly') => ({ url: `${SITE}${path}`, lastModified: now, changeFrequency, priority });
  return [
    page('/', 1, 'daily'),
    page('/packs', 0.9, 'daily'),
    ...packs.map((p) => page(`/packs/${p.id}`, 0.8)),
    page('/market', 0.7, 'hourly'),
    page('/leaderboard', 0.6, 'daily'),
    page('/community', 0.6, 'hourly'),
    page('/about', 0.4, 'monthly'),
    page('/faq', 0.4, 'monthly'),
    page('/support', 0.4, 'monthly'),
    ...Object.keys(LEGAL).map((s) => page(`/legal/${s}`, 0.3, 'monthly')),
  ];
}
