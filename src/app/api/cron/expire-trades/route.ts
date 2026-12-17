import { NextResponse, type NextRequest } from 'next/server';
import { expireTrades } from '@/lib/server/trades';
import { expireOffers } from '@/lib/server/offers';
import { errorResponse } from '@/lib/server/http';

/** Vercel Cron (see vercel.json). Protected by CRON_SECRET. */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ success: false, error: 'forbidden', message: 'Forbidden' }, { status: 403 });
  }
  try {
    return NextResponse.json({ success: true, data: { trades: await expireTrades(), offers: await expireOffers() }, message: 'ok' });
  } catch (e) {
    return errorResponse(e);
  }
}
