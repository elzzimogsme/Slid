/** Quest + achievement definitions. Quests are seeded into Firestore (`quests`) and editable by admins. */

export type QuestEvent =
  | 'open_pack'
  | 'discover_item'
  | 'discover_rare_plus'
  | 'discover_epic_plus'
  | 'collect_unique'
  | 'favorite_item'
  | 'visit_marketplace'
  | 'view_listing'
  | 'add_friend'
  | 'complete_trade'
  | 'create_listing'
  | 'market_transaction'
  | 'claim_daily_quest'
  | 'visit_pack_category'
  | 'collection_milestone';

export const QUEST_EVENTS: QuestEvent[] = [
  'open_pack', 'discover_item', 'discover_rare_plus', 'discover_epic_plus', 'collect_unique', 'favorite_item',
  'visit_marketplace', 'view_listing', 'add_friend', 'complete_trade', 'create_listing', 'market_transaction',
  'claim_daily_quest', 'visit_pack_category', 'collection_milestone',
];

export interface QuestReward {
  coins: number;
  xp: number;
  badge?: string;
  title?: string;
}

export interface QuestDef {
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  description: string;
  event: QuestEvent;
  target: number;
  reward: QuestReward;
  active: boolean;
  order: number;
}

export const DEFAULT_QUESTS: QuestDef[] = [
  { id: 'd-open3', period: 'daily', title: 'Warm Up', description: 'Open 3 packs.', event: 'open_pack', target: 3, reward: { coins: 150, xp: 30 }, active: true, order: 1 },
  { id: 'd-open10', period: 'daily', title: 'Pack Addict', description: 'Open 10 packs.', event: 'open_pack', target: 10, reward: { coins: 400, xp: 80 }, active: true, order: 2 },
  { id: 'd-discover5', period: 'daily', title: "Collector's Eye", description: 'Discover 5 collectibles.', event: 'discover_item', target: 5, reward: { coins: 150, xp: 30 }, active: true, order: 3 },
  { id: 'd-rare2', period: 'daily', title: 'Rare Find', description: 'Discover 2 Rare-or-better collectibles.', event: 'discover_rare_plus', target: 2, reward: { coins: 300, xp: 50 }, active: true, order: 4 },
  { id: 'd-fav3', period: 'daily', title: 'Curator', description: 'Favorite 3 items in your inventory.', event: 'favorite_item', target: 3, reward: { coins: 100, xp: 20 }, active: true, order: 5 },
  { id: 'd-market', period: 'daily', title: 'Window Shopper', description: 'Visit the marketplace.', event: 'visit_marketplace', target: 1, reward: { coins: 50, xp: 10 }, active: true, order: 6 },
  { id: 'd-view5', period: 'daily', title: 'Browsing the Aisles', description: 'View 5 marketplace listings.', event: 'view_listing', target: 5, reward: { coins: 100, xp: 20 }, active: true, order: 7 },
  { id: 'd-friend', period: 'daily', title: 'Say Hi', description: 'Add a friend.', event: 'add_friend', target: 1, reward: { coins: 150, xp: 30 }, active: true, order: 8 },
  { id: 'd-trade1', period: 'daily', title: 'Deal Maker', description: 'Complete 1 trade.', event: 'complete_trade', target: 1, reward: { coins: 200, xp: 40 }, active: true, order: 9 },

  { id: 'w-open20', period: 'weekly', title: 'Regular', description: 'Open 20 packs.', event: 'open_pack', target: 20, reward: { coins: 600, xp: 120 }, active: true, order: 1 },
  { id: 'w-open50', period: 'weekly', title: 'Marathon', description: 'Open 50 packs.', event: 'open_pack', target: 50, reward: { coins: 1500, xp: 300, title: 'Marathoner' }, active: true, order: 2 },
  { id: 'w-discover30', period: 'weekly', title: 'Hoarder', description: 'Discover 30 collectibles.', event: 'discover_item', target: 30, reward: { coins: 700, xp: 140 }, active: true, order: 3 },
  { id: 'w-unique5', period: 'weekly', title: 'Variety Pack', description: 'Collect 5 different items you have never owned before.', event: 'collect_unique', target: 5, reward: { coins: 800, xp: 160 }, active: true, order: 4 },
  { id: 'w-daily10', period: 'weekly', title: 'Mission Control', description: 'Complete 10 daily missions.', event: 'claim_daily_quest', target: 10, reward: { coins: 1000, xp: 200, badge: 'badge-mission' }, active: true, order: 5 },
  { id: 'w-epic', period: 'weekly', title: 'Purple Haze', description: 'Discover an Epic-or-better collectible.', event: 'discover_epic_plus', target: 1, reward: { coins: 500, xp: 100 }, active: true, order: 6 },
  { id: 'w-fav10', period: 'weekly', title: 'Tastemaker', description: 'Favorite 10 collectibles.', event: 'favorite_item', target: 10, reward: { coins: 300, xp: 60 }, active: true, order: 7 },
  { id: 'w-friends3', period: 'weekly', title: 'Squad Up', description: 'Add 3 friends.', event: 'add_friend', target: 3, reward: { coins: 500, xp: 100 }, active: true, order: 8 },
  { id: 'w-cat2', period: 'weekly', title: 'Explorer', description: 'Visit 2 different pack categories.', event: 'visit_pack_category', target: 2, reward: { coins: 200, xp: 40 }, active: true, order: 9 },
  { id: 'w-list3', period: 'weekly', title: 'Open for Business', description: 'List 3 collectibles on the marketplace.', event: 'create_listing', target: 3, reward: { coins: 400, xp: 80 }, active: true, order: 10 },
  { id: 'w-trade5', period: 'weekly', title: 'Trader', description: 'Complete 5 trades or marketplace deals.', event: 'market_transaction', target: 5, reward: { coins: 1200, xp: 240, title: 'Trader' }, active: true, order: 11 },
  { id: 'w-collection', period: 'weekly', title: 'Milestone', description: 'Reach a collection milestone (25/50/75/100% of a pack).', event: 'collection_milestone', target: 1, reward: { coins: 800, xp: 160 }, active: true, order: 12 },
];

