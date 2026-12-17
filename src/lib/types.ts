import type { Edition } from './editions';
import type { Rarity } from './rarity';
import type { ProfileStats } from './progression';

export interface PackItem {
  id: string;
  name: string;
  variant: string | null;
  rarity: Rarity;
  units: number;
  image: string;
  category: string;
  description: string;
  score: number;
  edition?: Edition;
  maxSupply?: number;
}
export interface Pack {
  id: string;
  name: string;
  description: string;
  cost: number;
  art: string;
  theme: string;
  category: string;
  collection: string;
  tags: string[];
  version: number;
  opens: number;
  published: boolean;
  items: PackItem[];
}
export interface MiniProfile {
  uid: string;
  username: string;
  slidId: string;
  avatar: string | null;
  online: boolean;
  level: number;
  nameColor: string;
  frame: string;
  title: string | null;
}
export interface Profile extends MiniProfile {
  bio: string;
  banner: string;
  createdAt: number | null;
  lastSeen: number | null;
  xp: number;
  stats: ProfileStats;
  badges: string[];
  titles?: string[];
  showcase: string[];
  featuredAchievements: string[];
  reputation: { reviewSum: number; reviewCount: number };
  privacy: { profile: string; activity?: string; inventory: string; wishlist: string; liveOpens?: boolean; showOnline?: boolean };
  followers: number;
  following: number;
}
export interface Me {
  needsProfile: boolean;
  suggestedName?: string;
  flags: { p2pTransfers: boolean; isAdmin: boolean };
  user: { uid: string; coins: number; createdAt: number; daily: unknown; marketRestricted: boolean; maskedEmail: string | null } | null;
  profile: Profile | null;
}
export interface InvItem {
  id: string;
  itemId: string;
  packId: string;
  packName: string;
  name: string;
  variant: string | null;
  image: string;
  rarity: Rarity;
  score: number;
  units: number;
  category: string;
  acquiredAt: number | null;
  acquiredVia: string;
  favorite: boolean;
  lock: { type: string; id: string } | null;
  serial?: number | null;
  edition?: Edition;
  maxSupply?: number | null;
}
export interface ListingCard {
  id: string;
  item: {
    itemId: string; name: string; variant: string | null; image: string; rarity: Rarity; packId: string; packName: string; category: string; score: number; units: number;
    serial?: number | null; edition?: Edition; maxSupply?: number | null;
  };
  price: number;
  status: 'active' | 'paused' | 'sold' | 'cancelled' | 'removed';
  seller: { uid: string; username: string; avatar: string | null; slidId: string; level: number };
  sellerUid: string;
  favorites: number;
  views: number;
  tags: string[];
  createdAt: number | null;
  soldAt: number | null;
  soldPrice?: number | null;
  soldVia?: string | null;
  /** Live market data (search and home only). */
  market?: { estimate: number | null; change7d: number | null; sales7d: number; lastSale: number | null };
  offers?: { count: number; highest: number } | null;
}
export interface PriceRow {
  itemId: string;
  estimate: number | null;
  floor: number | null;
  lastSale: number | null;
  change24h: number | null;
  change7d: number | null;
  sales7d: number;
  volume7d: number;
  totalSales: number;
}
export interface OfferView {
  id: string;
  listingId: string;
  item: ListingCard['item'];
  askPrice: number;
  amount: number;
  counter: number | null;
  status: 'pending' | 'countered' | 'completed' | 'rejected' | 'cancelled' | 'expired' | 'closed';
  buyer: { uid: string; username: string; avatar: string | null };
  seller: { uid: string; username: string };
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  transactionId: string | null;
  closedReason: string | null;
  history: { by: string; action: string; amount?: number; at: number }[];
}
export interface GlobalOpen {
  id: string;
  username: string | null;
  avatar: string | null;
  itemId: string;
  name: string;
  image: string;
  rarity: Rarity;
  packId: string;
  packName: string;
  packArt?: string;
  at: number;
}
export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  image: string | null;
  read: boolean;
  at: number;
}
