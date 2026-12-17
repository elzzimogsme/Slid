'use client';
import Link from 'next/link';
import { Info } from 'lucide-react';

/** Shown while the SLID_ENABLE_P2P_TRANSFERS flag is off: nothing moves between players. */
export function P2PNotice({ enabled }: { enabled: boolean }) {
  if (enabled) return null;
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-sky/30 bg-sky/[0.07] p-4 text-sm">
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky" />
      <p className="text-soft">
        <b className="text-white">Marketplace preview.</b> You can browse, list, favorite and wishlist collectibles. Purchases and trades between players are switched off until slid completes its legal review — no coins move between players while this notice is shown.{' '}
        <Link href="/legal/marketplace-rules" className="text-sky hover:underline">
          Marketplace rules
        </Link>
      </p>
    </div>
  );
}

