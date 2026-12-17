import 'server-only';
import { after } from 'next/server';

/**
 * Optional operational reporting to Google Sheets via the Apps Script web app (apps-script/Code.gs).
 * Fire-and-forget: reporting never blocks or fails a user action, and Sheets is never authoritative.
 * Only non-personal fields are sent (no uids, emails, phone numbers or tokens).
 */
const queue: { type: string; payload: Record<string, unknown>; at: string }[] = [];
let scheduled = false;

export function report(type: string, payload: Record<string, unknown>) {
  if (!process.env.APPS_SCRIPT_URL || !process.env.APPS_SCRIPT_SECRET) return;
  queue.push({ type, payload, at: new Date().toISOString() });
  if (queue.length >= 50) return void flush();
  if (scheduled) return;
  scheduled = true;
  try {
    // Inside a request: send after the response, and serverless hosts keep the function alive for it.
    after(flush);
  } catch {
    // Outside a request (scripts, tests): batch briefly instead.
    setTimeout(() => void flush(), 2000);
  }
}

async function flush() {
  scheduled = false;
  const batch = queue.splice(0, queue.length);
  if (!batch.length) return;
  try {
    await fetch(process.env.APPS_SCRIPT_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'report', secret: process.env.APPS_SCRIPT_SECRET, events: batch }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.warn('[report] apps script unreachable', (e as Error).message);
  }
}
