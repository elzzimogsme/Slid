import type { ComponentType } from 'react';
import HomePage from '@/app/page';
import PacksPage from '@/app/packs/page';
import PackPage from '@/app/packs/[id]/page';
import AuthPage from '@/app/auth/page';
import InventoryPage from '@/app/inventory/page';
import QuestsPage from '@/app/quests/page';
import RewardsPage from '@/app/rewards/page';
import LeaderboardPage from '@/app/leaderboard/page';
import CommunityPage from '@/app/community/page';
import FriendsPage from '@/app/friends/page';
import MessagesPage from '@/app/messages/page';
import NotificationsPage from '@/app/notifications/page';
import ProfilePage from '@/app/u/[username]/page';
import SettingsPage from '@/app/settings/page';
import MarketPage from '@/app/market/page';
import MarketSearch from '@/app/market/search/page';
import ListingPage from '@/app/market/listing/[id]/page';
import SellPage from '@/app/market/sell/page';
import MyMarketPage from '@/app/market/mine/page';
import TradesPage from '@/app/trades/page';
import NewTradePage from '@/app/trades/new/page';
import TradePage from '@/app/trades/[id]/page';
import AdminPage from '@/app/admin/page';
import LegalRoute from '@/app/legal/[slug]/page';
import SupportPage from '@/app/support/page';
import FaqPage from '@/app/faq/page';
import AboutPage from '@/app/about/page';
import ItemPage from '@/app/item/[id]/page';
import WalletPage from '@/app/wallet/page';

export const ROUTES: { path: string; title: string; Page: ComponentType }[] = [
  { path: '/', title: '', Page: HomePage },
  { path: '/packs', title: 'Packs', Page: PacksPage },
  { path: '/packs/:id', title: 'Pack', Page: PackPage },
  { path: '/auth', title: 'Sign in', Page: AuthPage },
  { path: '/inventory', title: 'Inventory', Page: InventoryPage },
  { path: '/item/:id', title: 'Collectible', Page: ItemPage },
  { path: '/wallet', title: 'Wallet', Page: WalletPage },
  { path: '/quests', title: 'Quests', Page: QuestsPage },
  { path: '/rewards', title: 'Rewards', Page: RewardsPage },
  { path: '/leaderboard', title: 'Leaderboard', Page: LeaderboardPage },
  { path: '/community', title: 'Community', Page: CommunityPage },
  { path: '/friends', title: 'Friends', Page: FriendsPage },
  { path: '/messages', title: 'Messages', Page: MessagesPage },
  { path: '/notifications', title: 'Notifications', Page: NotificationsPage },
  { path: '/u/:username', title: 'Profile', Page: ProfilePage },
  { path: '/settings', title: 'Settings', Page: SettingsPage },
  { path: '/market', title: 'Marketplace', Page: MarketPage },
  { path: '/market/search', title: 'Search listings', Page: MarketSearch },
  { path: '/market/listing/:id', title: 'Listing', Page: ListingPage },
  { path: '/market/sell', title: 'Sell', Page: SellPage },
  { path: '/market/mine', title: 'My market', Page: MyMarketPage },
  { path: '/trades', title: 'Trades', Page: TradesPage },
  { path: '/trades/new', title: 'New trade', Page: NewTradePage },
  { path: '/trades/:id', title: 'Trade', Page: TradePage },
  { path: '/admin', title: 'Admin', Page: AdminPage },
  { path: '/legal/:slug', title: 'Legal', Page: LegalRoute },
  { path: '/support', title: 'Support', Page: SupportPage },
  { path: '/faq', title: 'FAQ', Page: FaqPage },
  { path: '/about', title: 'About', Page: AboutPage },
];
