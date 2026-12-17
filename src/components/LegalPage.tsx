import Link from 'next/link';
import { FileText } from 'lucide-react';
import { LEGAL, LEGAL_UPDATED, type LegalDoc } from '@/content/legal';

const NAV: [string, string][] = [
  ['terms', 'Terms of Service'],
  ['privacy', 'Privacy Policy'],
  ['community-guidelines', 'Community Guidelines'],
  ['marketplace-rules', 'Marketplace Rules'],
  ['trading-rules', 'Trading Rules'],
  ['fairness', 'Fairness & Odds'],
  ['account-security', 'Account Security'],
];

/** Shared layout for policy pages. Server component: plain HTML, indexable, no client JS. */
export function LegalPage({ slug, doc, extra }: { slug: string; doc: LegalDoc; extra?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1100px] gap-8 px-4 py-10 md:px-6 lg:grid-cols-[220px_1fr]">
      <aside className="hidden lg:block">
        <nav className="sticky top-24 space-y-1 text-sm">
          {NAV.map(([s, l]) => (
            <Link key={s} href={`/legal/${s}`} className={s === slug ? 'block rounded-lg bg-lime/10 px-3 py-2 font-medium text-lime' : 'block rounded-lg px-3 py-2 text-muted hover:text-white'}>
              {l}
            </Link>
          ))}
          <Link href="/support" className="block rounded-lg px-3 py-2 text-muted hover:text-white">
            Support
          </Link>
        </nav>
      </aside>
      <article className="min-w-0">
        <div className="mb-6 rounded-xl border border-warn/30 bg-warn/[0.06] px-4 py-3 text-xs text-soft">
          <b className="text-warn">Draft.</b> This document is a working draft for legal review and may change before launch.
        </div>
        <p className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted">
          <FileText className="h-4 w-4" /> Last updated {LEGAL_UPDATED}
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">{doc.title}</h1>
        <p className="mt-3 text-lg text-soft">{doc.summary}</p>
        <nav className="mt-6 flex flex-wrap gap-2 text-xs">
          {doc.sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="rounded-md bg-card px-2.5 py-1 text-muted hover:text-white">
              {s.h}
            </a>
          ))}
        </nav>
        <div className="legal mt-8 space-y-8">
          {doc.sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="mb-3 text-xl font-bold">{s.h}</h2>
              <div className="space-y-3 text-[15px] leading-relaxed text-soft">{s.body}</div>
            </section>
          ))}
          {extra}
        </div>
      </article>
    </div>
  );
}

export const LEGAL_SLUGS = Object.keys(LEGAL);
