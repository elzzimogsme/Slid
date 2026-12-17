import { NextResponse } from 'next/server';
import { isConfigured } from '@/lib/server/admin';
import { p2pEnabled } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/** Reports which pieces of configuration are present (never their values). */
export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      status: 'ok',
      firebaseAdmin: isConfigured(),
      emulators: !!process.env.FIRESTORE_EMULATOR_HOST,
      p2pTransfers: p2pEnabled(),
      sheetsReporting: !!process.env.REPORT_SHEET_ID,
    },
    message: 'slid api',
  });
}
