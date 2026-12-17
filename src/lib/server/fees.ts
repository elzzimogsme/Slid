import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './admin';
import { fail } from './http';
import { CATEGORIES } from '@/lib/catalog';
import { DEFAULT_FEES, validateFees, type FeeConfig } from '@/lib/fees';

const ref = () => adminDb().collection('config').doc('marketFees');
let cache: { at: number; cfg: FeeConfig } | null = null;

/** Live marketplace fees. Admins change them from the dashboard; every change is audited. */
export async function getFeeConfig(): Promise<FeeConfig> {
  if (cache && Date.now() - cache.at < 30_000) return cache.cfg;
  const s = await ref().get();
  const x = s.data();
  const cfg: FeeConfig = x
    ? { salePct: x.salePct ?? DEFAULT_FEES.salePct, offerPct: x.offerPct ?? DEFAULT_FEES.offerPct, minFee: x.minFee ?? DEFAULT_FEES.minFee, buyerPct: x.buyerPct ?? 0, categoryPct: x.categoryPct ?? {} }
    : DEFAULT_FEES;
  cache = { at: Date.now(), cfg };
  return cfg;
}

/** Reads the config inside a transaction so a sale always charges the fees that were live when it committed. */
export async function feeConfigIn(tx: FirebaseFirestore.Transaction): Promise<FeeConfig> {
  const s = await tx.get(ref());
  const x = s.data();
  return x ? { salePct: x.salePct, offerPct: x.offerPct, minFee: x.minFee, buyerPct: x.buyerPct ?? 0, categoryPct: x.categoryPct ?? {} } : DEFAULT_FEES;
}

export async function setFeeConfig(adminUid: string, input: Partial<FeeConfig>) {
  const v = validateFees(input, CATEGORIES);
  if (!v.ok) throw fail(400, 'bad_fees', v.error);
  const before = await getFeeConfig();
  await ref().set({ ...v.config, updatedAt: Timestamp.now(), updatedBy: adminUid });
  cache = null;
  const { audit } = await import('./adminService');
  await audit(adminUid, 'market.fees', 'marketFees', { before, after: v.config });
  return v.config;
}
