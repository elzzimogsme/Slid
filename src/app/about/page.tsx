import type { Metadata } from 'next';
import Link from 'next/link';
import { Box, Scale, ShieldCheck, Users } from 'lucide-react';

export const metadata: Metadata = {
  title: 'About',
  description: 'slid is a free digital collectibles game: open packs with transparent odds, build your collection and play with friends.',
  alternates: { canonical: '/about' },
};

const POINTS = [
  { icon: Box, h: 'Open packs', b: 'Every pack shows every collectible and its exact odds before you open it.' },
  { icon: Scale, h: 'Fair by design', b: 'Outcomes are rolled on our servers with a secure random generator. No hidden odds, no pity timers.' },
  { icon: Users, h: 'Collect together', b: 'Friends, messages, a community feed, leaderboards, quests and achievements.' },
  { icon: ShieldCheck, h: 'No real money', b: 'Slid Coins are free, have no cash value and can’t be bought or cashed out.' },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-[960px] px-4 py-12 md:px-6">
      <h1 className="text-4xl font-extrabold tracking-tight md:text-5xl">
        About <span className="text-lime">slid</span>
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-soft">slid is a digital collectibles game. Open packs, chase rare pulls, show off your collection and play with friends — all with a free virtual currency.</p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {POINTS.map(({ icon: Icon, h, b }) => (
          <div key={h} className="rounded-2xl border border-line bg-card/60 p-5">
            <Icon className="h-6 w-6 text-lime" />
            <h2 className="mt-3 font-bold">{h}</h2>
            <p className="mt-1 text-sm text-soft">{b}</p>
          </div>
        ))}
      </div>
      <p className="mt-10 text-sm text-muted">
        Product names and images shown on collectibles belong to their owners; slid is not affiliated with or endorsed by them. Read the <Link href="/legal/terms" className="text-sky hover:underline">Terms</Link> and <Link href="/legal/fairness" className="text-sky hover:underline">Fairness &amp; Odds</Link>.
      </p>
    </div>
  );
}
