/**
 * Default pack catalog. This is the seed for the `packs` collection in Firestore; once seeded,
 * Firestore is authoritative and admins edit packs from /admin.
 *
 * Odds are stored as integer "units" where 1,000,000 units = 100%. 1 unit = 0.0001%.
 * Integers avoid floating-point drift: every pack must total exactly ODDS_TOTAL.
 *
 * Every item is a fictional, non-redeemable digital collectible. Names reference real products
 * for theming only; collectibles carry no cash value and cannot be exchanged for the product.
 */
import type { Edition } from './editions';
import type { Rarity } from './rarity';

export const ODDS_TOTAL = 1_000_000;
export const START_COINS = 1000;

export const CATEGORIES = ['Cars', 'Gaming', 'Electronics', 'Luxury', 'Fashion', 'Accessories', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CatalogItem {
  id: string;
  name: string;
  /** Optional variant label to tell apart items that share a name. */
  variant?: string;
  rarity: Rarity;
  units: number;
  image: string;
  category: Category;
  description: string;
  /** Gameplay statistic only. Never a cash value. */
  score: number;
  /** Edition type. Standard when omitted. */
  edition?: Edition;
  /** Hard cap on copies ever issued (limited and numbered editions). The pack closes before it could be exceeded. */
  maxSupply?: number;
}

export interface CatalogPack {
  id: string;
  name: string;
  description: string;
  cost: number;
  art: string;
  theme: string;
  category: Category;
  collection: string;
  tags: ('featured' | 'new' | 'popular' | 'limited')[];
  published: boolean;
  items: CatalogItem[];
}

/** Collection score derived from odds: rarer items score higher. Deterministic, never money. */
export function scoreForUnits(units: number): number {
  return Math.max(1, Math.round(10 * Math.sqrt(ODDS_TOTAL / units)));
}

export function formatOdds(units: number): string {
  return `${(units / 10_000).toFixed(4)}%`;
}

type ItemSeed = Omit<CatalogItem, 'score'> & { score?: number };
const withScore = (i: ItemSeed): CatalogItem => ({ ...i, score: i.score ?? scoreForUnits(i.units) });

// ---------------------------------------------------------------------------------------------
// 1% Lambo — odds preserved exactly from the original Apps Script backend:
// lego 96.5 · ride 2.8 · rev8 0.6 · urus 0.09 · hur 0.009 · rev 0.001
// ---------------------------------------------------------------------------------------------
const lambo: CatalogPack = {
  id: 'lambo',
  name: '1% Lambo',
  description: 'Chase the raging bull. From brick-built supercars to the hybrid V12 Revuelto.',
  cost: 100,
  art: '/packs/lambo.webp',
  theme: '#F5B83D',
  category: 'Cars',
  collection: 'Raging Bull Collection',
  tags: ['featured', 'popular'],
  published: true,
  items: [
    { id: 'lego', name: 'LEGO Lamborghini Set', rarity: 'common', units: 965_000, image: '/items/lambo-lego.webp', category: 'Cars', description: 'A brick-built Lamborghini collectible.' },
    { id: 'ride', name: 'Lamborghini Ride-On', rarity: 'rare', units: 28_000, image: '/items/lambo-ride.webp', category: 'Cars', description: 'A pint-sized ride-on supercar collectible.' },
    { id: 'rev8', name: 'Revuelto 1:8 Scale Model', rarity: 'epic', units: 6_000, image: '/items/lambo-rev8.webp', category: 'Cars', description: 'Highly detailed 1:8 scale Revuelto collectible.' },
    { id: 'urus', name: 'Lamborghini Urus', rarity: 'legendary', units: 900, image: '/items/lambo-urus.webp', category: 'Cars', description: 'The super SUV, as a digital collectible.' },
    { id: 'hur', name: 'Lamborghini Huracán', rarity: 'mythic', units: 90, image: '/items/lambo-huracan.webp', category: 'Cars', description: 'The naturally aspirated V10 icon.' },
    { id: 'rev', name: 'Lamborghini Revuelto', rarity: 'ultra', units: 10, image: '/items/lambo-revuelto.webp', category: 'Cars', description: 'The flagship V12 hybrid. The 1%.' },
  ].map((i) => withScore(i as ItemSeed)),
};

// ---------------------------------------------------------------------------------------------
// PS5 Pro — exact drop table from the brief. Units: 0.0020% = 20 … 89.0000% = 890,000.
// Rarity bands from the brief: Ultra 0.002–0.01%, Mythic 0.1%, Legendary 1–1.2805%, Epic 5%,
// Common 89%. The 0.25% items fall between Mythic and Legendary bands; they are assigned
// Legendary (the next tier down from Mythic).
// ---------------------------------------------------------------------------------------------
const ps5: CatalogPack = {
  id: 'ps5-pro',
  name: 'PS5 Pro',
  description: 'Next-gen power. Consoles, OLED screens and the year’s biggest games in electric blue.',
  cost: 100,
  art: '/packs/ps5-pro.webp',
  theme: '#2F7BFF',
  category: 'Gaming',
  collection: 'Next-Gen Gaming Collection',
  tags: ['featured', 'new'],
  published: true,
  items: (
    [
      ['ps5p-lg77-8k', 'LG 77-Inch 8K Class OLED TV', 'ultra', 20, 'Electronics'],
      ['ps5p-lg83-4k', 'LG 83-Inch 4K Class OLED TV', 'ultra', 25, 'Electronics'],
      ['ps5p-ps5pro-30th', 'PlayStation 5 Pro 30th Anniversary Edition', 'ultra', 100, 'Gaming'],
      ['ps5p-ps4', 'Sony PlayStation 4 Console', 'ultra', 50, 'Gaming'],
      ['ps5p-ps5pro', 'PlayStation 5 Pro', 'legendary', 10_000, 'Gaming'],
      ['ps5p-ps5', 'PlayStation 5 Console', 'mythic', 1_000, 'Gaming'],
      ['ps5p-portal', 'Sony PlayStation Portal', 'mythic', 1_000, 'Gaming'],
      ['ps5p-dbsz', 'DRAGON BALL: Sparking! ZERO', 'legendary', 2_500, 'Gaming'],
      ['ps5p-bo6', 'Call of Duty: Black Ops 6', 'legendary', 2_500, 'Gaming'],
      ['ps5p-sh2', 'Silent Hill 2', 'legendary', 2_500, 'Gaming'],
      ['ps5p-cfb25', 'EA SPORTS College Football 25', 'legendary', 2_500, 'Gaming'],
      ['ps5p-plucky', 'The Plucky Squire', 'legendary', 2_500, 'Gaming'],
      ['ps5p-mlb24', 'MLB The Show 24', 'legendary', 2_500, 'Gaming'],
      ['ps5p-2k25', 'NBA 2K25', 'legendary', 2_500, 'Gaming'],
      ['ps5p-psn-gift-l', 'PlayStation Store Gift Card', 'legendary', 2_500, 'Gaming', 'Tier II'],
      ['ps5p-astro', 'Astro Bot', 'legendary', 2_500, 'Gaming'],
      ['ps5p-sxsg', 'Sonic X Shadow Generations', 'legendary', 2_500, 'Gaming'],
      ['ps5p-aw2', 'Alan Wake 2 Deluxe Edition', 'legendary', 2_500, 'Gaming'],
      ['ps5p-wwe24', 'WWE 2K24', 'legendary', 2_500, 'Gaming'],
      ['ps5p-frontiers', 'Sonic Frontiers', 'legendary', 12_805, 'Gaming'],
      ['ps5p-madden25', 'Madden NFL 25', 'legendary', 2_500, 'Gaming'],
      ['ps5p-nhl25', 'NHL 25', 'legendary', 2_500, 'Gaming'],
      ['ps5p-psn-gift-e', 'PlayStation Store Gift Card', 'epic', 50_000, 'Gaming', 'Tier I'],
      ['ps5p-voucher', '$5 Voucher', 'common', 890_000, 'Other'],
    ] as [string, string, Rarity, number, Category, string?][]
  ).map(([id, name, rarity, units, category, variant]) =>
    withScore({
      id,
      name,
      variant,
      rarity,
      units,
      category,
      image: `/items/${id}.webp`,
      description:
        id === 'ps5p-voucher'
          ? 'A commemorative slid voucher collectible. Non-redeemable: it has no cash value and cannot be exchanged for money, credit or goods.'
          : id.startsWith('ps5p-psn-gift')
            ? 'A themed gift-card collectible. Non-redeemable: it carries no store credit or cash value.'
            : `${name}, as a fictional digital collectible. Not redeemable for the physical product.`,
    }),
  ),
};

// ---------------------------------------------------------------------------------------------
// Nintendo Switch 2 — drop table from the brief. Odds in units (1,000,000 = 100%): 0.005% = 50 … 9.65% = 96,500.
// Trademarked product names are used only to describe fictional digital collectibles, as in the PS5 pack.
// ---------------------------------------------------------------------------------------------
const nintendo: CatalogPack = {
  id: 'nintendo-switch-2',
  name: 'Nintendo Switch 2',
  description: 'Next-level play. Consoles, bundles, controllers and the games that define the franchise.',
  cost: 100,
  art: '/packs/nintendo-switch-2.webp',
  theme: '#E10F0F',
  category: 'Gaming',
  collection: 'Nintendo Collection',
  tags: ['new'],
  published: true,
  items: (
    [
      ['nsw-bundle', 'Nintendo Switch 2 Bundle', 'ultra', 50, 'Gaming'],
      ['nsw-console', 'Nintendo Switch 2 Console', 'ultra', 150, 'Gaming'],
      ['nsw-mk-bundle', 'Switch 2 Mario Kart Bundle', 'ultra', 300, 'Gaming'],
      ['nsw-special', 'Switch 2 Special Edition', 'ultra', 500, 'Gaming'],
      ['nsw-oled-myth', 'Switch OLED', 'mythic', 1_000, 'Gaming'],
      ['nsw-lite-bundle', 'Switch Lite Bundle', 'mythic', 1_500, 'Gaming'],
      ['nsw-game-bundle', 'Switch 2 Game Bundle', 'legendary', 2_000, 'Gaming'],
      ['nsw-pro-2', 'Switch 2 Pro Controller', 'legendary', 3_000, 'Gaming'],
      ['nsw-oled-epic', 'Switch OLED', 'epic', 5_000, 'Gaming'],
      ['nsw-lite', 'Switch Lite', 'epic', 7_500, 'Gaming'],
      ['nsw-zelda', 'Zelda: Tears of the Kingdom', 'epic', 10_000, 'Gaming'],
      ['nsw-mk-world', 'Mario Kart World', 'epic', 12_500, 'Gaming'],
      ['nsw-pro', 'Nintendo Switch Pro Controller', 'rare', 20_000, 'Gaming'],
      ['nsw-voucher', 'Nintendo Switch Game Voucher', 'rare', 30_000, 'Gaming'],
      ['nsw-jamboree', 'Super Mario Party Jamboree', 'rare', 40_000, 'Gaming'],
      ['nsw-case-carry', 'Nintendo Switch Carrying Case', 'rare', 50_000, 'Gaming'],
      ['nsw-nso', 'Nintendo Switch Online 12 Months', 'common', 120_000, 'Gaming'],
      ['nsw-wrist', 'Joy-Con Wrist Straps', 'common', 110_000, 'Accessories'],
      ['nsw-protector', 'Screen Protector', 'common', 100_000, 'Accessories'],
      ['nsw-case', 'Nintendo Switch Case', 'common', 100_000, 'Accessories'],
      ['nsw-keychain', 'Mario Keychain', 'common', 100_000, 'Accessories'],
      ['nsw-stickers', 'Nintendo Stickers', 'common', 100_000, 'Accessories'],
      ['nsw-lanyard', 'Nintendo Lanyard', 'common', 90_000, 'Accessories'],
      ['nsw-mystery', 'Nintendo Mystery Accessory', 'common', 96_500, 'Accessories'],
    ] as [string, string, Rarity, number, Category][]
  ).map(([id, name, rarity, units, category]) =>
    withScore({
      id,
      name,
      rarity,
      units,
      category,
      image: `/items/${id}.svg`,
      description: `${name}, as a fictional digital collectible. Not redeemable for the physical product.`,
    }),
  ),
};

export const DEFAULT_PACKS: CatalogPack[] = [lambo, ps5, nintendo];

export function validatePackOdds(items: { units: number }[]): { ok: boolean; total: number } {
  const total = items.reduce((a, i) => a + i.units, 0);
  const ok = total === ODDS_TOTAL && items.every((i) => Number.isInteger(i.units) && i.units > 0);
  return { ok, total };
}

/** Maps a roll in [0, ODDS_TOTAL) onto the item list using cumulative integer odds. */
export function pickByRoll<T extends { units: number }>(items: T[], roll: number): T {
  let acc = 0;
  for (const it of items) {
    acc += it.units;
    if (roll < acc) return it;
  }
  return items[items.length - 1];
}
