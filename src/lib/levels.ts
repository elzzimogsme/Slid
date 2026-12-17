/** Level n requires 100·n² total XP. Level 0 → 1 at 100 XP, level 10 at 10,000 XP. */
export function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100));
}
export function xpForLevel(level: number): number {
  return 100 * level * level;
}
export function levelProgress(xp: number) {
  const level = levelForXp(xp);
  const start = xpForLevel(level);
  const end = xpForLevel(level + 1);
  return { level, current: xp - start, needed: end - start, pct: (xp - start) / (end - start) };
}

export const XP = {
  openPack: 10,
  dailyReward: 25,
  friendAdded: 15,
  listingCreated: 10,
  marketTransaction: 30,
  tradeCompleted: 40,
  postCreated: 5,
} as const;

/** Cosmetic unlocks by level. Purely cosmetic, never purchasable. */
export const LEVEL_UNLOCKS: { level: number; kind: 'frame' | 'nameColor' | 'banner' | 'badge' | 'effect'; id: string; label: string }[] = [
  { level: 1, kind: 'banner', id: 'banner-midnight', label: 'Midnight banner' },
  { level: 2, kind: 'frame', id: 'frame-steel', label: 'Steel avatar frame' },
  { level: 3, kind: 'nameColor', id: 'name-sky', label: 'Sky username color' },
  { level: 5, kind: 'banner', id: 'banner-aurora', label: 'Aurora banner' },
  { level: 7, kind: 'frame', id: 'frame-violet', label: 'Violet avatar frame' },
  { level: 10, kind: 'nameColor', id: 'name-lime', label: 'Lime username color' },
  { level: 12, kind: 'effect', id: 'fx-shimmer', label: 'Inventory shimmer effect' },
  { level: 15, kind: 'banner', id: 'banner-electric', label: 'Electric banner' },
  { level: 20, kind: 'frame', id: 'frame-gold', label: 'Gold avatar frame' },
  { level: 25, kind: 'nameColor', id: 'name-gold', label: 'Gold username color' },
  { level: 30, kind: 'badge', id: 'badge-veteran', label: 'Veteran badge' },
  { level: 40, kind: 'frame', id: 'frame-prism', label: 'Prism avatar frame' },
];

export const BANNERS: Record<string, { label: string; css: string }> = {
  'banner-default': { label: 'Slate', css: 'linear-gradient(120deg,#1D2935 0%,#161F29 100%)' },
  'banner-midnight': { label: 'Midnight', css: 'linear-gradient(120deg,#0f1c3a 0%,#161F29 60%,#1d2935 100%)' },
  'banner-aurora': { label: 'Aurora', css: 'linear-gradient(120deg,#0e3b3b 0%,#1b2a4a 50%,#3a1d4f 100%)' },
  'banner-electric': { label: 'Electric', css: 'linear-gradient(120deg,#0a2a6b 0%,#1452d8 45%,#0b1530 100%)' },
  'banner-ember': { label: 'Ember', css: 'linear-gradient(120deg,#3b1410 0%,#7a2a12 45%,#1b1214 100%)' },
  'banner-gilded': { label: 'Gilded', css: 'linear-gradient(120deg,#3a2c0c 0%,#7a5a12 45%,#1b170c 100%)' },
};

export const NAME_COLORS: Record<string, string> = {
  'name-default': '#FFFFFF',
  'name-sky': '#7CC4FF',
  'name-lime': '#B7F532',
  'name-gold': '#F5B83D',
  'name-rose': '#FF7A93',
};

export const FRAMES: Record<string, string> = {
  'frame-none': 'transparent',
  'frame-steel': '#8B98A5',
  'frame-violet': '#A855F7',
  'frame-gold': '#F5B83D',
  'frame-prism': 'conic-gradient(#5EF0FF,#A855F7,#FF4D6D,#F5B83D,#5EF0FF)',
};
