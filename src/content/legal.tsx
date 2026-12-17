import Link from 'next/link';
import type { ReactNode } from 'react';
import { START_COINS } from '@/lib/catalog';
import { MAX_ACTIVE_LISTINGS, TRADE_MAX_COINS, TRADE_MAX_ITEMS } from '@/lib/limits';
import { CategoryFees, LiveFees } from '@/components/market/LiveFees';
import { MAX_OPEN_OFFERS, MIN_OFFER_PCT } from '@/lib/offers';
import { VALUATION } from '@/lib/valuation';

export interface LegalDoc {
  title: string;
  summary: string;
  sections: { id: string; h: string; body: ReactNode }[];
}

/** Draft date shown on every policy until counsel signs off. */
export const LEGAL_UPDATED = '17 December 2026';

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="text-sky hover:underline">
    {children}
  </Link>
);

export const LEGAL: Record<string, LegalDoc> = {
  terms: {
    title: 'Terms of Service',
    summary: 'The rules for using slid, a free-to-play digital collectibles game with a virtual currency that has no cash value.',
    sections: [
      {
        id: 'about',
        h: 'What slid is',
        body: (
          <>
            <p>slid is an entertainment service where players open digital packs with Slid Coins, collect digital items, complete quests and interact with other players. By creating an account you agree to these Terms, the <A href="/legal/privacy">Privacy Policy</A> and the <A href="/legal/community-guidelines">Community Guidelines</A>.</p>
            <p>Collectibles are digital game items. Names and images of real-world products are used only to describe a collectible; slid is not affiliated with, sponsored by or endorsed by those brands, and no collectible can be exchanged for the physical product it depicts.</p>
          </>
        ),
      },
      {
        id: 'eligibility',
        h: 'Eligibility and accounts',
        body: (
          <ul>
            <li>You must be at least 13 years old, or older where local law requires, and have permission from a parent or guardian if you are a minor.</li>
            <li>You sign in with your Google account. One account per person. You are responsible for activity on your account.</li>
            <li>Don’t share your account, sell it or access someone else’s. slid staff will never ask for your password or verification code.</li>
          </ul>
        ),
      },
      {
        id: 'coins',
        h: 'Slid Coins',
        body: (
          <ul>
            <li>New accounts receive {START_COINS.toLocaleString()} Slid Coins. More can be earned through daily rewards, quests and achievements.</li>
            <li>
              <b>Slid Coins cannot be purchased with real money, have no cash value, and cannot be withdrawn, redeemed, cashed out or exchanged for money, cryptocurrency, gift cards or goods.</b>
            </li>
            <li>Coins and collectibles are a limited, revocable licence to use game content. They are not your property and are not a deposit, stored value or financial instrument.</li>
            <li>We may adjust balances to correct errors, bugs or abuse, and will log any such adjustment.</li>
          </ul>
        ),
      },
      {
        id: 'packs',
        h: 'Packs and odds',
        body: (
          <p>
            Each pack lists every possible collectible and its exact probability. Outcomes are decided on our servers with a cryptographically secure random number generator at the published odds — there are no hidden adjustments, pity systems or player-specific odds. See <A href="/legal/fairness">Fairness &amp; Odds</A>.
          </p>
        ),
      },
      {
        id: 'market',
        h: 'Marketplace and trading',
        body: (
          <p>
            Where available, players may list collectibles for Slid Coins and propose trades, subject to the <A href="/legal/marketplace-rules">Marketplace Rules</A> and <A href="/legal/trading-rules">Trading Rules</A>. Transfers between players may be disabled in some regions or during reviews. Marketplace sales carry small fees in Slid Coins, including a small commission (currently <LiveFees field="offerPct" />) on sales completed through an accepted offer or counteroffer; the exact amount is always shown before you confirm. Arranging real-money payment for coins, collectibles or accounts is prohibited and leads to suspension.
          </p>
        ),
      },
      {
        id: 'conduct',
        h: 'Conduct and enforcement',
        body: (
          <p>
            Follow the <A href="/legal/community-guidelines">Community Guidelines</A>. We may remove content, restrict features, suspend or close accounts that break these Terms, and reverse items or coins obtained through exploits, fraud or rule violations.
          </p>
        ),
      },
      {
        id: 'ending',
        h: 'Closing your account',
        body: (
          <p>
            You can export your data or delete your account at any time from <A href="/settings?tab=data">Settings → Data</A>. Deleting your account permanently removes your coins and collectibles; they have no value and are not refunded.
          </p>
        ),
      },
      {
        id: 'service',
        h: 'Changes, availability and liability',
        body: (
          <p>
            slid is provided “as is”. We may change, pause or discontinue features, packs or the service. To the extent permitted by law, slid is not liable for indirect or consequential losses, and our total liability is limited to the greater of the amount you paid us in the past 12 months (which, because slid sells nothing, is normally zero) or the minimum required by law. Nothing here limits rights you have under consumer law.
          </p>
        ),
      },
      {
        id: 'contact',
        h: 'Contact',
        body: (
          <p>
            Questions about these Terms: <A href="/support">Support</A>.
          </p>
        ),
      },
    ],
  },

  privacy: {
    title: 'Privacy Policy',
    summary: 'What we collect, why, who can see it and how to export or delete it.',
    sections: [
      {
        id: 'collect',
        h: 'What we collect',
        body: (
          <ul>
            <li>
              <b>Account:</b> your Google account identifier and email address (used to sign you in and contact you about your account; never shown to other players).
            </li>
            <li>
              <b>Profile:</b> username, avatar, bio, cosmetics, privacy settings.
            </li>
            <li>
              <b>Game activity:</b> pack openings, inventory, coin ledger, quests, achievements, listings, trades, messages, posts, reports.
            </li>
            <li>
              <b>Security:</b> sign-in times, approximate device/browser description and session records, used to protect your account and show you your login activity.
            </li>
          </ul>
        ),
      },
      {
        id: 'use',
        h: 'How we use it',
        body: (
          <ul>
            <li>Run the game: authenticate you, keep balances and inventories correct, deliver messages and notifications.</li>
            <li>Keep slid safe: prevent fraud, abuse, multi-accounting and scams; investigate reports.</li>
            <li>Improve the service with aggregated statistics.</li>
          </ul>
        ),
      },
      {
        id: 'visibility',
        h: 'What other players can see',
        body: (
          <p>
            Your username, SLID ID, avatar, level, badges and, depending on your <A href="/settings?tab=privacy">privacy settings</A>, your inventory, activity, wishlist, online status and live-feed pulls. Your email and phone number are never visible to other players.
          </p>
        ),
      },
      {
        id: 'processors',
        h: 'Service providers',
        body: <p>We use Google Firebase (authentication, database, storage) and our hosting provider to run slid. They process data on our behalf under their terms. We do not sell personal data or use it for third-party advertising.</p>,
      },
      {
        id: 'rights',
        h: 'Your choices and rights',
        body: (
          <p>
            Download a copy of your data or delete your account from <A href="/settings?tab=data">Settings → Data</A>. Deleting your account removes your profile and game data; some records (security logs, completed transaction records, moderation reports) are kept for a limited time where needed for safety, fraud prevention or legal obligations. Depending on where you live you may have further rights — contact <A href="/support">Support</A>.
          </p>
        ),
      },
      {
        id: 'children',
        h: 'Children',
        body: <p>slid is not directed to children under 13 and we do not knowingly collect their data. If you believe a child has created an account, contact Support.</p>,
      },
    ],
  },

  'community-guidelines': {
    title: 'Community Guidelines',
    summary: 'Be kind, keep it in the game, and keep each other safe.',
    sections: [
      {
        id: 'respect',
        h: 'Respect other players',
        body: <p>No harassment, hate speech, threats, bullying, sexual content or content targeting someone’s identity. Disagree with ideas, not people.</p>,
      },
      {
        id: 'scams',
        h: 'No scams or off-platform deals',
        body: (
          <ul>
            <li>Never ask for or offer real money, gift cards, crypto or other payment for coins, collectibles or accounts.</li>
            <li>Never ask for passwords, verification codes or personal information.</li>
            <li>No impersonating staff, other players or brands.</li>
            <li>No misleading listings, bait-and-switch trades or fake giveaways.</li>
          </ul>
        ),
      },
      {
        id: 'spam',
        h: 'No spam or exploits',
        body: <p>No flooding, advertising, referral spam, automation, bots or exploiting bugs. Report bugs to Support instead of using them.</p>,
      },
      {
        id: 'privacy',
        h: 'Protect privacy',
        body: <p>Don’t share anyone’s personal information, including your own phone number or address, in posts or messages.</p>,
      },
      {
        id: 'enforcement',
        h: 'Reporting and enforcement',
        body: <p>Use the Report button on any profile, post, comment, message, listing or trade. Moderators review reports and may remove content, restrict marketplace or messaging access, or suspend accounts. Serious or repeated violations lead to permanent bans.</p>,
      },
    ],
  },

  'marketplace-rules': {
    title: 'Marketplace Rules',
    summary: 'How listing and buying collectibles for Slid Coins works.',
    sections: [
      {
        id: 'status',
        h: 'Availability',
        body: <p>Purchases between players are controlled by a server-side switch and may be disabled during the beta or in some regions. While it is off you can still browse, list, favorite and wishlist collectibles, but no coins or items move between players.</p>,
      },
      {
        id: 'listing',
        h: 'Listing',
        body: (
          <ul>
            <li>Prices are in whole Slid Coins only. Listings in real currency, or that mention off-platform payment, are removed.</li>
            <li>A listed collectible is locked: it can’t be traded or listed again until you cancel the listing or it sells.</li>
            <li>You can have up to {MAX_ACTIVE_LISTINGS} active listings.</li>
            <li>Descriptions must be accurate and follow the Community Guidelines.</li>
          </ul>
        ),
      },
      {
        id: 'buying',
        h: 'Buy Now',
        body: (
          <ul>
            <li>Purchases are atomic: the coins leave your balance and the collectible arrives in your inventory in a single step, or nothing happens. A listing can never be sold twice.</li>
            <li>You see the price, any fees and your total before you confirm. If the price or fees change after you open a listing, the purchase is stopped so you can review them.</li>
            <li>Completed purchases are final, except where we reverse transactions involving fraud or exploits.</li>
          </ul>
        ),
      },
      {
        id: 'offers',
        h: 'Offers and counteroffers',
        body: (
          <ul>
            <li>You can offer less than the asking price. Offers must be at least {MIN_OFFER_PCT}% of the asking price and below it (at the asking price, use Buy Now).</li>
            <li>One open offer per listing per buyer, and up to {MAX_OPEN_OFFERS} open offers in total. You can raise or withdraw your offer while it is open.</li>
            <li>The seller can accept, decline or counter once per round. You can accept a counteroffer, answer it with a new amount, or walk away.</li>
            <li>Coins are not held while an offer is open. Your balance is checked when you offer and again when the offer is accepted; if it is too low then, the sale does not happen.</li>
            <li>Accepting is final: the sale completes immediately at the amount both of you saw, and any other open offers on that listing close. Nothing is ever charged at a different amount than the one on screen.</li>
            <li>Offers expire 48 hours after the last change. You get a reminder a few hours before an offer that is waiting on you expires.</li>
            <li>Offers follow the same switch as purchases and may be turned off during the beta.</li>
          </ul>
        ),
      },
      {
        id: 'fees',
        h: 'Fees',
        body: (
          <>
            <p>Fees are charged in Slid Coins and removed from circulation (nobody is paid them). Current rates:</p>
            <ul>
              <li>
                Buy Now sales: <LiveFees field="salePct" /> of the price, deducted from the seller’s proceeds.
              </li>
              <li>
                Sales through an accepted offer or counteroffer: a very small commission of <LiveFees field="offerPct" /> of the agreed price, deducted from the seller’s proceeds. Making, raising, withdrawing, declining or countering an offer is free; the commission applies only when a sale completes.
              </li>
              <li>
                Every fee is at least <LiveFees field="minFee" /> and never more than the price.
              </li>
              <li>
                Buyer fee: <LiveFees field="buyerPct" /> (added to the buyer’s total only if it is above 0%).
              </li>
              <CategoryFees />
            </ul>
            <p>Rates can change. The exact fee is shown before anyone confirms, and a change never applies to a sale you already confirmed. There are no real-money fees because there is no real money.</p>
          </>
        ),
      },
      {
        id: 'editions',
        h: 'Editions and serial numbers',
        body: (
          <ul>
            <li>Every copy gets a permanent serial number when it is pulled (for example #0042). Serial numbers never change when a copy is sold or traded, and are never reused.</li>
            <li>Limited and Numbered editions have a fixed maximum supply (for example #0042 / 1,000). When a capped collectible runs out, its pack closes until it is updated; the pack never quietly skips the item, so published odds stay true.</li>
          </ul>
        ),
      },
      {
        id: 'valuations',
        h: 'Market estimates and price history',
        body: (
          <ul>
            <li>Market estimates come only from completed sales: at least {VALUATION.minSales} in the last {VALUATION.lookbackDays} days, weighted toward recent sales and capped at the lowest current listing. Otherwise we show “Insufficient market data”.</li>
            <li>Asking prices, rarity and pack odds are never used as a price. Sales flagged as suspicious are left out of estimates and charts.</li>
            <li>Estimates are in Slid Coins and describe the slid marketplace only. They are not valuations of the real-world products collectibles depict, and nothing can be cashed out.</li>
          </ul>
        ),
      },
      {
        id: 'integrity',
        h: 'Fair trading',
        body: (
          <ul>
            <li>Buying from yourself (including through a second account), passing the same collectible back and forth, or trading at made-up prices to move an estimate is not allowed.</li>
            <li>Our systems flag patterns such as repeated sales between the same two players, a copy returning to a recent owner, extreme prices and brand-new accounts. A flag is reviewed by a person and is not an accusation; flagged sales are kept out of estimates while that happens.</li>
            <li>We may restrict marketplace access, reverse transactions involving fraud or exploits, or suspend accounts.</li>
          </ul>
        ),
      },
      {
        id: 'reviews',
        h: 'Reviews and reputation',
        body: <p>Buyers can leave one review per completed purchase. Reputation is calculated from completed trades, sales, purchases and reviews, and reduced by upheld reports.</p>,
      },
      {
        id: 'value',
        h: 'No cash value',
        body: <p>Prices on slid reflect what players choose to spend in Slid Coins. They are not valuations of the real-world products collectibles depict, and nothing on slid can be redeemed or cashed out.</p>,
      },
    ],
  },

  'trading-rules': {
    title: 'Trading Rules',
    summary: 'Direct trades between players, step by step.',
    sections: [
      {
        id: 'status',
        h: 'Availability',
        body: <p>Direct trades are controlled by the same server-side switch as marketplace purchases and may be disabled. While off, the trade builder can still check whether an offer would be valid, without locking or moving anything.</p>,
      },
      {
        id: 'how',
        h: 'How a trade works',
        body: (
          <ol>
            <li>You choose up to {TRADE_MAX_ITEMS} collectibles and up to {TRADE_MAX_COINS.toLocaleString()} coins on each side and send the offer. Your side is locked while the offer is open.</li>
            <li>Either player can change the offer. Every change creates a new version and resets both confirmations.</li>
            <li>The trade completes only when both players confirm the same version. The exchange is atomic: everything moves at once, or nothing does.</li>
            <li>Offers expire after 72 hours. Declining, cancelling or expiry releases all locks.</li>
          </ol>
        ),
      },
      {
        id: 'safety',
        h: 'Stay safe',
        body: <p>Review every item before confirming. Never accept promises of payment or items outside slid — they are not enforceable and are against the rules.</p>,
      },
      {
        id: 'disputes',
        h: 'Disputes',
        body: <p>If something went wrong with a completed trade, open a dispute from the trade page. A moderator reviews the full trade record. Disputes don’t automatically reverse trades.</p>,
      },
    ],
  },

  fairness: {
    title: 'Fairness & Odds',
    summary: 'Exactly how pack outcomes are decided.',
    sections: [
      {
        id: 'published',
        h: 'Published odds are the real odds',
        body: (
          <p>
            Every pack page lists every collectible and its probability. Odds are stored as whole numbers out of 1,000,000 (so 0.0010% is exactly 10 in a million) and must add up to exactly 100% before a pack can be published. Displayed percentages are exact, not rounded.
          </p>
        ),
      },
      {
        id: 'rng',
        h: 'How a result is chosen',
        body: (
          <ol>
            <li>When you open a pack, our server deducts the cost and draws a random whole number from 0 to 999,999 using a cryptographically secure generator.</li>
            <li>Items are laid end to end in the order shown on the pack page, each taking up as many numbers as its odds units. The item covering the drawn number is your result.</li>
            <li>The result, the roll, the pack version and a fingerprint (hash) of the odds table are saved with the opening.</li>
          </ol>
        ),
      },
      {
        id: 'no-adjust',
        h: 'What we never do',
        body: (
          <ul>
            <li>No hidden or per-player odds, streak adjustments, pity timers or “near-miss” engineering.</li>
            <li>The opening animation is decided after the server result and only shows it; filler cards in the reel are random draws at the same published odds.</li>
            <li>Demo opens use the same odds but are clearly labelled and award nothing.</li>
          </ul>
        ),
      },
      {
        id: 'changes',
        h: 'Changes to odds',
        body: <p>Changing a pack’s odds, cost or items creates a new pack version. Past openings keep the version and odds fingerprint they were rolled with, so history can’t be rewritten.</p>,
      },
      {
        id: 'cost',
        h: 'No real money',
        body: <p>Packs are opened only with Slid Coins, which can’t be bought and have no cash value. Collectibles can’t be redeemed for the products they depict.</p>,
      },
    ],
  },

  'account-security': {
    title: 'Account Security',
    summary: 'How slid protects your account and what to do if something looks wrong.',
    sections: [
      {
        id: 'mfa',
        h: 'Google sign-in',
        body: <p>slid accounts sign in with Google only; we never see or store a password. Our servers check your Google-issued session on every request and reject any that are invalid, expired or signed out. Turn on 2-Step Verification on your Google account for stronger protection.</p>,
      },
      {
        id: 'codes',
        h: 'Protect your codes',
        body: <p>Never share a verification code. slid staff will never ask for one, and no legitimate trade, giveaway or support request needs it.</p>,
      },
      {
        id: 'activity',
        h: 'Review your activity',
        body: (
          <p>
            <A href="/settings?tab=security">Settings → Security</A> shows recent sign-ins and lets you sign out everywhere and report a compromised account.
          </p>
        ),
      },
      {
        id: 'compromised',
        h: 'If you think your account was compromised',
        body: (
          <ol>
            <li>Secure your Google account first (change its password, review its security page).</li>
            <li>In slid, use “Report compromised account”. It signs out every session and flags your account for staff review.</li>
          </ol>
        ),
      },
    ],
  },
};
