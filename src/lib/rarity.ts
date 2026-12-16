export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ultra'] as const;
export type Rarity = (typeof RARITIES)[number];

export const RARITY_META: Record<Rarity, { label: string; color: string; glow: string; rank: number }> = {
  common: { label: 'Common', color: '#8B98A5', glow: 'rgba(139,152,165,0.35)', rank: 0 },
  uncommon: { label: 'Uncommon', color: '#4FD1A5', glow: 'rgba(79,209,165,0.35)', rank: 1 },
  rare: { label: 'Rare', color: '#4C9BFF', glow: 'rgba(76,155,255,0.45)', rank: 2 },
  epic: { label: 'Epic', color: '#A855F7', glow: 'rgba(168,85,247,0.5)', rank: 3 },
  legendary: { label: 'Legendary', color: '#F5B83D', glow: 'rgba(245,184,61,0.5)', rank: 4 },
  mythic: { label: 'Mythic', color: '#FF4D6D', glow: 'rgba(255,77,109,0.55)', rank: 5 },
  ultra: { label: 'Ultra', color: '#5EF0FF', glow: 'rgba(94,240,255,0.6)', rank: 6 },
};

export function isRarity(v: unknown): v is Rarity {
  return typeof v === 'string' && (RARITIES as readonly string[]).includes(v);
}

export function rarityRank(r: Rarity): number {
  return RARITY_META[r].rank;
}
