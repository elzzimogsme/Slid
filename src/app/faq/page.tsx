import type { Metadata } from 'next';
import Link from 'next/link';
import { START_COINS } from '@/lib/catalog';
import { MARKET_FEE_PCT } from '@/lib/limits';

export const metadata: Metadata = {
  title: 'FAQ',
  description: 'Frequently asked questions about slid packs, Slid Coins, odds, trading and accounts.',
  alternates: { canonical: '/faq' },
};

const QA: [string, React.ReactNode][] = [
  ['Is slid free?', <>Yes. You start with {START_COINS.toLocaleString()} Slid Coins and earn more from daily rewards, quests and achievements. There is nothing to buy.</>],
  ['Can I buy or cash out Slid Coins?', <>No. Slid Coins can’t be purchased, have no cash value, and can’t be withdrawn, redeemed or exchanged for money, crypto, gift cards or goods.</>],
  ['Do I get the real product if I pull it?', <>No. Every collectible is a digital game item. Real product names and images only describe the collectible; slid isn’t affiliated with those brands.</>],
  ['Are the odds real?', <>Yes — the odds on each pack page are exactly what the server rolls, with no hidden adjustments. See <Link href="/legal/fairness" className="text-sky hover:underline">Fairness &amp; Odds</Link> for how a result is chosen.</>],
  ['What is a demo open?', <>A free preview using the same odds. It’s clearly labelled, costs nothing and awards nothing.</>],
  ['Why do I need to verify my phone?', <>SMS verification on every new sign-in protects your collection from account takeovers. Your number is never shown to other players.</>],
  ['How does the marketplace work?', <>List collectibles for Slid Coins; buyers pay and receive the item in one atomic step. A {MARKET_FEE_PCT}% coin fee is removed from circulation. Player-to-player purchases and trades may be switched off during the beta.</>],
  ['How do trades work?', <>Both players must confirm the same version of an offer. Any change resets both confirmations. Offers expire after 72 hours. See the <Link href="/legal/trading-rules" className="text-sky hover:underline">Trading Rules</Link>.</>],
  ['Who can see my inventory?', <>You choose: everyone, friends or only you, in <Link href="/settings?tab=privacy" className="text-sky hover:underline">Settings → Privacy</Link>. You can also hide your pulls from the live feed.</>],
  ['How do I delete my account?', <>Settings → Data → Delete account. You can download your data first.</>],
];

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-[860px] px-4 py-10 md:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Frequently asked questions</h1>
      <div className="mt-8 space-y-3">
        {QA.map(([q, a]) => (
          <details key={q} className="group rounded-2xl border border-line bg-card/60 p-5 open:border-line-2">
            <summary className="cursor-pointer list-none font-semibold marker:hidden">
              <span className="mr-2 inline-block text-lime transition-transform group-open:rotate-90">›</span>
              {q}
            </summary>
            <p className="mt-3 text-[15px] leading-relaxed text-soft">{a}</p>
          </details>
        ))}
      </div>
      <p className="mt-8 text-sm text-muted">
        Still stuck? Visit <Link href="/support" className="text-sky hover:underline">Support</Link>.
      </p>
    </div>
  );
}
