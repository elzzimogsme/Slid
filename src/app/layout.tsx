import type { Metadata, Viewport } from 'next';
import { Outfit } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers/Providers';
import { AppShell } from '@/components/shell/AppShell';

const outfit = Outfit({ subsets: ['latin'], variable: '--font-outfit', display: 'swap' });

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'slid — open packs, collect, trade', template: '%s · slid' },
  description: 'slid is a digital collectibles platform. Open packs with published odds, build your collection, complete quests and climb the leaderboards. Slid Coins have no cash value.',
  applicationName: 'slid',
  openGraph: { type: 'website', siteName: 'slid', title: 'slid — open packs, collect, trade', description: 'Open packs with published odds, build your collection and climb the leaderboards.' },
  twitter: { card: 'summary_large_image' },
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = { themeColor: '#111820', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={outfit.variable}>
      <body className="slid-bg min-h-dvh font-sans">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
