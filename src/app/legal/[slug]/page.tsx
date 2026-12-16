import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LegalPage, LEGAL_SLUGS } from '@/components/LegalPage';
import { LEGAL } from '@/content/legal';
import { formatOdds, ODDS_TOTAL } from '@/lib/catalog';
import { RARITY_META } from '@/lib/rarity';
import { packsForPage } from '@/lib/server/pages';

export const revalidate = 300;

export function generateStaticParams() {
  return LEGAL_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const doc = LEGAL[slug];
  if (!doc) return {};
  return { title: doc.title, description: doc.summary, alternates: { canonical: `/legal/${slug}` } };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const doc = LEGAL[slug];
  if (!doc) notFound();
  return <LegalPage slug={slug} doc={doc} extra={slug === 'fairness' ? <OddsTables /> : undefined} />;
}

/** Live odds tables, rendered from the same catalog the server rolls against. */
async function OddsTables() {
  const packs = await packsForPage();
  return (
    <section id="tables" className="scroll-mt-24">
      <h2 className="mb-3 text-xl font-bold">Current odds tables</h2>
      <p className="mb-4 text-[15px] text-soft">Roll ranges show exactly which random numbers (0–{(ODDS_TOTAL - 1).toLocaleString()}) award each collectible.</p>
      <div className="space-y-6">
        {packs.map((p) => {
          let acc = 0;
          const total = p.items.reduce((a, i) => a + i.units, 0);
          return (
            <div key={p.id} className="overflow-x-auto rounded-xl border border-line">
              <div className="flex items-center justify-between bg-card px-4 py-2.5 text-sm">
                <b>{p.name}</b>
                <span className="text-muted">
                  {p.cost.toLocaleString()} coins · version {p.version}
                </span>
              </div>
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-2">Collectible</th>
                    <th className="px-4 py-2">Rarity</th>
                    <th className="px-4 py-2 text-right">Odds</th>
                    <th className="px-4 py-2 text-right">Roll range</th>
                  </tr>
                </thead>
                <tbody>
                  {p.items.map((i) => {
                    const from = acc;
                    acc += i.units;
                    return (
                      <tr key={i.id} className="border-t border-line/60">
                        <td className="px-4 py-1.5">
                          {i.name}
                          {i.variant ? <span className="text-muted"> · {i.variant}</span> : null}
                        </td>
                        <td className="px-4 py-1.5" style={{ color: RARITY_META[i.rarity].color }}>
                          {RARITY_META[i.rarity].label}
                        </td>
                        <td className="px-4 py-1.5 text-right font-mono">{formatOdds(i.units)}</td>
                        <td className="px-4 py-1.5 text-right font-mono text-xs text-muted">
                          {from.toLocaleString()}–{(acc - 1).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t border-line font-semibold">
                    <td className="px-4 py-2" colSpan={2}>
                      Total
                    </td>
                    <td className={`px-4 py-2 text-right font-mono ${total === ODDS_TOTAL ? 'text-lime' : 'text-danger'}`}>{formatOdds(total)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </section>
  );
}
