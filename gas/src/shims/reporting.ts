/**
 * Replaces src/lib/server/reporting.ts. Operational reporting only (non-personal fields): rows are queued
 * during a request and appended to a Google Sheet in one call at the end of it. Sheets is never authoritative.
 */
import { platform } from '../platform';

const queue: { type: string; payload: Record<string, unknown>; at: string }[] = [];

export function report(type: string, payload: Record<string, unknown>) {
  queue.push({ type, payload, at: new Date().toISOString() });
}

export function flushReports() {
  const rows = queue.splice(0, queue.length);
  if (!rows.length) return;
  try {
    platform().report?.(rows);
  } catch {
    /* reporting must never fail a user action */
  }
}