export interface ProfileStats {
  packsOpened: number;
  itemsCollected: number;
  uniqueItems: number;
  rareFinds: number;
  epicFinds: number;
  legendaryFinds: number;
  mythicFinds: number;
  ultraFinds: number;
  collectionsCompleted: number;
  questsCompleted: number;
  friends: number;
  listingsViewed: number;
  tradesCompleted: number;
  marketSales: number;
  marketPurchases: number;
  collectionScore: number;
  achievements: number;
  posts: number;
}

export const EMPTY_STATS: ProfileStats = {
  packsOpened: 0, itemsCollected: 0, uniqueItems: 0, rareFinds: 0, epicFinds: 0, legendaryFinds: 0, mythicFinds: 0,
  ultraFinds: 0, collectionsCompleted: 0, questsCompleted: 0, friends: 0, listingsViewed: 0, tradesCompleted: 0,
  marketSales: 0, marketPurchases: 0, collectionScore: 0, achievements: 0, posts: 0,
};

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  stat: keyof ProfileStats;
  threshold: number;
  reward: QuestReward;
  icon: string; // lucide icon name
  tier: 'bronze' | 'silver' | 'gold' | 'prism';
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-open', title: 'First Opening', description: 'Open your first pack.', stat: 'packsOpened', threshold: 1, reward: { coins: 100, xp: 20, badge: 'badge-first-open' }, icon: 'PackageOpen', tier: 'bronze' },
  { id: 'open-100', title: 'Centurion', description: 'Open 100 packs.', stat: 'packsOpened', threshold: 100, reward: { coins: 1000, xp: 200, badge: 'badge-100' }, icon: 'Layers', tier: 'silver' },
  { id: 'open-500', title: 'Pack Legend', description: 'Open 500 packs.', stat: 'packsOpened', threshold: 500, reward: { coins: 3000, xp: 600, badge: 'badge-500', title: 'Pack Legend' }, icon: 'Crown', tier: 'gold' },
  { id: 'first-epic', title: 'First Epic', description: 'Discover an Epic collectible.', stat: 'epicFinds', threshold: 1, reward: { coins: 250, xp: 50, badge: 'badge-epic' }, icon: 'Gem', tier: 'bronze' },
  { id: 'first-legendary', title: 'First Legendary', description: 'Discover a Legendary collectible.', stat: 'legendaryFinds', threshold: 1, reward: { coins: 500, xp: 100, badge: 'badge-legendary' }, icon: 'Star', tier: 'silver' },
  { id: 'first-mythic', title: 'First Mythic', description: 'Discover a Mythic collectible.', stat: 'mythicFinds', threshold: 1, reward: { coins: 1000, xp: 200, badge: 'badge-mythic' }, icon: 'Flame', tier: 'gold' },
  { id: 'first-ultra', title: 'Beyond Mythic', description: 'Discover an Ultra collectible.', stat: 'ultraFinds', threshold: 1, reward: { coins: 2500, xp: 500, badge: 'badge-ultra', title: 'The 1%' }, icon: 'Sparkles', tier: 'prism' },
  { id: 'first-collection', title: 'Completionist', description: 'Complete every collectible in a pack.', stat: 'collectionsCompleted', threshold: 1, reward: { coins: 2000, xp: 400, badge: 'badge-collection' }, icon: 'Trophy', tier: 'gold' },
  { id: 'social-butterfly', title: 'Social Butterfly', description: 'Have 5 friends.', stat: 'friends', threshold: 5, reward: { coins: 300, xp: 60, badge: 'badge-social' }, icon: 'Users', tier: 'silver' },
  { id: 'market-explorer', title: 'Marketplace Explorer', description: 'View 10 marketplace listings.', stat: 'listingsViewed', threshold: 10, reward: { coins: 150, xp: 30, badge: 'badge-explorer' }, icon: 'Store', tier: 'bronze' },
  { id: 'first-trade', title: 'Handshake', description: 'Complete your first trade.', stat: 'tradesCompleted', threshold: 1, reward: { coins: 200, xp: 40, badge: 'badge-trade' }, icon: 'ArrowLeftRight', tier: 'bronze' },
  { id: 'first-sale', title: 'Open for Business', description: 'Sell a collectible on the marketplace.', stat: 'marketSales', threshold: 1, reward: { coins: 200, xp: 40, badge: 'badge-seller' }, icon: 'BadgeCheck', tier: 'bronze' },
  { id: 'quest-master', title: 'Quest Master', description: 'Complete 50 quests.', stat: 'questsCompleted', threshold: 50, reward: { coins: 2000, xp: 400, badge: 'badge-quest', title: 'Quest Master' }, icon: 'Swords', tier: 'gold' },
];

