/**
 * Creates the composite indexes listed in firestore.indexes.json through the Firestore Admin API, so they can be
 * set up from the Apps Script editor (run installIndexes) without the Firebase CLI. Safe to run again: indexes that
 * already exist are reported and left alone. Index builds then finish on Google's side within a few minutes.
 */
import spec from '../../firestore.indexes.json';
import { platform } from './platform';
import { authHeader, projectId, serviceAccount, usingEmulators } from './google-auth';

type Field = { fieldPath: string; order?: string; arrayConfig?: string };
type Index = { collectionGroup: string; queryScope: string; fields: Field[] };
type Override = { collectionGroup: string; fieldPath: string; ttl?: boolean };

export interface IndexReport {
  created: string[];
  existing: string[];
  failed: string[];
  ttl: string[];
  summary: string;
}

const label = (ix: Index) => `${ix.collectionGroup} (${ix.fields.map((f) => `${f.fieldPath} ${(f.order ?? f.arrayConfig ?? '').toLowerCase()}`).join(', ')})`;

function errorText(text: string) {
  try {
    const j = JSON.parse(text);
    return String(j.error?.message ?? text).slice(0, 200);
  } catch {
    return text.slice(0, 200);
  }
}

export async function installFirestoreIndexes(): Promise<IndexReport> {
  const out: IndexReport = { created: [], existing: [], failed: [], ttl: [], summary: '' };
  if (usingEmulators()) {
    out.summary = 'Emulators do not need indexes. Nothing to do.';
    return out;
  }
  const base = `https://firestore.googleapis.com/v1/projects/${projectId()}/databases/(default)/collectionGroups`;
  const headers = { ...(await authHeader(undefined)), 'Content-Type': 'application/json' };
  let denied = false;
  for (const ix of spec.indexes as Index[]) {
    const req = { url: `${base}/${ix.collectionGroup}/indexes`, method: 'POST', headers, body: JSON.stringify({ queryScope: ix.queryScope, fields: ix.fields }) };
    let r = await platform().fetch(req);
    for (let i = 0; r.status === 429 && i < 3; i++) {
      await platform().sleep(2000 * (i + 1));
      r = await platform().fetch(req);
    }
    if (r.status >= 200 && r.status < 300) out.created.push(label(ix));
    else if (r.status === 409) out.existing.push(label(ix));
    else {
      out.failed.push(`${label(ix)}: ${r.status} ${errorText(r.text)}`);
      if (r.status === 403) {
        denied = true;
        break;
      }
    }
  }
  if (!denied) {
    // Time-to-live cleanup for short-lived documents (e.g. rate-limit counters). Optional; failures are only reported.
    for (const o of ((spec as { fieldOverrides?: Override[] }).fieldOverrides ?? []).filter((x) => x.ttl)) {
      const r = await platform().fetch({ url: `${base}/${o.collectionGroup}/fields/${o.fieldPath}?updateMask=ttlConfig`, method: 'PATCH', headers, body: JSON.stringify({ ttlConfig: {} }) });
      out.ttl.push(`${o.collectionGroup}.${o.fieldPath}: ${r.status >= 200 && r.status < 300 ? 'on' : `${r.status} ${errorText(r.text)}`}`);
    }
  }
  const lines = [
    `Indexes: ${out.created.length} created, ${out.existing.length} already there, ${out.failed.length} failed (of ${spec.indexes.length}).`,
    ...out.created.map((x) => `  + ${x}`),
    ...out.failed.map((x) => `  ! ${x}`),
    ...out.ttl.map((x) => `  ttl ${x}`),
  ];
  if (denied) {
    lines.push(
      `The service account ${serviceAccount()?.client_email ?? ''} is not allowed to create indexes.`,
      'Fix: Google Cloud console → IAM & Admin → IAM → find that account → Edit → Add role "Cloud Datastore Index Admin" → Save, then run installIndexes again.',
    );
  } else if (out.created.length) {
    lines.push('New indexes take a few minutes to build. Pages that need them work as soon as they finish (Firebase console → Firestore → Indexes shows progress).');
  }
  out.summary = lines.join('\n');
  return out;
}
