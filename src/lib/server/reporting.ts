import 'server-only';

/**
 * Optional operational reporting to Google Sheets via the Apps Script web app (apps-script/Code.gs).
 * Fire-and-forget: reporting never blocks or fails a user action, and Sheets is never authoritative.
 * Only non-personal fields are sent (no emails, phone numbers or tokens).
 */
const queue: { type: string; payload: Record<string, unknown>; at: string }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function report(type: string, payload: Record<string, unknown>) {
  const url = process.env.APPS_SCRIPT_URL;
  const secret = process.env.APPS_SCRIPT_SECRET;
  if (!url || !secret) return;
  queue.push({ type, payload, at: new Date().toISOString() });
  if (queue.length >= 50) void flush();
  else if (!timer) timer = setTimeout(() => void flush(), 2000);
}

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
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