export function newlyUnlocked(stats: ProfileStats, already: Record<string, unknown>): AchievementDef[] {
  return ACHIEVEMENTS.filter((a) => !already[a.id] && (stats[a.stat] ?? 0) >= a.threshold);
}

export const BADGES: Record<string, { label: string; color: string }> = {
  'badge-beta': { label: 'Beta Tester', color: '#B7F532' },
  'badge-first-open': { label: 'First Opening', color: '#8B98A5' },
  'badge-100': { label: 'Centurion', color: '#4C9BFF' },
  'badge-500': { label: 'Pack Legend', color: '#F5B83D' },
  'badge-epic': { label: 'Epic Finder', color: '#A855F7' },
  'badge-legendary': { label: 'Legendary Finder', color: '#F5B83D' },
  'badge-mythic': { label: 'Mythic Finder', color: '#FF4D6D' },
  'badge-ultra': { label: 'Ultra Finder', color: '#5EF0FF' },
  'badge-collection': { label: 'Completionist', color: '#F5B83D' },
  'badge-social': { label: 'Social Butterfly', color: '#7CC4FF' },
  'badge-explorer': { label: 'Market Explorer', color: '#4FD1A5' },
  'badge-trade': { label: 'Handshake', color: '#4FD1A5' },
  'badge-seller': { label: 'Seller', color: '#4FD1A5' },
  'badge-quest': { label: 'Quest Master', color: '#B7F532' },
  'badge-mission': { label: 'Mission Control', color: '#4C9BFF' },
  'badge-veteran': { label: 'Veteran', color: '#F5B83D' },
};

export const REPUTATION_BADGES = [
  { id: 'new', label: 'New Trader', min: 0 },
  { id: 'active', label: 'Active Member', min: 5 },
  { id: 'helpful', label: 'Helpful Member', min: 15 },
  { id: 'expert', label: 'Collection Expert', min: 40 },
  { id: 'trusted', label: 'Trusted Community Member', min: 100 },
] as const;

/** Reputation points come only from non-financial community signals. */
export function reputationPoints(s: { tradesCompleted: number; marketSales: number; marketPurchases: number; reviewSum?: number; reviewCount?: number; reportsUpheld?: number }) {
  const reviews = s.reviewCount ? (s.reviewSum! / s.reviewCount - 3) * s.reviewCount : 0;
  return Math.max(0, Math.round(s.tradesCompleted * 2 + s.marketSales + s.marketPurchases + reviews * 2 - (s.reportsUpheld ?? 0) * 10));
}
export function reputationBadge(points: number) {
  return [...REPUTATION_BADGES].reverse().find((b) => points >= b.min)!;
}
