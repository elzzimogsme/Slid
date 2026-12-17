/**
 * Collectible editions. Every copy gets a permanent serial number when it is pulled from a pack (#0042).
 * Limited and numbered editions also have a hard supply cap (#0042 / 1,000); the server never issues more.
 */
export const EDITIONS = ['standard', 'limited', 'numbered', 'variant', 'exclusive'] as const;
export type Edition = (typeof EDITIONS)[number];

export const EDITION_LABEL: Record<Edition, string> = {
  standard: 'Standard',
  limited: 'Limited Edition',
  numbered: 'Numbered Edition',
  variant: 'Special Variant',
  exclusive: 'Exclusive Release',
};

export const isEdition = (v: unknown): v is Edition => typeof v === 'string' && (EDITIONS as readonly string[]).includes(v);

/** Editions that must declare a supply cap. */
export const CAPPED: readonly Edition[] = ['limited', 'numbered'];

/** "#0042" or "#0042 / 1,000" for capped editions. */
export function formatSerial(serial: number | null | undefined, maxSupply?: number | null): string | null {
  if (!serial) return null;
  const width = Math.max(4, String(maxSupply ?? '').length);
  return `#${String(serial).padStart(width, '0')}${maxSupply ? ` / ${maxSupply.toLocaleString()}` : ''}`;
}
